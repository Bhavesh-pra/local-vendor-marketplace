const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createProductController } = require('../controllers/productController');

const responseRecorder = () => {
  const response = {};
  response.status = code => { response.statusCode = code; return response; };
  response.json = body => { response.body = body; return response; };
  return response;
};

const createSearchDatabase = () => {
  const queries = [];
  const database = {
    isPostgres: true,
    all: async sql => {
      queries.push(sql);
      if (sql.includes('SELECT product_name, brand FROM products')) {
        return [{ product_name: 'iPhone 16', brand: 'Apple' }, { product_name: 'Samsung S24', brand: 'Samsung' }];
      }
      if (sql.includes('SELECT p.product_name, p.product_name_mr')) {
        return [{ product_name: 'iPhone 16', product_name_mr: null, brand: 'Apple', category_name: 'Electronics', sales_qty: 0 }];
      }
      return [];
    },
    get: async sql => {
      queries.push(sql);
      return { total: 0 };
    },
  };
  return { database, queries };
};

const requestFor = q => ({ query: { q }, protocol: 'http', get: () => 'localhost:3000' });

test('search typo correction uses active PostgreSQL vocabulary and suggests close terms', async () => {
  global.clearSearchVocabularyCache?.();
  const { database, queries } = createSearchDatabase();
  const response = responseRecorder();
  await createProductController(database).getProducts(requestFor('iphnoe'), response);

  assert.equal(response.statusCode, undefined);
  assert.equal(response.body.didYouMean, 'iphone');
  const vocabularyQuery = queries.find(sql => sql.includes('SELECT product_name, brand FROM products'));
  assert.ok(vocabularyQuery);
  assert.match(vocabularyQuery, /product_status\s*=\s*'active'/);
  assert.doesNotMatch(vocabularyQuery, /product_status\s*=\s*"active"/);
});

test('cheap phone intent applies its documented query, category, and price ordering', async () => {
  const { database } = createSearchDatabase();
  const response = responseRecorder();
  await createProductController(database).getProducts(requestFor('cheap phone'), response);

  assert.equal(response.statusCode, undefined);
  assert.deepEqual(response.body.intentOverride, {
    qApplied: 'phone',
    categoryApplied: 'electronics',
    sortApplied: 'price_asc',
  });
});

test('suggestion ranking places a matching product prefix first', async () => {
  const { database } = createSearchDatabase();
  const response = responseRecorder();
  await createProductController(database).getProductSuggestions({ query: { q: 'iph' } }, response);

  assert.equal(response.statusCode, undefined);
  assert.equal(response.body[0], 'iPhone 16');
});
