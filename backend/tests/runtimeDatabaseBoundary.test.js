const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const backendRoot = path.resolve(__dirname, '..');
const importSqlite = /(?:require\s*\(\s*['"](?:sqlite|sqlite3)['"]\s*\)|from\s*['"](?:sqlite|sqlite3)['"])/;

function javascriptFiles(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return javascriptFiles(fullPath);
    return entry.isFile() && entry.name.endsWith('.js') ? [fullPath] : [];
  });
}

test('application runtime modules do not import SQLite drivers', () => {
  const runtimeFiles = [
    path.join(backendRoot, 'index.js'),
    path.join(backendRoot, 'db.js'),
    path.join(backendRoot, 'pgAdapter.js'),
    ...['controllers', 'middleware', 'routes', 'services'].flatMap(directory =>
      javascriptFiles(path.join(backendRoot, directory))),
  ];

  const violations = runtimeFiles.filter(file => importSqlite.test(fs.readFileSync(file, 'utf8')));
  assert.deepEqual(violations, [], 'SQLite drivers must not be imported by application runtime modules');
});

test('local uploads are excluded from the server and container', () => {
  assert.doesNotMatch(fs.readFileSync(path.join(backendRoot, 'index.js'), 'utf8'), /express\.static.*uploads/);
  assert.match(fs.readFileSync(path.join(backendRoot, '.dockerignore'), 'utf8'), /^uploads$/m);
});

test('active backend write modules do not create local uploads references', () => {
  const writePathFiles = ['controllers', 'services', 'routes'].flatMap(directory =>
    javascriptFiles(path.join(backendRoot, directory)));
  const localUploadReference = /\/uploads\//;
  const violations = writePathFiles.filter(file =>
    localUploadReference.test(fs.readFileSync(file, 'utf8')));

  assert.deepEqual(violations, [], 'active backend modules must store media outside the local uploads path');
});

test('default regression runner does not select SQLite-fixture tests', () => {
  const runnerPath = path.join(backendRoot, 'scripts', 'runRegression.js');
  const runnerSource = fs.readFileSync(runnerPath, 'utf8');
  const selectedTests = [...runnerSource.matchAll(/['"]([\w.-]+\.test\.js)['"]/g)].map(match => match[1]);
  assert.ok(selectedTests.length > 0, 'default regression runner must declare its test suites');

  const violations = selectedTests.filter(file => {
    const testPath = path.join(backendRoot, 'tests', file);
    return importSqlite.test(fs.readFileSync(testPath, 'utf8'));
  });
  assert.deepEqual(violations, [], 'default regression tests must not import SQLite drivers');
  assert.match(runnerSource, /RUN_POSTGRES_INTEGRATION:\s*''/,
    'default regression tests must never enable live PostgreSQL integration access');
});
