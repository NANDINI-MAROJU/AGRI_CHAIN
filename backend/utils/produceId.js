const crypto = require('crypto');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I ambiguity

/**
 * Generates a human friendly, unique public produce id, e.g. AGRI-2026-7K4M2Q.
 * The caller must still check the database for collisions (handled in the
 * product service) because this function is intentionally cheap.
 */
function generateProduceId(date = new Date()) {
  const year = date.getFullYear();
  let suffix = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i += 1) {
    suffix += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return `AGRI-${year}-${suffix}`;
}

function isProduceId(value) {
  return /^AGRI-\d{4}-[A-Z0-9]{4,10}$/.test(String(value || '').trim().toUpperCase());
}

function normalizeProduceId(value) {
  return String(value || '').trim().toUpperCase();
}

module.exports = { generateProduceId, isProduceId, normalizeProduceId };
