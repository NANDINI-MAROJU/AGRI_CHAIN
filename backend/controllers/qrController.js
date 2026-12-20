const asyncHandler = require('../utils/asyncHandler');
const { generateQrBuffer, generateQrDataUrl } = require('../services/qrService');
const { normalizeProduceId } = require('../utils/produceId');

const getQr = asyncHandler(async (req, res) => {
  const produceId = normalizeProduceId(req.params.produceId);
  const size = Number(req.query.size) || undefined;

  if (req.query.format === 'json') {
    const data = await generateQrDataUrl(produceId, { size });
    return res.json({ success: true, data });
  }

  const { buffer, trackingUrl, product } = await generateQrBuffer(produceId, { size });
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.setHeader('X-Tracking-Url', trackingUrl);

  if (req.query.download === '1' || req.query.download === 'true') {
    res.setHeader('Content-Disposition', `attachment; filename="${product.produceId}-qr.png"`);
  }
  return res.send(buffer);
});

module.exports = { getQr };
