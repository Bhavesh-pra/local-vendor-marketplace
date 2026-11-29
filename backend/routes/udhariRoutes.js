const express = require('express');
const { authenticateHeader } = require('../middleware/authenticate');
const { requireAdmin } = require('../middleware/requireAdmin');

const createUdhariRoutes = (controller) => {
  const router = express.Router();
  const guard = [authenticateHeader, requireAdmin];
  router.get('/admin/udhari/customers', ...guard, controller.getCustomers);
  router.get('/admin/udhari/accounts', ...guard, controller.getAccounts);
  router.post('/admin/udhari/customers', ...guard, controller.createCustomer);
  router.get('/admin/udhari/customers/:id', ...guard, controller.getCustomer);
  router.patch('/admin/udhari/customers/:id/due-cycle', ...guard, controller.setDueCycle);
  router.post('/admin/udhari/customers/:id/entries', ...guard, controller.addEntry);
  router.post('/admin/udhari/entries/:entryId/correction', ...guard, controller.correctEntry);
  return router;
};

module.exports = { createUdhariRoutes };
