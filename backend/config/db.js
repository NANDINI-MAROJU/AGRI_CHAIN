/**
 * MongoDB connection.
 *
 * Preferred: a real MongoDB server at MONGODB_URI.
 * Fallback (default in development): mongodb-memory-server with a persistent
 * data directory so the project runs on a machine without MongoDB installed,
 * while still being a real MongoDB engine (not an in-memory fake database).
 */
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { config } = require('./env');

let memoryServer = null;

async function tryConnect(uri, timeout = 4000) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: timeout,
    socketTimeoutMS: 45000,
    maxPoolSize: 20,
  });
  await mongoose.connection.db.admin().command({ ping: 1 });
}

async function connectDB() {
  if (mongoose.connection.readyState === 1) return mongoose.connection;

  try {
    await tryConnect(config.mongoUri);
    console.log(`[db] Connected to MongoDB at ${config.mongoUri}`);
    return mongoose.connection;
  } catch (error) {
    if (!config.allowMemoryDb) {
      console.error('[db] MongoDB connection failed:', error.message);
      throw error;
    }
    console.warn(`[db] Could not reach ${config.mongoUri}. Starting embedded MongoDB engine.`);
  }

  const { MongoMemoryServer } = require('mongodb-memory-server');
  fs.mkdirSync(config.mongoDbPath, { recursive: true });
  memoryServer = await MongoMemoryServer.create({
    instance: {
      dbPath: config.mongoDbPath,
      storageEngine: 'wiredTiger',
      dbName: 'agrichain',
    },
    binary: {
      downloadDir: process.env.MONGOMS_DOWNLOAD_DIR,
    },
  });

  const uri = memoryServer.getUri('agrichain');
  await tryConnect(uri, 10000);
  console.log(`[db] Embedded MongoDB ready at ${uri}`);
  console.log(`[db] Persistent data directory: ${config.mongoDbPath}`);
  return mongoose.connection;
}

async function disconnectDB() {
  await mongoose.connection.close();
  if (memoryServer) {
    await memoryServer.stop({ doCleanup: false, force: false });
    memoryServer = null;
  }
}

function dbState() {
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  return states[mongoose.connection.readyState] || 'unknown';
}

module.exports = { connectDB, disconnectDB, dbState };
