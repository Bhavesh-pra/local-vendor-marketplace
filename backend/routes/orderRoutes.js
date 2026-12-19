const express = require('express');
const { authenticateHeader } = require('../middleware/authenticate');

const createOrderRoutes = (orderController, database) => {
  const router = express.Router();
  if (database) {
    router.patch('/orders/:id/pickup', authenticateHeader, require('../services/pickupService').reschedule(database));
    const { guestPickup, guestQuote } = require('../services/guestPickup');
    const rateLimit = require('express-rate-limit');
    router.get('/guest/pickup/key', (_req,res) => res.set('Cache-Control','no-store').json({key:require('node:crypto').randomUUID()}));
    router.post('/guest/quote', rateLimit({windowMs:60000,limit:30}), guestQuote(database));
    router.post('/guest/pickup', rateLimit({windowMs:60000,limit:8}), guestPickup(database,orderController.placeOrder));
  }
  router.get('/orders/my-orders', authenticateHeader, orderController.getMyOrders);
  router.get('/orders/:id', authenticateHeader, orderController.getOrder);
  router.get('/orders/:id/events', authenticateHeader, orderController.getOrderEvents);
  router.get('/orders/:id/items/:variant_id/eligibility', authenticateHeader, orderController.getItemEligibility);
  router.post('/orders', authenticateHeader, orderController.placeOrder);
  router.post('/orders/:id/cancel', authenticateHeader, orderController.cancelOrder);
  router.post('/orders/:id/requests', authenticateHeader, orderController.createOrderRequest);
  return router;
};

module.exports = { createOrderRoutes };
