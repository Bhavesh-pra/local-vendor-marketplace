const express = require('express');
const { authenticateHeader } = require('../middleware/authenticate');
const { requireAdmin } = require('../middleware/requireAdmin');

const createDeliveryRoutes = (controller) => {
  const router = express.Router();
  const adminGuard = [authenticateHeader, requireAdmin];

  router.get('/delivery/options', controller.getOptions);
  router.get('/admin/delivery-settings', ...adminGuard, controller.getAdminSettings);
  router.put('/admin/pickup-slots', ...adminGuard, controller.saveSlot);
  router.put('/admin/delivery-rate', ...adminGuard, controller.updateRate);
  router.put('/admin/delivery-base-fee', ...adminGuard, controller.updateBaseFee);
  router.post('/admin/delivery-areas', ...adminGuard, controller.createArea);
  router.patch('/admin/delivery-areas/:id', ...adminGuard, controller.updateArea);
  router.post('/admin/delivery-discounts', ...adminGuard, controller.createTier);
  router.patch('/admin/delivery-discounts/:id', ...adminGuard, controller.updateTier);
  router.delete('/admin/delivery-discounts/:id', ...adminGuard, controller.deactivateTier);
  return router;
};

module.exports = { createDeliveryRoutes };
