/**
 * Seeds realistic demonstration data.
 *
 * Every product journey is created through the same service layer used by the
 * REST API, so each stage produces a real transaction on the Hardhat network
 * and a hash-linked MongoDB event.
 *
 * Usage:
 *   npm run seed          # keep existing data, seed only when missing
 *   npm run seed:reset    # wipe demo collections and re-seed
 */
const path = require('path');
const { ethers } = require('ethers');
const { config } = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const User = require('../models/User');
const Product = require('../models/Product');
const SupplyChainEvent = require('../models/SupplyChainEvent');
const Transport = require('../models/Transport');
const Warehouse = require('../models/Warehouse');
const Notification = require('../models/Notification');
const blockchainService = require('../services/blockchainService');
const supplyChainService = require('../services/supplyChainService');
const { STAGES, ROLES, ROLE_LABELS } = require('../utils/constants');

const DEMO_PASSWORD = 'Demo@123';
const RESET = process.argv.includes('--reset');
const HARDHAT_MNEMONIC = 'test test test test test test test test test test test junk';

function hardhatAddress(index) {
  const node = ethers.HDNodeWallet.fromPhrase(
    HARDHAT_MNEMONIC,
    undefined,
    `m/44'/60'/0'/0/${index}`
  );
  return node.address;
}

function daysAgo(days, hour = 9, minute = 0) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(hour, minute, 0, 0);
  return date;
}

const USERS = [
  {
    key: 'admin',
    name: 'Arjun Mehta',
    email: 'admin@agrichain.local',
    role: ROLES.ADMIN,
    organization: 'AgriChain Authority',
    phone: '+91 98200 11001',
    address: 'Mumbai, Maharashtra',
    walletAddress: hardhatAddress(2),
  },
  {
    key: 'farmer',
    name: 'Ramesh Patil',
    email: 'farmer@agrichain.local',
    role: ROLES.FARMER,
    organization: 'Patil Farms, Nashik',
    phone: '+91 98220 22002',
    address: 'Sinnar, Nashik, Maharashtra',
    walletAddress: hardhatAddress(3),
  },
  {
    key: 'farmer2',
    name: 'Sunita Deshmukh',
    email: 'farmer2@agrichain.local',
    role: ROLES.FARMER,
    organization: 'Deshmukh Organic Farm, Satara',
    phone: '+91 98230 33003',
    address: 'Karad, Satara, Maharashtra',
    walletAddress: hardhatAddress(9),
  },
  {
    key: 'collection',
    name: 'Kiran Joshi',
    email: 'collection@agrichain.local',
    role: ROLES.COLLECTION,
    organization: 'Nashik Agri Collection Center',
    phone: '+91 98240 44004',
    address: 'APMC Market Yard, Nashik, Maharashtra',
    walletAddress: hardhatAddress(4),
  },
  {
    key: 'transporter',
    name: 'Vijay Kadam',
    email: 'transporter@agrichain.local',
    role: ROLES.TRANSPORTER,
    organization: 'Vijay Roadways',
    phone: '+91 98250 55005',
    address: 'Pune, Maharashtra',
    walletAddress: hardhatAddress(5),
  },
  {
    key: 'warehouse',
    name: 'Meera Shah',
    email: 'warehouse@agrichain.local',
    role: ROLES.WAREHOUSE,
    organization: 'GreenStore Cold Warehouse',
    phone: '+91 98260 66006',
    address: 'Chakan, Pune, Maharashtra',
    walletAddress: hardhatAddress(6),
  },
  {
    key: 'distributor',
    name: 'Rahul Kulkarni',
    email: 'distributor@agrichain.local',
    role: ROLES.DISTRIBUTOR,
    organization: 'FreshRoute Distributors',
    phone: '+91 98270 77007',
    address: 'Mumbai, Maharashtra',
    walletAddress: hardhatAddress(7),
  },
  {
    key: 'retailer',
    name: 'Anita Rao',
    email: 'retailer@agrichain.local',
    role: ROLES.RETAILER,
    organization: 'Green Basket Retail',
    phone: '+91 98280 88008',
    address: 'Kothrud, Pune, Maharashtra',
    walletAddress: hardhatAddress(8),
  },
];

