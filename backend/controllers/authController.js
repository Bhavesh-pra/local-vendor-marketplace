const bcrypt = require('bcrypt');
const { createSessionService } = require('../services/sessionService');
const { logger } = require('../middleware/logger');

const createAuthController = (database) => {
  const sessionService = createSessionService(database);

  return {
    register: async (request, response) => {
      try {
        const { name, username, password, email, emailId } = request.body;
        const normalizedEmail = (email || emailId || '').trim().toLowerCase();
        const normalizedUsername = (username || name || '').trim();

        if (!normalizedUsername || !normalizedEmail || !password) {
          return response.status(400).json({ error: 'Username, email, and password are required' });
        }

        if (password.length < 6) {
          return response.status(400).json({ error: 'Password must be at least 6 characters' });
        }

        const existingEmail = await database.get(
          'SELECT user_id FROM users WHERE lower(email) = ?',
          [normalizedEmail],
        );

        if (existingEmail !== undefined) {
          return response.status(400).json({ error: 'An account with this email already exists' });
        }

        const existingUsername = await database.get(
          'SELECT user_id FROM users WHERE lower(username) = ?',
          [normalizedUsername.toLowerCase()],
        );

        if (existingUsername !== undefined) {
          return response.status(400).json({ error: `The name "${normalizedUsername}" is already taken. Please use a different name.` });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        await database.run(
          `INSERT INTO users (username, email, password_hash, role, status)
           VALUES (?, ?, ?, 'customer', 'active')`,
          [normalizedUsername, normalizedEmail, hashedPassword],
        );

        logger.info('USER_REGISTERED', { username: normalizedUsername, email: normalizedEmail });
        return response.status(201).json({ message: 'Account created successfully' });
      } catch (err) {
        logger.error('REGISTER_ERROR', { error: err.message });
        return response.status(500).json({ error: 'Internal server error. Please try again.' });
      }
    },

    login: async (request, response) => {
      try {
        const { email, emailId, password } = request.body;
        const normalizedEmail = (email || emailId || '').trim().toLowerCase();
        const ipAddress = request.ip || request.headers['x-forwarded-for'] || request.socket.remoteAddress;
        const userAgent = request.headers['user-agent'];

        if (!normalizedEmail || !password) {
          logger.logAuthFailure(normalizedEmail || 'unknown', 'Missing credentials');
          return response.status(400).json({ error: 'Email and password are required' });
        }

        const dbUser = await database.get(
          `SELECT user_id, username, email, password_hash, role, status, session_version
           FROM users
           WHERE lower(email) = ?`,
          [normalizedEmail],
        );

        if (dbUser === undefined) {
          logger.logAuthFailure(normalizedEmail, 'Account not found', { ipAddress });
          return response.status(400).json({ error: 'Invalid email or password' });
        }

        if (dbUser.status !== 'active') {
          logger.logAuthFailure(normalizedEmail, 'Account deactivated', { ipAddress });
          return response.status(403).json({ error: 'This account has been deactivated' });
        }

        const passwordIsMatched = await bcrypt.compare(password, dbUser.password_hash);
        if (!passwordIsMatched) {
          logger.logAuthFailure(normalizedEmail, 'Invalid email or password', { ipAddress });
          return response.status(400).json({ error: 'Invalid email or password' });
        }

        const payload = {
          userId: dbUser.user_id,
          username: dbUser.username,
          role: dbUser.role,
          sessionVersion: dbUser.session_version || 0,
        };

        const jwtToken = sessionService.generateAccessToken(payload);
        const refreshToken = await sessionService.generateRefreshToken(dbUser.user_id, ipAddress, userAgent);

        logger.info('USER_LOGIN_SUCCESS', { userId: dbUser.user_id, username: dbUser.username, role: dbUser.role });
        
        return response.status(200).json({
          jwtToken,
          refreshToken,
          userId: dbUser.user_id,
          username: dbUser.username,
          role: dbUser.role,
        });
      } catch (err) {
        logger.error('LOGIN_ERROR', { error: err.message });
        return response.status(500).json({ error: 'Internal server error. Please try again.' });
      }
    },

    refresh: async (request, response) => {
      try {
        const { refreshToken } = request.body;
        const ipAddress = request.ip || request.headers['x-forwarded-for'] || request.socket.remoteAddress;
        const userAgent = request.headers['user-agent'];

        if (!refreshToken) {
          return response.status(400).json({ error: 'Refresh token is required' });
        }

        const rotated = await sessionService.verifyAndRotateSession(refreshToken, ipAddress, userAgent);
        
        logger.info('SESSION_ROTATED', { userId: rotated.userId });
        return response.status(200).json({
          jwtToken: rotated.accessToken,
          refreshToken: rotated.refreshToken,
          userId: rotated.userId,
          username: rotated.username,
          role: rotated.role
        });
      } catch (err) {
        logger.logSecurityEvent('REFRESH_TOKEN_FAILURE', { error: err.message });
        return response.status(401).json({ error: err.message || 'Invalid refresh token' });
      }
    },

    logout: async (request, response) => {
      try {
        const { refreshToken } = request.body;
        
        if (refreshToken) {
          await sessionService.revokeSession(refreshToken);
        }

        // If authenticated, we also support forced logout of all sessions
        if (request.userId) {
          await sessionService.revokeAllUserSessions(request.userId);
        }

        logger.info('USER_LOGGED_OUT', { userId: request.userId || 'unknown' });
        return response.status(200).json({ message: 'Logged out successfully' });
      } catch (err) {
        logger.error('LOGOUT_ERROR', { error: err.message });
        return response.status(500).json({ error: 'Internal server error. Please try again.' });
      }
    },

    changePassword: async (request, response) => {
      const { currentPassword, newPassword } = request.body || {};
      if (typeof currentPassword !== 'string' || !currentPassword ||
          typeof newPassword !== 'string' || newPassword.length < 12 || newPassword.length > 128) {
        return response.status(400).json({ error: 'Current password and a new password of 12 to 128 characters are required' });
      }

      let transactionStarted = false;
      try {
        await database.run('BEGIN TRANSACTION');
        transactionStarted = true;

        const user = await database.get(
          'SELECT user_id, password_hash, status FROM users WHERE user_id = ?',
          [request.userId]
        );
        if (!user || user.status !== 'active') {
          await database.run('ROLLBACK');
          transactionStarted = false;
          return response.status(401).json({ error: 'Invalid or inactive account' });
        }

        if (!await bcrypt.compare(currentPassword, user.password_hash)) {
          await database.run('ROLLBACK');
          transactionStarted = false;
          return response.status(403).json({ error: 'Current password is incorrect' });
        }

        if (await bcrypt.compare(newPassword, user.password_hash)) {
          await database.run('ROLLBACK');
          transactionStarted = false;
          return response.status(400).json({ error: 'Choose a password you have not used before' });
        }

        const passwordHash = await bcrypt.hash(newPassword, 12);
        await database.run('UPDATE users SET password_hash = ? WHERE user_id = ?', [passwordHash, request.userId]);
        await sessionService.revokeAllUserSessions(request.userId);
        await database.run('COMMIT');
        transactionStarted = false;

        logger.info('PASSWORD_CHANGED', { userId: request.userId });
        return response.status(200).json({ message: 'Password changed. Please sign in again.' });
      } catch (err) {
        if (transactionStarted) {
          try { await database.run('ROLLBACK'); } catch { /* The database adapter may already have rolled back. */ }
        }
        logger.error('PASSWORD_CHANGE_ERROR', { userId: request.userId, error: err.message });
        return response.status(500).json({ error: 'Unable to change password. Please try again.' });
      }
    }
  };
};

module.exports = { createAuthController: require('../services/controllerScope').scopeController(createAuthController) };
