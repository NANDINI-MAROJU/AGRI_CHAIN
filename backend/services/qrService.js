const QRCode = require('qrcode');
const { config } = require('../config/env');
const { findProduct } = require('./supplyChainService');

/**
 * Generates the QR code for a batch. The QR payload is the public tracking URL,
 * e.g. http://localhost:3000/track/AGRI-2026-7K4M2Q
 */
async function generateQrBuffer(produceId, { size = config.uploads.qrSize } = {}) {
  const product = await findProduct(produceId);
  const trackingUrl = `${config.publicBaseUrl}/track/${product.produceId}`;
  const buffer = await QRCode.toBuffer(trackingUrl, {
    type: 'png',
    width: Math.min(1200, Math.max(120, Number(size) || config.uploads.qrSize)),
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#0f3d2e', light: '#ffffff' },
  });
  return { buffer, product, trackingUrl };
}

async function generateQrDataUrl(produceId, options) {
  const { buffer, trackingUrl, product } = await generateQrBuffer(produceId, options);
  return {
    produceId: product.produceId,
    trackingUrl,
    dataUrl: `data:image/png;base64,${buffer.toString('base64')}`,
  };
}

module.exports = { generateQrBuffer, generateQrDataUrl };
