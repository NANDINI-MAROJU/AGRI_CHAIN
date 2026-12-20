/* ==========================================================================
   AgriChain shared UI helpers: formatting, badges, modals, forms, QR, scanner
   ========================================================================== */
(function () {
  'use strict';

  var STAGE_LABELS = {
    REGISTERED: 'Registered',
    COLLECTED: 'Collected',
    IN_TRANSIT: 'In Transit',
    STORED: 'Stored',
    DISTRIBUTED: 'Distributed',
    RETAILED: 'Retailed',
  };

  var STAGE_ICONS = {
    REGISTERED: 'bi-flower1',
    COLLECTED: 'bi-box-seam',
    IN_TRANSIT: 'bi-truck',
    STORED: 'bi-building',
    DISTRIBUTED: 'bi-diagram-3',
    RETAILED: 'bi-shop',
  };

  var EVENT_LABELS = {
    REGISTERED: 'Produce registered on the blockchain',
    COLLECTED: 'Collected at the collection center',
    DISPATCHED: 'Dispatched for transport',
    DELIVERED: 'Delivery confirmed',
    STORED: 'Stored in the warehouse',
    DISTRIBUTED: 'Distributed to the retailer network',
    RETAILED: 'Received by the retailer',
  };

  var ROLE_LABELS = {
    admin: 'Administrator',
    farmer: 'Farmer',
    collection: 'Collection Center',
    transporter: 'Transporter',
    warehouse: 'Warehouse',
    distributor: 'Distributor',
    retailer: 'Retailer',
  };

  /* ---------------------------------------------------------------------- */
  /* Basics                                                                 */
  /* ---------------------------------------------------------------------- */

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function $$(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function escapeHtml(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function safe(value, fallback) {
    if (value === undefined || value === null || value === '') return fallback || '—';
    return escapeHtml(value);
  }

  function num(value, digits) {
    var n = Number(value);
    if (!Number.isFinite(n)) return '0';
    var d = digits === undefined ? 3 : digits;
    return n.toLocaleString('en-IN', { maximumFractionDigits: d });
  }

  function kg(value) {
    return num(value) + ' kg';
  }

  function signedKg(value) {
    var n = Number(value) || 0;
    if (n === 0) return '0 kg';
    return (n > 0 ? '+' : '') + num(n) + ' kg';
  }

  function money(value) {
    var n = Number(value);
    if (!Number.isFinite(n)) return '₹0';
    return '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  }

  function date(value, opts) {
    if (!value) return '—';
    var d = new Date(value);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-IN', opts || { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function dateTime(value) {
    if (!value) return '—';
    var d = new Date(value);
    if (Number.isNaN(d.getTime())) return '—';
    return (
      d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) +
      ', ' +
      d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
    );
  }

  function relativeTime(value) {
    if (!value) return '—';
    var then = new Date(value).getTime();
    if (Number.isNaN(then)) return '—';
    var seconds = Math.round((then - Date.now()) / 1000);
    var abs = Math.abs(seconds);
    var units = [
      ['year', 31536000],
      ['month', 2592000],
      ['day', 86400],
      ['hour', 3600],
      ['minute', 60],
    ];
    for (var i = 0; i < units.length; i += 1) {
      if (abs >= units[i][1]) {
        var amount = Math.round(seconds / units[i][1]);
        if (window.Intl && Intl.RelativeTimeFormat) {
          return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(amount, units[i][0]);
        }
        return Math.abs(amount) + ' ' + units[i][0] + (Math.abs(amount) === 1 ? '' : 's') + (amount < 0 ? ' ago' : '');
      }
    }
    return 'just now';
  }

  function initials(name) {
    return String(name || '?')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(function (part) {
        return part.charAt(0).toUpperCase();
      })
      .join('');
  }

  function shortHash(hash, size) {
    if (!hash) return '—';
    var s = size || 10;
    if (hash.length <= s * 2 + 2) return hash;
    return hash.slice(0, s + 2) + '…' + hash.slice(-6);
  }

  function shortAddress(address) {
    if (!address) return '';
    return address.slice(0, 6) + '…' + address.slice(-4);
  }

  function stageLabel(stage) {
    return STAGE_LABELS[stage] || stage || '—';
  }

  function stageIcon(stage) {
    return STAGE_ICONS[stage] || 'bi-circle';
  }

  function roleLabel(role) {
    return ROLE_LABELS[role] || role || '';
  }

  function eventLabel(type) {
    return EVENT_LABELS[type] || String(type || '').replace(/_/g, ' ').toLowerCase();
  }

  function stageBadge(stage, label) {
    return (
      '<span class="badge-stage" data-stage="' + escapeHtml(stage || '') + '">' +
      '<i class="bi ' + stageIcon(stage) + '"></i>' +
      escapeHtml(label || stageLabel(stage)) +
      '</span>'
    );
  }

  function txBadge(status) {
    var value = status || 'PENDING';
    var icon = value === 'CONFIRMED' || value === 'VERIFIED' ? 'bi-check-circle-fill' : value === 'FAILED' ? 'bi-x-circle-fill' : 'bi-clock-fill';
    return '<span class="tx-badge ' + escapeHtml(value) + '"><i class="bi ' + icon + '"></i>' + escapeHtml(value) + '</span>';
  }

  function blockchainBadge(status) {
    var value = status || 'PENDING';
    var cls = value === 'CONFIRMED' ? 'green' : value === 'FAILED' ? 'red' : 'amber';
    return '<span class="badge-soft ' + cls + '"><i class="bi bi-link-45deg"></i>' + escapeHtml(value) + '</span>';
  }

  function copyText(text, label) {
    var value = String(text || '');
    if (!value) return;
    var done = function () {
      toast('Copied to clipboard', 'success', label || 'Copied');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(value).then(done).catch(function () {
        fallbackCopy(value);
        done();
      });
    } else {
      fallbackCopy(value);
      done();
    }
  }

  function fallbackCopy(value) {
    var area = document.createElement('textarea');
    area.value = value;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand('copy');
    } catch (error) {
      /* ignore */
    }
    document.body.removeChild(area);
  }

  /* ---------------------------------------------------------------------- */
  /* Toasts                                                                 */
  /* ---------------------------------------------------------------------- */

  function toast(message, type, title) {
    var stack = $('#toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'toast-stack';
      stack.className = 'toast-stack';
      document.body.appendChild(stack);
    }
    var kind = type || 'info';
    var icons = {
      success: 'bi-check-circle-fill',
      error: 'bi-exclamation-octagon-fill',
      warning: 'bi-exclamation-triangle-fill',
      info: 'bi-info-circle-fill',
    };
    var titles = {
      success: 'Success',
      error: 'Something went wrong',
      warning: 'Heads up',
      info: 'Info',
    };
    var el = document.createElement('div');
    el.className = 'app-toast ' + kind;
    el.innerHTML =
      '<i class="bi ' + (icons[kind] || icons.info) + ' t-icon"></i>' +
      '<div class="flex-grow-1"><strong>' + escapeHtml(title || titles[kind]) + '</strong>' +
      '<p>' + escapeHtml(message) + '</p></div>' +
      '<button type="button" class="t-close" aria-label="Dismiss"><i class="bi bi-x-lg"></i></button>';
    stack.appendChild(el);
    var close = function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    };
    el.querySelector('.t-close').addEventListener('click', close);
    setTimeout(close, kind === 'error' ? 9000 : 5000);
    return el;
  }

  /* ---------------------------------------------------------------------- */
  /* Bootstrap modal helpers                                                */
  /* ---------------------------------------------------------------------- */

  function modalEl() {
    var el = document.createElement('div');
    el.className = 'modal fade app-modal';
    el.tabIndex = -1;
    el.setAttribute('aria-hidden', 'true');
    document.body.appendChild(el);
    return el;
  }

  function showModal(element) {
    var instance = window.bootstrap ? window.bootstrap.Modal.getOrCreateInstance(element) : null;
    if (instance) instance.show();
    return instance;
  }

  function hideModal(element) {
    if (!element) return;
    var instance = window.bootstrap ? window.bootstrap.Modal.getInstance(element) : null;
    if (instance) instance.hide();
    else if (element.parentNode) element.parentNode.removeChild(element);
  }

  /**
   * Generic modal. Returns { element, modal, close }.
   */
  function openModal(options) {
    options = options || {};
    var el = modalEl();
    el.innerHTML =
      '<div class="modal-dialog modal-dialog-centered ' + escapeHtml(options.size || 'modal-lg') + ' modal-dialog-scrollable">' +
      '<div class="modal-content">' +
      '<div class="modal-header">' +
      '<div><h5 class="modal-title">' + escapeHtml(options.title || 'Details') + '</h5>' +
      (options.subtitle ? '<div class="text-muted-sm">' + escapeHtml(options.subtitle) + '</div>' : '') +
      '</div>' +
      '<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>' +
      '</div>' +
      '<div class="modal-body">' + (options.body || '') + '</div>' +
      (options.footer ? '<div class="modal-footer">' + options.footer + '</div>' : '') +
      '</div></div>';

    var modal = showModal(el);
    var closed = false;
    var cleanup = function () {
      if (closed) return;
      closed = true;
      if (el.parentNode) el.parentNode.removeChild(el);
    };
    el.addEventListener('hidden.bs.modal', cleanup);
    if (!window.bootstrap) {
      el.classList.add('show');
      el.style.display = 'block';
    }
    if (options.onShown) options.onShown(el);
    return {
      element: el,
      close: function () {
        hideModal(el);
        setTimeout(cleanup, 350);
      },
    };
  }

  /**
   * Promise-based confirm dialog.
   */
  function confirm(options) {
    options = options || {};
    return new Promise(function (resolve) {
      var done = false;
      var settle = function (value) {
        if (done) return;
        done = true;
        resolve(value);
      };
      var modal = openModal({
        title: options.title || 'Please confirm',
        size: 'modal-md',
        body:
          '<div class="d-flex gap-3 align-items-start">' +
          '<div class="stat-icon ' + (options.danger ? 'red' : 'amber') + '" style="flex:0 0 44px">' +
          '<i class="bi ' + (options.icon || 'bi-exclamation-triangle') + '"></i></div>' +
          '<div><p class="mb-0" style="font-size:.9rem">' + escapeHtml(options.message || 'Are you sure?') + '</p>' +
          (options.note ? '<p class="text-muted-sm mt-2 mb-0">' + escapeHtml(options.note) + '</p>' : '') +
          '</div></div>',
        footer:
          '<button type="button" class="btn btn-outline-brand" data-bs-dismiss="modal">' +
          escapeHtml(options.cancelText || 'Cancel') +
          '</button>' +
          '<button type="button" class="btn ' + (options.danger ? 'btn-danger-soft' : 'btn-brand') + '" data-confirm>' +
          escapeHtml(options.confirmText || 'Confirm') +
          '</button>',
      });
      modal.element.querySelector('[data-confirm]').addEventListener('click', function () {
        settle(true);
        modal.close();
      });
      modal.element.addEventListener('hidden.bs.modal', function () {
        settle(false);
      });
      if (!window.bootstrap) {
        modal.element.querySelectorAll('[data-bs-dismiss="modal"]').forEach(function (button) {
          button.addEventListener('click', function () {
            settle(false);
            modal.close();
          });
        });
      }
    });
  }

  /* ---------------------------------------------------------------------- */
  /* Form builder                                                           */
  /* ---------------------------------------------------------------------- */

  function fieldHtml(field, index) {
    var id = 'ff-' + index + '-' + Math.random().toString(36).slice(2, 7);
    var name = field.name;
    var required = field.required ? ' required' : '';
    var disabled = field.disabled ? ' disabled' : '';
    var col = field.col || 12;
    var label =
      field.type === 'hidden'
        ? ''
        : '<label class="form-label" for="' + id + '">' + escapeHtml(field.label || name) +
          (field.required ? ' <span style="color:var(--red)">*</span>' : '') + '</label>';
    var help = field.help ? '<div class="form-text">' + escapeHtml(field.help) + '</div>' : '';
    var control = '';
    var value = field.value === undefined || field.value === null ? '' : field.value;

    if (field.type === 'hidden') {
      return '<input type="hidden" name="' + escapeHtml(name) + '" value="' + escapeHtml(value) + '">';
    }

    if (field.type === 'select') {
      var options = (field.options || [])
        .map(function (option) {
          var optionValue = typeof option === 'string' ? option : option.value;
          var optionLabel = typeof option === 'string' ? option : option.label;
          return (
            '<option value="' + escapeHtml(optionValue) + '"' +
            (String(optionValue) === String(value) ? ' selected' : '') + '>' +
            escapeHtml(optionLabel) + '</option>'
          );
        })
        .join('');
      if (field.placeholder) {
        options =
          '<option value=""' + (value === '' ? ' selected' : '') + '>' + escapeHtml(field.placeholder) + '</option>' +
          options;
      }
      control =
        '<select class="form-select" id="' + id + '" name="' + escapeHtml(name) + '"' + required + disabled + '>' +
        options + '</select>';
    } else if (field.type === 'textarea') {
      control =
        '<textarea class="form-control" id="' + id + '" name="' + escapeHtml(name) + '" rows="' +
        (field.rows || 2) + '"' + required + disabled +
        (field.maxlength ? ' maxlength="' + field.maxlength + '"' : '') +
        ' placeholder="' + escapeHtml(field.placeholder || '') + '">' + escapeHtml(value) + '</textarea>';
    } else if (field.type === 'checkbox') {
      control =
        '<div class="form-check form-switch"><input class="form-check-input" type="checkbox" role="switch" id="' + id +
        '" name="' + escapeHtml(name) + '"' + (value ? ' checked' : '') + disabled + '>' +
        '<label class="form-check-label" for="' + id + '" style="font-size:.84rem">' +
        escapeHtml(field.checkboxLabel || field.label || '') + '</label></div>';
    } else if (field.type === 'quantity') {
      control =
        '<div class="input-group"><input class="form-control quantity-input" type="number" step="' +
        (field.step || '0.001') + '" min="' + (field.min !== undefined ? field.min : '0.001') + '"' +
        (field.max !== undefined ? ' max="' + field.max + '"' : '') +
        ' id="' + id + '" name="' + escapeHtml(name) + '" value="' + escapeHtml(value) + '"' +
        required + disabled + ' placeholder="' + escapeHtml(field.placeholder || '0.000') + '">' +
        '<span class="input-group-text">kg</span></div>' +
        '<div class="quantity-preview mt-2" data-quantity-preview="' + escapeHtml(name) + '">' +
        '<span class="text-muted-sm">Enter a quantity to preview the difference</span></div>';
    } else {
      var inputType = field.type || 'text';
      control =
        '<input class="form-control" type="' + inputType + '" id="' + id + '" name="' + escapeHtml(name) + '"' +
        ' value="' + escapeHtml(value) + '"' +
        (field.placeholder ? ' placeholder="' + escapeHtml(field.placeholder) + '"' : '') +
        (field.min !== undefined ? ' min="' + field.min + '"' : '') +
        (field.max !== undefined ? ' max="' + field.max + '"' : '') +
        (field.step ? ' step="' + field.step + '"' : '') +
        (field.maxlength ? ' maxlength="' + field.maxlength + '"' : '') +
        (field.autocomplete ? ' autocomplete="' + escapeHtml(field.autocomplete) + '"' : '') +
        (field.pattern ? ' pattern="' + escapeHtml(field.pattern) + '"' : '') +
        required + disabled + '>';
    }

    return (
      '<div class="col-md-' + col + (field.type === 'hidden' ? '' : ' mb-3') + '">' +
      label + control + help + '</div>'
    );
  }

  /**
   * Opens a validated form in a modal.
   * options.fields -> [{ name, label, type, ... }]
   * options.onSubmit(data, helpers) -> promise
   */
  function openForm(options) {
    options = options || {};
    var fields = options.fields || [];
    var id = 'form-' + Math.random().toString(36).slice(2, 9);
    var body =
      '<form id="' + id + '" novalidate>' +
      (options.intro ? '<p class="text-muted-sm mb-3">' + escapeHtml(options.intro) + '</p>' : '') +
      '<div class="alert alert-danger py-2 px-3 d-none" data-form-error style="font-size:.8rem"></div>' +
      '<div class="row">' + fields.map(fieldHtml).join('') + '</div>' +
      '</form>';
    var footer =
      '<button type="button" class="btn btn-outline-brand" data-bs-dismiss="modal">Cancel</button>' +
      '<button type="submit" form="' + id + '" class="btn ' + (options.submitClass || 'btn-brand') + '" data-submit>' +
      '<i class="bi ' + (options.submitIcon || 'bi-check2') + '"></i>' +
      escapeHtml(options.submitText || 'Save') +
      '</button>';

    var modal = openModal({
      title: options.title || 'Form',
      subtitle: options.subtitle,
      body: body,
      footer: footer,
      size: options.size || 'modal-lg',
    });

    var form = modal.element.querySelector('#' + id);
    var errorBox = form.querySelector('[data-form-error]');
    var button = modal.element.querySelector('[data-submit]');

    // Quantity previews.
    fields.forEach(function (field) {
      if (field.type !== 'quantity') return;
      var input = form.querySelector('[name="' + field.name + '"]');
      var preview = form.querySelector('[data-quantity-preview="' + field.name + '"]');
      if (!input || !preview) return;
      var update = function () {
        var value = parseFloat(input.value);
        var previous = Number(field.previousQuantity);
        if (!Number.isFinite(value)) {
          preview.innerHTML = '<span class="text-muted-sm">Enter a quantity to preview the difference</span>';
          return;
        }
        var delta = Math.round((value - previous) * 1000) / 1000;
        preview.innerHTML =
          '<div class="d-flex align-items-center gap-2 flex-wrap">' +
          '<span>Previous <strong>' + num(previous) + ' kg</strong></span>' +
          '<i class="bi bi-arrow-right"></i>' +
          '<span>New <strong>' + num(value) + ' kg</strong></span>' +
          '<span class="qty-pill ' + (delta < 0 ? 'neg' : delta === 0 ? 'zero' : '') + '">' +
          (delta === 0 ? 'No change' : signedKg(delta)) + '</span></div>';
      };
      input.addEventListener('input', update);
      update();
    });

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      errorBox.classList.add('d-none');
      form.classList.add('was-validated');
      if (!form.checkValidity()) {
        var firstInvalid = form.querySelector(':invalid');
        if (firstInvalid) firstInvalid.focus();
        return;
      }

      var data = {};
      fields.forEach(function (field) {
        if (field.type === 'hidden') return;
        var input = form.querySelector('[name="' + field.name + '"]');
        if (!input) return;
        if (field.type === 'checkbox') {
          data[field.name] = input.checked;
          return;
        }
        var value = input.value;
        if (field.type === 'number' || field.type === 'quantity') {
          data[field.name] = value === '' ? null : Number(value);
        } else if (field.type === 'datetime-local') {
          data[field.name] = value ? new Date(value).toISOString() : null;
        } else {
          data[field.name] = typeof value === 'string' ? value.trim() : value;
        }
      });
      fields.forEach(function (field) {
        if (field.type === 'hidden') data[field.name] = field.value;
      });

      button.disabled = true;
      var original = button.innerHTML;
      button.innerHTML = '<span class="spinner-border spinner-border-sm"></span>Saving…';

      try {
        var result = await options.onSubmit(data, {
          modal: modal,
          form: form,
          button: button,
          showError: function (message) {
            errorBox.textContent = message;
            errorBox.classList.remove('d-none');
            errorBox.scrollIntoView({ block: 'nearest' });
          },
        });
        modal.close();
        if (options.successMessage) {
          toast(typeof options.successMessage === 'function' ? options.successMessage(result) : options.successMessage, 'success');
        }
        if (options.onSuccess) options.onSuccess(result);
      } catch (error) {
        errorBox.textContent = error.message || 'Could not save. Please try again.';
        errorBox.classList.remove('d-none');
        button.disabled = false;
        button.innerHTML = original;
      }
    });

    var firstInput = form.querySelector('input:not([type=hidden]), select, textarea');
    if (firstInput) setTimeout(function () { firstInput.focus(); }, 250);
    return modal;
  }

  /* ---------------------------------------------------------------------- */
  /* Timeline, quantities and verification                                  */
  /* ---------------------------------------------------------------------- */

  function detailRows(event) {
    var details = event.details || {};
    var rows = [];
    var add = function (label, value) {
      if (value === undefined || value === null || value === '' || value === false) return;
      rows.push(
        '<span class="badge-soft" style="font-weight:600"><i class="bi bi-dot"></i>' +
        escapeHtml(label) + ': ' + escapeHtml(value) + '</span>'
      );
    };
    if (details.quality) add('Quality', details.quality);
    if (details.qualityStatus) add('Condition', details.qualityStatus);
    if (details.collectionCenter) add('Center', details.collectionCenter);
    if (details.weightDifference !== undefined && Number(details.weightDifference) !== 0) {
      add('Weight difference', num(details.weightDifference) + ' kg');
    }
    if (details.vehicleNumber) add('Vehicle', details.vehicleNumber);
    if (details.driverName) add('Driver', details.driverName);
    if (details.source) add('From', details.source);
    if (details.destination) add('To', details.destination);
    if (details.quantityLoaded !== undefined) add('Loaded', num(details.quantityLoaded) + ' kg');
    if (details.quantityDelivered !== undefined) add('Delivered', num(details.quantityDelivered) + ' kg');
    if (details.quantityReceived !== undefined) add('Received', num(details.quantityReceived) + ' kg');
    if (details.warehouseName) add('Warehouse', details.warehouseName);
    if (details.storageConditions) add('Storage', details.storageConditions);
    if (details.temperature !== undefined && details.temperature !== null) add('Temperature', details.temperature + ' °C');
    if (details.humidity !== undefined && details.humidity !== null) add('Humidity', details.humidity + ' %');
    if (details.distributionQuantity !== undefined) add('Distributed', num(details.distributionQuantity) + ' kg');
    if (details.retainedQuantity !== undefined && Number(details.retainedQuantity) > 0) {
      add('Retained', num(details.retainedQuantity) + ' kg');
    }
    if (details.distributorName) add('Distributor', details.distributorName);
    if (details.shopName) add('Shop', details.shopName);
    if (details.availableForConsumers !== undefined) {
      add('Available to consumers', details.availableForConsumers ? 'Yes' : 'No');
    }
    if (details.pricePerKg !== undefined && details.pricePerKg !== null && details.pricePerKg !== '') {
      add('Price/kg', money(details.pricePerKg));
    }
    if (details.totalPrice !== undefined && details.totalPrice !== null && details.totalPrice !== '') {
      add('Total', money(details.totalPrice));
    }
    if (details.orderNumber) add('Order', details.orderNumber);
    if (details.purchaseQuantity !== undefined && details.purchaseQuantity !== null) {
      add('Purchased', num(details.purchaseQuantity) + ' kg');
    }
    if (details.purchaseAmount !== undefined && details.purchaseAmount !== null) {
      add('Sale amount', money(details.purchaseAmount));
    }
    if (details.remainingQuantity !== undefined && details.remainingQuantity !== null) {
      add('Remaining', num(details.remainingQuantity) + ' kg');
    }
    if (details.paymentMethod) add('Payment (demo)', details.paymentMethod);
    return rows;
  }

  function timeline(events, options) {
    options = options || {};
    if (!events || !events.length) {
      return emptyState('bi-clock-history', 'No supply-chain records yet', 'Events will appear here as the batch moves through the chain.');
    }
    return (
      '<ol class="timeline">' +
      events
        .map(function (event) {
          var delta = Number(event.quantityDelta);
          if (!Number.isFinite(delta)) delta = Number(event.updatedQuantity) - Number(event.previousQuantity);
          var deltaClass = delta < 0 ? 'neg' : delta === 0 ? 'zero' : '';
          var meta = [
            dateTime(event.occurredAt),
            event.responsibleOrganization || event.responsibleName,
            event.responsibleRoleLabel || roleLabel(event.responsibleRole),
          ]
            .filter(Boolean)
            .join(' · ');
          var details = detailRows(event);
          var txLink = event.txHash
            ? '<button type="button" class="hash-link" data-copy="' + escapeHtml(event.txHash) + '" title="Copy transaction hash">' +
              '<i class="bi bi-link-45deg"></i>' + shortHash(event.txHash) + '</button>' +
              '<button type="button" class="copy-inline" data-copy="' + escapeHtml(event.txHash) + '" title="Copy transaction hash"><i class="bi bi-clipboard"></i></button>'
            : '';
          return (
            '<li class="timeline-item" data-stage="' + escapeHtml(event.stage) + '">' +
            '<div class="timeline-dot"><i class="bi ' + stageIcon(event.stage) + '"></i></div>' +
            '<div class="timeline-head"><div><h4>' + escapeHtml(eventLabel(event.eventType)) + '</h4>' +
            '<div class="timeline-meta">' + escapeHtml(meta || 'Supply-chain participant') + '</div></div>' +
            stageBadge(event.stage, event.stageLabel) + '</div>' +
            (event.location ? '<div class="timeline-body"><span class="location"><i class="bi bi-geo-alt"></i> ' + escapeHtml(event.location) + '</span></div>' : '') +
            '<div class="timeline-qty">' +
            '<span class="qty-pill">' + num(event.previousQuantity) + ' kg</span>' +
            '<i class="bi bi-arrow-right text-muted" style="font-size:.7rem"></i>' +
            '<span class="qty-pill">' + num(event.updatedQuantity) + ' kg</span>' +
            '<span class="qty-pill ' + deltaClass + '">' + (delta === 0 ? 'no change' : signedKg(delta)) + '</span>' +
            '</div>' +
            (details.length ? '<div class="d-flex flex-wrap gap-1 mt-2">' + details.join('') + '</div>' : '') +
            (event.remarks ? '<div class="timeline-body mt-2"><i class="bi bi-chat-left-text"></i> ' + escapeHtml(event.remarks) + '</div>' : '') +
            (event.txStatus
              ? '<div class="timeline-tx">' + txBadge(event.txStatus) +
                (event.blockNumber ? '<span>Block #' + num(event.blockNumber, 0) + '</span>' : '') +
                txLink +
                (event.errorMessage ? '<span style="color:var(--red)">' + escapeHtml(event.errorMessage) + '</span>' : '') +
                '</div>'
              : '') +
            '</li>'
          );
        })
        .join('') +
      '</ol>'
    );
  }

  function quantityTrailTable(rows, unit) {
    if (!rows || !rows.length) return emptyState('bi-table', 'No quantity records', 'Quantity updates will appear after each stage.');
    var u = unit || 'kg';
    return (
      '<div class="table-wrap"><table class="qty-table"><thead><tr>' +
      '<th>Step</th><th>Event</th><th>Previous</th><th>Recorded</th><th>Difference</th><th>Recorded on</th>' +
      '</tr></thead><tbody>' +
      rows
        .map(function (row) {
          var delta = Number(row.delta !== undefined ? row.delta : row.quantity - row.previousQuantity);
          return (
            '<tr><td>#' + num(row.sequence, 0) + '</td>' +
            '<td><span class="badge-stage" data-stage="' + escapeHtml(row.stage) + '">' + escapeHtml(row.stageLabel || stageLabel(row.stage)) + '</span></td>' +
            '<td>' + num(row.previousQuantity) + ' ' + u + '</td>' +
            '<td><strong>' + num(row.quantity) + ' ' + u + '</strong></td>' +
            '<td class="' + (delta < 0 ? 'delta-neg' : 'delta-zero') + '">' + (delta === 0 ? '—' : signedKg(delta)) + '</td>' +
            '<td class="text-muted-sm">' + date(row.date) + '</td></tr>'
          );
        })
        .join('') +
      '</tbody></table></div>'
    );
  }

  function stepper(stageProgress) {
    if (!stageProgress) return '';
    return (
      '<div class="stepper">' +
      stageProgress
        .map(function (step) {
          return (
            '<div class="stepper-step ' + (step.completed ? 'completed ' : '') + (step.current ? 'current' : '') + '">' +
            '<div class="label"><i class="bi ' + stageIcon(step.stage) + '"></i>' + escapeHtml(stageLabel(step.stage)) + '</div>' +
            '<small>' + (step.current ? 'Current stage' : step.completed ? 'Completed' : 'Pending') + '</small>' +
            '</div>'
          );
        })
        .join('') +
      '</div>'
    );
  }

  function verificationBanner(verification) {
    var v = verification || {};
    var status = (v.status || 'UNAVAILABLE').toUpperCase();
    var cls = status === 'VERIFIED' ? 'verified' : status === 'FAILED' ? 'failed' : 'unavailable';
    var icon = status === 'VERIFIED' ? 'bi-patch-check-fill' : status === 'FAILED' ? 'bi-shield-x' : 'bi-cloud-slash';
    var title =
      status === 'VERIFIED'
        ? 'Blockchain verified'
        : status === 'FAILED'
          ? 'Verification failed'
          : 'Blockchain verification unavailable';
    var description =
      status === 'VERIFIED'
        ? 'Every record in this journey matches its immutable on-chain hash.'
        : v.reason || 'The blockchain node could not be reached. Database records are still shown below.';
    var checks = v.counts || {};
    var detail = '';
    if (status !== 'UNAVAILABLE' && checks.chainEvents !== undefined) {
      detail =
        '<div class="verify-detail">' +
        '<i class="bi bi-link-45deg"></i> ' + num(checks.chainEvents, 0) + ' on-chain events · ' +
        num(checks.confirmedEvents, 0) + ' confirmed records · ' +
        (v.chain && v.chain.chainValid ? 'hash chain intact' : 'hash chain not validated') +
        '</div>';
    }
    return (
      '<div class="verify-banner ' + cls + '">' +
      '<div class="icon"><i class="bi ' + icon + '"></i></div>' +
      '<div class="flex-grow-1"><h4>' + escapeHtml(title) + '</h4><p>' + escapeHtml(description) + '</p>' +
      detail + '</div>' +
      '<div class="text-end">' + txBadge(status) + '</div>' +
      '</div>'
    );
  }

  /* ---------------------------------------------------------------------- */
  /* QR code + scanner                                                      */
  /* ---------------------------------------------------------------------- */

  function qrUrl(produceId, size) {
    return '/api/qr/' + encodeURIComponent(produceId) + '?size=' + (size || 440);
  }

  function openQr(produceId, name) {
    var trackUrl = window.location.origin + '/track/' + encodeURIComponent(produceId);
    var modal = openModal({
      title: 'QR label',
      subtitle: name || produceId,
      size: 'modal-md',
      body:
        '<div class="qr-panel">' +
        '<div class="qr-frame"><img src="' + qrUrl(produceId, 380) + '" alt="QR code for ' + escapeHtml(produceId) + '" width="190" height="190"></div>' +
        '<div class="mt-3"><span class="track-id-chip" style="background:var(--green-50);border-color:var(--line);color:var(--forest-800)">' +
        '<i class="bi bi-upc-scan"></i>' + escapeHtml(produceId) + '</span></div>' +
        '<div class="qr-url">' + escapeHtml(trackUrl) + '</div>' +
        '<div class="qr-actions">' +
        '<a class="btn btn-brand btn-sm" href="' + qrUrl(produceId, 700) + '&download=1" download="' + escapeHtml(produceId) + '-qr.png">' +
        '<i class="bi bi-download"></i>Download PNG</a>' +
        '<button type="button" class="btn btn-outline-brand btn-sm" data-copy="' + escapeHtml(trackUrl) + '">' +
        '<i class="bi bi-clipboard"></i>Copy link</button>' +
        '<a class="btn btn-soft btn-sm" href="/track/' + encodeURIComponent(produceId) + '" target="_blank" rel="noopener">' +
        '<i class="bi bi-box-arrow-up-right"></i>Open page</a>' +
        '</div></div>',
    });
    return modal;
  }

  function extractProduceId(text) {
    if (!text) return null;
    var match = String(text).match(/AGRI-\d{4}-[A-Z0-9]{4,10}/i);
    if (match) return match[0].toUpperCase();
    var clean = String(text).trim().toUpperCase();
    return /^AGRI-\d{4}-[A-Z0-9]{4,10}$/.test(clean) ? clean : null;
  }

  function openScanner(onResult) {
    if (!window.Html5Qrcode) {
      toast('The QR scanner library could not be loaded.', 'error');
      return;
    }
    var scanner = null;
    var stopped = false;
    var modal = openModal({
      title: 'Scan a produce QR label',
      subtitle: 'Point your camera at the QR code on the produce label',
      size: 'modal-md',
      body:
        '<div class="scanner-shell"><div id="scanner-region"></div></div>' +
        '<div class="scanner-hint" data-scan-hint>Starting camera…</div>' +
        '<div class="scanner-file">' +
        '<label class="form-label">Or upload a QR image</label>' +
        '<input type="file" class="form-control form-control-sm" accept="image/*" data-scan-file>' +
        '</div>' +
        '<div class="alert alert-warning py-2 px-3 mt-3 mb-0 d-none" data-scan-error style="font-size:.78rem"></div>',
      onShown: function (el) {
        var hint = el.querySelector('[data-scan-hint]');
        var errorBox = el.querySelector('[data-scan-error]');
        var regionId = 'scanner-region';
        scanner = new window.Html5Qrcode(regionId, { verbose: false });

        var handle = function (decodedText) {
          var produceId = extractProduceId(decodedText);
          if (!produceId) {
            hint.textContent = 'That QR code is not an AgriChain produce label.';
            return;
          }
          stop().then(function () {
            modal.close();
            onResult(produceId);
          });
        };

        scanner
          .start(
            { facingMode: 'environment' },
            { fps: 10, qrbox: { width: 230, height: 230 } },
            handle,
            function () { /* per-frame decode errors are normal */ }
          )
          .then(function () {
            hint.textContent = 'Scanning… hold the QR code inside the box.';
          })
          .catch(function (error) {
            hint.textContent = 'Camera unavailable — upload a QR image instead.';
            errorBox.textContent = (error && error.message) || 'Could not start the camera.';
            errorBox.classList.remove('d-none');
          });

        el.querySelector('[data-scan-file]').addEventListener('change', function (event) {
          var file = event.target.files && event.target.files[0];
          if (!file) return;
          hint.textContent = 'Reading image…';
          errorBox.classList.add('d-none');
          // scanFile() refuses to run while the camera loop is active.
          stop()
            .then(function () {
              return scanner.scanFile(file, true);
            })
            .then(function (decodedText) {
              handle(decodedText);
            })
            .catch(function () {
              hint.textContent = 'No QR code was found in that image.';
            });
        });
      },
    });

    function stop() {
      if (stopped) return Promise.resolve();
      stopped = true;
      if (!scanner) return Promise.resolve();
      return scanner
        .stop()
        .then(function () {
          scanner.clear();
        })
        .catch(function () { /* already stopped */ });
    }

    modal.element.addEventListener('hidden.bs.modal', function () {
      stop();
    });
    return modal;
  }

  /* ---------------------------------------------------------------------- */
  /* Small render helpers                                                   */
  /* ---------------------------------------------------------------------- */

  function statCard(options) {
    var color = options.color ? ' ' + options.color : '';
    return (
      '<div class="stat-card">' +
      '<div class="stat-top"><span class="stat-label" style="margin-top:0">' + escapeHtml(options.label) + '</span>' +
      '<span class="stat-icon' + color + '"><i class="bi ' + (options.icon || 'bi-graph-up') + '"></i></span></div>' +
      '<div class="stat-value">' + options.value + (options.suffix ? ' <small>' + escapeHtml(options.suffix) + '</small>' : '') + '</div>' +
      (options.foot ? '<div class="stat-foot ' + (options.footClass || '') + '">' + options.foot + '</div>' : '') +
      '</div>'
    );
  }

  function emptyState(icon, title, message, action) {
    return (
      '<div class="empty-state"><div class="icon-circle"><i class="bi ' + (icon || 'bi-inbox') + '"></i></div>' +
      '<h4>' + escapeHtml(title || 'Nothing here yet') + '</h4>' +
      '<p>' + escapeHtml(message || '') + '</p>' + (action || '') + '</div>'
    );
  }

  function loadingRows(columns, rows) {
    var count = rows || 4;
    var output = '';
    for (var i = 0; i < count; i += 1) {
      output += '<tr><td colspan="' + (columns || 5) + '"><div class="skeleton skeleton-line"></div></td></tr>';
    }
    return output;
  }

  function skeletonCards(count) {
    var output = '';
    for (var i = 0; i < (count || 4); i += 1) {
      output += '<div class="skeleton skeleton-card"></div>';
    }
    return output;
  }

  /* Delegated copy buttons. */
  document.addEventListener('click', function (event) {
    var target = event.target.closest('[data-copy]');
    if (!target) return;
    event.preventDefault();
    copyText(target.getAttribute('data-copy'));
  });

  window.UI = {
    $: $,
    $$: $$,
    escape: escapeHtml,
    safe: safe,
    num: num,
    kg: kg,
    signedKg: signedKg,
    money: money,
    date: date,
    dateTime: dateTime,
    relativeTime: relativeTime,
    initials: initials,
    shortHash: shortHash,
    shortAddress: shortAddress,
    stageLabel: stageLabel,
    stageIcon: stageIcon,
    roleLabel: roleLabel,
    eventLabel: eventLabel,
    stageBadge: stageBadge,
    txBadge: txBadge,
    blockchainBadge: blockchainBadge,
    copyText: copyText,
    toast: toast,
    confirm: confirm,
    openModal: openModal,
    openForm: openForm,
    hideModal: hideModal,
    timeline: timeline,
    detailRows: detailRows,
    quantityTrailTable: quantityTrailTable,
    stepper: stepper,
    verificationBanner: verificationBanner,
    openQr: openQr,
    qrUrl: qrUrl,
    openScanner: openScanner,
    extractProduceId: extractProduceId,
    statCard: statCard,
    emptyState: emptyState,
    loadingRows: loadingRows,
    skeletonCards: skeletonCards,
  };
})();
