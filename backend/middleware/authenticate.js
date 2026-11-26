const jwt = require('jsonwebtoken');
async function identify(request) {
  const match = /^Bearer\s+(\S+)$/i.exec(request.headers.authorization || '');
  if (!match || !process.env.JWT_SECRET) return false;
  let payload;
  try { payload = jwt.verify(match[1], process.env.JWT_SECRET, { algorithms: ['HS256'] }); }
  catch { return false; }
  if (!payload || !payload.userId) return false;
  const database = request.app?.locals?.database;
  if (!database) return false;
  const user = await database.get('SELECT user_id, username, role, status, session_version FROM users WHERE user_id = ?', [payload.userId]);
  if (!user || user.status !== 'active' || Number(user.session_version || 0) !== Number(payload.sessionVersion || 0)) return false;
  request.userId = user.user_id;
  request.username = user.username;
  request.name = user.username;
  request.role = user.role;
  return true;
}
const authenticateHeader = async (request, response, next) => {
  try {
    if (!await identify(request)) return response.status(401).json({ message: 'Invalid or expired session' });
    next();
  } catch (error) { next(error); }
};
const optionalAuthenticateHeader = async (request, response, next) => {
  try { await identify(request); next(); } catch (error) { next(error); }
};
module.exports = { authenticateHeader, optionalAuthenticateHeader };
