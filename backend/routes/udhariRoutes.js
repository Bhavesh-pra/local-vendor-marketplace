const express = require('express');
const { authenticateHeader } = require('../middleware/authenticate');
const { requireAdmin } = require('../middleware/requireAdmin');

const createUdhariRoutes = (controller) => {
  const router = express.Router();
  const guard = [authenticateHeader, requireAdmin];
  router.get('/udhari/me', authenticateHeader, controller.getMine);
  router.post('/udhari/request', authenticateHeader, controller.requestCredit);
  router.get('/admin/udhari/requests', ...guard, controller.getRequests);
  router.patch('/admin/udhari/requests/:id', ...guard, controller.reviewRequest);
  router.get('/admin/udhari/customers', ...guard, controller.getCustomers);
  router.get('/admin/udhari/accounts', ...guard, controller.getAccounts);
  router.post('/admin/udhari/customers', ...guard, controller.createCustomer);
  router.patch('/admin/udhari/customers/:id/allowance', ...guard, controller.setAllowance);
  router.get('/admin/udhari/customers/:id', ...guard, controller.getCustomer);
  router.patch('/admin/udhari/customers/:id/due-cycle', ...guard, controller.setDueCycle);
  router.post('/admin/udhari/customers/:id/entries', ...guard, controller.addEntry);
  router.post('/admin/udhari/entries/:entryId/correction', ...guard, controller.correctEntry);
  return router;
};

module.exports = { createUdhariRoutes };
