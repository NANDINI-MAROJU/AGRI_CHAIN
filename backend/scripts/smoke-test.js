/**
 * End-to-end smoke test for the running application (backend + Hardhat + MongoDB).
 *
 * It exercises the real REST API and creates real blockchain transactions, then
 * verifies the consumer tracking and blockchain verification endpoints.
 *
 * Usage: npm run smoke-test   (backend must be running on PORT 3000)
 */
const BASE = process.env.API_BASE || 'http://localhost:3000';

const results = [];
let auth = {};
let batch = null;
let quantityTrail = null;

function record(name, passed, detail = '') {
  results.push({ name, passed, detail });
  console.log(`${passed ? '  PASS' : '  FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

function assert(name, condition, detail = '') {
  record(name, Boolean(condition), condition ? detail : `assertion failed ${detail}`);
  return Boolean(condition);
}

async function request(method, path, { token, body, raw = false } = {}) {
  const headers = { Accept: raw ? '*/*' : 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (raw) {
    const buffer = Buffer.from(await response.arrayBuffer());
    return { status: response.status, headers: response.headers, buffer };
  }
  let json = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }
  return { status: response.status, headers: response.headers, json };
}

async function login(email, password = 'Demo@123') {
  const res = await request('POST', '/api/auth/login', { body: { email, password } });
  if (res.status !== 200) {
    throw new Error(`Login failed for ${email}: ${res.status} ${res.json?.message || ''}`);
  }
  return res.json.data;
}

async function main() {
  console.log(`\nAgriChain smoke test -> ${BASE}\n`);

  /* ---------------------------------------------------------------------- */
  /* 0. Health                                                              */
  /* ---------------------------------------------------------------------- */
  const health = await request('GET', '/api/health');
  assert('Health endpoint responds', health.status === 200 && health.json?.data?.status === 'ok');
  assert('MongoDB is connected', health.json?.data?.database === 'connected', health.json?.data?.database);
  assert('Blockchain is connected', health.json?.data?.blockchain?.connected === true, health.json?.data?.blockchain?.error || '');

  /* ---------------------------------------------------------------------- */
  /* TEST 1 - demo accounts can log in                                      */
  /* ---------------------------------------------------------------------- */
  console.log('\nTEST 1: authentication');
  auth.admin = await login('admin@agrichain.local');
  auth.collection = await login('collection@agrichain.local');
  auth.transporter = await login('transporter@agrichain.local');
  auth.warehouse = await login('warehouse@agrichain.local');
  auth.distributor = await login('distributor@agrichain.local');
  auth.retailer = await login('retailer@agrichain.local');
  assert('All six demo accounts log in', Object.keys(auth).length === 6);

  const noToken = await request('GET', '/api/auth/profile');
  assert('Protected endpoint rejects missing token', noToken.status === 401);

  const badLogin = await request('POST', '/api/auth/login', {
    body: { email: 'farmer@agrichain.local', password: 'WrongPassword1' },
  });
  assert('Wrong password is rejected', badLogin.status === 401);

  const stamp = Date.now().toString().slice(-7);
  const newFarmerEmail = `test.farmer.${stamp}@example.com`;
  const registration = await request('POST', '/api/auth/register', {
    body: {
      name: 'Smoke Test Farmer',
      email: newFarmerEmail,
      password: 'TestPass123',
      role: 'farmer',
      organization: 'Test Farm',
      phone: '+91 90000 00000',
    },
  });
  assert('Farmer registration succeeds', registration.status === 201 && registration.json?.data?.token);
  auth.newFarmer = registration.json.data;

  const duplicate = await request('POST', '/api/auth/register', {
    body: { name: 'Duplicate', email: newFarmerEmail, password: 'TestPass123', role: 'farmer' },
  });
  assert('Duplicate email is rejected', duplicate.status === 409);

  /* ---------------------------------------------------------------------- */
  /* TEST 2/3 - create batch + QR                                           */
  /* ---------------------------------------------------------------------- */
  console.log('\nTEST 2/3: produce registration, unique id and QR');
  const harvest = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
  const created = await request('POST', '/api/products', {
    token: auth.newFarmer.token,
    body: {
      name: 'Smoke Test Tomatoes',
      category: 'Vegetables',
      description: 'Batch created by the automated end-to-end test.',
      quality: 'Grade A, firm',
      initialQuantity: 800,
      pricePerKg: 45,
      harvestDate: harvest,
      farmLocation: 'Test Farm, Nashik',
    },
  });
  assert('Farmer creates a produce batch', created.status === 201, created.json?.message || '');
  batch = created.json?.data?.product;
  assert('Produce ID generated', /^AGRI-\d{4}-[A-Z0-9]{4,10}$/.test(batch?.produceId || ''), batch?.produceId);
  assert('Registration anchored on chain', batch?.blockchain?.status === 'CONFIRMED' && batch?.blockchain?.txHash, batch?.blockchain?.txHash);
  assert(
    'QR tracking URL generated',
    batch?.qrCodeUrl?.startsWith('http') && batch?.qrCodeUrl?.endsWith(`/track/${batch?.produceId}`),
    batch?.qrCodeUrl
  );

  const qr = await request('GET', `/api/qr/${batch.produceId}`, { raw: true });
  assert(
    'QR PNG generated',
    qr.status === 200 && qr.headers.get('content-type')?.includes('image/png') && qr.buffer.length > 500,
    `${qr.buffer.length} bytes`
  );

  const qrDownload = await request('GET', `/api/qr/${batch.produceId}?download=1`, { raw: true });
  assert(
    'QR download works',
    qrDownload.status === 200 && /attachment; filename=/.test(qrDownload.headers.get('content-disposition') || '')
  );

  const crossRole = await request('POST', '/api/supply-chain/collection', {
    token: auth.retailer.token,
    body: { produceId: batch.produceId, receivedQuantity: 790, location: 'Unauthorised' },
  });
  assert('Retailer cannot record a collection (RBAC)', crossRole.status === 403);

  /* ---------------------------------------------------------------------- */
  /* TEST 4 - collection                                                    */
  /* ---------------------------------------------------------------------- */
  console.log('\nTEST 4: collection center');
  const overQuantity = await request('POST', '/api/supply-chain/collection', {
    token: auth.collection.token,
    body: { produceId: batch.produceId, receivedQuantity: 900, location: 'Nashik Agri Collection Center' },
  });
  assert('Collection cannot exceed available quantity', overQuantity.status === 400);

  const collection = await request('POST', '/api/supply-chain/collection', {
    token: auth.collection.token,
    body: {
      produceId: batch.produceId,
      receivedQuantity: 792,
      quality: 'Grade A, 8 kg damaged',
      location: 'Nashik Agri Collection Center',
      remarks: 'Automated test collection',
    },
  });
  assert('Collection event recorded', collection.status === 201, collection.json?.message || '');
  assert('Collection stage updated', collection.json?.data?.product?.currentStage === 'COLLECTED');
  assert(
    'Collection tx hash returned',
    collection.json?.data?.blockchain?.status === 'CONFIRMED' &&
      /^0x[a-f0-9]{64}$/.test(collection.json?.data?.blockchain?.txHash || '')
  );

  const duplicateCollection = await request('POST', '/api/supply-chain/collection', {
    token: auth.collection.token,
    body: { produceId: batch.produceId, receivedQuantity: 790, location: 'Nashik Agri Collection Center' },
  });
  assert('Duplicate collection rejected', duplicateCollection.status === 409);

  /* ---------------------------------------------------------------------- */
  /* TEST 5 - transport                                                     */
  /* ---------------------------------------------------------------------- */
  console.log('\nTEST 5: transportation');
  const dispatch = await request('POST', '/api/supply-chain/transport', {
    token: auth.transporter.token,
    body: {
      produceId: batch.produceId,
      vehicleNumber: 'MH15 TEST 1234',
      driverName: 'Test Driver',
      source: 'Nashik Agri Collection Center',
      destination: 'GreenStore Cold Warehouse',
      quantityLoaded: 792,
      currentLocation: 'Nashik highway',
      remarks: 'Automated dispatch',
    },
  });
  assert('Transport dispatch recorded', dispatch.status === 201, dispatch.json?.message || '');
  assert('Stage is IN_TRANSIT', dispatch.json?.data?.product?.currentStage === 'IN_TRANSIT');

  const delivery = await request('POST', '/api/supply-chain/transport/deliver', {
    token: auth.transporter.token,
    body: {
      produceId: batch.produceId,
      deliveredQuantity: 788,
      location: 'GreenStore Cold Warehouse gate',
      remarks: '4 kg spillage in transit',
    },
  });
  assert('Transport delivery recorded', delivery.status === 201, delivery.json?.message || '');
  assert('Transport quantity updated', delivery.json?.data?.product?.currentQuantity === 788);
  assert('Transport record marked delivered', delivery.json?.data?.transport?.status === 'DELIVERED');

  /* ---------------------------------------------------------------------- */
  /* TEST 6 - warehouse                                                     */
  /* ---------------------------------------------------------------------- */
  console.log('\nTEST 6: warehouse');
  const wrongWarehouseRole = await request('POST', '/api/supply-chain/warehouse', {
    token: auth.retailer.token,
    body: {
      produceId: batch.produceId,
      warehouseName: 'Unauthorised',
      location: 'Nowhere',
      receivedQuantity: 780,
    },
  });
  assert('Retailer cannot record storage (RBAC)', wrongWarehouseRole.status === 403);

  const storage = await request('POST', '/api/supply-chain/warehouse', {
    token: auth.warehouse.token,
    body: {
      produceId: batch.produceId,
      receivedQuantity: 785,
      warehouseName: 'GreenStore Cold Warehouse',
      location: 'Chakan, Pune',
      temperature: 18,
      humidity: 60,
      storageConditions: 'Cold room',
      qualityStatus: 'Good',
      remarks: '3 kg weighbridge difference',
    },
  });
  assert('Warehouse storage recorded', storage.status === 201, storage.json?.message || '');
  assert('Stage is STORED', storage.json?.data?.product?.currentStage === 'STORED');
  assert('Temperature/humidity stored', storage.json?.data?.warehouse?.temperature === 18);

  /* ---------------------------------------------------------------------- */
  /* TEST 7 - distribution + ownership transfer                             */
  /* ---------------------------------------------------------------------- */
  console.log('\nTEST 7: distributor');
  const distribution = await request('POST', '/api/supply-chain/distribution', {
    token: auth.distributor.token,
    body: {
      produceId: batch.produceId,
      receivedQuantity: 785,
      distributionQuantity: 785,
      distributorName: 'FreshRoute Distributors',
      destination: 'FreshRoute Distribution Hub, Mumbai',
      vehicleNumber: 'MH01 TEST 9876',
      remarks: 'Automated distribution',
    },
  });
  assert('Distribution recorded', distribution.status === 201, distribution.json?.message || '');
  assert('Stage is DISTRIBUTED', distribution.json?.data?.product?.currentStage === 'DISTRIBUTED');
  assert(
    'Ownership transferred to distributor',
    distribution.json?.data?.product?.currentOwner?.role === 'distributor',
    distribution.json?.data?.product?.currentOwner?.organization
  );

  const retailerTriesDistribution = await request('POST', '/api/supply-chain/distribution', {
    token: auth.retailer.token,
    body: {
      produceId: batch.produceId,
      distributionQuantity: 785,
      destination: 'Unauthorised destination',
    },
  });
  assert('Retailer cannot record distribution (RBAC)', retailerTriesDistribution.status === 403);

  /* ---------------------------------------------------------------------- */
  /* TEST 8 - retail                                                        */
  /* ---------------------------------------------------------------------- */
  console.log('\nTEST 8: retailer');
  const retail = await request('POST', '/api/supply-chain/retail', {
    token: auth.retailer.token,
    body: {
      produceId: batch.produceId,
      receivedQuantity: 782,
      shopName: 'Green Basket Retail',
      location: 'Kothrud, Pune',
      availableForConsumers: true,
      remarks: '3 kg quality rejection at receipt',
    },
  });
  assert('Retail receipt recorded', retail.status === 201, retail.json?.message || '');
  assert('Stage is RETAILED', retail.json?.data?.product?.currentStage === 'RETAILED');
  assert('Batch marked complete', retail.json?.data?.product?.completed === true);
  assert(
    'Ownership transferred to retailer',
    retail.json?.data?.product?.currentOwner?.role === 'retailer'
  );

  /* ---------------------------------------------------------------------- */
  /* TEST 9 - consumer verification page data                              */
  /* ---------------------------------------------------------------------- */
  console.log('\nTEST 9: consumer tracking');
  const track = await request('GET', `/api/products/track/${batch.produceId}`);
  assert('Public tracking endpoint works without login', track.status === 200);
  const trackData = track.json?.data;
  assert('Public response contains product name', trackData?.product?.name === 'Smoke Test Tomatoes');
  assert('Full supply-chain history returned', trackData?.events?.length === 7, `${trackData?.events?.length} events`);
  assert('Timeline has every stage', trackData?.stageProgress?.every((stage) => stage.completed));
  assert('Quantity trail has 7 checkpoints', trackData?.quantityTrail?.length === 7);

  const serialized = JSON.stringify(trackData);
  assert('No email addresses exposed publicly', !serialized.includes('@agrichain.local') && !serialized.includes('@example.com'));
  assert('No phone numbers exposed publicly', !serialized.includes('+91 90000'));
  assert('No internal Mongo ids exposed publicly', !trackData.product._id && !trackData.product.farmer);
  assert('Blockchain transaction hashes exposed', trackData.events.every((event) => /^0x[a-f0-9]{64}$/.test(event.txHash || '')));
  assert('QR URL exposed for verification', trackData.product.qrCodeUrl.endsWith(`/track/${batch.produceId}`));

  /* ---------------------------------------------------------------------- */
  /* TEST 10 - blockchain verification                                      */
  /* ---------------------------------------------------------------------- */
  console.log('\nTEST 10: blockchain verification');
  const verify = await request('GET', `/api/blockchain/verify/${batch.produceId}`);
  assert('Verification endpoint responds', verify.status === 200);
  assert('Records verified against chain', verify.json?.data?.verification?.verified === true, verify.json?.data?.verification?.reason || '');
  assert('Verification status VERIFIED', verify.json?.data?.verification?.status === 'VERIFIED');
  assert(
    'All 7 events matched on chain',
    verify.json?.data?.verification?.counts?.confirmedEvents === 7 &&
      verify.json?.data?.verification?.counts?.chainEvents === 7
  );
  assert('Every event check passed', verify.json?.data?.verification?.checks?.every((check) => check.verified));

  const chainHistory = await request('GET', `/api/blockchain/history/${batch.produceId}`, {
    token: auth.admin.token,
  });
  assert('On-chain history endpoint works', chainHistory.status === 200 && chainHistory.json?.data?.count === 7);
  assert('On-chain hash chain is valid', chainHistory.json?.data?.chainValid === true);

  /* ---------------------------------------------------------------------- */
  /* TEST 11 - unauthorized stage updates                                   */
  /* ---------------------------------------------------------------------- */
  console.log('\nTEST 11: role authorisation');
  const collectorTriesRetail = await request('POST', '/api/supply-chain/retail', {
    token: auth.collection.token,
    body: { produceId: batch.produceId, shopName: 'X', location: 'Y' },
  });
  assert('Collection center cannot act as retailer', collectorTriesRetail.status === 403);

  const nonAdminEvents = await request('GET', '/api/events', { token: auth.retailer.token });
  assert('Retailer cannot access admin transaction log', nonAdminEvents.status === 403);

  const farmerEditingOthers = await request('POST', '/api/supply-chain/collection', {
    token: auth.newFarmer.token,
    body: { produceId: batch.produceId, receivedQuantity: 780, location: 'Nashik' },
  });
  assert('Farmer cannot perform collection stage', farmerEditingOthers.status === 403);

  /* ---------------------------------------------------------------------- */
  /* TEST 12 - quantity discrepancies                                       */
  /* ---------------------------------------------------------------------- */
  console.log('\nTEST 12: quantity traceability');
  quantityTrail = trackData.quantityTrail;
  const quantities = quantityTrail.map((item) => item.quantity);
  assert(
    'Quantities follow 800 -> 792 -> 792 (dispatch) -> 788 -> 785 -> 785 -> 782',
    JSON.stringify(quantities) === JSON.stringify([800, 792, 792, 788, 785, 785, 782]),
    JSON.stringify(quantities)
  );
  const totalDifference = trackData.quantitySummary.initialQuantity - trackData.quantitySummary.currentQuantity;
  assert('Total quantity difference calculated', totalDifference === 18, `${totalDifference} kg`);
  const allDeltas = quantityTrail.map((item) => item.delta);
  assert(
    'Per-stage deltas calculated',
    JSON.stringify(allDeltas) === JSON.stringify([0, -8, 0, -4, -3, 0, -3]),
    JSON.stringify(allDeltas)
  );
  assert(
    'Initial quantity is never modified',
    trackData.product.initialQuantity === 800 && trackData.events[0].updatedQuantity === 800
  );

  /* ---------------------------------------------------------------------- */
  /* TEST 13 - history is append-only                                       */
  /* ---------------------------------------------------------------------- */
  console.log('\nTEST 13: history retention');
  const history = await request('GET', `/api/products/${batch.produceId}/history`, {
    token: auth.admin.token,
  });
  assert('History endpoint returns all events', history.status === 200 && history.json?.data?.events?.length === 7);
  assert(
    'Every event keeps its original hash and tx hash',
    history.json?.data?.events?.every((event) => /^0x[a-f0-9]{64}$/.test(event.recordHash) && /^0x[a-f0-9]{64}$/.test(event.txHash))
  );
  assert(
    'Event sequence numbers are 0..6',
    JSON.stringify(history.json?.data?.events?.map((event) => event.sequence)) ===
      JSON.stringify([0, 1, 2, 3, 4, 5, 6])
  );

  /* ---------------------------------------------------------------------- */
  /* Dashboards + admin                                                     */
  /* ---------------------------------------------------------------------- */
  console.log('\nAdditional: dashboards and admin');
  const farmerList = await request('GET', '/api/products?limit=100', { token: auth.newFarmer.token });
  assert(
    'Farmer only sees their own batches',
    farmerList.status === 200 && farmerList.json?.data?.items?.every((product) => product.farmerName === 'Smoke Test Farmer')
  );

  for (const [role, dashAuth, path] of [
    ['admin', auth.admin, '/api/dashboard/admin'],
    ['farmer', auth.newFarmer, '/api/dashboard/farmer'],
    ['collection', auth.collection, '/api/dashboard/collection'],
    ['transporter', auth.transporter, '/api/dashboard/transporter'],
    ['warehouse', auth.warehouse, '/api/dashboard/warehouse'],
    ['distributor', auth.distributor, '/api/dashboard/distributor'],
    ['retailer', auth.retailer, '/api/dashboard/retailer'],
  ]) {
    const dash = await request('GET', path, { token: dashAuth.token });
    assert(`${role} dashboard loads`, dash.status === 200 && dash.json?.data?.stats);
  }

  const adminEvents = await request('GET', `/api/events?produceId=${batch.produceId}`, {
    token: auth.admin.token,
  });
  assert(
    'Admin sees all 7 transactions with hashes',
    adminEvents.status === 200 &&
      adminEvents.json?.data?.pagination?.total === 7 &&
      adminEvents.json.data.items.every((event) => event.txHash && event.txStatus === 'CONFIRMED')
  );

  const users = await request('GET', '/api/users?limit=100', { token: auth.admin.token });
  assert('Admin can list users', users.status === 200 && users.json?.data?.items?.length >= 8);

  const publicStats = await request('GET', '/api/public/stats');
  assert('Public landing stats work', publicStats.status === 200 && publicStats.json?.data?.batches > 0);

  const profile = await request('GET', '/api/auth/profile', { token: auth.newFarmer.token });
  assert('JWT profile endpoint works', profile.status === 200 && profile.json?.data?.user?.email === newFarmerEmail);

  /* ---------------------------------------------------------------------- */
  /* TEST 14 - consumer purchase                                            */
  /* ---------------------------------------------------------------------- */
  console.log('\nTEST 14: consumer purchase');
  const overPurchase = await request('POST', '/api/purchases', {
    body: { produceId: batch.produceId, quantityKg: 900, buyerName: 'Asha Buyer' },
  });
  assert('Purchase cannot exceed available quantity', overPurchase.status === 400);

  const purchase = await request('POST', '/api/purchases', {
    body: {
      produceId: batch.produceId,
      quantityKg: 5,
      buyerName: 'Asha Buyer',
      buyerPhone: '+91 99999 12345',
      buyerEmail: 'asha.buyer@example.com',
      deliveryAddress: 'Kothrud, Pune',
      paymentMethod: 'UPI',
    },
  });
  assert('Consumer purchase succeeds', purchase.status === 201, purchase.json?.message || '');
  const order = purchase.json?.data?.order;
  assert('Order number generated', /^ORD-\d{4}-[A-F0-9]{8}$/.test(order?.orderNumber || ''), order?.orderNumber);
  assert('Purchase amount calculated from price', order?.totalAmount === 225, `${order?.totalAmount}`);
  assert(
    'Purchase event anchored on chain',
    purchase.json?.data?.event?.eventType === 'PURCHASED' &&
      purchase.json?.data?.blockchain?.status === 'CONFIRMED' &&
      /^0x[a-f0-9]{64}$/.test(purchase.json?.data?.blockchain?.txHash || ''),
    purchase.json?.data?.blockchain?.txHash
  );
  assert('Remaining quantity returned', purchase.json?.data?.product?.currentQuantity === 777, `${purchase.json?.data?.product?.currentQuantity}`);
  assert('Buyer details not returned in order response', !JSON.stringify(purchase.json?.data || {}).includes('asha.buyer@example.com'));

  const orderLookup = await request('GET', `/api/purchases/${order?.orderNumber}`);
  assert(
    'Order confirmation lookup works',
    orderLookup.status === 200 && orderLookup.json?.data?.orderNumber === order?.orderNumber
  );
  assert('Order lookup hides buyer details', !JSON.stringify(orderLookup.json || {}).includes('+91 99999'));

  const trackAfterPurchase = await request('GET', `/api/products/track/${batch.produceId}`);
  const afterData = trackAfterPurchase.json?.data;
  assert('Public timeline includes the purchase', afterData?.events?.length === 8, `${afterData?.events?.length} events`);
  assert('Purchase is the latest timeline event', afterData?.events?.[7]?.eventType === 'PURCHASED');
  assert(
    'Purchase quantity and amount are public',
    afterData?.events?.[7]?.details?.purchaseQuantity === 5 &&
      afterData?.events?.[7]?.details?.purchaseAmount === 225
  );
  assert('Public page shows remaining quantity', afterData?.product?.currentQuantity === 777);
  const afterSerialized = JSON.stringify(afterData || {});
  assert('Purchase does not expose buyer email publicly', !afterSerialized.includes('asha.buyer@example.com'));
  assert('Purchase does not expose buyer phone publicly', !afterSerialized.includes('+91 99999'));

  const verifyAfterPurchase = await request('GET', `/api/blockchain/verify/${batch.produceId}`);
  const afterVerification = verifyAfterPurchase.json?.data?.verification;
  assert('Verification still passes after purchase', afterVerification?.status === 'VERIFIED', afterVerification?.reason || '');
  assert(
    'Purchase event verified on chain',
    afterVerification?.counts?.confirmedEvents === 8 &&
      afterVerification?.counts?.chainEvents === 8 &&
      afterVerification?.checks?.every((check) => check.verified)
  );

  /* ---------------------------------------------------------------------- */
  /* Summary                                                                */
  /* ---------------------------------------------------------------------- */
  const passed = results.filter((item) => item.passed).length;
  const failed = results.length - passed;
  console.log('\n============================================================');
  console.log(`  RESULTS: ${passed} passed, ${failed} failed, ${results.length} checks`);
  console.log('============================================================');
  if (failed) {
    console.log('\nFailed checks:');
    results
      .filter((item) => !item.passed)
      .forEach((item) => console.log(`  - ${item.name}: ${item.detail}`));
  }
  console.log(`\nTest batch: ${batch?.produceId}`);
  console.log(`Public page: ${BASE}/track/${batch?.produceId}\n`);

  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error('\nSmoke test crashed:', error);
  process.exit(1);
});