async function upsertUser(definition) {
  const { key, ...fields } = definition;
  let user = await User.findOne({ email: fields.email });
  if (!user) {
    user = await User.create({ ...fields, password: DEMO_PASSWORD });
    console.log(`  + user ${fields.email.padEnd(30)} (${ROLE_LABELS[fields.role]})`);
  } else {
    Object.assign(user, { ...fields, status: 'active' });
    await user.save();
    console.log(`  = user ${fields.email.padEnd(30)} (${ROLE_LABELS[fields.role]})`);
  }
  return { [key]: user };
}

async function addCollection(ctx, product, payload, actor, date) {
  return supplyChainService.processCollection({
    produceId: product.produceId,
    payload: { ...payload, collectionDate: date.toISOString() },
    actor,
  });
}

async function addDispatch(ctx, product, payload, actor, date) {
  return supplyChainService.dispatchTransport({
    produceId: product.produceId,
    payload: { ...payload, dispatchDate: date.toISOString() },
    actor,
  });
}

async function addDelivery(ctx, product, payload, actor, date) {
  return supplyChainService.deliverTransport({
    produceId: product.produceId,
    payload: { ...payload, deliveredAt: date.toISOString() },
    actor,
  });
}

async function addWarehouse(ctx, product, payload, actor, date) {
  return supplyChainService.processWarehouse({
    produceId: product.produceId,
    payload: { ...payload, storageDate: date.toISOString() },
    actor,
  });
}

async function addDistribution(ctx, product, payload, actor, date) {
  return supplyChainService.processDistribution({
    produceId: product.produceId,
    payload: { ...payload, dispatchDate: date.toISOString() },
    actor,
  });
}

async function addRetail(ctx, product, payload, actor, date) {
  return supplyChainService.processRetail({
    produceId: product.produceId,
    payload: { ...payload, receivedDate: date.toISOString() },
    actor,
  });
}

async function createBatch(ctx, data, farmer, registeredAt) {
  const result = await supplyChainService.createProduct(
    data,
    farmer,
    { occurredAt: registeredAt }
  );
  if (!result.chain) {
    throw new Error(
      `Blockchain registration failed for ${result.product.produceId}: ${
        result.warning || 'unknown error'
      }`
    );
  }
  return result.product;
}

