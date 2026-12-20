/* ==========================================================================
   Farmer dashboard
   ========================================================================== */
(function () {
  'use strict';

  function productId(product) {
    return product && (product._id || product.id);
  }

  function totals(products) {
    return (products || []).reduce(
      function (acc, product) {
        acc.initial += Number(product.initialQuantity || 0);
        acc.current += Number(product.currentQuantity || 0);
        return acc;
      },
      { initial: 0, current: 0 }
    );
  }

  function statCards(dashboard, products) {
    var stats = dashboard.stats || {};
    var sum = totals(products);
    var difference = Math.round((sum.initial - sum.current) * 1000) / 1000;
    return [
      {
        label: 'My batches',
        value: UI.num(stats.total, 0),
        icon: 'bi-box-seam',
        foot: UI.num(stats.activeBatches, 0) + ' active · ' + UI.num(stats.completed, 0) + ' complete',
      },
      {
        label: 'Harvested quantity',
        value: UI.kg(sum.initial),
        icon: 'bi-flower1',
        color: 'teal',
        foot: 'across all batches you registered',
      },
      {
        label: 'Current quantity',
        value: UI.kg(sum.current),
        icon: 'bi-box',
        color: 'blue',
        foot: difference > 0 ? '−' + UI.num(difference) + ' kg recorded difference' : 'no quantity difference',
        footClass: difference > 0 ? 'down' : 'up',
      },
      {
        label: 'Blockchain issues',
        value: UI.num(stats.blockchainFailed, 0),
        icon: 'bi-exclamation-triangle',
        color: stats.blockchainFailed ? 'red' : 'green',
        foot: stats.blockchainFailed ? 'retry the failed registration below' : 'all registrations confirmed',
      },
    ];
  }

  function overview(ctx) {
    var data = ctx.data;
    var d = data.dashboard;
    var sum = totals(data.products);
    var failed = (data.products || []).filter(function (product) {
      return product.blockchain && product.blockchain.status === 'FAILED';
    });

    var quick = Dashboard.card({
      title: 'Quick actions',
      subtitle: 'Common farmer tasks',
      body: Dashboard.quickActions([
        {
          action: 'register',
          icon: 'bi-plus-circle',
          title: 'Register a harvest',
          description: 'Create a new batch and its genesis blockchain record.',
        },
        {
          action: 'scan',
          icon: 'bi-upc-scan',
          title: 'Scan a QR label',
          description: 'Open the public journey of any produce batch.',
        },
        {
          href: '/track',
          icon: 'bi-shield-check',
          title: 'Consumer verification',
          description: 'See exactly what buyers see when they scan your label.',
        },
      ]),
    });

    var profile = Dashboard.card({
      title: 'Your farm identity',
      subtitle: 'Recorded on every event you create',
      body:
        '<div class="profile-strip"><span class="avatar lg">' + UI.escape(UI.initials(ctx.user.name)) + '</span>' +
        '<div><strong>' + UI.escape(ctx.user.name) + '</strong>' +
        '<span>' + UI.escape(ctx.user.organization || 'Independent farmer') + '</span>' +
        '<span class="mono">' + UI.escape(ctx.user.walletAddress ? UI.shortAddress(ctx.user.walletAddress) : 'No wallet linked') + '</span></div>' +
        '<button type="button" class="btn btn-outline-brand btn-sm ms-auto" data-action="profile">' +
        '<i class="bi bi-pencil"></i>Edit profile</button></div>',
      footer: 'Complete your profile so buyers can see the farm behind their food.',
    });

    var activity = Dashboard.card({
      title: 'Recent batch activity',
      subtitle: 'Latest events recorded for your produce',
      actions: '<a class="btn btn-ghost btn-sm" href="#activity">View all <i class="bi bi-arrow-right"></i></a>',
      body: Dash.activityTable(d.recentEvents, { showLink: false }),
    });

    var quantity = Dashboard.card({
      title: 'Quantity integrity',
      subtitle: 'Registered harvest versus current recorded quantity',
      body: Dashboard.quantityIntegrity(sum.initial, sum.current),
      footer: 'Differences are recorded at each stage on-chain and shown publicly.',
    });

    var retryNotice = failed.length
      ? '<div class="alert alert-warning d-flex align-items-start gap-2 mb-3" role="alert" style="font-size:.82rem">' +
        '<i class="bi bi-exclamation-triangle mt-1"></i><div><strong>' + failed.length +
        ' batch' + (failed.length === 1 ? '' : 'es') + ' need attention.</strong> The database record exists, but the blockchain ' +
        'registration transaction failed. Open My batches and retry the transaction.' +
        '<div class="mt-2"><button type="button" class="btn btn-warning btn-sm" data-action="retryAny" data-produce-id="' +
        UI.escape(failed[0].produceId) + '"><i class="bi bi-arrow-repeat"></i>Retry ' + UI.escape(failed[0].produceId) + '</button></div>' +
        '</div></div>'
      : '';

    return (
      Dashboard.pageHead(
        'Farm overview',
        'Register harvests, track quantities and follow every batch you grow.',
        Dashboard.refreshButton() +
          '<button type="button" class="btn btn-brand btn-sm" data-action="register"><i class="bi bi-plus-circle"></i>Register harvest</button>'
      ) +
      retryNotice +
      Dashboard.statGrid(statCards(d, data.products)) +
      '<div class="row g-3 mb-3"><div class="col-xl-8">' + activity + '</div>' +
      '<div class="col-xl-4"><div class="row g-3">' + quick + quantity + '</div></div></div>' +
      '<div class="row g-3"><div class="col-lg-7">' + profile + '</div>' +
      '<div class="col-lg-5">' +
      Dashboard.card({
        title: 'Batch pipeline',
        subtitle: 'Your batches by current stage',
        body: Dashboard.stageBars(d.stageCounts || {}),
      }) +
      '</div></div>'
    );
  }

  function batches(ctx) {
    var data = ctx.data;
    var failed = data.products.filter(function (product) {
      return product.blockchain && product.blockchain.status === 'FAILED';
    }).length;
    return (
      Dashboard.pageHead(
        'My produce batches',
        'Every batch you have registered, with its live blockchain status.',
        Dashboard.refreshButton() +
          '<button type="button" class="btn btn-brand btn-sm" data-action="register"><i class="bi bi-plus-circle"></i>Register harvest</button>'
      ) +
      (failed
        ? '<div class="alert alert-warning py-2 px-3 mb-3" style="font-size:.8rem"><i class="bi bi-exclamation-triangle me-2"></i>' +
          failed + ' batch' + (failed === 1 ? '' : 'es') +
          ' have a failed registration transaction. Use the retry button in the table.</div>'
        : '') +
      Dashboard.table({
        id: 'farmer-batches',
        title: 'All my batches',
        subtitle: data.products.length + ' batches registered',
        rows: data.products,
        searchPlaceholder: 'Search name, produce ID or location…',
        filters: [{ key: 'stage', label: 'Filter by stage', options: Dashboard.stageOptions }],
        rowAttrs: function (row) { return 'data-filter-stage="' + UI.escape(row.currentStage) + '"'; },
        emptyTitle: 'No harvest registered yet',
        emptyMessage: 'Register your first produce batch to create its blockchain genesis record.',
        columns: [
          { label: 'Batch', render: Dash.productCell },
          { label: 'Category', render: function (row) { return UI.escape(row.category || '—'); } },
          { label: 'Stage', render: function (row) { return UI.stageBadge(row.currentStage); } },
          { label: 'Quantity', render: Dash.quantityCell },
          {
            label: 'Location',
            render: function (row) {
              return '<div>' + UI.escape(row.currentLocation || row.farmLocation || '—') + '</div>' +
                '<div class="cell-sub">' + UI.escape(UI.relativeTime(row.lastEventAt || row.createdAt)) + '</div>';
            },
          },
          {
            label: 'Blockchain',
            render: function (row) {
              var chain = row.blockchain || {};
              return UI.blockchainBadge(chain.status) +
                (chain.txHash
                  ? '<div class="cell-sub mono mt-1"><button type="button" class="hash-link" data-copy="' +
                    UI.escape(chain.txHash) + '" title="Copy transaction hash">' + UI.escape(UI.shortHash(chain.txHash)) +
                    '</button></div>'
                  : '');
            },
          },
          {
            label: 'Actions',
            className: 'text-end',
            render: function (row) {
              var retry =
                row.blockchain && row.blockchain.status === 'FAILED'
                  ? '<button type="button" class="btn btn-ghost btn-sm" data-action="retryRegistration" data-produce-id="' +
                    UI.escape(row.produceId) + '" title="Retry blockchain registration"><i class="bi bi-arrow-repeat"></i></button>'
                  : '';
              return '<div class="table-actions">' + retry +
                Dashboard.detailsButton(productId(row)) +
                Dashboard.qrButton(row.produceId, row.name) +
                Dashboard.trackLink(row.produceId) + '</div>';
            },
          },
        ],
        footer: 'The Produce ID and QR label are permanent. Keep the label with the batch so every buyer can verify it.',
      })
    );
  }

  function register(ctx) {
    var stats = ctx.data.dashboard.stats || {};
    var recent = ctx.data.products.slice(0, 5);
    return (
      Dashboard.pageHead(
        'Register produce',
        'Create a new harvest batch and anchor its first record on the blockchain.',
        Dashboard.refreshButton()
      ) +
      '<div class="row g-3 mb-3"><div class="col-lg-7">' +
      Dashboard.card({
        title: 'Start a new batch',
        subtitle: 'A unique Produce ID and printable QR label are generated automatically',
        body:
          '<div class="register-steps">' +
          '<div class="register-step"><span>1</span><div><strong>Describe the harvest</strong>' +
          '<p>Crop name, category, harvest date, farm location and initial quantity.</p></div></div>' +
          '<div class="register-step"><span>2</span><div><strong>Genesis record is anchored</strong>' +
          '<p>The registration hash is sent to the SupplyChain contract by the application relayer.</p></div></div>' +
          '<div class="register-step"><span>3</span><div><strong>Label and share</strong>' +
          '<p>Download the QR label. Every later handover extends the same hash-linked history.</p></div></div>' +
          '</div>' +
          '<button type="button" class="btn btn-brand" data-action="register"><i class="bi bi-plus-circle"></i>Register a harvest batch</button>' +
          '<p class="text-muted-sm mt-3 mb-0">Already have a batch? Scan its QR label to open the public journey.</p>',
      }) +
      '</div><div class="col-lg-5">' +
      Dashboard.card({
        title: 'Your current totals',
        subtitle: 'Across all batches',
        body: Dashboard.metricList([
          { label: 'Batches registered', value: UI.num(stats.total, 0) },
          { label: 'Harvested quantity', value: UI.kg(stats.totalInitialQuantity) },
          { label: 'Current quantity', value: UI.kg(stats.totalCurrentQuantity) },
          {
            label: 'Recorded difference',
            html: '<span class="' + (Number(stats.totalDifference) > 0 ? 'text-danger' : 'text-success') + '">' +
              UI.num(stats.totalDifference) + ' kg</span>',
          },
          { label: 'Completed journeys', value: UI.num(stats.completed, 0) },
        ]),
      }) +
      '</div></div>' +
      Dashboard.table({
        id: 'farmer-register-recent',
        title: 'Recently registered',
        subtitle: 'Your five newest batches',
        rows: recent,
        search: false,
        emptyTitle: 'No batches yet',
        emptyMessage: 'Your first registered batch will appear here with its QR label.',
        columns: [
          { label: 'Batch', render: Dash.productCell },
          { label: 'Quantity', render: Dash.quantityCell },
          { label: 'Stage', render: function (row) { return UI.stageBadge(row.currentStage); } },
          { label: 'Registered', render: function (row) { return UI.date(row.createdAt); } },
          {
            label: 'Actions',
            className: 'text-end',
            render: function (row) {
              return '<div class="table-actions">' + Dashboard.qrButton(row.produceId, row.name) +
                Dashboard.trackLink(row.produceId) + '</div>';
            },
          },
        ],
      })
    );
  }

  function activity(ctx) {
    var events = ctx.data.dashboard.recentEvents || [];
    return (
      Dashboard.pageHead(
        'Batch activity',
        'Every supply-chain event recorded for your produce, newest first.',
        Dashboard.refreshButton()
      ) +
      Dashboard.table({
        id: 'farmer-activity',
        title: 'Chain of custody',
        subtitle: events.length + ' recent events',
        rows: events,
        searchPlaceholder: 'Search batch, stage or participant…',
        filters: [{ key: 'stage', label: 'Filter by stage', options: Dashboard.stageOptions }],
        rowAttrs: function (row) { return 'data-filter-stage="' + UI.escape(row.stage) + '"'; },
        emptyTitle: 'No activity yet',
        emptyMessage: 'Events will appear when a collection center receives your batch.',
        columns: [
          {
            label: 'Batch',
            render: function (row) {
              return '<div class="cell-title">' + UI.escape(row.productName || row.produceId) + '</div>' +
                '<div class="cell-sub mono">' + UI.escape(row.produceId) + '</div>';
            },
          },
          {
            label: 'Event',
            render: function (row) {
              return '<div>' + UI.escape(UI.eventLabel(row.eventType)) + '</div>' +
                '<div class="cell-sub">#' + UI.num(row.sequence, 0) + ' · ' + UI.escape(row.stageLabel || row.stage) + '</div>';
            },
          },
          {
            label: 'Quantity',
            render: function (row) {
              return UI.kg(row.updatedQuantity) + '<div class="cell-sub">from ' + UI.kg(row.previousQuantity) + '</div>';
            },
          },
          {
            label: 'Participant',
            render: function (row) {
              return '<div>' + UI.escape(row.responsibleOrganization || row.responsibleName || '—') + '</div>' +
                '<div class="cell-sub">' + UI.escape(UI.relativeTime(row.occurredAt)) + '</div>';
            },
          },
          { label: 'Transaction', render: function (row) { return UI.txBadge(row.txStatus); } },
          {
            label: 'Actions',
            className: 'text-end',
            render: function (row) { return Dashboard.trackLink(row.produceId); },
          },
        ],
      })
    );
  }

  var NAV = [
    { panel: 'overview', label: 'Farm overview', icon: 'bi-speedometer2', title: 'Farm overview', subtitle: 'Your produce at a glance' },
    { panel: 'batches', label: 'My batches', icon: 'bi-box-seam', title: 'My produce batches', subtitle: 'Harvests and blockchain records' },
    { panel: 'register', label: 'Register produce', icon: 'bi-plus-circle', title: 'Register produce', subtitle: 'Start a new traceable batch' },
    { panel: 'activity', label: 'Batch activity', icon: 'bi-activity', title: 'Batch activity', subtitle: 'Every event on your produce' },
  ];

  function findProduct(ctx, produceId) {
    return (ctx.data.products || []).filter(function (product) {
      return String(product.produceId) === String(produceId);
    })[0];
  }

  Dashboard.boot({
    role: 'farmer',
    title: 'Farmer workspace',
    subtitle: 'Register harvests and follow every batch you grow',
    nav: NAV,
    load: async function () {
      var results = await Promise.all([
        API.get('/dashboard/farmer'),
        API.get('/products', { limit: 100 }),
      ]);
      return { dashboard: results[0].data, products: results[1].data.items || [] };
    },
    render: function (panel, ctx) {
      if (panel === 'overview') return overview(ctx);
      if (panel === 'batches') return batches(ctx);
      if (panel === 'register') return register(ctx);
      if (panel === 'activity') return activity(ctx);
      return '';
    },
    actions: {
      register: function (_trigger, ctx, refresh) {
        return Stages.openRegister(refresh);
      },
      details: function (trigger) {
        return Dash.openDetails(trigger.getAttribute('data-id'));
      },
      qr: function (trigger) {
        UI.openQr(trigger.getAttribute('data-produce-id'), trigger.getAttribute('data-name'));
      },
      retryRegistration: function (trigger, ctx, refresh) {
        var product = findProduct(ctx, trigger.getAttribute('data-produce-id'));
        if (!product) throw new Error('That batch could not be found. Refresh and try again.');
        return Stages.retryRegistration(product, refresh);
      },
      retryAny: function (trigger, ctx, refresh) {
        var product = findProduct(ctx, trigger.getAttribute('data-produce-id'));
        if (!product) throw new Error('That batch could not be found. Refresh and try again.');
        return Stages.retryRegistration(product, refresh);
      },
      profile: function () {
        Auth.openProfile();
      },
      scan: function (_trigger, ctx) {
        UI.openScanner(function (produceId) {
          var product = findProduct(ctx, produceId);
          if (product && productId(product)) {
            Dash.openDetails(productId(product));
          } else {
            window.open('/track/' + encodeURIComponent(produceId), '_blank', 'noopener');
          }
        });
      },
    },
  });
})();
