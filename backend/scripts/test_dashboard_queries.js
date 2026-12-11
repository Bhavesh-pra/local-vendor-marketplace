require('dotenv').config();
const { initDb } = require('../db');

async function testDashboardQueries() {
  process.env.USE_POSTGRES = 'true';
  const database = await initDb();

  const queries = [
    "SELECT IFNULL(SUM(total_amount), 0) AS total FROM orders WHERE status = 'delivered' AND date(placed_at) = date('now')",
    "SELECT IFNULL(SUM(total_amount), 0) AS total FROM orders WHERE status = 'delivered' AND placed_at >= datetime('now', '-7 days')",
    "SELECT IFNULL(SUM(total_amount), 0) AS total FROM orders WHERE status = 'delivered' AND strftime('%Y-%m', placed_at) = strftime('%Y-%m', 'now')",
    "SELECT IFNULL(AVG(total_amount), 0) AS avg FROM orders WHERE status = 'delivered'",
    "SELECT IFNULL(SUM(total_amount), 0) AS total FROM orders WHERE status = 'delivered'",
    "SELECT COUNT(*) AS count FROM orders WHERE date(placed_at) = date('now')",
    "SELECT COUNT(*) AS count FROM orders WHERE status = 'pending'",
    `SELECT COUNT(DISTINCT pv.product_id) AS count
     FROM inventory i
     JOIN product_variants pv ON i.variant_id = pv.variant_id
     JOIN products p ON pv.product_id = p.product_id
     WHERE i.available_stock <= 10 AND i.available_stock > 0
       AND pv.status <> 'archived'
       AND p.product_status <> 'archived'`,
    `SELECT COUNT(DISTINCT pv.product_id) AS count
     FROM inventory i
     JOIN product_variants pv ON i.variant_id = pv.variant_id
     JOIN products p ON pv.product_id = p.product_id
     WHERE i.available_stock = 0
       AND pv.status <> 'archived'
       AND p.product_status <> 'archived'`,
    "SELECT COUNT(*) AS count FROM products WHERE product_status <> 'archived'",
    "SELECT COUNT(*) AS count FROM products WHERE product_status = 'active'",
    "SELECT COUNT(*) AS count FROM products WHERE product_status = 'inactive'",
    "SELECT COUNT(*) AS count FROM returns WHERE status IN ('REQUESTED', 'APPROVED', 'PICKUP_SCHEDULED', 'PICKED_UP', 'RECEIVED', 'REPLACEMENT_SHIPPED', 'REFUNDED')",
    "SELECT COUNT(*) AS count FROM returns WHERE status = 'REQUESTED'",
    "SELECT COUNT(*) AS count FROM returns WHERE status = 'APPROVED'",
    "SELECT COUNT(*) AS count FROM returns WHERE status IN ('REFUND_COMPLETED', 'REPLACEMENT_COMPLETED')",
    "SELECT COUNT(*) AS count FROM returns WHERE status = 'REJECTED'",
    `SELECT p.product_id AS id, p.product_name AS name, SUM(oi.quantity) AS units_sold, SUM(oi.line_total) AS revenue
     FROM order_items oi
     JOIN orders o ON oi.order_id = o.order_id
     JOIN product_variants pv ON oi.variant_id = pv.variant_id
     JOIN products p ON pv.product_id = p.product_id
     WHERE o.status = 'delivered'
     GROUP BY p.product_id, p.product_name
     ORDER BY units_sold DESC, revenue DESC
     LIMIT 5`,
    `SELECT p.product_id AS id, p.product_name AS name,
            IFNULL(SUM(CASE WHEN o.status = 'delivered' THEN oi.quantity ELSE 0 END), 0) AS units_sold,
            IFNULL(SUM(CASE WHEN o.status = 'delivered' THEN oi.line_total ELSE 0 END), 0) AS revenue
     FROM products p
     LEFT JOIN product_variants pv ON p.product_id = pv.product_id
     LEFT JOIN order_items oi ON pv.variant_id = oi.variant_id
     LEFT JOIN orders o ON oi.order_id = o.order_id
     WHERE p.product_status <> 'archived'
     GROUP BY p.product_id, p.product_name
     ORDER BY units_sold ASC, revenue ASC
     LIMIT 5`,
    `SELECT p.product_id AS id, p.product_name AS name, ROUND(AVG(r.rating), 2) AS rating, SUM(CASE WHEN r.order_item_id IS NOT NULL THEN 1 ELSE 0 END) AS verified_reviews
     FROM reviews r
     JOIN products p ON r.product_id = p.product_id
     WHERE p.product_status <> 'archived'
     GROUP BY p.product_id, p.product_name
     ORDER BY rating DESC, verified_reviews DESC
     LIMIT 5`,
    `SELECT p.product_id AS id, p.product_name AS name, COUNT(r.return_id) AS return_count
     FROM returns r
     JOIN product_variants pv ON r.variant_id = pv.variant_id
     JOIN products p ON pv.product_id = p.product_id
     WHERE r.status <> 'REJECTED'
     GROUP BY p.product_id, p.product_name
     ORDER BY return_count DESC
     LIMIT 5`
  ];

  for (let i = 0; i < queries.length; i++) {
    try {
      const res = await database.all(queries[i]);
      console.log(`Query ${i + 1}: OK (rows: ${res.length})`);
    } catch (err) {
      console.error(`Query ${i + 1} FAILED:`, err.message);
      console.error('SQL:', queries[i]);
    }
  }

  await database.close();
}

testDashboardQueries().catch(console.error);
