require('dotenv').config();
const onVercel = process.env.VERCEL === '1';
if (onVercel) process.env.PORT ||= '3000';

// 1. Startup environment variable validation
try {
  require('./config').validateEnvironment();
} catch (error) {
  console.error(`FATAL ERROR: ${error.message}`);
  process.exit(1);
}

const express = require('express');
const { initDb } = require('./db');
const { createAuthController }    = require('./controllers/authController');
const { createProductController } = require('./controllers/productController');
const { createReviewController }  = require('./controllers/reviewController');
const { createCartController }    = require('./controllers/cartController');
const { createOrderController }   = require('./controllers/orderController');
const { createAdminController }   = require('./controllers/adminController');
const { createReturnController }  = require('./controllers/returnController');
const { createAuthRoutes }    = require('./routes/authRoutes');
const { createProductRoutes } = require('./routes/productRoutes');
const { createReviewRoutes }  = require('./routes/reviewRoutes');
const { createCartRoutes }    = require('./routes/cartRoutes');
const { createOrderRoutes }   = require('./routes/orderRoutes');
const { createAdminRoutes }   = require('./routes/adminRoutes');
const { createReturnRoutes }  = require('./routes/returnRoutes');
const { createAnalyticsController } = require('./controllers/analyticsController');
const { createAnalyticsRoutes } = require('./routes/analyticsRoutes');
const { createCouponController } = require('./controllers/couponController');
const { createCouponRoutes } = require('./routes/couponRoutes');
const { createNotificationController } = require('./controllers/notificationController');
const { createNotificationRoutes } = require('./routes/notificationRoutes');
const { sendOrderEmail } = require('./services/emailService');
const { createPurchaseOrderController } = require('./controllers/purchaseOrderController');
const { createPurchaseOrderRoutes } = require('./routes/purchaseOrderRoutes');
const { createPaymentController } = require('./controllers/paymentController');
const { createPayoutController } = require('./controllers/payoutController');
const { createPaymentRoutes } = require('./routes/paymentRoutes');
const { createDeliveryController } = require('./controllers/deliveryController');
const { createDeliveryRoutes } = require('./routes/deliveryRoutes');
const { createUdhariController } = require('./controllers/udhariController');
const { createUdhariRoutes } = require('./routes/udhariRoutes');

// Import new middlewares
const { securityHeaders, corsMiddleware, limiter } = require('./middleware/security');
const { requestLogger, logger } = require('./middleware/logger');
const errorHandler = require('./middleware/errorHandler');
const { createApiMetricsMiddleware } = require('./apiMetrics');
const { registerHealthRoutes } = require('./health');
const { createGracefulShutdown, getStartupFailureEvent } = require('./lifecycle');
const { safeErrorMetadata, classifyDatabaseError } = require('./middleware/logger');

const app = express();
if (onVercel) {
  app.set('trust proxy', 1);
  // Wait for schema validation and route registration on a cold start.
  app.use(async (req, res, next) => {
    try {
      startupPromise ||= initializeDbAndServer();
      await startupPromise;
      next();
    } catch {
      startupPromise = undefined;
      res.status(503).json({ success: false, code: 'STARTUP_FAILED' });
    }
  });
}

// Wire up structured logging, security headers, CORS, rate limiter
app.use(requestLogger);
app.use(securityHeaders);
app.use(corsMiddleware);
app.use(limiter);

// Enforce request size limits (10MB)
app.use(express.json({
  limit: '10mb',
  verify: (req, res, buffer) => {
    if (req.originalUrl.split('?')[0] === '/api/payments/webhook/razorpay') {
      req.rawBody = Buffer.from(buffer);
    }
  }
}));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));


// Health probes precede telemetry so infrastructure checks never create API metric writes.
registerHealthRoutes(app, {
  getDatabase: () => require('./db').getDb(),
  checkStorage: () => require('./services/supabaseStorage').checkStorageReady(),
});

let server;
let shutdownRequested = false;
let startupPromise;

const closeDatabase = async () => {
  const database = require('./db').getDb();
  if (database) await database.close();
};

const gracefulShutdown = createGracefulShutdown({
  getServer: () => server,
  waitForStartup: () => startupPromise,
  closeDatabase,
  logger,
  exit: code => process.exit(code),
});

