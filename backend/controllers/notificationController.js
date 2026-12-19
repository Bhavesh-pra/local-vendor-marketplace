const { safeErrorMetadata } = require('../middleware/logger');
/**
 * Phase 5E — Notification Controller
 */

const createNotificationController = (database) => ({
  registerPushToken: async (req, res) => {
    const token = typeof req.body?.expo_push_token === 'string' ? req.body.expo_push_token.trim() : '';
    const deviceName = typeof req.body?.device_name === 'string' ? req.body.device_name.trim().slice(0, 100) : null;
    if (!/^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,}\]$/.test(token)) return res.status(400).json({ message: 'A valid Expo push token is required.' });
    try {
      await database.run(`INSERT INTO expo_push_tokens (user_id,expo_push_token,device_name) VALUES (?,?,?)
        ON CONFLICT(expo_push_token) DO UPDATE SET user_id=excluded.user_id,device_name=excluded.device_name,updated_at=CURRENT_TIMESTAMP`, [req.userId,token,deviceName]);
      return res.status(200).json({ registered: true });
    } catch (err) { console.error('[push] register token:', safeErrorMetadata(err)); return res.status(500).json({ message: 'Unable to register push notifications.' }); }
  },

  removePushToken: async (req, res) => {
    const token = typeof req.body?.expo_push_token === 'string' ? req.body.expo_push_token.trim() : '';
    if (!token) return res.status(400).json({ message: 'Push token is required.' });
    try {
      await database.run('DELETE FROM expo_push_tokens WHERE user_id=? AND expo_push_token=?', [req.userId,token]);
      return res.json({ removed: true });
    } catch { return res.status(500).json({ message: 'Unable to remove push token.' }); }
  },

  getNotifications: async (req, res) => {
    const requestedPage = Number.parseInt(req.query.page, 10);
    const requestedLimit = Number.parseInt(req.query.limit, 10);
    const page = Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1;
    const limit = Number.isFinite(requestedLimit) ? Math.min(50, Math.max(1, requestedLimit)) : 10;
    const offset = (page - 1) * limit;

    try {
      // 1. Fetch total count
      const totalObj = await database.get(
        `SELECT COUNT(*) AS count FROM notifications WHERE user_id = ?`,
        [req.userId]
      );
      const total = totalObj?.count || 0;

      // 2. Fetch unread count
      const unreadObj = await database.get(
        `SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0`,
        [req.userId]
      );
      const unread_count = unreadObj?.count || 0;

      // 3. Fetch notifications for current page
      const rows = await database.all(
        `SELECT notification_id, user_id, type, title, message, metadata, is_read, created_at, read_at
         FROM notifications
         WHERE user_id = ?
         ORDER BY created_at DESC
         LIMIT ? OFFSET ?`,
        [req.userId, limit, offset]
      );

      // Parse metadata from JSON string
      const notifications = rows.map((r) => {
        let meta = null;
        if (r.metadata) {
          try {
            meta = JSON.parse(r.metadata);
          } catch (e) {
            meta = r.metadata;
          }
        }
        return {
          ...r,
          is_read: !!r.is_read,
          metadata: meta
        };
      });

      const has_next = offset + rows.length < total;

      res.json({
        notifications,
        total,
        unread_count,
        page,
        limit,
        has_next
      });
    } catch (err) {
      res.status(500).json({ message: 'Unable to complete this operation. Please try again.' });
    }
  },

  markAsRead: async (req, res) => {
    const { id } = req.params;
    try {
      const notif = await database.get(
        `SELECT user_id, is_read FROM notifications WHERE notification_id = ?`,
        [id]
      );

      if (!notif) {
        return res.status(404).json({ message: 'Notification not found' });
      }

      if (notif.user_id !== req.userId) {
        return res.status(403).json({ message: 'Access denied: You do not own this notification' });
      }

      // If already read, return success directly (idempotency)
      if (notif.is_read === 1) {
        return res.json({ message: 'Notification marked as read' });
      }

      await database.run(
        `UPDATE notifications
         SET is_read = 1, read_at = datetime('now')
         WHERE notification_id = ?`,
        [id]
      );

      res.json({ message: 'Notification marked as read' });
    } catch (err) {
      res.status(500).json({ message: 'Unable to complete this operation. Please try again.' });
    }
  },

  markAllAsRead: async (req, res) => {
    try {
      await database.run(
        `UPDATE notifications
         SET is_read = 1, read_at = datetime('now')
         WHERE user_id = ? AND is_read = 0`,
        [req.userId]
      );

      res.json({ message: 'All notifications marked as read' });
    } catch (err) {
      res.status(500).json({ message: 'Unable to complete this operation. Please try again.' });
    }
  }
});

module.exports = { createNotificationController: require('../services/controllerScope').scopeController(createNotificationController) };
