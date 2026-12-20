/* ==========================================================================
   AgriChain dashboard framework
   Shared boot, rendering and table helpers used by every role workspace.
   ========================================================================== */
(function () {
  'use strict';

  var Dashboard = {};
  var STAGE_OPTIONS = [
    { value: '', label: 'All stages' },
    { value: 'REGISTERED', label: 'Registered' },
    { value: 'COLLECTED', label: 'Collected' },
    { value: 'IN_TRANSIT', label: 'In transit' },
    { value: 'STORED', label: 'Stored' },
    { value: 'DISTRIBUTED', label: 'Distributed' },
    { value: 'RETAILED', label: 'Retailed' },
  ];

  function panelBody(panel) {
    return document.querySelector('#panel-' + panel + ' [data-panel-body]');
  }

  function loadingMarkup() {
    return (
      '<div class="text-center py-5">' +
      '<div class="spinner-border text-success" role="status" style="width:2.2rem;height:2.2rem"></div>' +
      '<p class="text-muted-sm mt-3 mb-0">Loading your workspace…</p></div>'
    );
  }

  function errorMarkup(error) {
    return (
      '<div class="card-panel"><div class="card-panel-body">' +
      UI.emptyState(
        'bi-cloud-slash',
        'Could not load your workspace',
        (error && error.message) || 'Please check that the backend is running and try again.',
        '<button class="btn btn-brand btn-sm mt-3" data-action="refresh"><i class="bi bi-arrow-clockwise"></i>Try again</button>'
      ) +
      '</div></div>'
    );
  }

  /**
   * Boots a role dashboard.
   * config = { role, title, subtitle, nav, initialPanel, load(ctx), render(panel, ctx), actions }
   */
  Dashboard.boot = function (config) {
    return Auth.guard([config.role]).then(function (user) {
      if (!user) return null;

      var nav = config.nav || [];
      var panels = document.getElementById('panels');
      if (!panels) return user;

      panels.innerHTML = nav
        .map(function (item) {
          return (
            '<section class="panel" id="panel-' + UI.escape(item.panel) + '">' +
            '<div data-panel-body>' + loadingMarkup() + '</div></section>'
          );
        })
        .join('');

      Auth.renderShell(user, {
        nav: nav,
        title: config.title,
        subtitle: config.subtitle,
        initialPanel: config.initialPanel || (nav[0] && nav[0].panel),
      });

      var ctx = { user: user, data: null, error: null, loading: false };

      var refresh = async function (options) {
        options = options || {};
        if (ctx.loading) return ctx.data;
        ctx.loading = true;
        if (options.showLoading) {
          nav.forEach(function (item) {
            var body = panelBody(item.panel);
            if (body) body.innerHTML = loadingMarkup();
          });
        }
        try {
          ctx.data = await config.load(ctx);
          ctx.error = null;
        } catch (error) {
          ctx.error = error;
          ctx.data = ctx.data || null;
        } finally {
          ctx.loading = false;
        }

        nav.forEach(function (item) {
          var body = panelBody(item.panel);
          if (!body) return;
          if (ctx.error && !ctx.data) {
            body.innerHTML = errorMarkup(ctx.error);
            return;
          }
          try {
            body.innerHTML = config.render(item.panel, ctx) || '';
          } catch (error) {
            body.innerHTML = errorMarkup(error);
          }
        });

        if (ctx.error) {
          UI.toast(ctx.error.message || 'Some dashboard data could not be loaded.', 'error');
        }
        if (config.afterRender) config.afterRender(ctx);
        return ctx.data;
      };

      ctx.refresh = refresh;

      panels.addEventListener('click', function (event) {
        var trigger = event.target.closest('[data-action]');
        if (!trigger || !panels.contains(trigger)) return;
        var name = trigger.getAttribute('data-action');
        if (name === 'refresh') {
          event.preventDefault();
          refresh({ showLoading: true });
          return;
        }
        var handler = config.actions && config.actions[name];
        if (!handler) return;
        event.preventDefault();

        var isButton = trigger.tagName === 'BUTTON';
        var original = isButton ? trigger.innerHTML : null;
        if (isButton) {
          trigger.disabled = true;
          trigger.innerHTML = '<span class="spinner-border spinner-border-sm"></span>';
        }
        Promise.resolve()
          .then(function () {
            return handler(trigger, ctx, refresh);
          })
          .catch(function (error) {
            UI.toast((error && error.message) || 'That action could not be completed.', 'error');
          })
          .finally(function () {
            if (isButton && trigger.isConnected) {
              trigger.disabled = false;
              trigger.innerHTML = original;
            }
          });
      });

      /* Client-side table search + filters (all data is already loaded). */
      function applyFilters(table) {
        if (!table) return;
        var search = document.querySelector('[data-search-for="' + table.id + '"]');
        var query = search ? search.value.trim().toLowerCase() : '';
        var selects = UI.$$('[data-filter-for="' + table.id + '"]');
        var filters = selects.map(function (select) {
          return { key: select.getAttribute('data-filter-key'), value: select.value };
        });
        UI.$$('tbody tr', table).forEach(function (row) {
          var matchesSearch = !query || row.textContent.toLowerCase().indexOf(query) !== -1;
          var matchesFilters = filters.every(function (filter) {
            if (!filter.value) return true;
            return row.getAttribute('data-filter-' + filter.key) === filter.value;
          });
          row.hidden = !(matchesSearch && matchesFilters);
        });
      }

      panels.addEventListener('input', function (event) {
        if (!event.target.matches('[data-search-for]')) return;
        applyFilters(document.getElementById(event.target.getAttribute('data-search-for')));
      });
      panels.addEventListener('change', function (event) {
        if (!event.target.matches('[data-filter-for]')) return;
        applyFilters(document.getElementById(event.target.getAttribute('data-filter-for')));
      });

      refresh({ showLoading: true });
      return user;
    });
  };

  /* ---------------------------------------------------------------------- */
  /* Rendering helpers                                                      */
  /* ---------------------------------------------------------------------- */

  Dashboard.pageHead = function (title, subtitle, actions) {
    return (
      '<div class="page-head"><div><h2>' + UI.escape(title) + '</h2>' +
      (subtitle ? '<p>' + UI.escape(subtitle) + '</p>' : '') +
      '</div>' + (actions ? '<div class="page-head-actions">' + actions + '</div>' : '') + '</div>'
    );
  };

  Dashboard.refreshButton = function (label) {
    return (
      '<button type="button" class="btn btn-outline-brand btn-sm" data-action="refresh">' +
      '<i class="bi bi-arrow-clockwise"></i>' + UI.escape(label || 'Refresh') + '</button>'
    );
  };

  Dashboard.scanButton = function () {
    return '<button type="button" class="btn btn-brand btn-sm" data-action="scan"><i class="bi bi-upc-scan"></i>Scan QR label</button>';
  };

  Dashboard.statGrid = function (cards, extraClass) {
    return (
      '<div class="stat-grid ' + UI.escape(extraClass || '') + '">' +
      (cards || [])
        .map(function (card) {
          return UI.statCard(card);
        })
        .join('') +
      '</div>'
    );
  };

  Dashboard.card = function (options) {
    options = options || {};
    return (
      '<div class="card-panel ' + UI.escape(options.className || '') + '">' +
      (options.title
        ? '<div class="card-panel-head"><div><h3>' + UI.escape(options.title) + '</h3>' +
          (options.subtitle ? '<p>' + UI.escape(options.subtitle) + '</p>' : '') +
          '</div>' + (options.actions || '') + '</div>'
        : '') +
      '<div class="card-panel-body ' + UI.escape(options.flush ? 'flush' : '') + '">' +
      (options.body || '') +
      '</div>' +
      (options.footer ? '<div class="card-panel-foot">' + options.footer + '</div>' : '') +
      '</div>'
    );
  };

  Dashboard.quantityIntegrity = function (initial, current) {
    var lost = Math.round((Number(initial) - Number(current)) * 1000) / 1000;
    var percent = Number(initial) > 0 ? Math.abs((lost / Number(initial)) * 100) : 0;
    return (
      '<div class="integrity-grid">' +
      '<div><span class="stat-label" style="margin:0">Registered</span><strong>' + UI.kg(initial) + '</strong></div>' +
      '<i class="bi bi-arrow-right"></i>' +
      '<div><span class="stat-label" style="margin:0">Current</span><strong>' + UI.kg(current) + '</strong></div>' +
      '<div class="integrity-diff ' + (lost > 0 ? 'neg' : 'zero') + '">' +
      '<span>' + (lost > 0 ? '−' + UI.num(lost) + ' kg' : 'No loss') + '</span>' +
      '<small>' + (lost > 0 ? UI.num(percent, 1) + '% difference' : 'quantities match') + '</small></div>' +
      '</div>'
    );
  };

  Dashboard.stageBars = function (counts) {
    var total = Object.keys(counts || {}).reduce(function (sum, key) {
      return sum + Number(counts[key] || 0);
    }, 0);
    if (!total) {
      return UI.emptyState('bi-bar-chart', 'No batches yet', 'Stage distribution will appear here.');
    }
    return (
      '<div class="stage-bars">' +
      STAGE_OPTIONS.filter(function (option) { return option.value; })
        .map(function (option) {
          var count = Number((counts || {})[option.value] || 0);
          var width = total ? Math.round((count / total) * 100) : 0;
          return (
            '<div class="stage-bar-row" data-stage="' + option.value + '">' +
            '<span class="label">' + UI.escape(option.label) + '</span>' +
            '<span class="bar"><span style="width:' + Math.max(width, count ? 2 : 0) + '%"></span></span>' +
            '<span class="value">' + count + '</span></div>'
          );
        })
        .join('') +
      '</div>'
    );
  };

  Dashboard.activityBars = function (days) {
    var max = Math.max.apply(
      null,
      (days || []).map(function (day) { return Number(day.count || 0); }).concat([1])
    );
    return (
      '<div class="mini-bars" title="Events recorded over the last 7 days">' +
      (days || [])
        .map(function (day) {
          var height = Math.max(6, Math.round((Number(day.count || 0) / max) * 100));
          return (
            '<div class="mini-bar ' + (day.count ? 'active' : '') + '" style="height:' + height + '%" ' +
            'title="' + UI.escape(UI.date(day.date)) + ': ' + UI.num(day.count, 0) + ' events"></div>'
          );
        })
        .join('') +
      '</div>'
    );
  };

  Dashboard.metricList = function (rows) {
    return (
      '<div class="metric-list">' +
      (rows || [])
        .map(function (row) {
          return (
            '<div class="row-line"><span>' + UI.escape(row.label) + '</span><span class="' +
            UI.escape(row.className || '') + '">' + (row.html || UI.escape(row.value || '—')) + '</span></div>'
          );
        })
        .join('') +
      '</div>'
    );
  };

  Dashboard.quickActions = function (items) {
    return (
      '<div class="quick-actions">' +
      (items || [])
        .map(function (item) {
          var tag = item.href ? 'a' : 'button';
          var attrs = item.href
            ? 'href="' + UI.escape(item.href) + '"'
            : 'type="button" data-action="' + UI.escape(item.action || '') + '"';
          return (
            '<' + tag + ' class="action-tile" ' + attrs + '>' +
            '<span class="action-icon"><i class="bi ' + UI.escape(item.icon || 'bi-arrow-right') + '"></i></span>' +
            '<span><strong>' + UI.escape(item.title) + '</strong>' +
            '<small>' + UI.escape(item.description || '') + '</small></span>' +
            '<i class="bi bi-chevron-right ms-auto"></i>' +
            '</' + tag + '>'
          );
        })
        .join('') +
      '</div>'
    );
  };

  /**
   * Renders a consistent card panel with a searchable/filterable table.
   * options.columns = [{ label, render(row), className }]
   * options.filters = [{ key, label, options:[{value,label}] }]
   * options.rowAttrs = function(row) -> string (must include data-filter-*)
   */
  Dashboard.table = function (options) {
    options = options || {};
    var id = options.id || 'table-' + Math.random().toString(36).slice(2, 8);
    var rows = options.rows || [];
    var columns = options.columns || [];
    var toolbar = '';

    if (options.search !== false || (options.filters && options.filters.length)) {
      toolbar = '<div class="table-toolbar">';
      if (options.search !== false) {
        toolbar +=
          '<div class="search-box"><i class="bi bi-search"></i>' +
          '<input class="form-control form-control-sm" type="search" placeholder="' +
          UI.escape(options.searchPlaceholder || 'Search…') + '" data-search-for="' + UI.escape(id) + '" ' +
          'aria-label="Search table"></div>';
      }
      (options.filters || []).forEach(function (filter) {
        toolbar +=
          '<select class="form-select form-select-sm" data-filter-for="' + UI.escape(id) + '" data-filter-key="' +
          UI.escape(filter.key) + '" aria-label="' + UI.escape(filter.label || 'Filter') + '">' +
          (filter.options || [])
            .map(function (option) {
              return '<option value="' + UI.escape(option.value) + '">' + UI.escape(option.label) + '</option>';
            })
            .join('') +
          '</select>';
      });
      if (options.toolbar) toolbar += options.toolbar;
      toolbar += '</div>';
    }

    var head = columns
      .map(function (column) {
        return '<th class="' + UI.escape(column.className || '') + '">' + UI.escape(column.label || '') + '</th>';
      })
      .join('');

    var body = rows.length
      ? rows
          .map(function (row, index) {
            var attrs = options.rowAttrs ? options.rowAttrs(row) : '';
            return (
              '<tr ' + attrs + '>' +
              columns
                .map(function (column) {
                  var value = column.render ? column.render(row, index) : UI.escape(row[column.key] || '');
                  return '<td class="' + UI.escape(column.className || '') + '">' + value + '</td>';
                })
                .join('') +
              '</tr>'
            );
          })
          .join('')
      : '<tr><td colspan="' + columns.length + '">' +
        UI.emptyState(options.emptyIcon || 'bi-inbox', options.emptyTitle || 'Nothing here yet', options.emptyMessage || '') +
        '</td></tr>';

    return (
      '<div class="card-panel ' + UI.escape(options.className || '') + '">' +
      (options.title
        ? '<div class="card-panel-head"><div><h3>' + UI.escape(options.title) + '</h3>' +
          (options.subtitle ? '<p>' + UI.escape(options.subtitle) + '</p>' : '') +
          '</div>' + (options.actions || '') + '</div>'
        : '') +
      toolbar +
      '<div class="table-wrap"><table class="table-modern" id="' + UI.escape(id) + '">' +
      '<thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table></div>' +
      (options.footer ? '<div class="card-panel-foot">' + options.footer + '</div>' : '') +
      '</div>'
    );
  };

  Dashboard.detailsButton = function (id, label) {
    if (!id) return '';
    return (
      '<button type="button" class="btn btn-ghost btn-sm" data-action="details" data-id="' + UI.escape(id) +
      '" title="Open batch history"><i class="bi bi-clock-history"></i>' + UI.escape(label || '') + '</button>'
    );
  };

  Dashboard.qrButton = function (produceId, name) {
    return (
      '<button type="button" class="btn btn-ghost btn-sm" data-action="qr" data-produce-id="' + UI.escape(produceId) +
      '" data-name="' + UI.escape(name || '') + '" title="Show QR label"><i class="bi bi-qr-code"></i></button>'
    );
  };

  Dashboard.trackLink = function (produceId) {
    return (
      '<a class="btn btn-ghost btn-sm" href="/track/' + encodeURIComponent(produceId) +
      '" target="_blank" rel="noopener" title="Open public verification page"><i class="bi bi-box-arrow-up-right"></i></a>'
    );
  };

  Dashboard.stageOptions = STAGE_OPTIONS;

  window.Dashboard = Dashboard;
})();
