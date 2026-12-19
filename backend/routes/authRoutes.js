const express = require('express');
const { authenticateHeader, optionalAuthenticateHeader } = require('../middleware/authenticate');
const { validateSchema } = require('../middleware/validate');
const { loginLimiter, registerLimiter, refreshLimiter, passwordChangeLimiter } = require('../middleware/security');

const passwordChangeSchema = {
  body: {
    currentPassword: { type: 'string', minLength: 1, maxLength: 128, required: true },
    newPassword: { type: 'string', minLength: 12, maxLength: 128, required: true }
  }
};

const registerSchema = {
  body: {
    email: { type: 'email', required: true },
    password: { type: 'string', minLength: 6, required: true },
    username: { type: 'string', minLength: 3, required: true }
  }
};

const loginSchema = {
  body: {
    email: { type: 'email', required: true },
    password: { type: 'string', required: true }
  }
};

const createAuthRoutes = (authController) => {
  const router = express.Router();
  router.post('/register/', registerLimiter, validateSchema(registerSchema), authController.register);
  router.post('/login/', loginLimiter, validateSchema(loginSchema), authController.login);
  const otpLimiter = require('express-rate-limit').rateLimit({
    windowMs: 10 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Too many verification requests. Please try again in 10 minutes.' },
  });
  router.post('/login/phone/start', otpLimiter, authController.startPhoneLogin);
  router.post('/login/phone/verify', otpLimiter, authController.finishPhoneLogin);
  router.post('/me/phone/start', authenticateHeader, otpLimiter, authController.startPhoneLink);
  router.post('/me/phone/verify', authenticateHeader, otpLimiter, authController.finishPhoneLink);
  router.post('/refresh/', refreshLimiter, authController.refresh);
  router.post('/change-password/', authenticateHeader, passwordChangeLimiter, validateSchema(passwordChangeSchema), authController.changePassword);
  router.post('/logout/', optionalAuthenticateHeader, authController.logout);
  return router;
};

module.exports = { createAuthRoutes };
