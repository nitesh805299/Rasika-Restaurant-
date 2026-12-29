const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const { ALLOWED_ORIGINS, IS_PROD, RESTAURANT_NAME, RESTAURANT_TAGLINE, RESTAURANT_CITY, RESTAURANT_PHONE, RESTAURANT_GSTIN, RESTAURANT_UPI_ID } = require('./config/env');
const { db } = require('./db');
const { subscribe } = require('./realtime');
const { csrfOriginGuard } = require('./middleware/csrf');
const { apiLimiter } = require('./middleware/rateLimit');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const authRoutes = require('./routes/auth.routes');
const menuRoutes = require('./routes/menu.routes');
const tableRoutes = require('./routes/table.routes');
const orderRoutes = require('./routes/order.routes');
const paymentRoutes = require('./routes/payment.routes');
const reservationRoutes = require('./routes/reservation.routes');
const adminRoutes = require('./routes/admin.routes');
const { router: couponRoutes } = require('./routes/coupon.routes');
const feedbackRoutes = require('./routes/feedback.routes');
const expenseRoutes = require('./routes/expense.routes');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (IS_PROD) app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'", 'https://cdn.tailwindcss.com', 'https://checkout.razorpay.com'],
          scriptSrcAttr: ["'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://cdnjs.cloudflare.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'https://cdnjs.cloudflare.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          frameSrc: ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com'],
          connectSrc: ["'self'", 'https://api.razorpay.com'],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    })
  );

  app.use(
    cors({
      origin(origin, cb) {
        if (!origin || ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
        const err = new Error('CORS blocked.');
        err.status = 403;
        return cb(err);
      },
      credentials: true,
    })
  );

  app.use(express.json({
    limit: '150kb',
    verify: (req, _res, buf) => {
      if (req.originalUrl === '/api/payments/webhook') req.rawBody = buf;
    },
  }));
  app.use(express.urlencoded({ extended: false, limit: '50kb' }));
  app.use(cookieParser());

  // Public restaurant meta (single source of truth for brand renaming!)
  app.get('/api/health', (_req, res) => res.json({ status: 'ok', database: db.driver }));
  app.get('/api/config/brand', (_req, res) =>
    res.json({ name: RESTAURANT_NAME, tagline: RESTAURANT_TAGLINE, city: RESTAURANT_CITY, phone: RESTAURANT_PHONE, gstin: RESTAURANT_GSTIN, upiId: RESTAURANT_UPI_ID })
  );

  // Zero-lag Real-Time SSE stream
  app.get('/api/events', (req, res) => {
    const channel = typeof req.query.channel === 'string' ? req.query.channel.slice(0, 40) : 'all';
    subscribe(req, res, channel);
  });

  app.use('/api', apiLimiter, csrfOriginGuard);
  app.use('/api/auth', authRoutes);
  app.use('/api/menu', menuRoutes);
  app.use('/api/tables', tableRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/payments', paymentRoutes);
  app.use('/api/reservations', reservationRoutes);
  app.use('/api/coupons', couponRoutes);
  app.use('/api/feedback', feedbackRoutes);
  app.use('/api/expenses', expenseRoutes);
  app.use('/api/admin', adminRoutes);

  // Static files
  const pubDir = path.resolve(__dirname, '..', 'public');
  app.use(express.static(pubDir, { maxAge: IS_PROD ? '7d' : 0 }));

  // Clean multi-page routing (separate Staff Login — NO Admin link on public nav!)
  const sendPage = (file) => (_req, res) => res.sendFile(file, { root: pubDir });
  app.get('/', sendPage('index.html'));
  app.get('/order', sendPage('order.html'));
  app.get('/t/:tableCode', sendPage('order.html'));
  app.get('/track/:orderCode', sendPage('track.html'));
  app.get('/display', sendPage('display.html'));
  app.get('/staff-login', sendPage('staff-login.html'));
  app.get('/kitchen', sendPage('kitchen.html'));
  app.get('/captain', sendPage('captain.html'));
  app.get('/admin', sendPage('admin.html'));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
