/* ==========================================================================
   Collection center dashboard
   ========================================================================== */
(function () {
  'use strict';

  function productId(product) {
    return product && (product._id || product.id);
  }

  function statCards(stats) {
    return [
      {
        label: 'Awaiting collection',
        value: UI.num(stats.incomingCount, 0),
        icon: 'bi-inboxes',
        color: stats.incomingCount ? 'amber' : 'green',
        foot: stats.incomingCount ? 'batches registered by farmers' : 'no batches waiting',
      },
      {
        label: 'Collections recorded',
        value: UI.num(stats.totalCollections, 0),
        icon: 'bi-box-seam',
        color: 'teal',
        foot: UI.num(stats.collectedToday, 0) + ' recorded today',
      },
      {
        label: 'Quantity received',
        value: UI.kg(stats.totalReceived),
        icon: 'bi-box',
        color: 'blue',
        foot: 'total confirmed intake',
      },
      {
        label: 'Average weight difference',
        value: UI.kg(stats.averageDifference),
        icon: 'bi-sliders2',
        color: Number(stats.averageDifference) > 0 ? 'red' : 'green',
        foot: UI.num(stats.totalWeightDifference) + ' kg across all collections',
      },
    ];
  }

  function incomingTable(rows, id) {
    return Dashboard.table({
      id: id || 'collection-incoming',
      title: 'Batches awaiting collection',
      subtitle: 'Registered by farmers and ready to be weighed',
      rows: rows,
      searchPlaceholder: 'Search batch, farmer or location…',
      emptyTitle: 'No batches waiting',
      emptyMessage: 'Newly registered harvests will appear here automatically.',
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
        { label: 'Harvested', render: function (row) { return UI.date(row.harvestDate || row.createdAt); } },
        {
          label: 'Blockchain',
          render: function (row) {
            return UI.blockchainBadge(row.blockchain && row.blockchain.status);
          },
        },
        {
          label: 'Actions',
          className: 'text-end',
          render: function (row) {
            return '<div class="table-actions">' +
              '<button type="button" class="btn btn-brand btn-sm" data-action="collect" data-produce-id="' +
              UI.escape(row.produceId) + '"><i class="bi bi-box-arrow-in-down"></i>Record collection</button>' +
              Dashboard.detailsButton(productId(row)) +
              Dashboard.trackLink(row.produceId) + '</div>';
          },
        },
      ],
    });
  }

  function overview(ctx) {
    var d = ctx.data.dashboard;
    var stats = d.stats || {};
    var incoming = ctx.data.products;

    var activity = Dashboard.card({
      title: 'Recent collections',
      subtitle: 'Latest intake records anchored on-chain',
      actions: '<a class="btn btn-ghost btn-sm" href="#history">View history <i class="bi bi-arrow-right"></i></a>',
      body: Dash.activityTable(d.recentCollections, { showLink: false }),
    });

    var losses = Dashboard.card({
      title: 'Quantity handling',
      subtitle: 'Weight differences recorded at intake',
      body: Dashboard.metricList([
        { label: 'Total quantity received', value: UI.kg(stats.totalReceived) },
        {
          label: 'Total weight difference',
          html: '<span class="' + (Number(stats.totalWeightDifference) > 0 ? 'text-danger' : 'text-success') + '">' +
            UI.num(stats.totalWeightDifference) + ' kg</span>',
        },
        { label: 'Average per collection', value: UI.kg(stats.averageDifference) },
        { label: 'Collections today', value: UI.num(stats.collectedToday, 0) },
      ]),
      footer: 'The difference between the farmer’s initial quantity and your weighed quantity is hashed into the blockchain record.',
    });

    return (
      Dashboard.pageHead(
        'Collection overview',
        'Receive farmer batches, record accurate weights and keep the chain moving.',
        Dashboard.refreshButton() + Dashboard.scanButton()
      ) +
      Dashboard.statGrid(statCards(stats)) +
      '<div class="row g-3 mb-3"><div class="col-xl-8">' + incomingTable(incoming.slice(0, 8), 'collection-overview-incoming') + '</div>' +
      '<div class="col-xl-4">' + losses + '</div></div>' +
      '<div class="row g-3"><div class="col-12">' + activity + '</div></div>'
    );
  }

  function incoming(ctx) {
    return (
      Dashboard.pageHead(
        'Incoming batches',
        'Weigh each batch and record the collection transaction.',
        Dashboard.refreshButton() +
          '<button type="button" class="btn btn-brand btn-sm" data-action="manual"><i class="bi bi-keyboard"></i>Enter Produce ID</button>'
      ) +
      incomingTable(ctx.data.products)
    );
  }

  function record(ctx) {
    var incoming = ctx.data.products.slice(0, 5);
    return (
      Dashboard.pageHead(
        'Record a collection',
        'Scan the farmer’s QR label or enter the Produce ID to begin.',
        Dashboard.refreshButton()
      ) +
      '<div class="row g-3 mb-3"><div class="col-lg-7">' +
      Dashboard.card({
        title: 'Find the batch',
        subtitle: 'The Produce ID is printed under the QR label',
        body:
          '<div class="record-hero"><div class="icon-circle"><i class="bi bi-upc-scan"></i></div>' +
          '<h4>Scan the produce label</h4>' +
          '<p>Use the camera to read the QR code. The collection form opens with the farmer’s recorded quantity pre-filled.</p>' +
          '<div class="d-flex gap-2 flex-wrap"><button type="button" class="btn btn-brand" data-action="scan">' +
          '<i class="bi bi-camera"></i>Scan QR label</button>' +
          '<button type="button" class="btn btn-outline-brand" data-action="manual">' +
          '<i class="bi bi-keyboard"></i>Enter Produce ID</button></div></div>',
      }) +
      '</div><div class="col-lg-5">' +
      Dashboard.card({
        title: 'What happens next',
        subtitle: 'One real blockchain transaction',
        body:
          '<ul class="process-list">' +
          '<li><i class="bi bi-check2"></i>Your weighed quantity becomes the batch’s current quantity.</li>' +
          '<li><i class="bi bi-check2"></i>The weight difference from the harvest is recorded and shown publicly.</li>' +
          '<li><i class="bi bi-check2"></i>The record is hashed and anchored by the application relayer.</li>' +
          '<li><i class="bi bi-check2"></i>The batch becomes available to transporters for dispatch.</li>' +
          '</ul>',
      }) +
      '</div></div>' +
      incomingTable(incoming, 'collection-record-incoming')
    );
  }

  function history(ctx) {
    var events = ctx.data.dashboard.recentCollections || [];
    return (
      Dashboard.pageHead(
        'Collection history',
        'Recent intake transactions recorded by this collection center.',
        Dashboard.refreshButton()
      ) +
      Dashboard.table({
        id: 'collection-history',
        title: 'Recent collection events',
        subtitle: events.length + ' records returned by the dashboard',
        rows: events,
        searchPlaceholder: 'Search batch or farmer…',
        emptyTitle: 'No collections recorded',
        emptyMessage: 'Collected batches and their blockchain transactions will appear here.',
        columns: [
          {
            label: 'Batch',
            render: function (row) {
              return '<div class="cell-title">' + UI.escape(row.productName || row.produceId) + '</div>' +
                '<div class="cell-sub mono">' + UI.escape(row.produceId) + '</div>';
            },
          },
          {
            label: 'Quantity change',
            render: function (row) {
              return UI.kg(row.updatedQuantity) + '<div class="cell-sub">from ' + UI.kg(row.previousQuantity) + '</div>';
            },
          },
          {
            label: 'Difference',
            render: function (row) {
              var diff = Number(row.previousQuantity) - Number(row.updatedQuantity);
              return diff > 0
                ? '<span class="text-danger">−' + UI.num(diff) + ' kg</span>'
                : '<span class="text-success">No loss</span>';
            },
          },
          {
            label: 'Farmer / center',
            render: function (row) {
              return '<div>' + UI.escape(row.responsibleOrganization || row.responsibleName || '—') + '</div>' +
                '<div class="cell-sub">' + UI.escape(UI.relativeTime(row.occurredAt)) + '</div>';
            },
          },
          {
            label: 'Transaction',
            render: function (row) {
              return UI.txBadge(row.txStatus) +
                (row.txHash ? '<div class="cell-sub mono mt-1"><button type="button" class="hash-link" data-copy="' +
                  UI.escape(row.txHash) + '">' + UI.escape(UI.shortHash(row.txHash)) + '</button></div>' : '');
            },
          },
          {
            label: 'Actions',
            className: 'text-end',
            render: function (row) { return Dashboard.trackLink(row.produceId); },
          },
        ],
        footer: 'The collection center can only record the REGISTERED → COLLECTED transition. Later stages belong to transporters, warehouses, distributors and retailers.',
      })
    );
  }

  var NAV = [
    { panel: 'overview', label: 'Overview', icon: 'bi-speedometer2', title: 'Collection overview', subtitle: 'Intake at a glance' },
    { panel: 'incoming', label: 'Incoming batches', icon: 'bi-inboxes', title: 'Incoming batches', subtitle: 'Batches awaiting collection' },
    { panel: 'record', label: 'Record collection', icon: 'bi-upc-scan', title: 'Record a collection', subtitle: 'Weigh and anchor intake' },
    { panel: 'history', label: 'Collection history', icon: 'bi-clock-history', title: 'Collection history', subtitle: 'Recent intake transactions' },
  ];

  function findProduct(ctx, produceId) {
    return (ctx.data.products || []).filter(function (product) {
      return String(product.produceId) === String(produceId);
    })[0];
  }

  Dashboard.boot({
    role: 'collection',
    title: 'Collection center',
    subtitle: 'Receive, weigh and record produce at the center',
    nav: NAV,
    load: async function () {
      var results = await Promise.all([
        API.get('/dashboard/collection'),
        API.get('/products', { limit: 100 }),
      ]);
      return { dashboard: results[0].data, products: results[1].data.items || [] };
    },
    render: function (panel, ctx) {
      if (panel === 'overview') return overview(ctx);
      if (panel === 'incoming') return incoming(ctx);
      if (panel === 'record') return record(ctx);
      if (panel === 'history') return history(ctx);
      return '';
    },
    actions: {
      collect: function (trigger, ctx, refresh) {
        var product = findProduct(ctx, trigger.getAttribute('data-produce-id'));
        if (!product) throw new Error('That batch is no longer awaiting collection. Refresh the page.');
        return Stages.openCollection(product, refresh);
      },
      details: function (trigger) {
        return Dash.openDetails(trigger.getAttribute('data-id'));
      },
      scan: function (_trigger, ctx, refresh) {
        UI.openScanner(function (produceId) {
          var product = findProduct(ctx, produceId);
          if (product) {
            Stages.openCollection(product, refresh);
          } else {
            UI.toast('That batch is not currently awaiting collection. Refresh to load the latest batches.', 'warning');
          }
        });
      },
      manual: function (_trigger, ctx, refresh) {
        return UI.openForm({
          title: 'Enter Produce ID',
          subtitle: 'Find a batch awaiting collection',
          submitText: 'Find batch',
          submitIcon: 'bi-search',
          fields: [
            {
              name: 'produceId',
              label: 'Produce ID',
              required: true,
              placeholder: 'AGRI-2026-AB12CD',
              pattern: '^AGRI-[0-9]{4}-[A-Za-z0-9]{4,10}$',
              help: 'The ID is printed beneath the QR code on the produce label.',
            },
          ],
          onSubmit: async function (data) {
            var response = await API.get('/products', { produceId: data.produceId.toUpperCase(), limit: 1 });
            var product = (response.data.items || [])[0];
            if (!product) throw new Error('No batch was found for ' + data.produceId.toUpperCase() + '.');
            if (product.currentStage !== 'REGISTERED') {
              throw new Error(
                'That batch is already at stage ' + UI.stageLabel(product.currentStage) + ' and cannot be collected again.'
              );
            }
            setTimeout(function () {
              Stages.openCollection(product, refresh);
            }, 350);
            return response;
          },
        });
      },
    },
  });
})();
