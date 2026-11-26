// Each controller invocation owns its asynchronous database context. This keeps
// existing BEGIN/COMMIT handlers on one PostgreSQL client, including nested services.
const scopeController = (factory) => (database, ...args) => {
  const controller = factory(database, ...args);
  if (!database.withContext) return controller;
  return Object.fromEntries(Object.entries(controller).map(([name, handler]) => [
    name, (...params) => database.withContext(() => handler(...params)),
  ]));
};

module.exports = { scopeController };
