/* ==========================================================================
   Public consumer verification page
   ========================================================================== */
(function () {
  'use strict';

  var HOME = {
    admin: '/admin',
    farmer: '/farmer',
    collection: '/collection',
    transporter: '/transporter',
    warehouse: '/warehouse',
    distributor: '/distributor',
    retailer: '/retailer',
  };

  var pathMatch = window.location.pathname.match(/^\/track\/?([^/]+)?$/i);
  var currentId = pathMatch && pathMatch[1] ? decodeURIComponent(pathMatch[1]).toUpperCase() : '';
  var queryId = new URLSearchParams(window.location.search).get('id');
  if (!currentId && queryId) currentId = queryId.toUpperCase();

  var input = document.getElementById('track-input');
  var form = document.getElementById('track-search');
  var loading = document.getElementById('track-loading');
  var errorBox = document.getElementById('track-error');
  var errorMessage = document.getElementById('track-error-message');
  var empty = document.getElementById('track-empty');
  var content = document.getElementById('track-content');
  var currentProduct = null;
  var lastOrder = null;

  document.getElementById('track-year').textContent = new Date().getFullYear();
  if (currentId) input.value = currentId;

  // Public nav adapts when a demo user is already signed in.
  var savedUser = API.getUser();
  if (savedUser && savedUser.role && API.getToken()) {
    var dashboardLink = document.getElementById('nav-dashboard');
    dashboardLink.classList.remove('d-none');
    dashboardLink.href = HOME[savedUser.role] || '/login';
    document.getElementById('nav-login').classList.add('d-none');
  }

  function goTo(id) {
    var produceId = UI.extractProduceId(id);
    if (!produceId) {
      input.classList.add('is-invalid');
      UI.toast('Enter a valid Produce ID such as AGRI-2026-AB12CD.', 'warning');
      input.focus();
      return;
    }
    input.classList.remove('is-invalid');
    var target = '/track/' + encodeURIComponent(produceId);
    if (produceId === currentId) load(produceId);
    else window.location.href = target;
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    goTo(input.value);
  });

  input.addEventListener('input', function () {
    input.classList.remove('is-invalid');
  });

  function bindScanner(button) {
    if (!button) return;
    button.addEventListener('click', function () {
      UI.openScanner(goTo);
    });
  }
  bindScanner(document.getElementById('track-scan'));
  bindScanner(document.getElementById('empty-scan'));

  document.getElementById('track-retry').addEventListener('click', function () {
    if (currentId) load(currentId);
    else window.location.href = '/track';
  });

  document.getElementById('purchase-button').addEventListener('click', openPurchaseForm);

  function setView(view) {
    loading.style.display = view === 'loading' ? 'block' : 'none';
    errorBox.style.display = view === 'error' ? 'block' : 'none';
    empty.style.display = view === 'empty' ? 'block' : 'none';
    content.style.display = view === 'content' ? 'block' : 'none';
  }

  function setHero(product, verification) {
    document.getElementById('track-hero-title').textContent = product ? product.name : 'Verify a produce batch';
    var meta = document.getElementById('track-hero-meta');
    if (product) {
      meta.innerHTML =
        '<span><i class="bi bi-person me-1"></i><strong>' + UI.escape(product.farmerName || '') + '</strong></span>' +
        '<span><i class="bi bi-geo-alt me-1"></i>' + UI.escape(product.farmLocation || '') + '</span>' +
        '<span><i class="bi bi-calendar3 me-1"></i>Harvested ' + UI.escape(UI.date(product.harvestDate)) + '</span>' +
        '<span><i class="bi bi-clock me-1"></i>Updated ' + UI.escape(UI.relativeTime(product.updatedAt)) + '</span>';
      var chip = document.getElementById('hero-produce-chip');
      chip.hidden = false;
      chip.querySelector('span').textContent = product.produceId;
      var pill = document.getElementById('hero-verify-pill');
      var status = (verification && verification.status) || 'UNAVAILABLE';
      pill.className = 'badge-soft ' + (status === 'VERIFIED' ? 'green' : status === 'FAILED' ? 'red' : 'amber');
      pill.innerHTML = '<i class="bi bi-' + (status === 'VERIFIED' ? 'patch-check' : status === 'FAILED' ? 'shield-x' : 'cloud-slash') + '"></i>' + status;
      document.getElementById('track-eyebrow').textContent = 'Verified batch journey';
      document.title = product.name + ' · ' + product.produceId + ' — AgriChain';
    } else {
      meta.innerHTML = '<span>Scan the QR label or enter the Produce ID printed beneath it.</span>';
    }
  }

  function renderVerificationDetails(verification, events) {
    var container = document.getElementById('verification-details');
    if (!verification) {
      container.innerHTML = '<p class="text-muted-sm mb-0">No verification data available.</p>';
      return;
    }
    var counts = verification.counts || {};
    var checks = verification.checks || [];
    var productChecks = verification.productChecks || {};

    var summary =
      '<div class="d-flex flex-wrap gap-2 mb-3">' +
      '<span class="badge-soft">' + UI.num(counts.databaseEvents, 0) + ' database records</span>' +
      '<span class="badge-soft green">' + UI.num(counts.confirmedEvents, 0) + ' confirmed</span>' +
      '<span class="badge-soft blue">' + UI.num(counts.chainEvents, 0) + ' on-chain</span>' +
      '</div>';

    var table =
      checks.length
        ? '<div class="table-wrap"><table class="qty-table"><thead><tr><th>#</th><th>Stage</th><th>Record hash</th><th>Chain</th></tr></thead><tbody>' +
          checks
            .map(function (check) {
              var icon = check.verified ? 'bi-check-circle-fill' : 'bi-x-circle-fill';
              var color = check.verified ? 'var(--green-600)' : 'var(--red)';
              return (
                '<tr><td>' + UI.num(check.sequence, 0) + '</td>' +
                '<td>' + UI.escape(UI.stageLabel(check.stage)) + '<div class="cell-sub">' + UI.num(check.quantityKg) + ' kg</div></td>' +
                '<td class="mono" style="font-size:.68rem">' + UI.escape(UI.shortHash(check.recordHash, 6)) + '</td>' +
                '<td><i class="bi ' + icon + '" style="color:' + color + '" title="' +
                (check.verified ? 'Hash and chain match' : 'Mismatch: ' +
                  [!check.hashMatches && 'stored hash', !check.prevHashMatches && 'previous hash', !check.chainMatches && 'chain record'].filter(Boolean).join(', ')) +
                '"></i></td></tr>'
              );
            })
            .join('') +
          '</tbody></table></div>'
        : '<p class="text-muted-sm mb-0">No confirmed events to compare.</p>';

    var productCheckList =
      '<div class="d-flex flex-column gap-1 mt-3" style="font-size:.74rem">' +
      [
        ['Initial quantity matches the genesis event', productChecks.genesisQuantityMatches],
        ['Current quantity matches the latest event', productChecks.currentQuantityMatches],
        ['Current stage matches the latest event', productChecks.stageMatches],
        ['Registration transaction matches the database', productChecks.registrationTxMatches],
      ]
        .map(function (item) {
          return (
            '<div><i class="bi ' + (item[1] ? 'bi-check2-circle' : 'bi-dash-circle') + ' me-1" style="color:' +
            (item[1] ? 'var(--green-600)' : 'var(--muted)') + '"></i>' + UI.escape(item[0]) + '</div>'
          );
        })
        .join('') +
      '</div>';

    container.innerHTML = summary + table + productCheckList;
  }

  function orderReceiptHtml(order) {
    return (
      '<div class="d-flex align-items-start gap-3">' +
      '<div class="stat-icon green" style="flex:0 0 44px"><i class="bi bi-bag-check"></i></div>' +
      '<div><div class="text-muted-sm" style="font-size:.72rem">Order number</div>' +
      '<strong class="mono">' + UI.escape(order.orderNumber) + '</strong></div></div>' +
      '<div class="divider my-3"></div>' +
      '<div class="row-line"><span>Batch</span><span class="mono">' + UI.escape(order.produceId) + '</span></div>' +
      '<div class="row-line"><span>Quantity</span><span>' + UI.num(order.quantityKg) + ' kg</span></div>' +
      '<div class="row-line"><span>Price per kg</span><span>' + UI.money(order.pricePerKg) + '</span></div>' +
      '<div class="row-line"><span>Total</span><strong>' + UI.money(order.totalAmount) + '</strong></div>' +
      '<div class="row-line"><span>Payment (demo)</span><span>' + UI.escape(order.paymentMethod) + '</span></div>' +
      (order.txHash
        ? '<div class="row-line"><span>Blockchain tx</span><span class="mono">' + UI.escape(UI.shortHash(order.txHash, 10)) + '</span></div>'
        : '') +
      '<p class="text-muted-sm mt-3 mb-0" style="font-size:.72rem"><i class="bi bi-shield-lock me-1"></i>' +
      'No payment was charged. The sale is anchored on-chain and appears in the batch timeline.</p>'
    );
  }

  function renderPurchase(product) {
    var availability = document.getElementById('purchase-availability');
    var price = document.getElementById('purchase-price');
    var available = document.getElementById('purchase-available');
    var button = document.getElementById('purchase-button');
    var orderBox = document.getElementById('purchase-order');

    var canBuy =
      product.currentStage === 'RETAILED' &&
      product.availableForConsumers === true &&
      Number(product.currentQuantity) > 0;

    price.textContent = UI.money(product.pricePerKg);
    available.textContent = UI.kg(product.currentQuantity);
    availability.textContent = canBuy
      ? 'Available'
      : product.currentStage !== 'RETAILED'
        ? 'Not at retail yet'
        : 'Sold out';
    availability.className = 'badge-soft ' + (canBuy ? 'green' : 'amber');
    button.disabled = !canBuy;

    if (lastOrder && lastOrder.produceId === product.produceId) {
      orderBox.classList.remove('d-none');
      orderBox.innerHTML =
        '<strong>Order ' + UI.escape(lastOrder.orderNumber) + ' confirmed</strong>' +
        '<div class="mt-1">' + UI.num(lastOrder.quantityKg) + ' kg · ' + UI.money(lastOrder.totalAmount) + '</div>' +
        (lastOrder.txHash
          ? '<div class="mono mt-1" style="font-size:.68rem">' + UI.escape(UI.shortHash(lastOrder.txHash, 8)) + '</div>'
          : '');
    } else {
      orderBox.classList.add('d-none');
      orderBox.innerHTML = '';
    }
  }

  function openPurchaseForm() {
    var product = currentProduct;
    if (!product) return;

    UI.openForm({
      title: 'Purchase ' + product.name,
      subtitle: product.produceId + ' · ' + UI.money(product.pricePerKg) + ' per kg',
      size: 'modal-lg',
      intro:
        'Choose a quantity and enter your delivery details. This is a demo checkout: no payment is collected, but the sale is appended to the batch blockchain record.',
      submitText: 'Place order',
      submitIcon: 'bi-cart-check',
      fields: [
        { name: 'produceId', type: 'hidden', value: product.produceId },
        {
          name: 'quantityKg',
          label: 'Quantity to buy (kg)',
          type: 'number',
          required: true,
          value: 1,
          min: 0.001,
          max: product.currentQuantity,
          step: '0.001',
          help: 'Available: ' + UI.num(product.currentQuantity) + ' kg · ' + UI.money(product.pricePerKg) + ' per kg',
          col: 6,
        },
        {
          name: 'paymentMethod',
          label: 'Payment method (demo)',
          type: 'select',
          value: 'COD',
          options: [
            { value: 'COD', label: 'Cash on delivery' },
            { value: 'UPI', label: 'UPI' },
            { value: 'CARD', label: 'Card' },
          ],
          col: 6,
        },
        { name: 'buyerName', label: 'Your name', required: true, maxlength: 120, autocomplete: 'name', col: 6 },
        { name: 'buyerPhone', label: 'Phone (optional)', maxlength: 30, autocomplete: 'tel', col: 6 },
        { name: 'buyerEmail', label: 'Email (optional)', type: 'email', maxlength: 180, autocomplete: 'email', col: 6 },
        {
          name: 'deliveryAddress',
          label: 'Delivery address (optional)',
          type: 'textarea',
          rows: 2,
          maxlength: 300,
          autocomplete: 'street-address',
          col: 12,
        },
      ],
      onSubmit: async function (data) {
        var response = await API.post('/purchases', data);
        lastOrder = response.data.order;
        return response;
      },
      onSuccess: function (result) {
        var order = (result && result.data && result.data.order) || lastOrder;
        UI.toast('Order ' + order.orderNumber + ' confirmed', 'success');
        UI.openModal({
          title: 'Purchase confirmed',
          subtitle: product.name + ' · ' + product.produceId,
          body: orderReceiptHtml(order),
          footer: '<button type="button" class="btn btn-brand" data-bs-dismiss="modal">Done</button>',
        });
        load(product.produceId);
      },
    });
  }

  function render(data) {
    var product = data.product;
    var events = data.events || [];
    var verification = data.verification || {};
    currentProduct = product;
    setHero(product, verification);

    document.getElementById('product-avatar').innerHTML = '<i class="bi ' + UI.stageIcon(product.currentStage) + '"></i>';
    document.getElementById('product-name').textContent = product.name;
    document.getElementById('product-stage').innerHTML = UI.stageBadge(product.currentStage, product.stageLabel);
    document.getElementById('product-id').textContent = product.produceId;
    document.getElementById('product-subtitle').textContent =
      (product.category || '') +
      (product.quality ? ' · ' + product.quality : '') +
      (product.availableForConsumers ? ' · Available at retail' : '');
    document.getElementById('product-quantity').textContent = UI.kg(product.currentQuantity);
    var summary = data.quantitySummary || {};
    var difference = Number(summary.totalDifference || 0);
    document.getElementById('product-loss').innerHTML =
      'initial ' + UI.kg(product.initialQuantity) +
      (difference > 0 ? ' · <span style="color:var(--red)">−' + UI.num(difference) + ' kg across the journey</span>' : ' · no recorded loss');
    document.getElementById('product-description').textContent = product.description || 'No additional description was provided for this batch.';
    document.getElementById('product-category').textContent = product.category || '—';
    document.getElementById('product-harvest').textContent = UI.date(product.harvestDate);
    document.getElementById('product-farmer').textContent = product.farmerOrganization || product.farmerName || '—';
    document.getElementById('product-farm-location').textContent = product.farmLocation || '—';
    document.getElementById('product-price').textContent = UI.money(product.pricePerKg);
    document.getElementById('product-total-price').textContent = UI.money(product.totalPrice);
    renderPurchase(product);
    var quality = document.getElementById('product-quality');
    if (product.latestQuality || product.quality) {
      quality.style.display = 'inline-flex';
      quality.innerHTML = '<i class="bi bi-patch-check"></i>' + UI.escape(product.latestQuality || product.quality);
    } else {
      quality.style.display = 'none';
    }

    var progress = data.stageProgress || [];
    var completed = progress.filter(function (step) { return step.completed; }).length;
    document.getElementById('stage-count').textContent = completed + ' of ' + progress.length + ' stages';
    document.getElementById('stage-progress').innerHTML = UI.stepper(progress);

    document.getElementById('quantity-summary').textContent =
      UI.num(summary.initialQuantity) + ' → ' + UI.num(summary.currentQuantity) + ' ' + (summary.unit || 'kg') +
      (difference > 0 ? ' (−' + UI.num(difference) + ' kg)' : '');
    document.getElementById('quantity-trail').innerHTML = UI.quantityTrailTable(data.quantityTrail || [], summary.unit || 'kg');
    document.getElementById('timeline').innerHTML = UI.timeline(events);

    document.getElementById('verification-panel').innerHTML = UI.verificationBanner(verification);
    renderVerificationDetails(verification, events);

    var trackUrl = window.location.origin + '/track/' + product.produceId;
    document.getElementById('qr-image').src = UI.qrUrl(product.produceId, 420);
    document.getElementById('qr-url').textContent = trackUrl;
    document.getElementById('qr-download').href = UI.qrUrl(product.produceId, 800) + '&download=1';
    document.getElementById('copy-track-link').onclick = function () {
      UI.copyText(trackUrl, 'Tracking link');
    };

    var chain = verification.chain || {};
    document.getElementById('chain-status-badge').innerHTML = UI.txBadge(verification.status || 'UNAVAILABLE');
    document.getElementById('chain-box').innerHTML =
      '<div class="row-line"><span>Network</span><span>Chain ' + UI.escape(String(chain.chainId || '—')) + '</span></div>' +
      '<div class="row-line"><span>Contract</span><span>' + UI.escape(chain.contractAddress || '—') + '</span></div>' +
      '<div class="row-line"><span>Batch on chain</span><span>' + (chain.batchExists ? 'Yes' : 'No') + '</span></div>' +
      '<div class="row-line"><span>Chain events</span><span>' + UI.num(chain.eventCount, 0) + '</span></div>' +
      '<div class="row-line"><span>Hash chain</span><span>' + (chain.chainValid ? 'Intact' : 'Not validated') + '</span></div>' +
      '<div class="row-line"><span>Registered</span><span>' + UI.escape(chain.registeredAt ? UI.dateTime(chain.registeredAt) : '—') + '</span></div>' +
      '<div class="row-line"><span>Event root</span><span>' + UI.escape(chain.eventRootHash || '—') + '</span></div>' +
      (chain.eventRootHash
        ? '<div class="mt-2"><button type="button" class="btn btn-outline-light btn-sm w-100" data-copy="' +
          UI.escape(chain.eventRootHash) + '"><i class="bi bi-clipboard"></i>Copy root hash</button></div>'
        : '');

    var owner = product.currentOwner || {};
    var custodian = product.currentCustodian || {};
    document.getElementById('owner-name').textContent = owner.name || '—';
    document.getElementById('owner-role').textContent = owner.roleLabel || UI.roleLabel(owner.role) || '';
    document.getElementById('custodian-name').textContent = custodian.name || '—';
    document.getElementById('custodian-role').textContent = custodian.roleLabel || UI.roleLabel(custodian.role) || '';

    document.getElementById('refresh-verification').onclick = function () {
      load(product.produceId);
    };

    setView('content');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function load(produceId) {
    currentId = produceId;
    input.value = produceId;
    setView('loading');
    try {
      var response = await API.get('/products/track/' + encodeURIComponent(produceId));
      render(response.data);
    } catch (error) {
      errorMessage.textContent =
        error.message ||
        'No produce batch was found for ' + produceId + '. Check the ID printed on the label and try again.';
      setHero(null);
      setView('error');
      input.classList.add('is-invalid');
    }
  }

  if (currentId) {
    load(currentId);
  } else {
    setView('empty');
  }
})();
