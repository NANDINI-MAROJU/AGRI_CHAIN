const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const { config } = require('./config/env');
const { notFound, errorHandler } = require('./middleware/error');
const { health } = require('./controllers/publicController');

const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const productRoutes = require('./routes/productRoutes');
const supplyChainRoutes = require('./routes/supplyChainRoutes');
const blockchainRoutes = require('./routes/blockchainRoutes');
const qrRoutes = require('./routes/qrRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const eventRoutes = require('./routes/eventRoutes');
const publicRoutes = require('./routes/publicRoutes');
const purchaseRoutes = require('./routes/purchaseRoutes');

const app = express();
const FRONTEND_DIR = path.join(__dirname, '..', 'frontend');

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false, // pages use inline SVG spinners and data: QR images
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || config.corsOrigins.includes(origin) || config.env === 'development') {
        return callback(null, true);
      }
      return callback(new Error('Not allowed by CORS'));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
if (config.env !== 'test') app.use(morgan('dev'));

/* -------------------------------------------------------------------------- */
/* REST API                                                                   */
/* -------------------------------------------------------------------------- */

app.get('/api/health', health);
app.use('/api/public', publicRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/products', productRoutes);
app.use('/api/supply-chain', supplyChainRoutes);
app.use('/api/blockchain', blockchainRoutes);
app.use('/api/qr', qrRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/purchases', purchaseRoutes);

app.all('/api/*', notFound);

/* -------------------------------------------------------------------------- */
/* Frontend (plain HTML/CSS/JS served by the same Express server)              */
/* -------------------------------------------------------------------------- */

app.use(express.static(FRONTEND_DIR, { extensions: ['html'], maxAge: config.env === 'production' ? '1h' : 0 }));

const PAGES = {
  '/login': 'login.html',
  '/register': 'register.html',
  '/admin': 'admin.html',
  '/farmer': 'farmer.html',
  '/collection': 'collection.html',
  '/transporter': 'transporter.html',
  '/warehouse': 'warehouse.html',
  '/distributor': 'distributor.html',
  '/retailer': 'retailer.html',
  '/track': 'track.html',
  '/dashboard': 'dashboard.html',
};

for (const [route, file] of Object.entries(PAGES)) {
  app.get(route, (_req, res) => res.sendFile(path.join(FRONTEND_DIR, file)));
}

// Public QR target: /track/AGRI-2026-XXXXXX
app.get('/track/:produceId', (_req, res) => {
  res.sendFile(path.join(FRONTEND_DIR, 'track.html'));
});

// Any other page falls back to the landing page only for the root.
app.get('/', (_req, res) => res.sendFile(path.join(FRONTEND_DIR, 'index.html')));

app.use((req, res) => {
  if (req.accepts('html')) {
    return res.status(404).sendFile(path.join(FRONTEND_DIR, '404.html'));
  }
  return res.status(404).json({ success: false, message: 'Not found', code: 'NOT_FOUND' });
});

app.use(errorHandler);

module.exports = app;
