const { safeErrorMetadata } = require('../middleware/logger');
const createAnalyticsController = (database) => {
  const recentProductViewCutoff = database.isPostgres
    ? "CURRENT_TIMESTAMP - INTERVAL '30 minutes'"
    : "datetime('now', '-30 minutes')";
  return {
    logEvent: async (req, res) => {
      try {
        const { event_name, session_id, product_id, category_id, metadata } = req.body;
        const user_id = req.userId || null;

        // Valid business events only
        const ALLOWED_EVENTS = [
          'product_view',
          'product_click',
          'search_used',
          'search_suggestion_click',
          'filter_applied',
          'filter_cleared',
          'sort_changed',
          'recommendation_click',
          'wishlist_add',
          'add_to_cart',
          'cart_updated',
          'checkout_started',
          'checkout_completed',
          'purchase_complete',
          'no_results_viewed',
          'payment_failed'
        ];

        // 1. Unknown events are ignored safely (return 200 to ignore silently)
        if (!ALLOWED_EVENTS.includes(event_name)) {
          return res.status(200).json({ message: 'Event ignored' });
        }

        // 2. Validate payload session ID presence
        if (!session_id) {
          return res.status(400).json({ message: 'Missing session_id' });
        }

        // 3. Bot Protection: Deduplicate product views within 30 minutes
        if (event_name === 'product_view' && product_id) {
          const recentView = await database.get(`
            SELECT id FROM analytics_events
            WHERE event_name = 'product_view'
              AND session_id = ?
              AND product_id = ?
              AND created_at >= ${recentProductViewCutoff}
            LIMIT 1
          `, [session_id, product_id]);
          if (recentView) {
            return res.status(202).json({ message: 'Event ignored (deduplicated)' });
          }
        }

        // 3. Write asynchronously - trigger write in background, do not await!
        // Backend generates timestamps only (server timezone is authoritative)
        database.run(`
          INSERT INTO analytics_events (event_name, user_id, session_id, product_id, category_id, metadata)
          VALUES (?, ?, ?, ?, ?, ?)
        `, [
          event_name,
          user_id || null,
          session_id,
          product_id || null,
          category_id || null,
          metadata ? JSON.stringify(metadata) : null
        ]).catch((err) => {
          console.error('[analyticsController] DB log error:', safeErrorMetadata(err));
        });

        // 4. Return immediately (202 Accepted)
        res.status(202).json({ message: 'Event accepted' });
      } catch (err) {
        console.error('[analyticsController] logEvent exception:', safeErrorMetadata(err));
        // Telemetry errors must never impact UI
        res.status(500).json({ message: 'Internal error' });
      }
    }
  };
};

module.exports = { createAnalyticsController: require('../services/controllerScope').scopeController(createAnalyticsController) };