const initializeDbAndServer = async () => {
  try {
    const database = await initDb();
    app.locals.database = database;
    if (shutdownRequested) return;

    const authController    = createAuthController(database);
    const productController = createProductController(database);
    const reviewController  = createReviewController(database);
    const cartController    = createCartController(database);
    const orderController   = createOrderController(database, sendOrderEmail);
    const adminController   = createAdminController(database);
    const returnController  = createReturnController(database);
    const analyticsController = createAnalyticsController(database);
    const couponController = createCouponController(database);
    const notificationController = createNotificationController(database);
    const purchaseOrderController = createPurchaseOrderController(database);
    const paymentController = createPaymentController(database);
    const payoutController = createPayoutController(database);
    const deliveryController = createDeliveryController(database);

    // Keep one metric row per application request while excluding health probes.
    app.use(createApiMetricsMiddleware(database));

    // Auth routes manage their own route-specific rate limits
    app.use(createAuthRoutes(authController));
    app.use(require('./routes/profileRoutes').createProfileRoutes(database));

    app.use(createProductRoutes(productController));
    app.use(createReviewRoutes(reviewController));
    app.use(createCartRoutes(cartController));
    require('./routes/shop').register(app,database);
    require('./routes/club').register(app,database);
    require('./routes/care').register(app,database);
    require('./routes/deals').register(app,database);
    const shopping = require('./controllers/shopping')(database);
    const customerAuth = require('./middleware/authenticate').authenticateHeader;
    app.get('/shopping',customerAuth,shopping);
    app.put('/shopping',customerAuth,shopping);
    app.post('/shopping/cart',customerAuth,shopping);
    app.use(createOrderRoutes(orderController, database));
    app.use(createDeliveryRoutes(deliveryController));
    app.use(createUdhariRoutes(createUdhariController(database)));
    app.use(createAdminRoutes(adminController));
    app.use(createReturnRoutes(returnController));
    app.use(createAnalyticsRoutes(analyticsController));
    app.use(createCouponRoutes(couponController));
    app.use(createNotificationRoutes(notificationController));
    app.use(createPurchaseOrderRoutes(purchaseOrderController));
    app.use('/api/payments', createPaymentRoutes(database, paymentController, payoutController));

    // Fallback error handler
    app.use(errorHandler);

    if (onVercel) return;
    const PORT = process.env.PORT || 3000;
    server = app.listen(PORT);
    server.once('listening', () =>
      logger.info('SERVER_STARTED', { url: `http://localhost:${PORT}/`, port: PORT })
    );
    server.on('error', error => {
      logger.error('HTTP_SERVER_ERROR', safeErrorMetadata(error));
      void gracefulShutdown('SERVER_ERROR');
    });
  } catch (error) {
    const startupStage = typeof error?.startupStage === 'string' ? error.startupStage : 'database_initialization';
    logger.error(getStartupFailureEvent(startupStage), {
      startup_stage: startupStage,
      database_error_category: classifyDatabaseError(error),
      ...safeErrorMetadata(error),
    });
    try { await closeDatabase(); } catch (closeError) {
      logger.error('STARTUP_DATABASE_CLEANUP_FAILED', safeErrorMetadata(closeError));
    }
    if (onVercel) throw error;
    process.exit(1);
  }
};

if (onVercel) {
  module.exports = app;
} else {
  startupPromise = initializeDbAndServer();

// Graceful Shutdown
process.on('SIGTERM', () => { shutdownRequested = true; void gracefulShutdown('SIGTERM'); });
process.on('SIGINT', () => { shutdownRequested = true; void gracefulShutdown('SIGINT'); });
process.on('unhandledRejection', reason => {
  shutdownRequested = true;
  logger.error('UNHANDLED_REJECTION', safeErrorMetadata(reason));
  void gracefulShutdown('UNHANDLED_REJECTION');
});
process.on('uncaughtException', error => {
  shutdownRequested = true;
  logger.error('UNCAUGHT_EXCEPTION', safeErrorMetadata(error));
  void gracefulShutdown('UNCAUGHT_EXCEPTION');
});
}
