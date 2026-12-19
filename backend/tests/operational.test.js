const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createAdminController } = require('../controllers/adminController');

const responseRecorder = () => {
  const response = {};
  response.status = code => { response.statusCode = code; return response; };
  response.json = body => { response.body = body; return response; };
  return response;
};

const createMetricsDatabase = ({ empty = false } = {}) => ({
  get: async sql => {
    if (sql.includes('AVG(duration_ms)')) return empty ? { avg_duration: null, count: '0' } : { avg_duration: '233.5', count: '3' };
    if (sql.includes('SUM(CASE WHEN status_code')) return empty ? { total_hits: '0', error_hits: '0' } : { total_hits: '3', error_hits: '1' };
    if (sql.includes("event_name = 'search_used'")) return { count: empty ? '0' : '1' };
    if (sql.includes("event_name = 'recommendation_click'")) return { count: empty ? '0' : '1' };
    if (sql.includes("event_name = 'product_view'")) return { count: empty ? '0' : '4' };
    return { count: empty ? '0' : '2' };
  },
  all: async sql => {
    if (sql.includes('FROM api_metrics')) {
      return empty ? [] : [{ method: 'GET', path: '/api/products', avg_duration: '200', max_duration: '350', hits: '2' }];
    }
    return empty ? [] : [{ created_at: '2026-12-14T10:00:00Z', metadata: '{"payment_method":"CARD","amount":150,"reason":"SIMULATED_FAILURE"}' }];
  },
});

test('operational metrics return numeric PostgreSQL aggregate fields and parsed failed payments', async () => {
  const controller = createAdminController(createMetricsDatabase());
  const response = responseRecorder();
  await controller.getOperationalMetrics({}, response);

  assert.equal(response.statusCode, undefined);
  assert.deepEqual(response.body.summary, {
    avg_response_time: 233.5,
    total_requests: 3,
    error_rate: (1 / 3) * 100,
    search_usage_rate: 50,
    recommendation_ctr: 25,
  });
  assert.deepEqual(response.body.slowestEndpoints[0], {
    method: 'GET', path: '/api/products', avg_duration: 200, max_duration: 350, hits: 2,
  });
  assert.equal(response.body.failedPayments[0].payment_method, 'CARD');
});

test('empty operational metrics produce finite zero rates and numeric counts', async () => {
  const controller = createAdminController(createMetricsDatabase({ empty: true }));
  const response = responseRecorder();
  await controller.getOperationalMetrics({}, response);

  assert.equal(response.statusCode, undefined);
  assert.deepEqual(response.body.summary, {
    avg_response_time: 0,
    total_requests: 0,
    error_rate: 0,
    search_usage_rate: 0,
    recommendation_ctr: 0,
  });
  assert.ok(Object.values(response.body.summary).every(Number.isFinite));
});
