require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const { postgresTlsOptions } = require('../securityConfig');

const csvCell = value => {
  const text = value == null ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
};

async function exportPaymentReconciliation() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: postgresTlsOptions() });
  try {
    await client.connect();
    const { rows } = await client.query(`
      SELECT o.order_id, o.order_number, o.payment_method, o.payment_status,
             o.status AS order_status, o.total_amount, o.placed_at,
             CASE
               WHEN o.payment_method IN ('UPI', 'CARD', 'WALLET')
                    AND o.payment_status = 'paid'
                    AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.order_id)
                 THEN 'online_paid_without_payment_record'
               WHEN o.payment_method = 'COD'
                    AND o.status = 'delivered'
                    AND o.payment_status <> 'paid'
                 THEN 'delivered_cod_payment_unconfirmed'
             END AS reconciliation_reason
      FROM orders o
      WHERE (
        o.payment_method IN ('UPI', 'CARD', 'WALLET')
        AND o.payment_status = 'paid'
        AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.order_id)
      ) OR (
        o.payment_method = 'COD'
        AND o.status = 'delivered'
        AND o.payment_status <> 'paid'
      )
      ORDER BY o.placed_at, o.order_id
    `);

    const reportDir = path.resolve(__dirname, '../reports');
    fs.mkdirSync(reportDir, { recursive: true });
    const reportPath = path.join(reportDir, `payment-reconciliation-${new Date().toISOString().replace(/[:.]/g, '-')}.csv`);
    const headers = ['order_id', 'order_number', 'payment_method', 'payment_status', 'order_status', 'total_amount', 'placed_at', 'reconciliation_reason'];
    const csv = [headers, ...rows.map(row => headers.map(header => row[header]))]
      .map(row => row.map(csvCell).join(','))
      .join('\r\n');
    fs.writeFileSync(reportPath, `${csv}\r\n`, { mode: 0o600 });

    const counts = rows.reduce((result, row) => {
      result[row.reconciliation_reason] = (result[row.reconciliation_reason] || 0) + 1;
      return result;
    }, {});
    console.log(JSON.stringify({ report: reportPath, rows: rows.length, categories: counts, databaseChanged: false }));
    return reportPath;
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  exportPaymentReconciliation().catch(error => {
    console.error(`Payment reconciliation export failed: ${error.message}`);
    process.exit(1);
  });
}

module.exports = { exportPaymentReconciliation };
