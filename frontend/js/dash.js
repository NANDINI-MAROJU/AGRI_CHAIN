/* ==========================================================================
   Shared dashboard helpers: product tables, history modal, small utilities
   ========================================================================== */
(function () {
  'use strict';

  var STAGE_ORDER = ['REGISTERED', 'COLLECTED', 'IN_TRANSIT', 'STORED', 'DISTRIBUTED', 'RETAILED'];
  var Dash = {};

  Dash.STAGE_ORDER = STAGE_ORDER;

  Dash.fetchProducts = function (params) {
    return API.get('/products', Object.assign({ limit: 100 }, params || {}));
  };

  Dash.productCell = function (product) {
    return (
      '<div class="cell-title">' + UI.escape(product.name) + '</div>' +
      '<div class="cell-sub mono">' + UI.escape(product.produceId) + '</div>'
    );
  };

  Dash.quantityCell = function (product) {
    var lost = Math.round((Number(product.initialQuantity) - Number(product.currentQuantity)) * 1000) / 1000;
    return (
      '<div class="cell-title">' + UI.kg(product.currentQuantity) + '</div>' +
      '<div class="cell-sub">from ' + UI.kg(product.initialQuantity) +
      (lost > 0 ? ' · <span style="color:var(--red)">−' + UI.num(lost) + ' kg</span>' : '') +
      '</div>'
    );
  };

  Dash.locationCell = function (product) {
    return (
      '<div style="max-width:220px">' + UI.escape(product.currentLocation || product.farmLocation || '—') + '</div>' +
      (product.farmerName ? '<div class="cell-sub">' + UI.escape(product.farmerName) + '</div>' : '')
    );
  };

  Dash.dateCell = function (product) {
    return (
      '<div>' + UI.date(product.createdAt) + '</div>' +
      '<div class="cell-sub">' + UI.escape(product.category || '') + '</div>'
    );
  };

  Dash.emptyRow = function (colspan, icon, title, message) {
    return (
      '<tr><td colspan="' + colspan + '">' +
      UI.emptyState(icon || 'bi-inbox', title || 'No batches found', message || '') +
      '</td></tr>'
    );
  };

  Dash.loading = function (tbody, columns, rows) {
    if (!tbody) return;
    tbody.innerHTML = UI.loadingRows(columns, rows || 4);
  };

  Dash.errorRow = function (tbody, columns, error) {
    if (!tbody) return;
    tbody.innerHTML =
      '<tr><td colspan="' + columns + '">' +
      UI.emptyState('bi-cloud-slash', 'Could not load data', error.message || 'Please try again.') +
      '</td></tr>';
  };

  Dash.statusCount = function (counts, key) {
    return (counts && counts[key]) || 0;
  };

  Dash.filterProducts = function (products, query) {
    var q = String(query || '').trim().toLowerCase();
    if (!q) return products;
    return products.filter(function (product) {
      return [product.name, product.produceId, product.farmerName, product.currentLocation, product.category]
        .filter(Boolean)
        .some(function (value) {
          return String(value).toLowerCase().indexOf(q) !== -1;
        });
    });
  };

  Dash.filterRows = function (rows, query, keys) {
    var q = String(query || '').trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(function (row) {
      return keys.some(function (key) {
        var parts = key.split('.');
        var value = row;
        parts.forEach(function (part) { value = value ? value[part] : ''; });
        return String(value || '').toLowerCase().indexOf(q) !== -1;
      });
    });
  };

  Dash.sortByDate = function (items, key) {
    return (items || []).slice().sort(function (a, b) {
      return new Date(b[key || 'createdAt'] || 0) - new Date(a[key || 'createdAt'] || 0);
    });
  };

  Dash.quantityTrailFromEvents = function (events) {
    return (events || []).map(function (event) {
      return {
        sequence: event.sequence,
        stage: event.stage,
        stageLabel: event.stageLabel,
        eventType: event.eventType,
        previousQuantity: event.previousQuantity,
        quantity: event.updatedQuantity,
        delta: event.quantityDelta,
        date: event.occurredAt,
      };
    });
  };

  Dash.stageProgressFrom = function (currentStage, events) {
    var seen = (events || []).map(function (event) { return event.stage; });
    return STAGE_ORDER.map(function (stage) {
      return {
        stage: stage,
        completed: seen.indexOf(stage) !== -1 || currentStage === stage,
        current: currentStage === stage,
      };
    });
  };

  /**
   * Loads the full event history and verification for a product and shows it in
   * a rich modal. Works for every authenticated role.
   */
  Dash.openDetails = async function (productOrId) {
    var productId = typeof productOrId === 'string' ? productOrId : productOrId._id || productOrId.id;
    var known = typeof productOrId === 'string' ? null : productOrId;
    if (!productId) {
      UI.toast('This batch has no database id, so its history cannot be opened.', 'error');
      return;
    }

    // A single modal is reused: replacing the body once the data arrives avoids
    // stacking two Bootstrap modals (which previously left the history dialog
    // impossible to close).
    var modal = UI.openModal({
      title: known ? known.name : 'Batch history',
      subtitle: known ? known.produceId : 'Loading…',
      size: 'modal-xl',
      body:
        '<div class="text-center py-4"><div class="spinner-border text-success" role="status"></div>' +
        '<p class="text-muted-sm mt-3 mb-0">Loading blockchain history…</p></div>',
    });

    var history;
    var verification;
    try {
      history = await API.get('/products/' + encodeURIComponent(productId) + '/history');
    } catch (error) {
      modal.close();
      UI.toast(error.message, 'error');
      return;
    }

    var product = history.data.product;
    var events = history.data.events || [];
    var counts = history.data.counts || {};

    try {
      verification = (await API.get('/blockchain/verify/' + encodeURIComponent(product.produceId))).data.verification;
    } catch (error) {
      verification = {
        status: 'UNAVAILABLE',
        reason: error.message || 'Blockchain verification could not be loaded.',
        counts: { databaseEvents: events.length, confirmedEvents: counts.confirmed || 0, chainEvents: 0 },
        chain: { chainValid: false },
      };
    }

    var lost = Math.round((Number(product.initialQuantity) - Number(product.currentQuantity)) * 1000) / 1000;
    var body =
      '<div class="d-flex flex-wrap justify-content-between gap-3 mb-3">' +
      '<div class="d-flex gap-3 align-items-start">' +
      '<div class="product-avatar"><i class="bi ' + UI.stageIcon(product.currentStage) + '"></i></div>' +
      '<div><div class="d-flex gap-2 align-items-center flex-wrap">' +
      '<h4 class="mb-0" style="font-size:1.1rem">' + UI.escape(product.name) + '</h4>' +
      UI.stageBadge(product.currentStage) + '</div>' +
      '<div class="text-muted-sm mono mt-1">' + UI.escape(product.produceId) + '</div>' +
      '<div class="text-muted-sm">' + UI.escape(product.category || '') + ' · harvested ' + UI.date(product.harvestDate) + '</div></div></div>' +
      '<div class="text-end"><div class="stat-label" style="margin:0">Current quantity</div>' +
      '<div class="stat-value" style="font-size:1.35rem">' + UI.kg(product.currentQuantity) + '</div>' +
      '<div class="stat-foot">initial ' + UI.kg(product.initialQuantity) +
      (lost > 0 ? ' · <span style="color:var(--red)">' + UI.num(lost) + ' kg difference</span>' : '') +
      '</div></div></div>' +
      UI.verificationBanner(verification) +
      '<div class="mt-3">' + UI.stepper(Dash.stageProgressFrom(product.currentStage, events)) + '</div>' +
      '<div class="row g-3 mt-1 mb-3">' +
      '<div class="col-md-6"><div class="participant-card"><span class="p-role">Grower</span><strong>' +
      UI.escape(product.farmerName || '—') + '</strong><span>' + UI.escape(product.farmLocation || '') + '</span></div></div>' +
      '<div class="col-md-6"><div class="participant-card"><span class="p-role">Current custodian</span><strong>' +
      UI.escape((product.currentCustodian && (product.currentCustodian.organization || product.currentCustodian.name)) || '—') +
      '</strong><span>' + UI.escape(UI.roleLabel(product.currentCustodian && product.currentCustodian.role)) + '</span></div></div>' +
      '</div>' +
      '<h5 style="font-size:.95rem" class="mb-3"><i class="bi bi-clock-history me-2"></i>Supply-chain timeline</h5>' +
      UI.timeline(events) +
      '<div class="chain-box mt-3">' +
      '<div class="row-line"><span>Produce ID</span><span>' + UI.escape(product.produceId) + '</span></div>' +
      '<div class="row-line"><span>Contract</span><span>' + UI.escape((verification.chain && verification.chain.contractAddress) || '—') + '</span></div>' +
      '<div class="row-line"><span>Events</span><span>' + UI.num(counts.total, 0) + ' total · ' +
      UI.num(counts.confirmed, 0) + ' confirmed · ' + UI.num(counts.failed, 0) + ' failed</span></div>' +
      '<div class="row-line"><span>Chain event root</span><span>' + UI.escape((verification.chain && verification.chain.eventRootHash) || '—') + '</span></div>' +
      '</div>';

    var element = modal.element;
    var content = element.querySelector('.modal-content');
    var bodyElement = element.querySelector('.modal-body');
    var titleElement = element.querySelector('.modal-title');
    var subtitleElement = element.querySelector('.modal-header .text-muted-sm');
    if (titleElement) titleElement.textContent = 'Batch history';
    if (subtitleElement) subtitleElement.textContent = product.produceId;
    if (bodyElement) {
      bodyElement.innerHTML = body;
      bodyElement.scrollTop = 0;
    }

    var footer = document.createElement('div');
    footer.className = 'modal-footer';
    footer.innerHTML =
      '<button type="button" class="btn btn-outline-brand btn-sm" data-detail-close>Close</button>' +
      '<button type="button" class="btn btn-soft btn-sm" data-detail-qr><i class="bi bi-qr-code"></i>QR label</button>' +
      '<a class="btn btn-brand btn-sm" href="/track/' + encodeURIComponent(product.produceId) + '" target="_blank" rel="noopener">' +
      '<i class="bi bi-box-arrow-up-right"></i>Public verification page</a>';
    if (content) content.appendChild(footer);

    var closeButton = footer.querySelector('[data-detail-close]');
    if (closeButton) closeButton.addEventListener('click', modal.close);
    var qr = footer.querySelector('[data-detail-qr]');
    if (qr) {
      qr.addEventListener('click', function () {
        UI.openQr(product.produceId, product.name);
      });
    }
  };

  /** Confirmation before recording a stage; returns true/false. */
  Dash.confirmStage = function (options) {
    return UI.confirm({
      title: options.title || 'Record this stage?',
      message: options.message,
      note: options.note || 'This creates a real transaction on the Hardhat blockchain. It cannot be edited or deleted.',
      confirmText: options.confirmText || 'Record on blockchain',
      icon: options.icon || 'bi-link-45deg',
    });
  };

  /** Renders a compact table of recent events for overview panels. */
  Dash.activityTable = function (events, options) {
    options = options || {};
    if (!events || !events.length) {
      return UI.emptyState('bi-activity', 'No activity yet', 'Supply-chain events will appear here as work is recorded.');
    }
    return (
      '<div class="table-wrap"><table class="table-modern"><thead><tr>' +
      '<th>Batch</th><th>Stage</th><th>Quantity</th><th>Participant</th><th>Transaction</th><th></th>' +
      '</tr></thead><tbody>' +
      events
        .map(function (event) {
          return (
            '<tr><td><div class="cell-title">' + UI.escape(event.productName || event.produceId) + '</div>' +
            '<div class="cell-sub mono">' + UI.escape(event.produceId) + '</div></td>' +
            '<td>' + UI.stageBadge(event.stage) + '</td>' +
            '<td>' + UI.kg(event.updatedQuantity) + '</td>' +
            '<td><div>' + UI.escape(event.responsibleOrganization || event.responsibleName || '—') + '</div>' +
            '<div class="cell-sub">' + UI.escape(UI.relativeTime(event.occurredAt)) + '</div></td>' +
            '<td>' + UI.txBadge(event.txStatus || 'CONFIRMED') + '</td>' +
            '<td class="text-end">' + (options.showLink === false ? '' :
              '<a class="btn btn-ghost btn-sm" href="/track/' + encodeURIComponent(event.produceId) + '" target="_blank" rel="noopener" title="Open public page"><i class="bi bi-arrow-up-right"></i></a>') +
            '</td></tr>'
          );
        })
        .join('') +
      '</tbody></table></div>'
    );
  };

  Dash.renderNotifications = function (container, notifications) {
    if (!container) return;
    if (!notifications || !notifications.length) {
      container.innerHTML = '<p class="text-muted-sm mb-0">No notifications yet.</p>';
      return;
    }
    container.innerHTML = notifications
      .map(function (item) {
        return (
          '<div class="d-flex gap-2 align-items-start py-2" style="border-bottom:1px solid var(--line)">' +
          '<i class="bi ' + (item.type === 'success' ? 'bi-check-circle' : item.type === 'warning' ? 'bi-exclamation-triangle' : 'bi-info-circle') +
          '" style="color:var(--green-600);margin-top:2px"></i>' +
          '<div><div style="font-size:.8rem">' + UI.escape(item.message) + '</div>' +
          '<div class="text-muted-sm" style="font-size:.68rem">' + UI.escape(UI.relativeTime(item.createdAt)) + '</div></div></div>'
        );
      })
      .join('');
  };

  window.Dash = Dash;
})();
