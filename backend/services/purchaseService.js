/**
 * Consumer purchase flow.
 *
 * The order document holds the buyer's contact details off-chain. A PURCHASED
 * event is appended to the same hash chain as every supply-chain stage, with
 * the sale quantity and price included in the hashed record. This lets anyone
 * verify that a real sale happened at a known price without exposing who
 * bought it.
 */
const crypto = require('crypto');
const Product = require('../models/Product');
const PurchaseOrder = require('../models/PurchaseOrder');
const ApiError = require('../utils/ApiError');
const { withLock } = require('../utils/mutex');
const { normalizeProduceId } = require('../utils/produceId');
const { roundKg } = require('../utils/helpers');
const { STAGES, EVENT_TYPES, PAYMENT_METHODS } = require('../utils/constants');
const { createAndAnchorEvent } = require('./eventService');
const supplyChainService = require('./supplyChainService');

function money(value) {
  return Math.round(Number(value) * 100) / 100;
}

async function generateOrderNumber() {
  for (let i = 0; i < 8; i += 1) {
    const candidate = `ORD-${new Date().getFullYear()}-${crypto
      .randomBytes(4)
      .toString('hex')
      .toUpperCase()}`;
    // eslint-disable-next-line no-await-in-loop
    if (!(await PurchaseOrder.exists({ orderNumber: candidate }))) return candidate;
  }
  throw ApiError.badRequest('Could not generate a unique order number. Please try again.');
}

/**
 * Place a consumer order for a batch that has reached the retail stage.
 * @returns {{order: object, product: object, event: object, chain: object}}
 */
async function purchaseProduct({ produceId, payload = {} }) {
  const id = normalizeProduceId(produceId);

  return withLock(id, async () => {
    const product = await supplyChainService.findProduct(id);

    if (
      product.currentStage !== STAGES.RETAILED ||
      !product.completed ||
      product.availableForConsumers !== true
    ) {
      throw ApiError.conflict(
        'This batch is not available for consumer purchase yet',
        'BATCH_NOT_AVAILABLE'
      );
    }

    const quantity = supplyChainService.assertQuantity(
      payload.quantityKg,
      product.currentQuantity,
      'Purchase quantity'
    );
    const pricePerKg = supplyChainService.assertPrice(product.pricePerKg ?? 0, 'Retail price per kg');
    if (pricePerKg <= 0) {
      throw ApiError.badRequest('This batch has no retail price, so it cannot be purchased yet');
    }

    const paymentMethod = PAYMENT_METHODS.includes(payload.paymentMethod)
      ? payload.paymentMethod
      : 'COD';
    const totalAmount = money(pricePerKg * quantity);
    const remainingQuantity = roundKg(product.currentQuantity - quantity);
    const occurredAt = new Date();

    const order = await PurchaseOrder.create({
      orderNumber: await generateOrderNumber(),
      product: product._id,
      produceId: product.produceId,
      productName: product.name,
      quantityKg: quantity,
      pricePerKg,
      totalAmount,
      paymentMethod,
      status: 'PENDING',
      buyer: {
        name: String(payload.buyerName || '').trim(),
        phone: String(payload.buyerPhone || '').trim(),
        email: String(payload.buyerEmail || '').trim().toLowerCase(),
        deliveryAddress: String(payload.deliveryAddress || '').trim(),
      },
    });

    let result;
    try {
      result = await createAndAnchorEvent({
        product,
        eventType: EVENT_TYPES.PURCHASED,
        stage: STAGES.RETAILED,
        previousQuantity: product.currentQuantity,
        updatedQuantity: remainingQuantity,
        pricePerKg,
        location: product.currentLocation || product.farmLocation || 'Retail counter',
        responsible: {
          name: 'Consumer',
          role: 'consumer',
          organization: 'Verified consumer order',
        },
        remarks: `Consumer purchase of ${quantity} kg at ${pricePerKg}/kg`,
        details: {
          orderNumber: order.orderNumber,
          purchaseQuantity: quantity,
          purchaseAmount: totalAmount,
          remainingQuantity,
          paymentMethod,
        },
        occurredAt,
        throwOnFailure: true,
      });
    } catch (error) {
      await PurchaseOrder.findByIdAndUpdate(order._id, {
        $set: { status: 'FAILED', errorMessage: error.message || 'Blockchain transaction failed' },
      });
      throw error;
    }

    const updated = await Product.findByIdAndUpdate(
      product._id,
      {
        $set: {
          currentQuantity: remainingQuantity,
          totalPrice: money(pricePerKg * remainingQuantity),
          availableForConsumers: remainingQuantity > 0,
          lastEventAt: occurredAt,
        },
      },
      { new: true }
    );

    const confirmedOrder = await PurchaseOrder.findByIdAndUpdate(
      order._id,
      {
        $set: {
          status: 'CONFIRMED',
          event: result.event._id,
          txHash: result.chain.txHash,
          blockNumber: result.chain.blockNumber,
          chainEventIndex: result.chain.chainEventIndex,
          errorMessage: null,
        },
      },
      { new: true }
    );

    const message = `${product.name} (${product.produceId}): consumer purchased ${quantity} kg for ${totalAmount}. ${remainingQuantity} kg remaining.`;
    await supplyChainService.notify(product.farmer, message, 'success', product.produceId);
    await supplyChainService.notify(
      product.currentOwner?.userId,
      `${order.orderNumber} confirmed: ${quantity} kg sold. ${remainingQuantity} kg left on the shelf.`,
      'success',
      product.produceId
    );

    return { order: confirmedOrder, product: updated, event: result.event, chain: result.chain };
  });
}

module.exports = { purchaseProduct, generateOrderNumber };
