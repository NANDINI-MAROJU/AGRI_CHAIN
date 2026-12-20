/* ==========================================================================
   Retailer dashboard
   ========================================================================== */
(function () {
  'use strict';

  function productId(product) {
    return product && (product._id || product.id);
  }

  function statCards(stats) {
    return [
      {
        label: 'Incoming deliveries',
        value: UI.num(stats.incomingCount, 0),
        icon: 'bi-inboxes',
        color: stats.incomingCount ? 'amber' : 'green',
        foot: 'distributed batches awaiting receipt',
      },
      {
        label: 'Batches on shelf',
        value: UI.num(stats.retailStock, 0),
        icon: 'bi-shop',
        color: 'blue',
        foot: 'retail-ready batches',
      },
      {
        label: 'Quantity received',
        value: UI.kg(stats.totalReceivedQuantity),
        icon: 'bi-box-arrow-in-down',
        color: 'teal',
        foot: 'confirmed retail intake',
      },
      {
        label: 'Quantity on shelf',
        value: UI.kg(stats.totalRetailQuantity),
        icon: 'bi-box',
        color: 'purple',
        foot: UI.num(stats.completedBatches, 0) + ' completed journeys',
      },
    ];
  }

  function incomingTable(rows, id, limit) {
    var items = limit ? rows.slice(0, limit) : rows;
    return Dashboard.table({
      id: id,
      title: 'Incoming deliveries',
      subtitle: 'Distributed batches ready to be received at the shop',
      rows: items,
      searchPlaceholder: 'Search batch, distributor or destination…',
      emptyTitle: 'No incoming deliveries',
      emptyMessage: 'Batches appear here after a distributor records their dispatch.',
      columns: [
        { label: 'Batch', render: Dash.productCell },
        {
          label: 'Origin',
          render: function (row) {
            return '<div>' + UI.escape(row.farmerName || '—') + '</div>' +
              '<div class="cell-sub">' + UI.escape(row.farmLocation || '') + '</div>';
          },
        },
        { label: 'Quantity', render: Dash.quantityCell },
        { label: 'Current location', render: function (row) { return UI.escape(row.currentLocation || '—'); } },
        {
          label: 'Actions',
          className: 'text-end',
          render: function (row) {
            return '<div class="table-actions">' +
              '<button type="button" class="btn btn-brand btn-sm" data-action="receive" data-produce-id="' +
              UI.escape(row.produceId) + '"><i class="bi bi-shop"></i>Receive batch</button>' +
              Dashboard.detailsButton(productId(row)) + Dashboard.trackLink(row.produceId) + '</div>';
          },
        },
      ],
    });
  }

  function stockTable(rows, id, limit) {
    var items = limit ? rows.slice(0, limit) : rows;
    return Dashboard.table({
      id: id,
      title: 'Retail stock',
      subtitle: 'Batches available to consumers',
      rows: items,
      searchPlaceholder: 'Search batch or shop…',
      emptyTitle: 'No retail stock yet',
      emptyMessage: 'Receive an incoming batch to add it to the shelf.',
      columns: [
        { label: 'Batch', render: Dash.productCell },
        { label: 'Quantity', render: Dash.quantityCell },
        {
          label: 'Location',
          render: function (row) {
            return '<div>' + UI.escape(row.currentLocation || '—') + '</div>' +
              '<div class="cell-sub">' + UI.escape(UI.relativeTime(row.lastEventAt || row.updatedAt)) + '</div>';
          },
        },
        {
          label: 'Consumer availability',
          render: function (row) {
            return row.availableForConsumers
              ? '<span class="badge-soft green"><i class="bi bi-check2-circle"></i>Available</span>'
              : '<span class="badge-soft amber"><i class="bi bi-clock"></i>Not released</span>';
          },
        },
        {
          label: 'Blockchain',
          render: function (row) {
            return UI.blockchainBadge(row.blockchain && row.blockchain.status) +
              (row.blockchain && row.blockchain.txHash
                ? '<div class="cell-sub mono mt-1">' + UI.escape(UI.shortHash(row.blockchain.txHash)) + '</div>'
                : '');
          },
        },
        {
          label: 'Actions',
          className: 'text-end',
          render: function (row) {
            return '<div class="table-actions">' + Dashboard.detailsButton(productId(row)) +
              Dashboard.qrButton(row.produceId, row.name) + Dashboard.trackLink(row.produceId) + '</div>';
          },
        },
      ],
    });
  }

  function receiptTable(rows, id, limit) {
    var items = limit ? rows.slice(0, limit) : rows;
    return Dashboard.table({
      id: id,
      title: 'Receipt history',
      subtitle: 'Retail receipt transactions and final quantities',
      rows: items,
      searchPlaceholder: 'Search batch, shop or participant…',
      emptyTitle: 'No retail receipts',
      emptyMessage: 'Receipts will appear here once you receive a distributed batch.',
      columns: [
        {
          label: 'Batch',
          render: function (row) {
            return '<div class="cell-title">' + UI.escape(row.productName || row.produceId) + '</div>' +
              '<div class="cell-sub mono">' + UI.escape(row.produceId) + '</div>';
          },
        },
        {
          label: 'Final quantity',
          render: function (row) {
            return UI.kg(row.updatedQuantity) + '<div class="cell-sub">from ' + UI.kg(row.previousQuantity) + '</div>';
          },
        },
        {
          label: 'Shop',
          render: function (row) {
            var details = row.details || {};
            return '<div>' + UI.escape(details.shopName || row.responsibleOrganization || '—') + '</div>' +
              '<div class="cell-sub">' + UI.escape(details.location || row.location || '') + '</div>';
          },
        },
        { label: 'Received', render: function (row) { return UI.dateTime(row.occurredAt); } },
        {
          label: 'Transaction',
          render: function (row) {
            return UI.txBadge(row.txStatus) +
              (row.txHash ? '<div class="cell-sub mono mt-1"><button type="button" class="hash-link" data-copy="' +
                UI.escape(row.txHash) + '">' + UI.escape(UI.shortHash(row.txHash)) + '</button></div>' : '');
          },
        },
        {
          label: '',
          className: 'text-end',
          render: function (row) { return Dashboard.trackLink(row.produceId); },
        },
      ],
    });
  }

  function overview(ctx) {
    var d = ctx.data.dashboard;
    var stats = d.stats || {};
    var incoming = ctx.data.products.filter(function (product) { return product.currentStage === 'DISTRIBUTED'; });
    var stock = ctx.data.products.filter(function (product) { return product.currentStage === 'RETAILED'; });
    return (
      Dashboard.pageHead(
        'Retail overview',
        'Receive verified produce and make complete journeys visible to consumers.',
        Dashboard.refreshButton()
      ) +
      Dashboard.statGrid(statCards(stats)) +
      '<div class="row g-3 mb-3"><div class="col-xl-7">' + incomingTable(incoming, 'retailer-overview-incoming', 6) + '</div>' +
      '<div class="col-xl-5">' +
      Dashboard.card({
        title: 'Consumer trust',
        subtitle: 'Every batch on your shelf has a public verification page',
        body:
          '<div class="consumer-promo"><div class="icon-circle"><i class="bi bi-qr-code-scan"></i></div>' +
          '<h4>Scan. Verify. Trust.</h4>' +
          '<p>Consumers can scan the QR label on any batch and see the complete journey, every quantity change and the on-chain hash for each event.</p>' +
          '<div class="d-flex gap-2 flex-wrap"><a class="btn btn-brand btn-sm" href="/track" target="_blank" rel="noopener">' +
          '<i class="bi bi-upc-scan"></i>Open verification page</a>' +
          '<button type="button" class="btn btn-outline-brand btn-sm" data-action="scan">' +
          '<i class="bi bi-camera"></i>Scan a label</button></div></div>',
      }) +
      '</div></div>' +
      '<div class="row g-3">' +
      '<div class="col-xl-6">' + stockTable(stock, 'retailer-overview-stock', 6) + '</div>' +
      '<div class="col-xl-6">' + receiptTable(d.recentReceipts || [], 'retailer-overview-receipts', 6) + '</div>' +
      '</div>'
    );
  }

  function incoming(ctx) {
    var rows = ctx.data.products.filter(function (product) { return product.currentStage === 'DISTRIBUTED'; });
    return (
      Dashboard.pageHead(
        'Incoming deliveries',
        'Distributed batches waiting to be received at your shop.',
        Dashboard.refreshButton()
      ) +
      Dashboard.statGrid([
        { label: 'Incoming', value: rows.length, icon: 'bi-inboxes', color: 'amber' },
        {
          label: 'Incoming quantity',
          value: UI.kg(rows.reduce(function (sum, row) { return sum + Number(row.currentQuantity || 0); }, 0)),
          icon: 'bi-box', color: 'blue',
        },
        { label: 'Batches on shelf', value: UI.num(ctx.data.dashboard.stats.retailStock, 0), icon: 'bi-shop', color: 'teal' },
        { label: 'Completed journeys', value: UI.num(ctx.data.dashboard.stats.completedBatches, 0), icon: 'bi-check2-circle', color: 'green' },
      ]) +
      incomingTable(rows, 'retailer-incoming')
    );
  }

  function stock(ctx) {
    var rows = ctx.data.products.filter(function (product) { return product.currentStage === 'RETAILED'; });
    return (
      Dashboard.pageHead(
        'Retail stock',
        'Batches available to consumers, with their public verification links.',
        Dashboard.refreshButton()
      ) +
      stockTable(rows, 'retailer-stock')
    );
  }

  function receipts(ctx) {
    return (
      Dashboard.pageHead(
        'Receipt history',
        'Every retail receipt recorded by the network.',
        Dashboard.refreshButton()
      ) +
      receiptTable(ctx.data.dashboard.recentReceipts || [], 'retailer-receipts')
    );
  }

  var NAV = [
    { panel: 'overview', label: 'Overview', icon: 'bi-speedometer2', title: 'Retail overview', subtitle: 'Deliveries and shelf stock' },
    { panel: 'incoming', label: 'Incoming', icon: 'bi-inboxes', title: 'Incoming deliveries', subtitle: 'Ready to receive' },
    { panel: 'stock', label: 'Retail stock', icon: 'bi-shop', title: 'Retail stock', subtitle: 'Available to consumers' },
    { panel: 'receipts', label: 'Receipt history', icon: 'bi-clock-history', title: 'Receipt history', subtitle: 'Completed retail receipts' },
  ];

  function findProduct(ctx, produceId) {
    return (ctx.data.products || []).filter(function (product) {
      return String(product.produceId) === String(produceId);
    })[0];
  }

  Dashboard.boot({
    role: 'retailer',
    title: 'Retailer workspace',
    subtitle: 'Receive produce and make it available to consumers',
    nav: NAV,
    load: async function () {
      var results = await Promise.all([
        API.get('/dashboard/retailer'),
        API.get('/products', { limit: 100 }),
      ]);
      return { dashboard: results[0].data, products: results[1].data.items || [] };
    },
    render: function (panel, ctx) {
      if (panel === 'overview') return overview(ctx);
      if (panel === 'incoming') return incoming(ctx);
      if (panel === 'stock') return stock(ctx);
      if (panel === 'receipts') return receipts(ctx);
      return '';
    },
    actions: {
      receive: function (trigger, ctx, refresh) {
        var product = findProduct(ctx, trigger.getAttribute('data-produce-id'));
        if (!product) throw new Error('That batch is no longer awaiting receipt. Refresh the page.');
        return Stages.openRetail(product, refresh);
      },
      details: function (trigger) {
        return Dash.openDetails(trigger.getAttribute('data-id'));
      },
      qr: function (trigger) {
        UI.openQr(trigger.getAttribute('data-produce-id'), trigger.getAttribute('data-name'));
      },
      scan: function () {
        UI.openScanner(function (produceId) {
          window.open('/track/' + encodeURIComponent(produceId), '_blank', 'noopener');
        });
      },
    },
  });
})();
