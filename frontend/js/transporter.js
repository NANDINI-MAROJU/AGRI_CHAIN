/* ==========================================================================
   Transporter dashboard
   ========================================================================== */
(function () {
  'use strict';

  function productId(product) {
    return product && (product._id || product.id);
  }

  function transportProduct(transport) {
    return transport.product && typeof transport.product === 'object' ? transport.product : null;
  }

  function shipmentBadge(status) {
    var cls = status === 'DELIVERED' ? 'green' : 'amber';
    return '<span class="badge-soft ' + cls + '"><i class="bi ' +
      (status === 'DELIVERED' ? 'bi-check2-circle' : 'bi-truck') + '"></i>' + UI.escape(status || '—') + '</span>';
  }

  function statCards(stats) {
    return [
      {
        label: 'Pickups waiting',
        value: UI.num(stats.pendingPickups, 0),
        icon: 'bi-inboxes',
        color: stats.pendingPickups ? 'amber' : 'green',
        foot: 'collected batches ready to move',
      },
      {
        label: 'Active shipments',
        value: UI.num(stats.activeShipments, 0),
        icon: 'bi-truck',
        color: 'blue',
        foot: UI.num(stats.batchesInTransit, 0) + ' batches in transit overall',
      },
      {
        label: 'Completed trips',
        value: UI.num(stats.completedTrips, 0),
        icon: 'bi-check2-circle',
        color: 'teal',
        foot: 'delivery confirmations you recorded',
      },
      {
        label: 'Quantity delivered',
        value: UI.kg(stats.totalDelivered),
        icon: 'bi-box',
        color: 'purple',
        foot: 'cumulative delivered weight',
      },
    ];
  }

  function dispatchTable(rows, id, limit) {
    var items = limit ? rows.slice(0, limit) : rows;
    return Dashboard.table({
      id: id,
      title: 'Pickup queue',
      subtitle: 'Collected batches available for dispatch',
      rows: items,
      searchPlaceholder: 'Search batch, farmer or location…',
      emptyTitle: 'No pickups waiting',
      emptyMessage: 'Batches become available as soon as a collection center records intake.',
      columns: [
        { label: 'Batch', render: Dash.productCell },
        {
          label: 'Pickup location',
          render: function (row) {
            return '<div>' + UI.escape(row.currentLocation || '—') + '</div>' +
              '<div class="cell-sub">' + UI.escape(row.farmerName || '') + '</div>';
          },
        },
        { label: 'Quantity', render: Dash.quantityCell },
        { label: 'Collected', render: function (row) { return UI.relativeTime(row.lastEventAt || row.updatedAt); } },
        {
          label: 'Actions',
          className: 'text-end',
          render: function (row) {
            return '<div class="table-actions">' +
              '<button type="button" class="btn btn-brand btn-sm" data-action="dispatch" data-produce-id="' +
              UI.escape(row.produceId) + '"><i class="bi bi-truck"></i>Dispatch</button>' +
              Dashboard.detailsButton(productId(row)) + Dashboard.trackLink(row.produceId) + '</div>';
          },
        },
      ],
    });
  }

  function shipmentsTable(rows, id, title, subtitle, options) {
    options = options || {};
    return Dashboard.table({
      id: id,
      title: title,
      subtitle: subtitle,
      rows: rows,
      searchPlaceholder: 'Search batch, vehicle or destination…',
      filters: options.filter
        ? [
            {
              key: 'status',
              label: 'Shipment status',
              options: [
                { value: '', label: 'All shipment statuses' },
                { value: 'IN_TRANSIT', label: 'In transit' },
                { value: 'DELIVERED', label: 'Delivered' },
              ],
            },
          ]
        : null,
      rowAttrs: function (row) { return 'data-filter-status="' + UI.escape(row.status) + '"'; },
      emptyTitle: 'No shipments',
      emptyMessage: 'Dispatch a collected batch to create the first shipment record.',
      columns: [
        {
          label: 'Batch',
          render: function (row) {
            var product = transportProduct(row);
            return '<div class="cell-title">' + UI.escape((product && product.name) || row.produceId) + '</div>' +
              '<div class="cell-sub mono">' + UI.escape(row.produceId) + '</div>';
          },
        },
        {
          label: 'Route',
          render: function (row) {
            return '<div>' + UI.escape(row.source || '—') + ' → ' + UI.escape(row.destination || '—') + '</div>' +
              '<div class="cell-sub">current: ' + UI.escape(row.currentLocation || '—') + '</div>';
          },
        },
        {
          label: 'Vehicle / driver',
          render: function (row) {
            return '<div>' + UI.escape(row.vehicleNumber || '—') + '</div>' +
              '<div class="cell-sub">' + UI.escape(row.driverName || 'No driver recorded') + '</div>';
          },
        },
        {
          label: 'Quantity',
          render: function (row) {
            return UI.kg(row.quantityLoaded) +
              (row.quantityDelivered !== null && row.quantityDelivered !== undefined
                ? '<div class="cell-sub">delivered ' + UI.kg(row.quantityDelivered) + '</div>'
                : '<div class="cell-sub">awaiting delivery</div>');
          },
        },
        { label: 'Status', render: function (row) { return shipmentBadge(row.status); } },
        {
          label: 'Dates',
          render: function (row) {
            return '<div>Dispatched ' + UI.date(row.dispatchAt || row.createdAt) + '</div>' +
              '<div class="cell-sub">' + (row.deliveredAt ? 'Delivered ' + UI.date(row.deliveredAt) : 'Not delivered') + '</div>';
          },
        },
        {
          label: 'Actions',
          className: 'text-end',
          render: function (row) {
            var deliver =
              row.status === 'IN_TRANSIT'
                ? '<button type="button" class="btn btn-brand btn-sm" data-action="deliver" data-transport-id="' +
                  UI.escape(row._id) + '"><i class="bi bi-check2-circle"></i>Deliver</button>'
                : '';
            return '<div class="table-actions">' + deliver +
              Dashboard.detailsButton(productId(transportProduct(row))) +
              Dashboard.trackLink(row.produceId) + '</div>';
          },
        },
      ],
    });
  }

  function overview(ctx) {
    var d = ctx.data.dashboard;
    var stats = d.stats || {};
    var active = d.activeShipments || [];
    return (
      Dashboard.pageHead(
        'Transport overview',
        'Pick up collected batches, confirm deliveries and keep the chain intact.',
        Dashboard.refreshButton()
      ) +
      Dashboard.statGrid(statCards(stats)) +
      '<div class="row g-3 mb-3"><div class="col-xl-7">' + dispatchTable(ctx.data.pickups, 'transporter-overview-pickups', 6) + '</div>' +
      '<div class="col-xl-5">' +
      Dashboard.card({
        title: 'Active shipments',
        subtitle: active.length ? active.length + ' deliveries in progress' : 'No deliveries in progress',
        body: active.length
          ? '<div class="shipment-list">' + active.map(function (transport) {
              var product = transportProduct(transport) || {};
              return '<div class="shipment-row"><div class="shipment-icon"><i class="bi bi-truck"></i></div>' +
                '<div class="flex-grow-1"><strong>' + UI.escape(product.name || transport.produceId) + '</strong>' +
                '<span class="mono">' + UI.escape(transport.produceId) + '</span>' +
                '<small>' + UI.escape(transport.source || '—') + ' → ' + UI.escape(transport.destination || '—') +
                ' · ' + UI.kg(transport.quantityLoaded) + '</small></div>' +
                '<button type="button" class="btn btn-brand btn-sm" data-action="deliver" data-transport-id="' +
                UI.escape(transport._id) + '">Deliver</button></div>';
            }).join('') + '</div>'
          : UI.emptyState('bi-truck', 'Nothing on the road', 'Dispatched shipments will appear here until you confirm delivery.'),
      }) +
      '</div></div>' +
      Dashboard.table({
        id: 'transporter-recent',
        title: 'Recent shipments',
        subtitle: 'Latest dispatches assigned to you',
        rows: d.recentShipments || [],
        search: false,
        emptyTitle: 'No shipment history',
        emptyMessage: 'Your first dispatch will appear here.',
        columns: [
          {
            label: 'Batch',
            render: function (row) {
              var product = transportProduct(row);
              return '<div class="cell-title">' + UI.escape((product && product.name) || row.produceId) + '</div>' +
                '<div class="cell-sub mono">' + UI.escape(row.produceId) + '</div>';
            },
          },
          {
            label: 'Route',
            render: function (row) { return UI.escape(row.source || '—') + ' → ' + UI.escape(row.destination || '—'); },
          },
          { label: 'Quantity', render: function (row) { return UI.kg(row.quantityLoaded); } },
          { label: 'Status', render: function (row) { return shipmentBadge(row.status); } },
          { label: 'Date', render: function (row) { return UI.date(row.dispatchAt || row.createdAt); } },
          {
            label: '',
            className: 'text-end',
            render: function (row) { return Dashboard.trackLink(row.produceId); },
          },
        ],
      })
    );
  }

  function pickups(ctx) {
    return (
      Dashboard.pageHead(
        'Pickup queue',
        'All collected batches currently available for dispatch.',
        Dashboard.refreshButton()
      ) +
      dispatchTable(ctx.data.pickups, 'transporter-pickups')
    );
  }

  function active(ctx) {
    var rows = ctx.data.transports.filter(function (transport) { return transport.status === 'IN_TRANSIT'; });
    return (
      Dashboard.pageHead(
        'Active shipments',
        'Confirm delivery when the batch reaches its destination.',
        Dashboard.refreshButton()
      ) +
      Dashboard.statGrid([
        { label: 'In transit', value: rows.length, icon: 'bi-truck', color: 'amber' },
        { label: 'Total loaded', value: UI.kg(rows.reduce(function (sum, row) { return sum + Number(row.quantityLoaded || 0); }, 0)), icon: 'bi-box', color: 'blue' },
        { label: 'Completed trips', value: UI.num(ctx.data.dashboard.stats.completedTrips, 0), icon: 'bi-check2-circle', color: 'teal' },
        { label: 'Delivered quantity', value: UI.kg(ctx.data.dashboard.stats.totalDelivered), icon: 'bi-box-seam', color: 'purple' },
      ]) +
      shipmentsTable(rows, 'transporter-active', 'Deliveries in progress', 'Only the assigned transporter can confirm delivery')
    );
  }

  function history(ctx) {
    return (
      Dashboard.pageHead(
        'Shipment history',
        'Every dispatch and delivery recorded by your account.',
        Dashboard.refreshButton()
      ) +
      shipmentsTable(
        ctx.data.transports,
        'transporter-history',
        'All shipments',
        ctx.data.transports.length + ' transport records',
        { filter: true }
      )
    );
  }

  var NAV = [
    { panel: 'overview', label: 'Overview', icon: 'bi-speedometer2', title: 'Transport overview', subtitle: 'Pickups and deliveries at a glance' },
    { panel: 'pickups', label: 'Pickup queue', icon: 'bi-inboxes', title: 'Pickup queue', subtitle: 'Batches ready for dispatch' },
    { panel: 'active', label: 'Active shipments', icon: 'bi-truck', title: 'Active shipments', subtitle: 'Deliveries in progress' },
    { panel: 'history', label: 'Shipment history', icon: 'bi-clock-history', title: 'Shipment history', subtitle: 'All transport records' },
  ];

  function findProduct(ctx, produceId) {
    return (ctx.data.pickups || []).filter(function (product) {
      return String(product.produceId) === String(produceId);
    })[0];
  }

  function findTransport(ctx, id) {
    return (ctx.data.transports || []).filter(function (transport) {
      return String(transport._id) === String(id);
    })[0];
  }

  Dashboard.boot({
    role: 'transporter',
    title: 'Transporter workspace',
    subtitle: 'Dispatch shipments and confirm deliveries',
    nav: NAV,
    load: async function () {
      var results = await Promise.all([
        API.get('/dashboard/transporter'),
        API.get('/products', { stage: 'COLLECTED', limit: 100 }),
        API.get('/supply-chain/transports', { limit: 100 }),
      ]);
      return {
        dashboard: results[0].data,
        pickups: results[1].data.items || [],
        transports: results[2].data.items || [],
      };
    },
    render: function (panel, ctx) {
      if (panel === 'overview') return overview(ctx);
      if (panel === 'pickups') return pickups(ctx);
      if (panel === 'active') return active(ctx);
      if (panel === 'history') return history(ctx);
      return '';
    },
    actions: {
      dispatch: function (trigger, ctx, refresh) {
        var product = findProduct(ctx, trigger.getAttribute('data-produce-id'));
        if (!product) throw new Error('That batch is no longer available for pickup. Refresh the queue.');
        return Stages.openDispatch(product, refresh);
      },
      deliver: function (trigger, ctx, refresh) {
        var transport = findTransport(ctx, trigger.getAttribute('data-transport-id'));
        if (!transport) throw new Error('That shipment could not be found. Refresh and try again.');
        return Stages.openDelivery(transport, refresh);
      },
      details: function (trigger) {
        return Dash.openDetails(trigger.getAttribute('data-id'));
      },
    },
  });
})();
