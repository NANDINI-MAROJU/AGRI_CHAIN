/* ==========================================================================
   Distributor dashboard
   ========================================================================== */
(function () {
  'use strict';

  function productId(product) {
    return product && (product._id || product.id);
  }

  function statCards(stats) {
    return [
      {
        label: 'Available batches',
        value: UI.num(stats.availableBatches, 0),
        icon: 'bi-boxes',
        color: stats.availableBatches ? 'amber' : 'green',
        foot: 'stored batches ready to distribute',
      },
      {
        label: 'Distributed batches',
        value: UI.num(stats.distributedBatches, 0),
        icon: 'bi-diagram-3',
        color: 'purple',
        foot: 'distribution transactions recorded',
      },
      {
        label: 'Quantity distributed',
        value: UI.kg(stats.totalDistributedQuantity),
        icon: 'bi-box-arrow-up',
        color: 'blue',
        foot: 'sent into the retail network',
      },
      {
        label: 'Retained quantity',
        value: UI.kg(stats.totalRetainedQuantity),
        icon: 'bi-sliders2',
        color: Number(stats.totalRetainedQuantity) > 0 ? 'red' : 'green',
        foot: 'recorded as retained during distribution',
      },
    ];
  }

  function availableTable(rows, id, limit) {
    var items = limit ? rows.slice(0, limit) : rows;
    return Dashboard.table({
      id: id,
      title: 'Batches available to distribute',
      subtitle: 'Stored batches that can enter the retail network',
      rows: items,
      searchPlaceholder: 'Search batch, farmer or location…',
      emptyTitle: 'No stored batches available',
      emptyMessage: 'Batches appear here after a warehouse records storage.',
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
        { label: 'Storage location', render: function (row) { return UI.escape(row.currentLocation || '—'); } },
        {
          label: 'Actions',
          className: 'text-end',
          render: function (row) {
            return '<div class="table-actions">' +
              '<button type="button" class="btn btn-brand btn-sm" data-action="distribute" data-produce-id="' +
              UI.escape(row.produceId) + '"><i class="bi bi-diagram-3"></i>Distribute</button>' +
              Dashboard.detailsButton(productId(row)) + Dashboard.trackLink(row.produceId) + '</div>';
          },
        },
      ],
    });
  }

  function distributedTable(rows, id, limit) {
    var items = limit ? rows.slice(0, limit) : rows;
    return Dashboard.table({
      id: id,
      title: 'Distributed batches',
      subtitle: 'Batches currently moving through the retail network',
      rows: items,
      searchPlaceholder: 'Search batch or destination…',
      emptyTitle: 'No distributed batches',
      emptyMessage: 'Record a distribution to move a stored batch into the retail network.',
      columns: [
        { label: 'Batch', render: Dash.productCell },
        { label: 'Quantity', render: Dash.quantityCell },
        {
          label: 'Destination',
          render: function (row) {
            return '<div>' + UI.escape(row.currentLocation || '—') + '</div>' +
              '<div class="cell-sub">' + UI.escape(UI.relativeTime(row.lastEventAt || row.updatedAt)) + '</div>';
          },
        },
        { label: 'Stage', render: function (row) { return UI.stageBadge(row.currentStage); } },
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

  function historyTable(rows, id, limit) {
    var items = limit ? rows.slice(0, limit) : rows;
    return Dashboard.table({
      id: id,
      title: 'Distribution history',
      subtitle: 'Recent distribution transactions',
      rows: items,
      searchPlaceholder: 'Search batch, distributor or destination…',
      emptyTitle: 'No distributions recorded',
      emptyMessage: 'Distribution events will appear here with their blockchain transaction.',
      columns: [
        {
          label: 'Batch',
          render: function (row) {
            return '<div class="cell-title">' + UI.escape(row.productName || row.produceId) + '</div>' +
              '<div class="cell-sub mono">' + UI.escape(row.produceId) + '</div>';
          },
        },
        {
          label: 'Quantity',
          render: function (row) {
            var details = row.details || {};
            return UI.kg(row.updatedQuantity) +
              (details.retainedQuantity
                ? '<div class="cell-sub">retained ' + UI.kg(details.retainedQuantity) + '</div>'
                : '<div class="cell-sub">from ' + UI.kg(row.previousQuantity) + '</div>');
          },
        },
        {
          label: 'Destination',
          render: function (row) {
            return '<div>' + UI.escape(row.location || '—') + '</div>' +
              '<div class="cell-sub">' + UI.escape(row.responsibleOrganization || row.responsibleName || '') + '</div>';
          },
        },
        { label: 'Recorded', render: function (row) { return UI.dateTime(row.occurredAt); } },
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
    var available = ctx.data.products.filter(function (product) { return product.currentStage === 'STORED'; });
    var distributed = ctx.data.products.filter(function (product) { return product.currentStage === 'DISTRIBUTED'; });
    return (
      Dashboard.pageHead(
        'Distribution overview',
        'Move stored produce into the retail network with a complete on-chain record.',
        Dashboard.refreshButton()
      ) +
      Dashboard.statGrid(statCards(stats)) +
      '<div class="row g-3 mb-3"><div class="col-xl-8">' + availableTable(available, 'distributor-overview-available', 6) + '</div>' +
      '<div class="col-xl-4">' +
      Dashboard.card({
        title: 'Distribution integrity',
        subtitle: 'Quantity received versus dispatched',
        body: Dashboard.metricList([
          { label: 'Distributed quantity', value: UI.kg(stats.totalDistributedQuantity) },
          {
            label: 'Retained quantity',
            html: '<span class="' + (Number(stats.totalRetainedQuantity) > 0 ? 'text-danger' : 'text-success') + '">' +
              UI.num(stats.totalRetainedQuantity) + ' kg</span>',
          },
          { label: 'Distribution events', value: UI.num(stats.distributedBatches, 0) },
          { label: 'Batches in network', value: UI.num(stats.batchesInNetwork, 0) },
        ]),
        footer: 'Retained quantity is the difference between what the distributor receives and what is dispatched to retailers.',
      }) +
      '</div></div>' +
      '<div class="row g-3">' +
      '<div class="col-xl-6">' + distributedTable(distributed, 'distributor-overview-distributed', 6) + '</div>' +
      '<div class="col-xl-6">' + historyTable(d.recentDistributions || [], 'distributor-overview-history', 6) + '</div>' +
      '</div>'
    );
  }

  function available(ctx) {
    var rows = ctx.data.products.filter(function (product) { return product.currentStage === 'STORED'; });
    return (
      Dashboard.pageHead(
        'Available batches',
        'Stored batches ready to be distributed to retailers.',
        Dashboard.refreshButton()
      ) +
      Dashboard.statGrid([
        { label: 'Available', value: rows.length, icon: 'bi-boxes', color: 'amber' },
        {
          label: 'Quantity available',
          value: UI.kg(rows.reduce(function (sum, row) { return sum + Number(row.currentQuantity || 0); }, 0)),
          icon: 'bi-box',
          color: 'blue',
        },
        { label: 'Distributed batches', value: UI.num(ctx.data.dashboard.stats.distributedBatches, 0), icon: 'bi-diagram-3', color: 'purple' },
        { label: 'Retained quantity', value: UI.kg(ctx.data.dashboard.stats.totalRetainedQuantity), icon: 'bi-sliders2', color: 'teal' },
      ]) +
      availableTable(rows, 'distributor-available')
    );
  }

  function distributed(ctx) {
    var rows = ctx.data.products.filter(function (product) { return product.currentStage === 'DISTRIBUTED'; });
    return (
      Dashboard.pageHead(
        'Distributed batches',
        'Batches that have left the warehouse for the retail network.',
        Dashboard.refreshButton()
      ) +
      distributedTable(rows, 'distributor-distributed')
    );
  }

  function history(ctx) {
    return (
      Dashboard.pageHead(
        'Distribution history',
        'Every distribution event recorded by the network.',
        Dashboard.refreshButton()
      ) +
      historyTable(ctx.data.dashboard.recentDistributions || [], 'distributor-history')
    );
  }

  var NAV = [
    { panel: 'overview', label: 'Overview', icon: 'bi-speedometer2', title: 'Distribution overview', subtitle: 'Stock and network at a glance' },
    { panel: 'available', label: 'Available batches', icon: 'bi-boxes', title: 'Available batches', subtitle: 'Ready to distribute' },
    { panel: 'distributed', label: 'Distributed', icon: 'bi-diagram-3', title: 'Distributed batches', subtitle: 'In the retail network' },
    { panel: 'history', label: 'Distribution history', icon: 'bi-clock-history', title: 'Distribution history', subtitle: 'Recent transactions' },
  ];

  function findProduct(ctx, produceId) {
    return (ctx.data.products || []).filter(function (product) {
      return String(product.produceId) === String(produceId);
    })[0];
  }

  Dashboard.boot({
    role: 'distributor',
    title: 'Distributor workspace',
    subtitle: 'Move stored produce into the retail network',
    nav: NAV,
    load: async function () {
      var results = await Promise.all([
        API.get('/dashboard/distributor'),
        API.get('/products', { limit: 100 }),
      ]);
      return { dashboard: results[0].data, products: results[1].data.items || [] };
    },
    render: function (panel, ctx) {
      if (panel === 'overview') return overview(ctx);
      if (panel === 'available') return available(ctx);
      if (panel === 'distributed') return distributed(ctx);
      if (panel === 'history') return history(ctx);
      return '';
    },
    actions: {
      distribute: function (trigger, ctx, refresh) {
        var product = findProduct(ctx, trigger.getAttribute('data-produce-id'));
        if (!product) throw new Error('That batch is no longer available. Refresh the page.');
        return Stages.openDistribution(product, refresh);
      },
      details: function (trigger) {
        return Dash.openDetails(trigger.getAttribute('data-id'));
      },
      qr: function (trigger) {
        UI.openQr(trigger.getAttribute('data-produce-id'), trigger.getAttribute('data-name'));
      },
    },
  });
})();
