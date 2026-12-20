/**
 * Central configuration. Reads backend/.env, generating a secure local .env the
 * first time the project is started so that no secret ever lives in source.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const BACKEND_DIR = path.join(__dirname, '..');
const ENV_FILE = path.join(BACKEND_DIR, '.env');
const ENV_EXAMPLE = path.join(BACKEND_DIR, '.env.example');

function ensureEnvFile() {
  if (fs.existsSync(ENV_FILE)) return false;
  const secret = crypto.randomBytes(48).toString('hex');
  let template = '';
  try {
    template = fs.readFileSync(ENV_EXAMPLE, 'utf8');
  } catch {
    template = [
      'PORT=3000',
      'NODE_ENV=development',
      'MONGODB_URI=mongodb://127.0.0.1:27017/agrichain',
      'ALLOW_MEMORY_DB=true',
      'JWT_SECRET=__GENERATE__',
      'JWT_EXPIRES_IN=7d',
      'BLOCKCHAIN_RPC_URL=http://127.0.0.1:8545',
      'BLOCKCHAIN_CHAIN_ID=31337',
      'RELAYER_PRIVATE_KEY=0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d',
      'PUBLIC_BASE_URL=http://localhost:3000',
      'CORS_ORIGINS=http://localhost:3000',
    ].join('\n');
  }
  const content = template.replace('__GENERATE__', secret);
  fs.writeFileSync(ENV_FILE, content, { mode: 0o600 });
  return true;
}

const generated = ensureEnvFile();
require('dotenv').config({ path: ENV_FILE });

// If someone copied .env.example manually, JWT_SECRET is still the literal
// placeholder. Replace it with a strong random secret instead of failing to
// start (development convenience; production deployments should set their own).
if (
  !process.env.JWT_SECRET ||
  process.env.JWT_SECRET === '__GENERATE__' ||
  process.env.JWT_SECRET.length < 32
) {
  const secret = crypto.randomBytes(48).toString('hex');
  let content = '';
  try {
    content = fs.readFileSync(ENV_FILE, 'utf8');
  } catch {
    content = '';
  }
  content = /^JWT_SECRET=.*$/m.test(content)
    ? content.replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${secret}`)
    : `${content.trimEnd()}\nJWT_SECRET=${secret}\n`;
  fs.writeFileSync(ENV_FILE, content, { mode: 0o600 });
  process.env.JWT_SECRET = secret;
  console.warn('[config] Generated a new JWT_SECRET in backend/.env');
}

// Keep the downloaded MongoDB binary between runs (persistent demo database).
process.env.MONGOMS_DOWNLOAD_DIR =
  process.env.MONGOMS_DOWNLOAD_DIR || path.join(BACKEND_DIR, '.cache', 'mongodb-binaries');

const bool = (value, fallback = false) => {
  if (value === undefined) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
};

const config = {
  env: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 3000),
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\/$/, ''),
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:3000')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),

  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/agrichain',
  allowMemoryDb: bool(process.env.ALLOW_MEMORY_DB, true),
  mongoDbPath: process.env.MONGO_DB_PATH || path.join(BACKEND_DIR, '.data', 'mongodb'),

  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS || 10),

  blockchain: {
    rpcUrl: process.env.BLOCKCHAIN_RPC_URL || 'http://127.0.0.1:8545',
    chainId: Number(process.env.BLOCKCHAIN_CHAIN_ID || 31337),
    relayerPrivateKey: process.env.RELAYER_PRIVATE_KEY || '',
    contractFile: path.join(BACKEND_DIR, 'config', 'contract.json'),
    timeoutMs: Number(process.env.BLOCKCHAIN_TIMEOUT_MS || 30000),
  },

  uploads: {
    qrSize: Number(process.env.QR_SIZE || 420),
  },
};

if (!config.jwtSecret || config.jwtSecret.length < 32) {
  throw new Error(
    'JWT_SECRET is missing or too short. Delete backend/.env and restart, or set a 32+ character secret.'
  );
}

if (config.env === 'production' && config.allowMemoryDb) {
  console.warn('[config] ALLOW_MEMORY_DB is enabled in production. Disable it and use a real MongoDB URI.');
}

module.exports = { config, envFileCreated: generated, envFile: ENV_FILE };
