/* ==========================================================================
   Warehouse dashboard
   ========================================================================== */
(function () {
  'use strict';

  function productId(product) {
    return product && (product._id || product.id);
  }

  function storageBadge(status) {
    var cls = status === 'IN_STORAGE' ? 'blue' : 'green';
    return '<span class="badge-soft ' + cls + '"><i class="bi ' +
      (status === 'IN_STORAGE' ? 'bi-building' : 'bi-box-arrow-up') + '"></i>' + UI.escape(status || '—') + '</span>';
  }

  function conditions(row) {
    var temp = row.temperature !== null && row.temperature !== undefined ? UI.num(row.temperature, 1) + ' °C' : '—';
    var humidity = row.humidity !== null && row.humidity !== undefined ? UI.num(row.humidity, 0) + '%' : '—';
    return '<div>' + temp + ' · ' + humidity + '</div><div class="cell-sub">' + UI.escape(row.qualityStatus || 'No condition recorded') + '</div>';
  }

  function statCards(stats) {
    var temp = stats.averageTemperature !== null && stats.averageTemperature !== undefined
      ? UI.num(stats.averageTemperature, 1)
      : null;
    var humidity = stats.averageHumidity !== null && stats.averageHumidity !== undefined
      ? UI.num(stats.averageHumidity, 0)
      : null;
    return [
      {
        label: 'Incoming batches',
        value: UI.num(stats.incomingCount, 0),
        icon: 'bi-inboxes',
        color: stats.incomingCount ? 'amber' : 'green',
        foot: 'in transit and ready to store',
      },
      {
        label: 'Stored batches',
        value: UI.num(stats.storedBatches, 0),
        icon: 'bi-building',
        color: 'blue',
        foot: UI.num(stats.activeStorageRecords, 0) + ' active storage records',
      },
      {
        label: 'Quantity in storage',
        value: UI.kg(stats.totalStoredQuantity),
        icon: 'bi-box',
        color: 'teal',
        foot: 'current stored weight',
      },
      {
        label: 'Average climate',
        value: temp === null ? '—' : temp + ' °C',
        icon: 'bi-thermometer-half',
        color: 'purple',
        foot: humidity === null ? 'humidity not recorded' : humidity + '% average humidity',
      },
    ];
  }

  function incomingTable(rows, id, limit) {
    var items = limit ? rows.slice(0, limit) : rows;
    return Dashboard.table({
      id: id,
      title: 'Incoming batches',
      subtitle: 'Dispatched batches ready to be received into storage',
      rows: items,
      searchPlaceholder: 'Search batch, farmer or location…',
      emptyTitle: 'No incoming batches',
      emptyMessage: 'Batches appear here when a transporter dispatches them.',
      columns: [
        { label: 'Batch', render: Dash.productCell },
        {
          label: 'Grower',
          render: function (row) {
            return '<div>' + UI.escape(row.farmerName || '—') + '</div>' +
              '<div class="cell-sub">' + UI.escape(row.farmLocation || '') + '</div>';
          },
        },
        { label: 'Quantity', render: Dash.quantityCell },
        {
          label: 'Current location',
          render: function (row) { return UI.escape(row.currentLocation || '—'); },
        },
        {
          label: 'Actions',
          className: 'text-end',
          render: function (row) {
            return '<div class="table-actions">' +
              '<button type="button" class="btn btn-brand btn-sm" data-action="store" data-produce-id="' +
              UI.escape(row.produceId) + '"><i class="bi bi-box-arrow-in-down"></i>Store batch</button>' +
              Dashboard.detailsButton(productId(row)) + Dashboard.trackLink(row.produceId) + '</div>';
          },
        },
      ],
    });
  }

  function storedTable(rows, id, limit) {
    var items = limit ? rows.slice(0, limit) : rows;
    return Dashboard.table({
      id: id,
      title: 'Batches in storage',
      subtitle: 'Currently held in the warehouse',
      rows: items,
      searchPlaceholder: 'Search batch or location…',
      emptyTitle: 'No batches in storage',
      emptyMessage: 'Store an incoming batch to create its warehouse record.',
      columns: [
        { label: 'Batch', render: Dash.productCell },
        { label: 'Quantity', render: Dash.quantityCell },
        {
          label: 'Storage location',
          render: function (row) { return UI.escape(row.currentLocation || '—'); },
        },
        {
          label: 'Quality',
          render: function (row) {
            return UI.escape(row.latestQuality || '—') +
              '<div class="cell-sub">' + UI.escape(UI.relativeTime(row.lastEventAt || row.updatedAt)) + '</div>';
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

  function recordsTable(rows, id, limit) {
    var items = limit ? rows.slice(0, limit) : rows;
    return Dashboard.table({
      id: id,
      title: 'Storage records',
      subtitle: 'Warehouse receipts and environmental conditions',
      rows: items,
      searchPlaceholder: 'Search batch, warehouse or location…',
      filters: [
        {
          key: 'status',
          label: 'Storage status',
          options: [
            { value: '', label: 'All storage statuses' },
            { value: 'IN_STORAGE', label: 'In storage' },
            { value: 'RELEASED', label: 'Released' },
          ],
        },
      ],
      rowAttrs: function (row) { return 'data-filter-status="' + UI.escape(row.status) + '"'; },
      emptyTitle: 'No storage records',
      emptyMessage: 'A record is created every time you receive a batch into storage.',
      columns: [
        {
          label: 'Batch',
          render: function (row) {
            var product = row.product || {};
            return '<div class="cell-title">' + UI.escape(product.name || row.produceId) + '</div>' +
              '<div class="cell-sub mono">' + UI.escape(row.produceId) + '</div>';
          },
        },
        {
          label: 'Warehouse',
          render: function (row) {
            return '<div>' + UI.escape(row.warehouseName || '—') + '</div>' +
              '<div class="cell-sub">' + UI.escape(row.location || '') + '</div>';
          },
        },
        { label: 'Conditions', render: conditions },
        {
          label: 'Quantity',
          render: function (row) {
            return UI.kg(row.quantityReceived) +
              '<div class="cell-sub">available ' + UI.kg(row.quantityAvailable) + '</div>';
          },
        },
        { label: 'Status', render: function (row) { return storageBadge(row.status); } },
        { label: 'Stored', render: function (row) { return UI.date(row.storageDate || row.createdAt); } },
        {
          label: 'Actions',
          className: 'text-end',
          render: function (row) {
            return '<div class="table-actions">' +
              Dashboard.detailsButton(row.product && productId(row.product)) +
              Dashboard.trackLink(row.produceId) + '</div>';
          },
        },
      ],
    });
  }

  function overview(ctx) {
    var d = ctx.data.dashboard;
    var stats = d.stats || {};
    var incoming = d.incoming || [];
    var stored = d.storedBatches || [];
    return (
      Dashboard.pageHead(
        'Warehouse overview',
        'Receive dispatched batches, record storage conditions and monitor stock.',
        Dashboard.refreshButton()
      ) +
      Dashboard.statGrid(statCards(stats)) +
      '<div class="row g-3 mb-3"><div class="col-xl-7">' + incomingTable(incoming, 'warehouse-overview-incoming', 6) + '</div>' +
      '<div class="col-xl-5">' +
      Dashboard.card({
        title: 'Storage environment',
        subtitle: 'Average conditions across active storage records',
        body:
          '<div class="climate-grid">' +
          '<div class="climate-tile"><i class="bi bi-thermometer-half"></i><strong>' +
          (stats.averageTemperature !== null && stats.averageTemperature !== undefined ? UI.num(stats.averageTemperature, 1) + ' °C' : '—') +
          '</strong><span>Temperature</span></div>' +
          '<div class="climate-tile"><i class="bi bi-droplet-half"></i><strong>' +
          (stats.averageHumidity !== null && stats.averageHumidity !== undefined ? UI.num(stats.averageHumidity, 0) + '%' : '—') +
          '</strong><span>Humidity</span></div>' +
          '<div class="climate-tile"><i class="bi bi-boxes"></i><strong>' + UI.num(stats.storedBatches, 0) +
          '</strong><span>Stored batches</span></div>' +
          '<div class="climate-tile"><i class="bi bi-clipboard-check"></i><strong>' + UI.num(stats.activeStorageRecords, 0) +
          '</strong><span>Active records</span></div></div>' +
          '<p class="text-muted-sm mt-3 mb-0">Temperature and humidity are recorded once per storage event and included in the public batch history.</p>',
      }) +
      '</div></div>' +
      '<div class="row g-3">' +
      '<div class="col-xl-6">' + storedTable(stored, 'warehouse-overview-stored', 6) + '</div>' +
      '<div class="col-xl-6">' + recordsTable(d.recentRecords || [], 'warehouse-overview-records', 6) + '</div>' +
      '</div>'
    );
  }

  function incoming(ctx) {
    var rows = ctx.data.products.filter(function (product) { return product.currentStage === 'IN_TRANSIT'; });
    return (
      Dashboard.pageHead(
        'Incoming batches',
        'Batches in transit that can be received into this warehouse.',
        Dashboard.refreshButton()
      ) +
      incomingTable(rows, 'warehouse-incoming')
    );
  }

  function stored(ctx) {
    var rows = ctx.data.products.filter(function (product) { return product.currentStage === 'STORED'; });
    return (
      Dashboard.pageHead(
        'Stored batches',
        'Current inventory and its verifiable history.',
        Dashboard.refreshButton()
      ) +
      Dashboard.statGrid([
        { label: 'Stored batches', value: rows.length, icon: 'bi-building', color: 'blue' },
        {
          label: 'Stored quantity',
          value: UI.kg(rows.reduce(function (sum, row) { return sum + Number(row.currentQuantity || 0); }, 0)),
          icon: 'bi-box',
          color: 'teal',
        },
        {
          label: 'Average quality',
          value: rows.length ? rows.filter(function (row) { return row.latestQuality === 'Good' || row.latestQuality === 'Excellent'; }).length + ' / ' + rows.length : '—',
          icon: 'bi-patch-check',
          color: 'green',
        },
        {
          label: 'Awaiting release',
          value: ctx.data.warehouses.filter(function (record) { return record.status === 'IN_STORAGE'; }).length,
          icon: 'bi-clock',
          color: 'amber',
        },
      ]) +
      storedTable(rows, 'warehouse-stored')
    );
  }

  function records(ctx) {
    return (
      Dashboard.pageHead(
        'Storage records',
        'Every warehouse receipt recorded by this facility.',
        Dashboard.refreshButton()
      ) +
      recordsTable(ctx.data.warehouses, 'warehouse-records')
    );
  }

  var NAV = [
    { panel: 'overview', label: 'Overview', icon: 'bi-speedometer2', title: 'Warehouse overview', subtitle: 'Inventory and storage climate' },
    { panel: 'incoming', label: 'Incoming', icon: 'bi-inboxes', title: 'Incoming batches', subtitle: 'Ready to receive' },
    { panel: 'stored', label: 'Stored batches', icon: 'bi-building', title: 'Stored batches', subtitle: 'Current warehouse inventory' },
    { panel: 'records', label: 'Storage records', icon: 'bi-clipboard-data', title: 'Storage records', subtitle: 'Receipts and conditions' },
  ];

  function findProduct(ctx, produceId) {
    return (ctx.data.products || []).filter(function (product) {
      return String(product.produceId) === String(produceId);
    })[0];
  }

  Dashboard.boot({
    role: 'warehouse',
    title: 'Warehouse workspace',
    subtitle: 'Store batches and monitor storage conditions',
    nav: NAV,
    load: async function () {
      var results = await Promise.all([
        API.get('/dashboard/warehouse'),
        API.get('/products', { limit: 100 }),
        API.get('/supply-chain/warehouses', { limit: 100 }),
      ]);
      return {
        dashboard: results[0].data,
        products: results[1].data.items || [],
        warehouses: results[2].data.items || [],
      };
    },
    render: function (panel, ctx) {
      if (panel === 'overview') return overview(ctx);
      if (panel === 'incoming') return incoming(ctx);
      if (panel === 'stored') return stored(ctx);
      if (panel === 'records') return records(ctx);
      return '';
    },
    actions: {
      store: function (trigger, ctx, refresh) {
        var product = findProduct(ctx, trigger.getAttribute('data-produce-id'));
        if (!product) throw new Error('That batch is no longer in transit. Refresh the page.');
        return Stages.openWarehouse(product, refresh);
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
