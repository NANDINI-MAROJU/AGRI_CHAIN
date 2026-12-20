/* ==========================================================================
   AgriChain stage forms
   One shared definition per supply-chain transition. Every form posts to the
   real API, which anchors the record with a Hardhat transaction.
   ========================================================================== */
(function () {
  'use strict';

  var Stages = {};

  function user() {
    return (window.Auth && Auth.user) || {};
  }

  function nowLocal() {
    var date = new Date();
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 16);
  }

  function plusDaysLocal(days) {
    var date = new Date();
    date.setDate(date.getDate() + days);
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 16);
  }

  function num(value, fallback) {
    var parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function txMessage(result, fallback) {
    var tx = result && result.data && result.data.blockchain && result.data.blockchain.txHash;
    if (tx) return 'Recorded on-chain · ' + tx.slice(0, 12) + '…';
    return fallback || 'Supply-chain record saved.';
  }

  function stageIntro(product, nextLabel) {
    return (
      'This records "' + nextLabel + '" for ' + product.name + ' (' + product.produceId + ') as a real ' +
      'transaction on the supply-chain smart contract. The record is append-only and cannot be edited later.'
    );
  }

  function openStageForm(options) {
    return UI.openForm({
      title: options.title,
      subtitle: options.product ? options.product.name + ' · ' + options.product.produceId : '',
      intro: options.intro,
      submitText: options.submitText || 'Record on blockchain',
      submitIcon: 'bi-link-45deg',
      fields: options.fields,
      onSubmit: async function (data) {
        var response = await API.post(options.path, data);
        UI.toast(txMessage(response), 'success', 'Blockchain transaction');
        if (options.onDone) options.onDone(response);
        return response;
      },
    });
  }

  /* ---------------------------------------------------------------------- */
  /* Farmer                                                                 */
  /* ---------------------------------------------------------------------- */

  Stages.openRegister = function (onDone) {
    var me = user();
    return UI.openForm({
      title: 'Register a produce batch',
      subtitle: 'Create the genesis record on the blockchain',
      intro:
        'A unique Produce ID and QR label are generated automatically. The registration is hashed and written to the smart contract.',
      submitText: 'Register batch',
      submitIcon: 'bi-flower1',
      fields: [
        { name: 'name', label: 'Produce name', required: true, placeholder: 'e.g. Basmati Rice', maxlength: 120, col: 6 },
        {
          name: 'category',
          label: 'Category',
          type: 'select',
          required: true,
          value: 'Grains',
          options: ['Grains', 'Vegetables', 'Fruits', 'Pulses', 'Spices', 'Oilseeds', 'Dairy', 'Other'],
          col: 6,
        },
        {
          name: 'initialQuantity',
          label: 'Initial quantity',
          type: 'quantity',
          required: true,
          previousQuantity: 0,
          value: 1000,
          min: 0.001,
          max: 10000000,
          help: 'Quantity recorded at harvest. Later stages can record differences.',
          col: 6,
        },
        {
          name: 'pricePerKg',
          label: 'Price per kg (₹)',
          type: 'number',
          required: true,
          value: 0,
          min: 0,
          step: '0.01',
          placeholder: 'e.g. 45.00',
          help: 'Farm-gate price for this batch.',
          col: 6,
        },
        {
          name: 'harvestDate',
          label: 'Harvest date',
          type: 'date',
          required: true,
          value: new Date().toISOString().slice(0, 10),
          max: new Date().toISOString().slice(0, 10),
          col: 6,
        },
        {
          name: 'farmLocation',
          label: 'Farm location',
          required: true,
          value: me.address || '',
          placeholder: 'Village, district, state',
          maxlength: 200,
          col: 12,
        },
        { name: 'quality', label: 'Quality grade', placeholder: 'e.g. Grade A / Organic', maxlength: 120, col: 6 },
        { name: 'farmerName', label: 'Farmer name on label', value: me.name || '', maxlength: 120, col: 6 },
        {
          name: 'description',
          label: 'Description / notes',
          type: 'textarea',
          maxlength: 1000,
          placeholder: 'Growing method, variety, handling notes…',
          col: 12,
        },
      ],
      onSubmit: async function (data) {
        var response = await API.post('/products', data);
        var product = response.data.product;
        if (response.warning) {
          UI.toast(response.warning, 'warning', 'Blockchain registration failed');
        } else {
          UI.toast('Batch ' + product.produceId + ' registered on-chain.', 'success', 'Batch registered');
          if (product.produceId) {
            setTimeout(function () {
              UI.openQr(product.produceId, product.name);
            }, 300);
          }
        }
        if (onDone) onDone(response);
        return response;
      },
    });
  };

  Stages.retryRegistration = function (product, onDone) {
    return UI.confirm({
      title: 'Retry blockchain registration?',
      message: 'The batch is stored in MongoDB but its registration transaction failed.',
      note: 'A new transaction will be sent to the smart contract for ' + product.produceId + '.',
      confirmText: 'Retry transaction',
      icon: 'bi-arrow-repeat',
    }).then(function (confirmed) {
      if (!confirmed) return null;
      return API.post('/blockchain/register', { produceId: product.produceId }).then(function (response) {
        var tx = response.data && response.data.event && response.data.event.txHash;
        UI.toast(tx ? 'Registration confirmed · ' + tx.slice(0, 12) + '…' : 'Registration confirmed.', 'success');
        if (onDone) onDone(response);
        return response;
      });
    });
  };

  /* ---------------------------------------------------------------------- */
  /* Collection center                                                      */
  /* ---------------------------------------------------------------------- */

  Stages.openCollection = function (product, onDone) {
    var me = user();
    var previous = num(product.currentQuantity, 0);
    return openStageForm({
      title: 'Record collection',
      product: product,
      intro: stageIntro(product, 'collected at the collection center'),
      submitText: 'Record collection',
      path: '/supply-chain/collection',
      onDone: onDone,
      fields: [
        { name: 'produceId', type: 'hidden', value: product.produceId },
        {
          name: 'receivedQuantity',
          label: 'Quantity received at center',
          type: 'quantity',
          required: true,
          previousQuantity: previous,
          value: previous,
          min: 0.001,
          max: previous,
          help: 'A lower value records a visible weight difference.',
          col: 6,
        },
        {
          name: 'location',
          label: 'Collection location',
          required: true,
          value: me.address || me.organization || '',
          placeholder: 'Collection center address',
          maxlength: 200,
          col: 6,
        },
        { name: 'quality', label: 'Quality observed', value: product.quality || '', maxlength: 120, col: 6 },
        { name: 'pricePerKg', label: 'Price per kg (₹)', type: 'number', value: num(product.pricePerKg, 0), min: 0, step: '0.01', help: 'Price at collection stage (can change).', col: 6 },
        { name: 'collectionDate', label: 'Collection date & time', type: 'datetime-local', value: nowLocal(), col: 6 },
        {
          name: 'remarks',
          label: 'Remarks',
          type: 'textarea',
          maxlength: 1000,
          placeholder: 'Moisture, grading, weighing notes…',
          col: 12,
        },
      ],
    });
  };

  /* ---------------------------------------------------------------------- */
  /* Transporter                                                            */
  /* ---------------------------------------------------------------------- */

  Stages.openDispatch = function (product, onDone) {
    var me = user();
    var previous = num(product.currentQuantity, 0);
    var source = product.currentLocation || product.farmLocation || '';
    return openStageForm({
      title: 'Dispatch shipment',
      product: product,
      intro: stageIntro(product, 'dispatched for transport'),
      submitText: 'Dispatch on blockchain',
      path: '/supply-chain/transport',
      onDone: onDone,
      fields: [
        { name: 'produceId', type: 'hidden', value: product.produceId },
        { name: 'vehicleNumber', label: 'Vehicle number', required: true, placeholder: 'e.g. MH-12-AB-1234', maxlength: 30, col: 6 },
        { name: 'destination', label: 'Destination', required: true, placeholder: 'Warehouse / distribution hub', maxlength: 200, col: 6 },
        { name: 'source', label: 'Source', value: source, maxlength: 200, col: 6 },
        { name: 'currentLocation', label: 'Current location', value: source, maxlength: 200, col: 6 },
        {
          name: 'quantityLoaded',
          label: 'Quantity loaded',
          type: 'quantity',
          required: true,
          previousQuantity: previous,
          value: previous,
          min: 0.001,
          max: previous,
          col: 6,
        },
        { name: 'pricePerKg', label: 'Price per kg (₹)', type: 'number', value: num(product.pricePerKg, 0), min: 0, step: '0.01', help: 'Price at dispatch stage.', col: 6 },
        { name: 'dispatchDate', label: 'Dispatch date & time', type: 'datetime-local', value: nowLocal(), col: 6 },
        { name: 'driverName', label: 'Driver name', value: me.name || '', maxlength: 80, col: 6 },
        { name: 'driverPhone', label: 'Driver phone', value: me.phone || '', maxlength: 20, col: 6 },
        {
          name: 'expectedDeliveryDate',
          label: 'Expected delivery',
          type: 'datetime-local',
          value: plusDaysLocal(1),
          col: 6,
        },
        {
          name: 'remarks',
          label: 'Remarks',
          type: 'textarea',
          maxlength: 1000,
          placeholder: 'Vehicle condition, loading notes…',
          col: 12,
        },
      ],
    });
  };

  Stages.openDelivery = function (transport, onDone) {
    var product = transport.product || {};
    var previous = num(transport.quantityLoaded, num(product.currentQuantity, 0));
    return openStageForm({
      title: 'Confirm delivery',
      product: { name: product.name || transport.produceId, produceId: transport.produceId },
      intro:
        'Confirm that shipment ' + transport.produceId + ' reached its destination. The delivery record is linked to the ' +
        'previous dispatch transaction by hash.',
      submitText: 'Confirm delivery',
      path: '/supply-chain/transport/deliver',
      onDone: onDone,
      fields: [
        { name: 'produceId', type: 'hidden', value: transport.produceId },
        {
          name: 'deliveredQuantity',
          label: 'Quantity delivered',
          type: 'quantity',
          required: true,
          previousQuantity: previous,
          value: previous,
          min: 0.001,
          max: previous,
          col: 6,
        },
        { name: 'pricePerKg', label: 'Price per kg (₹)', type: 'number', value: num(product.pricePerKg, 0), min: 0, step: '0.01', help: 'Price at delivery stage.', col: 6 },
        {
          name: 'location',
          label: 'Delivery location',
          value: transport.destination || '',
          maxlength: 200,
          col: 6,
        },
        { name: 'deliveredAt', label: 'Delivered at', type: 'datetime-local', value: nowLocal(), col: 6 },
        {
          name: 'remarks',
          label: 'Remarks',
          type: 'textarea',
          maxlength: 1000,
          placeholder: 'Condition on arrival, seal number…',
          col: 12,
        },
      ],
    });
  };

  /* ---------------------------------------------------------------------- */
  /* Warehouse                                                              */
  /* ---------------------------------------------------------------------- */

  Stages.openWarehouse = function (product, onDone) {
    var me = user();
    var previous = num(product.currentQuantity, 0);
    var warehouseName = me.organization || me.name || '';
    return openStageForm({
      title: 'Record warehouse storage',
      product: product,
      intro: stageIntro(product, 'stored in the warehouse'),
      submitText: 'Record storage',
      path: '/supply-chain/warehouse',
      onDone: onDone,
      fields: [
        { name: 'produceId', type: 'hidden', value: product.produceId },
        { name: 'warehouseName', label: 'Warehouse name', required: true, value: warehouseName, maxlength: 120, col: 6 },
        { name: 'location', label: 'Warehouse location', required: true, value: me.address || '', maxlength: 200, col: 6 },
        {
          name: 'receivedQuantity',
          label: 'Quantity received',
          type: 'quantity',
          required: true,
          previousQuantity: previous,
          value: previous,
          min: 0.001,
          max: previous,
          col: 6,
        },
        { name: 'pricePerKg', label: 'Price per kg (₹)', type: 'number', value: num(product.pricePerKg, 0), min: 0, step: '0.01', help: 'Price at warehouse stage.', col: 6 },
        { name: 'storageDate', label: 'Storage date & time', type: 'datetime-local', value: nowLocal(), col: 6 },
        { name: 'temperature', label: 'Temperature (°C)', type: 'number', step: '0.1', min: -50, max: 60, placeholder: 'e.g. 8.5', col: 6 },
        { name: 'humidity', label: 'Humidity (%)', type: 'number', step: '1', min: 0, max: 100, placeholder: 'e.g. 62', col: 6 },
        {
          name: 'qualityStatus',
          label: 'Quality status',
          type: 'select',
          value: 'Good',
          options: ['Excellent', 'Good', 'Fair', 'Damaged'],
          col: 6,
        },
        { name: 'storageConditions', label: 'Storage conditions', placeholder: 'Cold room, sealed bags…', maxlength: 300, col: 6 },
        {
          name: 'remarks',
          label: 'Remarks',
          type: 'textarea',
          maxlength: 1000,
          placeholder: 'Inspection notes, pest control…',
          col: 12,
        },
      ],
    });
  };

  /* ---------------------------------------------------------------------- */
  /* Distributor                                                            */
  /* ---------------------------------------------------------------------- */

  Stages.openDistribution = function (product, onDone) {
    var me = user();
    var previous = num(product.currentQuantity, 0);
    return openStageForm({
      title: 'Distribute batch',
      product: product,
      intro: stageIntro(product, 'distributed to the retail network'),
      submitText: 'Record distribution',
      path: '/supply-chain/distribution',
      onDone: onDone,
      fields: [
        { name: 'produceId', type: 'hidden', value: product.produceId },
        {
          name: 'receivedQuantity',
          label: 'Quantity received from warehouse',
          type: 'quantity',
          required: true,
          previousQuantity: previous,
          value: previous,
          min: 0.001,
          max: previous,
          col: 6,
        },
        {
          name: 'distributionQuantity',
          label: 'Quantity dispatched to retailers',
          type: 'quantity',
          required: true,
          previousQuantity: previous,
          value: previous,
          min: 0.001,
          max: previous,
          help: 'Any amount not dispatched is recorded as retained quantity.',
          col: 6,
        },
        { name: 'pricePerKg', label: 'Price per kg (₹)', type: 'number', value: num(product.pricePerKg, 0), min: 0, step: '0.01', help: 'Price at distribution stage.', col: 6 },
        { name: 'destination', label: 'Destination', required: true, placeholder: 'Retail network / city', maxlength: 200, col: 6 },
        { name: 'distributorName', label: 'Distributor name', value: me.organization || me.name || '', maxlength: 120, col: 6 },
        { name: 'dispatchDate', label: 'Dispatch date & time', type: 'datetime-local', value: nowLocal(), col: 6 },
        { name: 'vehicleNumber', label: 'Vehicle number', placeholder: 'e.g. MH-12-CD-5678', maxlength: 30, col: 6 },
        {
          name: 'remarks',
          label: 'Remarks',
          type: 'textarea',
          maxlength: 1000,
          placeholder: 'Retail allocation notes…',
          col: 12,
        },
      ],
    });
  };

  /* ---------------------------------------------------------------------- */
  /* Retailer                                                               */
  /* ---------------------------------------------------------------------- */

  Stages.openRetail = function (product, onDone) {
    var me = user();
    var previous = num(product.currentQuantity, 0);
    return openStageForm({
      title: 'Receive at retail shop',
      product: product,
      intro: stageIntro(product, 'received by the retailer'),
      submitText: 'Record retail receipt',
      path: '/supply-chain/retail',
      onDone: onDone,
      fields: [
        { name: 'produceId', type: 'hidden', value: product.produceId },
        {
          name: 'receivedQuantity',
          label: 'Quantity received',
          type: 'quantity',
          required: true,
          previousQuantity: previous,
          value: previous,
          min: 0.001,
          max: previous,
          col: 6,
        },
        { name: 'pricePerKg', label: 'Retail price per kg (₹)', type: 'number', value: num(product.pricePerKg, 0), min: 0, step: '0.01', help: 'Final consumer-facing price.', col: 6 },
        { name: 'shopName', label: 'Shop name', required: true, value: me.organization || me.name || '', maxlength: 120, col: 6 },
        { name: 'location', label: 'Shop location', required: true, value: me.address || '', maxlength: 200, col: 6 },
        { name: 'receivedDate', label: 'Received date & time', type: 'datetime-local', value: nowLocal(), col: 6 },
        {
          name: 'availableForConsumers',
          label: 'Available to consumers',
          type: 'checkbox',
          checkboxLabel: 'Batch is on display and available for consumers',
          value: true,
          col: 12,
        },
        {
          name: 'remarks',
          label: 'Remarks',
          type: 'textarea',
          maxlength: 1000,
          placeholder: 'Shelf placement, inspection notes…',
          col: 12,
        },
      ],
    });
  };

  /* ---------------------------------------------------------------------- */
  /* Admin helpers                                                          */
  /* ---------------------------------------------------------------------- */

  Stages.retryEvent = function (event, onDone) {
    return UI.confirm({
      title: 'Retry failed blockchain event?',
      message:
        'The ' + UI.eventLabel(event.eventType) + ' record for ' + event.produceId + ' is stored in MongoDB but was not anchored.',
      note: 'The application relayer will re-send this exact record hash to the smart contract. The database record is not duplicated.',
      confirmText: 'Retry transaction',
      icon: 'bi-arrow-repeat',
    }).then(function (confirmed) {
      if (!confirmed) return null;
      return API.post('/blockchain/record-event', {
        produceId: event.produceId,
        eventId: event.id,
      }).then(function (response) {
        UI.toast('Blockchain event confirmed.', 'success');
        if (onDone) onDone(response);
        return response;
      });
    });
  };

  window.Stages = Stages;
})();