async function seed() {
  console.log('\nAgriChain demo seeder');
  console.log('=====================\n');

  await connectDB();

  const chain = await blockchainService.getNetworkStatus({ fresh: true });
  if (!chain.connected) {
    console.error('\nBlockchain is not ready:', chain.error);
    console.error('\nStart the local chain and deploy the contract first:');
    console.error('  Terminal 1: npm run chain');
    console.error('  Terminal 2: npm run deploy');
    console.error('  Terminal 2: npm run seed:reset\n');
    await disconnectDB();
    process.exit(1);
  }
  if (chain.relayerAuthorised === false) {
    console.error('\nThe backend relayer is not authorised in the smart contract.');
    console.error('Re-run `npm run deploy` in blockchain/.\n');
    await disconnectDB();
    process.exit(1);
  }
  console.log(`Contract ${chain.contractAddress} on chain ${chain.chainId} (block ${chain.blockNumber})`);
  console.log(`Relayer  ${chain.relayerAddress} (authorised: ${chain.relayerAuthorised})\n`);

  if (RESET) {
    console.log('Resetting demo collections (blockchain history is append-only and is kept)...');
    await Promise.all([
      Notification.deleteMany({}),
      SupplyChainEvent.deleteMany({}),
      Transport.deleteMany({}),
      Warehouse.deleteMany({}),
      Product.deleteMany({}),
      User.deleteMany({}),
    ]);
  }

  console.log('\n1. Users');
  const ctx = {};
  for (const definition of USERS) {
    Object.assign(ctx, await upsertUser(definition));
  }

  const existingDemo = await Product.findOne({
    farmer: ctx.farmer._id,
    name: 'Basmati Rice Paddy',
  });
  if (existingDemo && !RESET) {
    console.log('\nDemo products already exist. Use `npm run seed:reset` to rebuild them.');
    console.log(`Demo batch: ${existingDemo.produceId} -> ${config.publicBaseUrl}/track/${existingDemo.produceId}`);
    console.log(`\nLogin with any demo account using password: ${DEMO_PASSWORD}\n`);
    await disconnectDB();
    return;
  }

  console.log('\n2. Produce batches and supply-chain journeys');

  /* ------------------------------------------------------------------ */
  /* Batch 1 - complete journey with the classic 1000 -> 965 kg example  */
  /* ------------------------------------------------------------------ */
  const rice = await createBatch(
    ctx,
    {
      name: 'Basmati Rice Paddy',
      category: 'Grains',
      description:
        'Premium long-grain basmati paddy grown with drip irrigation. Stored in jute bags after sun drying.',
      quality: 'Grade A, moisture 12%, foreign matter under 1%',
      initialQuantity: 1000,
      pricePerKg: 42,
      harvestDate: daysAgo(34),
      farmLocation: 'Sinnar, Nashik, Maharashtra',
    },
    ctx.farmer,
    daysAgo(32)
  );
  console.log(`  + ${rice.produceId} Basmati Rice Paddy (1000 kg) registered`);

  await addCollection(
    ctx,
    rice,
    {
      receivedQuantity: 980,
      pricePerKg: 45,
      quality: 'Grade A, cleaned and graded',
      location: 'Nashik Agri Collection Center, APMC Market Yard',
      remarks: '20 kg deducted for husk, stones and moisture loss during cleaning.',
    },
    ctx.collection,
    daysAgo(30)
  );
  console.log('    -> collection center 980 kg');

  await addDispatch(
    ctx,
    rice,
    {
      vehicleNumber: 'MH15 AB 4821',
      driverName: 'Sandeep Gaikwad',
      driverPhone: '+91 98900 12345',
      source: 'Nashik Agri Collection Center',
      destination: 'GreenStore Cold Warehouse, Chakan',
      quantityLoaded: 980,
      pricePerKg: 45,
      currentLocation: 'Nashik bypass highway',
      expectedDeliveryDate: daysAgo(28).toISOString(),
      remarks: 'Covered truck, bags stacked on pallets.',
    },
    ctx.transporter,
    daysAgo(29)
  );
  await addDelivery(
    ctx,
    rice,
    {
      deliveredQuantity: 975,
      pricePerKg: 48,
      location: 'GreenStore Cold Warehouse gate, Chakan',
      remarks: '5 kg spillage during unloading, documented with warehouse supervisor.',
    },
    ctx.transporter,
    daysAgo(28, 14)
  );
  console.log('    -> transporter delivered 975 kg');

  await addWarehouse(
    ctx,
    rice,
    {
      receivedQuantity: 970,
      pricePerKg: 48,
      warehouseName: 'GreenStore Cold Warehouse',
      location: 'Chakan, Pune, Maharashtra',
      temperature: 18,
      humidity: 58,
      storageConditions: 'Dry, ventilated cold room, palletised stacks',
      qualityStatus: 'Good',
      remarks: '5 kg shortfall recorded at weighbridge before storage.',
    },
    ctx.warehouse,
    daysAgo(28, 16)
  );
  console.log('    -> warehouse stored 970 kg');

  await addDistribution(
    ctx,
    rice,
    {
      receivedQuantity: 970,
      distributionQuantity: 970,
      pricePerKg: 48,
      distributorName: 'FreshRoute Distributors',
      destination: 'FreshRoute Distribution Hub, Mumbai',
      vehicleNumber: 'MH01 CD 7712',
      remarks: 'Ownership transferred to FreshRoute Distributors.',
    },
    ctx.distributor,
    daysAgo(26)
  );
  console.log('    -> distributor received 970 kg and took ownership');

  await addRetail(
    ctx,
    rice,
    {
      receivedQuantity: 965,
      pricePerKg: 62,
      shopName: 'Green Basket Retail',
      location: 'Kothrud, Pune, Maharashtra',
      availableForConsumers: true,
      remarks: '5 kg sample/quality testing deduction. Batch available on shelves.',
    },
    ctx.retailer,
    daysAgo(24)
  );
  console.log('    -> retailer received 965 kg (journey complete)');

  /* ------------------------------------------------------------------ */
  /* Batch 2 - registered, waiting for collection                       */
  /* ------------------------------------------------------------------ */
  const wheat = await createBatch(
    ctx,
    {
      name: 'Sharbati Wheat',
      category: 'Grains',
      description: 'Hand-sorted Sharbati wheat from the recent rabi harvest.',
      quality: 'Grade A, golden grain, moisture 11%',
      initialQuantity: 1200,
      pricePerKg: 28,
      harvestDate: daysAgo(4),
      farmLocation: 'Karad, Satara, Maharashtra',
    },
    ctx.farmer2,
    daysAgo(2)
  );
  console.log(`  + ${wheat.produceId} Sharbati Wheat (1200 kg) registered`);

  const pomegranate = await createBatch(
    ctx,
    {
      name: 'Bhagwa Pomegranates',
      category: 'Fruits',
      description: 'Fresh Bhagwa pomegranates packed in ventilated crates.',
      quality: 'Export grade, bright red arils',
      initialQuantity: 700,
      pricePerKg: 85,
      harvestDate: daysAgo(2),
      farmLocation: 'Solapur, Maharashtra',
    },
    ctx.farmer,
    daysAgo(1)
  );
  console.log(`  + ${pomegranate.produceId} Bhagwa Pomegranates (700 kg) registered`);

  /* ------------------------------------------------------------------ */
  /* Batch 3 - collected, waiting for a transporter                     */
  /* ------------------------------------------------------------------ */
  const tomatoes = await createBatch(
    ctx,
    {
      name: 'Desi Tomatoes',
      category: 'Vegetables',
      description: 'Farm-fresh desi tomatoes, hand picked at dawn.',
      quality: 'Grade A, firm and uniform',
      initialQuantity: 960,
      pricePerKg: 22,
      harvestDate: daysAgo(5),
      farmLocation: 'Sinnar, Nashik, Maharashtra',
    },
    ctx.farmer,
    daysAgo(5, 8)
  );
  await addCollection(
    ctx,
    tomatoes,
    {
      receivedQuantity: 940,
      pricePerKg: 45,
      quality: 'Grade A, 20 kg damaged fruit removed',
      location: 'Nashik Agri Collection Center',
      remarks: 'Crates re-packed after sorting.',
    },
    ctx.collection,
    daysAgo(4)
  );
  console.log(`  + ${tomatoes.produceId} Desi Tomatoes collected at 940 kg`);

  /* ------------------------------------------------------------------ */
  /* Batch 4 - stored in warehouse, available to distributors           */
  /* ------------------------------------------------------------------ */
  const onions = await createBatch(
    ctx,
    {
      name: 'Red Onions',
      category: 'Vegetables',
      description: 'Nashik red onions, cured and graded for storage.',
      quality: 'Grade A, well cured',
      initialQuantity: 1500,
      pricePerKg: 35,
      harvestDate: daysAgo(11),
      farmLocation: 'Lasalgaon, Nashik, Maharashtra',
    },
    ctx.farmer2,
    daysAgo(10)
  );
  await addCollection(ctx, onions, {
    receivedQuantity: 1480,
    pricePerKg: 38,
    quality: 'Grade A, cured',
    location: 'Nashik Agri Collection Center',
    remarks: '20 kg soil and skin loss.',
  }, ctx.collection, daysAgo(9));
  await addDispatch(ctx, onions, {
    vehicleNumber: 'MH15 EF 9034',
    source: 'Nashik Agri Collection Center',
    destination: 'GreenStore Cold Warehouse, Chakan',
    quantityLoaded: 1480,
    pricePerKg: 38,
    currentLocation: 'Sangamner highway',
  }, ctx.transporter, daysAgo(8));
  await addDelivery(ctx, onions, {
    deliveredQuantity: 1475,
    pricePerKg: 48,
    location: 'GreenStore Cold Warehouse',
    remarks: '5 kg bags torn in transit.',
  }, ctx.transporter, daysAgo(7, 15));
  await addWarehouse(ctx, onions, {
    receivedQuantity: 1465,
    pricePerKg: 45,
    warehouseName: 'GreenStore Cold Warehouse',
    location: 'Chakan, Pune, Maharashtra',
    temperature: 22,
    humidity: 62,
    storageConditions: 'Ventilated dry storage, mesh bags',
    qualityStatus: 'Good',
    remarks: '10 kg spoilage removed during inspection.',
  }, ctx.warehouse, daysAgo(7, 17));
  console.log(`  + ${onions.produceId} Red Onions stored at 1465 kg`);

  /* ------------------------------------------------------------------ */
  /* Batch 5 - distributed, waiting for retailer                        */
  /* ------------------------------------------------------------------ */
  const grapes = await createBatch(
    ctx,
    {
      name: 'Thompson Seedless Grapes',
      category: 'Fruits',
      description: 'Export quality Thompson seedless grapes in cold-chain crates.',
      quality: 'Export grade, sugar 18 Brix',
      initialQuantity: 800,
      pricePerKg: 60,
      harvestDate: daysAgo(13),
      farmLocation: 'Sangli, Maharashtra',
    },
    ctx.farmer,
    daysAgo(12)
  );
  await addCollection(ctx, grapes, {
    receivedQuantity: 790,
    pricePerKg: 65,
    quality: 'Export grade',
    location: 'Nashik Agri Collection Center',
    remarks: '10 kg rejected during grading.',
  }, ctx.collection, daysAgo(11));
  await addDispatch(ctx, grapes, {
    vehicleNumber: 'MH10 GH 2288',
    source: 'Nashik Agri Collection Center',
    destination: 'GreenStore Cold Warehouse, Chakan',
    quantityLoaded: 790,
    pricePerKg: 65,
    currentLocation: 'Sangamner',
  }, ctx.transporter, daysAgo(10));
  await addDelivery(ctx, grapes, {
    deliveredQuantity: 785,
    pricePerKg: 70,
    location: 'GreenStore Cold Warehouse',
  }, ctx.transporter, daysAgo(9, 11));
  await addWarehouse(ctx, grapes, {
    receivedQuantity: 782,
    pricePerKg: 45,
    warehouseName: 'GreenStore Cold Warehouse',
    location: 'Chakan, Pune, Maharashtra',
    temperature: 2,
    humidity: 90,
    storageConditions: 'Cold room at 2°C with sulphur pads',
    qualityStatus: 'Excellent',
    remarks: '3 kg quality rejection.',
  }, ctx.warehouse, daysAgo(9, 13));
  await addDistribution(ctx, grapes, {
    receivedQuantity: 782,
    distributionQuantity: 780,
    pricePerKg: 85,
    distributorName: 'FreshRoute Distributors',
    destination: 'FreshRoute Distribution Hub, Mumbai',
    vehicleNumber: 'MH01 CD 5501',
    remarks: '2 kg retained for quality inspection.',
  }, ctx.distributor, daysAgo(7));
  console.log(`  + ${grapes.produceId} Thompson Grapes distributed at 780 kg`);

  /* ------------------------------------------------------------------ */
  /* Batch 6 - complete retail journey                                  */
  /* ------------------------------------------------------------------ */
  const mangoes = await createBatch(
    ctx,
    {
      name: 'Alphonso Mangoes',
      category: 'Fruits',
      description: 'Ratnagiri Alphonso mangoes, naturally ripened in hay.',
      quality: 'Premium, GI tagged',
      initialQuantity: 500,
      pricePerKg: 120,
      harvestDate: daysAgo(16),
      farmLocation: 'Ratnagiri, Maharashtra',
    },
    ctx.farmer2,
    daysAgo(15)
  );
  await addCollection(ctx, mangoes, {
    receivedQuantity: 495,
    pricePerKg: 125,
    quality: 'Premium',
    location: 'Nashik Agri Collection Center',
    remarks: '5 kg handling loss.',
  }, ctx.collection, daysAgo(14));
  await addDispatch(ctx, mangoes, {
    vehicleNumber: 'MH07 IJ 6610',
    source: 'Nashik Agri Collection Center',
    destination: 'GreenStore Cold Warehouse, Chakan',
    quantityLoaded: 495,
    pricePerKg: 125,
    currentLocation: 'Nashik',
  }, ctx.transporter, daysAgo(13));
  await addDelivery(ctx, mangoes, {
    deliveredQuantity: 492,
    pricePerKg: 48,
    location: 'GreenStore Cold Warehouse',
  }, ctx.transporter, daysAgo(12, 10));
  await addWarehouse(ctx, mangoes, {
    receivedQuantity: 490,
    pricePerKg: 45,
    warehouseName: 'GreenStore Cold Warehouse',
    location: 'Chakan, Pune, Maharashtra',
    temperature: 12,
    humidity: 70,
    storageConditions: 'Ripening chamber',
    qualityStatus: 'Excellent',
  }, ctx.warehouse, daysAgo(12, 12));
  await addDistribution(ctx, mangoes, {
    receivedQuantity: 490,
    distributionQuantity: 488,
    pricePerKg: 55,
    distributorName: 'FreshRoute Distributors',
    destination: 'FreshRoute Distribution Hub, Mumbai',
    vehicleNumber: 'MH01 CD 5502',
  }, ctx.distributor, daysAgo(10));
  await addRetail(ctx, mangoes, {
    receivedQuantity: 485,
    pricePerKg: 45,
    shopName: 'Green Basket Retail',
    location: 'Kothrud, Pune, Maharashtra',
    availableForConsumers: true,
    remarks: '3 kg over-ripe fruit removed.',
  }, ctx.retailer, daysAgo(8));
  console.log(`  + ${mangoes.produceId} Alphonso Mangoes retailed at 485 kg`);

  /* ------------------------------------------------------------------ */
  /* Batch 7 - in transit, warehouse can receive it                     */
  /* ------------------------------------------------------------------ */
  const bananas = await createBatch(
    ctx,
    {
      name: 'Robusta Bananas',
      category: 'Fruits',
      description: 'Robusta banana bunches packed in ventilated cartons.',
      quality: 'Grade A',
      initialQuantity: 600,
      pricePerKg: 30,
      harvestDate: daysAgo(4),
      farmLocation: 'Jalgaon, Maharashtra',
    },
    ctx.farmer2,
    daysAgo(4, 8)
  );
  await addCollection(ctx, bananas, {
    receivedQuantity: 595,
    pricePerKg: 45,
    quality: 'Grade A',
    location: 'Nashik Agri Collection Center',
    remarks: '5 kg crown damage removed.',
  }, ctx.collection, daysAgo(3));
  await addDispatch(ctx, bananas, {
    vehicleNumber: 'MH19 KL 3344',
    source: 'Nashik Agri Collection Center',
    destination: 'GreenStore Cold Warehouse, Chakan',
    quantityLoaded: 595,
    pricePerKg: 48,
    currentLocation: 'Nashik Phata',
    remarks: 'Shipment currently on the road.',
  }, ctx.transporter, daysAgo(2));
  console.log(`  + ${bananas.produceId} Robusta Bananas in transit at 595 kg`);

  /* ------------------------------------------------------------------ */
  /* Summary                                                            */
  /* ------------------------------------------------------------------ */
  const productCount = await Product.countDocuments({});
  const eventCount = await SupplyChainEvent.countDocuments({});
  const confirmed = await SupplyChainEvent.countDocuments({ txStatus: 'CONFIRMED' });

  console.log('\n============================================================');
  console.log('  DEMO DATA READY');
  console.log('============================================================');
  console.log(`  Users            : ${USERS.length}`);
  console.log(`  Produce batches  : ${productCount}`);
  console.log(`  Events           : ${eventCount} (${confirmed} confirmed on chain)`);
  console.log(`  Contract         : ${chain.contractAddress}`);
  console.log('------------------------------------------------------------');
  console.log('  Demo login password for every account: ' + DEMO_PASSWORD);
  console.log('  Admin       : admin@agrichain.local');
  console.log('  Farmer      : farmer@agrichain.local');
  console.log('  Collection  : collection@agrichain.local');
  console.log('  Transporter : transporter@agrichain.local');
  console.log('  Warehouse   : warehouse@agrichain.local');
  console.log('  Distributor : distributor@agrichain.local');
  console.log('  Retailer    : retailer@agrichain.local');
  console.log('------------------------------------------------------------');
  console.log('  Full journey demo QR target:');
  console.log(`  ${config.publicBaseUrl}/track/${rice.produceId}`);
  console.log('  Scan it from the farmer dashboard QR panel.');
  console.log('============================================================\n');

  await disconnectDB();
}

seed().catch(async (error) => {
  console.error('\nSeed failed:', error.message);
  if (error.details) console.error(error.details);
  try {
    await disconnectDB();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
