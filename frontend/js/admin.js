/* ==========================================================================
   Administrator dashboard
   ========================================================================== */
(function () {
  'use strict';

  var ROLE_OPTIONS = [
    { value: '', label: 'All roles' },
    { value: 'admin', label: 'Administrator' },
    { value: 'farmer', label: 'Farmer' },
    { value: 'collection', label: 'Collection Center' },
    { value: 'transporter', label: 'Transporter' },
    { value: 'warehouse', label: 'Warehouse' },
    { value: 'distributor', label: 'Distributor' },
    { value: 'retailer', label: 'Retailer' },
  ];

  var STATUS_OPTIONS = [
    { value: '', label: 'All transaction statuses' },
    { value: 'CONFIRMED', label: 'Confirmed' },
    { value: 'PENDING', label: 'Pending' },
    { value: 'FAILED', label: 'Failed' },
  ];

  var EVENT_OPTIONS = [
    { value: '', label: 'All event types' },
    { value: 'REGISTERED', label: 'Registered' },
    { value: 'COLLECTED', label: 'Collected' },
    { value: 'DISPATCHED', label: 'Dispatched' },
    { value: 'DELIVERED', label: 'Delivered' },
    { value: 'STORED', label: 'Stored' },
    { value: 'DISTRIBUTED', label: 'Distributed' },
    { value: 'RETAILED', label: 'Retailed' },
  ];

  function productId(product) {
    return product && (product._id || product.id);
  }

  function userBadge(status) {
    var cls = status === 'active' ? 'green' : status === 'suspended' ? 'red' : 'amber';
    return '<span class="badge-soft ' + cls + '"><i class="bi bi-circle-fill" style="font-size:.45rem"></i>' +
      UI.escape(status || 'unknown') + '</span>';
  }

  function userRole(role) {
    return '<span class="badge-soft"><i class="bi ' + UI.stageIcon(role === 'admin' ? 'REGISTERED' : 'COLLECTED') + '"></i>' +
      UI.escape(UI.roleLabel(role)) + '</span>';
  }

  function actionCell(html) {
    return '<div class="table-actions">' + html + '</div>';
  }

  function transportStatus(status) {
    var cls = status === 'DELIVERED' ? 'green' : 'amber';
    return '<span class="badge-soft ' + cls + '">' + UI.escape(status || '—') + '</span>';
  }

  function storageStatus(status) {
    var cls = status === 'IN_STORAGE' ? 'blue' : 'green';
    return '<span class="badge-soft ' + cls + '">' + UI.escape(status || '—') + '</span>';
  }

  function statCards(stats) {
    return [
      {
        label: 'Produce batches',
        value: UI.num(stats.totalBatches, 0),
        icon: 'bi-box-seam',
        foot: UI.num(stats.activeBatches, 0) + ' active · ' + UI.num(stats.completedDeliveries, 0) + ' complete',
      },
      {
        label: 'On-chain events',
        value: UI.num(stats.confirmedEvents, 0),
        icon: 'bi-link-45deg',
        color: 'blue',
        foot: UI.num(stats.pendingEvents, 0) + ' pending · ' + UI.num(stats.failedEvents, 0) + ' failed',
      },
      {
        label: 'Network participants',
        value: UI.num(stats.totalUsers, 0),
        icon: 'bi-people',
        color: 'purple',
        foot: UI.num(stats.totalFarmers, 0) + ' farmers · 7 role types',
      },
      {
        label: 'Quantity under custody',
        value: UI.kg(stats.totalCurrentQuantity),
        icon: 'bi-box',
        color: 'teal',
        foot: UI.num(stats.totalQuantityDifference) + ' kg recorded difference',
      },
    ];
  }

  function overview(ctx) {
    var data = ctx.data;
    var d = data.dashboard;
    var stats = d.stats;
    var chain = d.blockchain || {};

    var network =
      Dashboard.card({
        title: 'Blockchain network',
        subtitle: 'Hardhat node and SupplyChain contract',
        actions: chain.connected
          ? '<span class="badge-soft green"><i class="bi bi-link-45deg"></i>Connected</span>'
          : '<span class="badge-soft red"><i class="bi bi-exclamation-triangle"></i>Offline</span>',
        body: Dashboard.metricList([
          { label: 'Chain ID', value: chain.chainId || '—' },
          { label: 'Latest block', value: UI.num(chain.blockNumber, 0) },
          {
            label: 'Contract',
            html:
              '<span class="mono">' + UI.escape(UI.shortAddress(chain.contractAddress || '—')) + '</span>' +
              (chain.contractAddress
                ? ' <button type="button" class="copy-inline" data-copy="' + UI.escape(chain.contractAddress) + '" title="Copy contract address"><i class="bi bi-clipboard"></i></button>'
                : ''),
          },
          { label: 'Batches on chain', value: UI.num(chain.totalBatches, 0) },
          { label: 'Events on chain', value: UI.num(chain.totalEvents, 0) },
          {
            label: 'Relayer authorised',
            html: chain.relayerAuthorised
              ? '<span class="text-success">Yes</span>'
              : '<span class="text-danger">No</span>',
          },
        ]),
        footer:
          '<button type="button" class="btn btn-ghost btn-sm p-0" data-action="refresh">' +
          '<i class="bi bi-arrow-clockwise"></i>Refresh network state</button>',
      });

    var stagePanel = Dashboard.card({
      title: 'Pipeline by stage',
      subtitle: 'Where every batch currently sits',
      body: Dashboard.stageBars(d.stageCounts || {}),
    });

    var activityPanel = Dashboard.card({
      title: 'Recent supply-chain activity',
      subtitle: 'Latest records across all participants',
      actions: '<a class="btn btn-ghost btn-sm" href="#ledger">View full ledger <i class="bi bi-arrow-right"></i></a>',
      body: Dash.activityTable(d.recentEvents, { showLink: false }),
    });

    var productsTable = Dashboard.table({
      id: 'admin-recent-batches',
      title: 'Newest batches',
      subtitle: 'Six most recently registered produce batches',
      rows: d.recentProducts || [],
      search: false,
      emptyTitle: 'No batches registered',
      emptyMessage: 'Demo data can be loaded with npm run seed:reset.',
      columns: [
        { label: 'Batch', render: Dash.productCell },
        { label: 'Stage', render: function (row) { return UI.stageBadge(row.currentStage); } },
        { label: 'Quantity', render: Dash.quantityCell },
        {
          label: 'Blockchain',
          render: function (row) { return UI.blockchainBadge(row.blockchainStatus); },
        },
        {
          label: '',
          className: 'text-end',
          render: function (row) { return Dashboard.trackLink(row.produceId); },
        },
      ],
    });

    var rolePanel = Dashboard.card({
      title: 'Participants by role',
      subtitle: 'Accounts that can act on the ledger',
      body:
        '<div class="role-count-list">' +
        ROLE_OPTIONS.filter(function (role) { return role.value; })
          .map(function (role) {
            var count = Number((d.roleCounts || {})[role.value] || 0);
            return (
              '<div class="role-count-row"><span class="role-dot ' + role.value + '"></span>' +
              '<span>' + UI.escape(role.label) + '</span><strong>' + count + '</strong></div>'
            );
          })
          .join('') +
        '</div>',
    });

    return (
      Dashboard.pageHead(
        'Network overview',
        'Complete visibility across users, produce batches and blockchain records.',
        Dashboard.refreshButton('Refresh data')
      ) +
      Dashboard.statGrid(statCards(stats)) +
      '<div class="row g-3 mb-3"><div class="col-xl-8">' + activityPanel + '</div>' +
      '<div class="col-xl-4">' + network + '</div></div>' +
      '<div class="row g-3 mb-3"><div class="col-lg-7">' + productsTable + '</div>' +
      '<div class="col-lg-5"><div class="row g-3">' + stagePanel + rolePanel + '</div></div></div>' +
      '<div class="row g-3"><div class="col-12">' +
      Dashboard.card({
        title: 'Daily event activity',
        subtitle: 'Transactions recorded over the last seven days',
        body: Dashboard.activityBars(d.activity),
      }) +
      '</div></div>'
    );
  }

  function batches(ctx) {
    var data = ctx.data;
    return (
      Dashboard.pageHead(
        'Produce batches',
        'Every batch in the supply chain, with its current quantity and blockchain status.',
        Dashboard.refreshButton()
      ) +
      Dashboard.statGrid(
        [
          { label: 'Total batches', value: UI.num(data.dashboard.stats.totalBatches, 0), icon: 'bi-box-seam' },
          { label: 'In transit', value: UI.num(data.dashboard.stats.inTransit, 0), icon: 'bi-truck', color: 'amber' },
          { label: 'In warehouse', value: UI.num(data.dashboard.stats.inWarehouse, 0), icon: 'bi-building', color: 'blue' },
          { label: 'Completed', value: UI.num(data.dashboard.stats.completedDeliveries, 0), icon: 'bi-check2-circle', color: 'teal' },
        ]
      ) +
      Dashboard.table({
        id: 'admin-batches',
        title: 'All batches',
        subtitle: 'Search, filter by stage and inspect any batch history',
        rows: data.products,
        searchPlaceholder: 'Search batch, farmer or location…',
        filters: [{ key: 'stage', label: 'Filter by stage', options: Dashboard.stageOptions }],
        rowAttrs: function (row) { return 'data-filter-stage="' + UI.escape(row.currentStage) + '"'; },
        emptyTitle: 'No produce batches',
        emptyMessage: 'Batches registered by farmers will appear here.',
        columns: [
          { label: 'Batch', render: Dash.productCell },
          {
            label: 'Grower',
            render: function (row) {
              return '<div>' + UI.escape(row.farmerName || '—') + '</div>' +
                '<div class="cell-sub">' + UI.escape(row.farmLocation || '') + '</div>';
            },
          },
          { label: 'Stage', render: function (row) { return UI.stageBadge(row.currentStage); } },
          { label: 'Quantity', render: Dash.quantityCell },
          { label: 'Location', render: Dash.locationCell },
          {
            label: 'Blockchain',
            render: function (row) {
              return UI.blockchainBadge(row.blockchain && row.blockchain.status) +
                (row.blockchain && row.blockchain.txHash
                  ? '<div class="cell-sub mono mt-1">' + UI.escape(UI.shortHash(row.blockchain.txHash)) + '</div>'
                  : '');
            },
          },
          { label: 'Registered', render: function (row) { return UI.date(row.createdAt); } },
          {
            label: 'Actions',
            className: 'text-end',
            render: function (row) {
              return actionCell(
                Dashboard.detailsButton(productId(row)) +
                Dashboard.qrButton(row.produceId, row.name) +
                Dashboard.trackLink(row.produceId)
              );
            },
          },
        ],
      })
    );
  }

  function ledger(ctx) {
    var data = ctx.data;
    var counts = data.dashboard.txStatusCounts || {};
    return (
      Dashboard.pageHead(
        'Blockchain ledger',
        'Every recorded event, its transaction hash and confirmation status.',
        Dashboard.refreshButton()
      ) +
      Dashboard.statGrid(
        [
          { label: 'Confirmed', value: UI.num(counts.CONFIRMED, 0), icon: 'bi-check2-circle', color: 'teal' },
          { label: 'Pending', value: UI.num(counts.PENDING, 0), icon: 'bi-clock', color: 'amber' },
          { label: 'Failed', value: UI.num(counts.FAILED, 0), icon: 'bi-x-circle', color: 'red' },
          { label: 'Total events', value: UI.num(data.dashboard.stats.totalEvents, 0), icon: 'bi-link-45deg', color: 'blue' },
        ]
      ) +
      Dashboard.table({
        id: 'admin-events',
        title: 'Supply-chain events',
        subtitle: 'Records are append-only; failed transactions can be retried by an administrator.',
        rows: data.events,
        searchPlaceholder: 'Search batch, participant or transaction…',
        filters: [
          { key: 'status', label: 'Transaction status', options: STATUS_OPTIONS },
          { key: 'type', label: 'Event type', options: EVENT_OPTIONS },
        ],
        rowAttrs: function (row) {
          return 'data-filter-status="' + UI.escape(row.txStatus) + '" data-filter-type="' + UI.escape(row.eventType) + '"';
        },
        emptyTitle: 'No events recorded',
        emptyMessage: 'Blockchain events will appear as soon as a batch is registered.',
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
              return UI.kg(row.updatedQuantity) +
                '<div class="cell-sub">from ' + UI.kg(row.previousQuantity) + '</div>';
            },
          },
          {
            label: 'Participant',
            render: function (row) {
              return '<div>' + UI.escape(row.responsibleOrganization || row.responsibleName || '—') + '</div>' +
                '<div class="cell-sub">' + UI.escape(UI.relativeTime(row.occurredAt)) + '</div>';
            },
          },
          {
            label: 'Transaction',
            render: function (row) {
              if (!row.txHash) return UI.txBadge(row.txStatus);
              return UI.txBadge(row.txStatus) +
                '<div class="cell-sub mono mt-1"><button type="button" class="hash-link" data-copy="' + UI.escape(row.txHash) + '" title="Copy transaction hash">' +
                UI.escape(UI.shortHash(row.txHash)) + '</button></div>';
            },
          },
          {
            label: 'Block',
            render: function (row) { return row.blockNumber ? '#' + UI.num(row.blockNumber, 0) : '—'; },
          },
          {
            label: 'Actions',
            className: 'text-end',
            render: function (row) {
              return actionCell(
                Dashboard.detailsButton(row.produceId) +
                (row.txStatus === 'FAILED'
                  ? '<button type="button" class="btn btn-ghost btn-sm" data-action="retryEvent" data-event-id="' +
                    UI.escape(row.id) + '" title="Retry failed transaction"><i class="bi bi-arrow-repeat"></i></button>'
                  : '') +
                Dashboard.trackLink(row.produceId)
              );
            },
          },
        ],
        footer:
          'Failed records remain in the database with an error message. A retry re-submits the same canonical hash, so the audit trail is preserved.',
      })
    );
  }

  function users(ctx) {
    var data = ctx.data;
    return (
      Dashboard.pageHead(
        'User accounts',
        'Manage participants, roles and account access.',
        Dashboard.refreshButton()
      ) +
      Dashboard.table({
        id: 'admin-users',
        title: 'Registered users',
        subtitle: data.users.length + ' accounts · all roles can be reviewed here',
        rows: data.users,
        searchPlaceholder: 'Search name, email or organization…',
        filters: [
          { key: 'role', label: 'Role', options: ROLE_OPTIONS },
          {
            key: 'status',
            label: 'Status',
            options: [
              { value: '', label: 'All account statuses' },
              { value: 'active', label: 'Active' },
              { value: 'inactive', label: 'Inactive' },
              { value: 'suspended', label: 'Suspended' },
            ],
          },
        ],
        rowAttrs: function (row) {
          return 'data-filter-role="' + UI.escape(row.role) + '" data-filter-status="' + UI.escape(row.status) + '"';
        },
        emptyTitle: 'No users found',
        emptyMessage: 'Accounts registered through the sign-up page will appear here.',
        columns: [
          {
            label: 'User',
            render: function (row) {
              return '<div class="user-cell"><span class="avatar">' + UI.escape(UI.initials(row.name)) + '</span>' +
                '<div><div class="cell-title">' + UI.escape(row.name) + '</div>' +
                '<div class="cell-sub">' + UI.escape(row.email) + '</div></div></div>';
            },
          },
          { label: 'Role', render: function (row) { return userRole(row.role); } },
          {
            label: 'Organization',
            render: function (row) {
              return '<div>' + UI.escape(row.organization || '—') + '</div>' +
                '<div class="cell-sub">' + UI.escape(row.phone || '') + '</div>';
            },
          },
          {
            label: 'Wallet',
            render: function (row) {
              return row.walletAddress
                ? '<button type="button" class="hash-link mono" data-copy="' + UI.escape(row.walletAddress) + '" title="Copy wallet address">' +
                    UI.escape(UI.shortAddress(row.walletAddress)) + '</button>'
                : '<span class="text-muted-sm">Not linked</span>';
            },
          },
          { label: 'Status', render: function (row) { return userBadge(row.status); } },
          {
            label: 'Last sign-in',
            render: function (row) {
              return row.lastLoginAt ? UI.dateTime(row.lastLoginAt) : '<span class="text-muted-sm">Never</span>';
            },
          },
          {
            label: 'Actions',
            className: 'text-end',
            render: function (row) {
              return actionCell(
                '<button type="button" class="btn btn-ghost btn-sm" data-action="editUser" data-user-id="' +
                  UI.escape(row.id) + '" title="Edit user"><i class="bi bi-pencil"></i></button>' +
                '<button type="button" class="btn btn-ghost btn-sm" data-action="toggleUser" data-user-id="' +
                  UI.escape(row.id) + '" title="' + (row.status === 'active' ? 'Suspend account' : 'Activate account') + '">' +
                  '<i class="bi ' + (row.status === 'active' ? 'bi-pause-circle' : 'bi-play-circle') + '"></i></button>'
              );
            },
          },
        ],
        footer: 'At least one active administrator must always remain. You cannot deactivate your own account.',
      })
    );
  }

  function transports(ctx) {
    var data = ctx.data;
    return (
      Dashboard.pageHead(
        'Transport records',
        'Shipment dispatches and delivery confirmations across the network.',
        Dashboard.refreshButton()
      ) +
      Dashboard.table({
        id: 'admin-transports',
        title: 'Shipments',
        subtitle: data.transports.length + ' transport records',
        rows: data.transports,
        searchPlaceholder: 'Search batch, vehicle or destination…',
        filters: [
          {
            key: 'status',
            label: 'Shipment status',
            options: [
              { value: '', label: 'All shipment statuses' },
              { value: 'IN_TRANSIT', label: 'In transit' },
              { value: 'DELIVERED', label: 'Delivered' },
            ],
          },
        ],
        rowAttrs: function (row) { return 'data-filter-status="' + UI.escape(row.status) + '"'; },
        emptyTitle: 'No shipments yet',
        emptyMessage: 'A transporter creates a shipment when a collected batch is dispatched.',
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
            label: 'Route',
            render: function (row) {
              return '<div>' + UI.escape(row.source || '—') + ' → ' + UI.escape(row.destination || '—') + '</div>' +
                '<div class="cell-sub">' + UI.escape(row.currentLocation || '') + '</div>';
            },
          },
          {
            label: 'Vehicle',
            render: function (row) {
              return '<div>' + UI.escape(row.vehicleNumber || '—') + '</div>' +
                '<div class="cell-sub">' + UI.escape(row.driverName || '') + '</div>';
            },
          },
          {
            label: 'Quantity',
            render: function (row) {
              return UI.kg(row.quantityLoaded) +
                (row.quantityDelivered !== null && row.quantityDelivered !== undefined
                  ? '<div class="cell-sub">delivered ' + UI.kg(row.quantityDelivered) + '</div>'
                  : '');
            },
          },
          { label: 'Status', render: function (row) { return transportStatus(row.status); } },
          {
            label: 'Dispatched',
            render: function (row) { return UI.date(row.dispatchAt || row.createdAt); },
          },
          {
            label: 'Actions',
            className: 'text-end',
            render: function (row) {
              return actionCell(
                Dashboard.detailsButton(row.product && productId(row.product)) +
                Dashboard.trackLink(row.produceId)
              );
            },
          },
        ],
      })
    );
  }

  function storage(ctx) {
    var data = ctx.data;
    return (
      Dashboard.pageHead(
        'Warehouse records',
        'Storage conditions and quantities recorded by warehouses.',
        Dashboard.refreshButton()
      ) +
      Dashboard.table({
        id: 'admin-storage',
        title: 'Storage records',
        subtitle: data.warehouses.length + ' warehouse records',
        rows: data.warehouses,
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
        emptyMessage: 'Warehouse receipts will appear here once batches are stored.',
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
          {
            label: 'Conditions',
            render: function (row) {
              return '<div>' + (row.temperature !== null && row.temperature !== undefined ? UI.num(row.temperature, 1) + ' °C' : '—') +
                ' · ' + (row.humidity !== null && row.humidity !== undefined ? UI.num(row.humidity, 0) + '%' : '—') + '</div>' +
                '<div class="cell-sub">' + UI.escape(row.qualityStatus || '') + '</div>';
            },
          },
          {
            label: 'Quantity',
            render: function (row) {
              return UI.kg(row.quantityReceived) +
                '<div class="cell-sub">available ' + UI.kg(row.quantityAvailable) + '</div>';
            },
          },
          { label: 'Status', render: function (row) { return storageStatus(row.status); } },
          { label: 'Stored', render: function (row) { return UI.date(row.storageDate || row.createdAt); } },
          {
            label: 'Actions',
            className: 'text-end',
            render: function (row) {
              return actionCell(
                Dashboard.detailsButton(row.product && productId(row.product)) +
                Dashboard.trackLink(row.produceId)
              );
            },
          },
        ],
      })
    );
  }

  function network(ctx) {
    var chain = ctx.data.dashboard.blockchain || {};
    return (
      Dashboard.pageHead(
        'Blockchain network',
        'Live state of the Hardhat node, relayer and deployed contract.',
        Dashboard.refreshButton('Refresh network')
      ) +
      '<div class="row g-3">' +
      '<div class="col-lg-7">' +
      Dashboard.card({
        title: 'Network & contract',
        subtitle: 'Values read directly from the JSON-RPC node and Solidity contract',
        actions: chain.connected
          ? '<span class="badge-soft green"><i class="bi bi-link-45deg"></i>Connected</span>'
          : '<span class="badge-soft red"><i class="bi bi-exclamation-triangle"></i>Offline</span>',
        body: Dashboard.metricList([
          { label: 'Status', value: chain.connected ? 'Connected' : chain.error || 'Offline' },
          { label: 'RPC URL', value: chain.rpcUrl || '—' },
          { label: 'Chain ID', value: chain.chainId || '—' },
          { label: 'Latest block', value: UI.num(chain.blockNumber, 0) },
          {
            label: 'Contract address',
            html:
              '<span class="mono">' + UI.escape(chain.contractAddress || '—') + '</span>' +
              (chain.contractAddress
                ? ' <button type="button" class="copy-inline" data-copy="' + UI.escape(chain.contractAddress) + '" title="Copy"><i class="bi bi-clipboard"></i></button>'
                : ''),
          },
          {
            label: 'Deployment transaction',
            html: chain.deploymentTxHash
              ? '<span class="mono">' + UI.escape(UI.shortHash(chain.deploymentTxHash, 14)) + '</span>'
              : '—',
          },
          {
            label: 'Relayer address',
            html: chain.relayerAddress
              ? '<span class="mono">' + UI.escape(chain.relayerAddress) + '</span>'
              : '—',
          },
          { label: 'Relayer has RECORDER role', value: chain.relayerAuthorised ? 'Yes' : 'No' },
          { label: 'Batches registered on chain', value: UI.num(chain.totalBatches, 0) },
          { label: 'Events recorded on chain', value: UI.num(chain.totalEvents, 0) },
          { label: 'Deployed at', value: chain.deployedAt ? UI.dateTime(chain.deployedAt) : '—' },
        ]),
      }) +
      '</div>' +
      '<div class="col-lg-5"><div class="row g-3">' +
      Dashboard.card({
        title: 'Last seven days',
        subtitle: 'Events anchored per day',
        body: Dashboard.activityBars(ctx.data.dashboard.activity),
      }) +
      Dashboard.card({
        title: 'Stage distribution',
        subtitle: 'Current state of every batch',
        body: Dashboard.stageBars(ctx.data.dashboard.stageCounts || {}),
      }) +
      '</div></div></div>'
    );
  }

  var NAV = [
    { panel: 'overview', label: 'Overview', icon: 'bi-speedometer2', title: 'Network overview', subtitle: 'Admin system health at a glance' },
    { panel: 'batches', label: 'Produce batches', icon: 'bi-box-seam', title: 'Produce batches', subtitle: 'All registered batches' },
    { panel: 'ledger', label: 'Blockchain ledger', icon: 'bi-link-45deg', title: 'Blockchain ledger', subtitle: 'Every transaction and hash' },
    { panel: 'users', label: 'User accounts', icon: 'bi-people', title: 'User accounts', subtitle: 'Participants and access' },
    { panel: 'transports', label: 'Transport', icon: 'bi-truck', title: 'Transport records', subtitle: 'Shipments and deliveries' },
    { panel: 'storage', label: 'Warehouse', icon: 'bi-building', title: 'Warehouse records', subtitle: 'Storage and conditions' },
    { panel: 'network', label: 'Network', icon: 'bi-diagram-3', title: 'Blockchain network', subtitle: 'Node, contract and relayer' },
  ];

  Dashboard.boot({
    role: 'admin',
    title: 'Administration',
    subtitle: 'System oversight, users and blockchain transactions',
    nav: NAV,
    load: async function () {
      var results = await Promise.all([
        API.get('/dashboard/admin'),
        API.get('/products', { limit: 100 }),
        API.get('/events', { limit: 100 }),
        API.get('/users', { limit: 100 }),
        API.get('/supply-chain/transports', { limit: 100 }),
        API.get('/supply-chain/warehouses', { limit: 100 }),
      ]);
      return {
        dashboard: results[0].data,
        products: results[1].data.items || [],
        events: results[2].data.items || [],
        users: results[3].data.items || [],
        transports: results[4].data.items || [],
        warehouses: results[5].data.items || [],
      };
    },
    render: function (panel, ctx) {
      if (panel === 'overview') return overview(ctx);
      if (panel === 'batches') return batches(ctx);
      if (panel === 'ledger') return ledger(ctx);
      if (panel === 'users') return users(ctx);
      if (panel === 'transports') return transports(ctx);
      if (panel === 'storage') return storage(ctx);
      if (panel === 'network') return network(ctx);
      return '';
    },
    actions: {
      details: function (trigger) {
        return Dash.openDetails(trigger.getAttribute('data-id'));
      },
      qr: function (trigger) {
        UI.openQr(trigger.getAttribute('data-produce-id'), trigger.getAttribute('data-name'));
      },
      retryEvent: function (trigger, ctx, refresh) {
        var event = (ctx.data.events || []).filter(function (item) {
          return String(item.id) === String(trigger.getAttribute('data-event-id'));
        })[0];
        if (!event) throw new Error('That event could not be found. Refresh and try again.');
        return Stages.retryEvent(event, refresh);
      },
      editUser: function (trigger, ctx, refresh) {
        var account = (ctx.data.users || []).filter(function (item) {
          return String(item.id) === String(trigger.getAttribute('data-user-id'));
        })[0];
        if (!account) throw new Error('That user could not be found. Refresh and try again.');

        return UI.openForm({
          title: 'Edit user account',
          subtitle: account.email,
          submitText: 'Save changes',
          fields: [
            { name: 'name', label: 'Full name', value: account.name, required: true, maxlength: 80, col: 6 },
            { name: 'email', label: 'Email', value: account.email, type: 'email', required: true, col: 6 },
            {
              name: 'role',
              label: 'Role',
              type: 'select',
              value: account.role,
              options: ROLE_OPTIONS.filter(function (role) { return role.value; }),
              col: 6,
            },
            {
              name: 'status',
              label: 'Account status',
              type: 'select',
              value: account.status,
              options: [
                { value: 'active', label: 'Active' },
                { value: 'inactive', label: 'Inactive' },
                { value: 'suspended', label: 'Suspended' },
              ],
              col: 6,
            },
            { name: 'organization', label: 'Organization', value: account.organization || '', maxlength: 120, col: 6 },
            { name: 'phone', label: 'Phone', value: account.phone || '', maxlength: 20, col: 6 },
            { name: 'address', label: 'Address', value: account.address || '', maxlength: 250, col: 12 },
          ],
          onSubmit: async function (data) {
            var response = await API.put('/users/' + account.id, data);
            UI.toast('Account updated.', 'success');
            if (refresh) refresh();
            return response;
          },
        });
      },
      toggleUser: async function (trigger, ctx, refresh) {
        var account = (ctx.data.users || []).filter(function (item) {
          return String(item.id) === String(trigger.getAttribute('data-user-id'));
        })[0];
        if (!account) throw new Error('That user could not be found. Refresh and try again.');
        var nextStatus = account.status === 'active' ? 'suspended' : 'active';
        var confirmed = await UI.confirm({
          title: nextStatus === 'active' ? 'Activate account?' : 'Suspend account?',
          message:
            account.name + ' (' + account.email + ') will be ' +
            (nextStatus === 'active' ? 'able to sign in again.' : 'blocked from signing in.'),
          confirmText: nextStatus === 'active' ? 'Activate' : 'Suspend',
          danger: nextStatus !== 'active',
          icon: nextStatus === 'active' ? 'bi-play-circle' : 'bi-pause-circle',
        });
        if (!confirmed) return null;
        var response = await API.patch('/users/' + account.id + '/status', { status: nextStatus });
        UI.toast('Account ' + nextStatus + '.', 'success');
        if (refresh) refresh();
        return response;
      },
    },
  });
})();
