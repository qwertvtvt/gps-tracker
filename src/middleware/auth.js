const { timingSafeEqual } = require('node:crypto');

function safeEqual(actual, expected) {
  const actualBuffer = Buffer.from(actual);
  const expectedBuffer = Buffer.from(expected);
  return actualBuffer.length === expectedBuffer.length
    && timingSafeEqual(actualBuffer, expectedBuffer);
}

function unauthorized(res) {
  res.set('WWW-Authenticate', 'Basic realm="GPS Tracker", charset="UTF-8"');
  return res.status(401).json({ success: false, error: 'Authentication required' });
}

function auth(req, res, next) {
  const { AUTH_USER: username, AUTH_PASSWORD: password } = process.env;
  if (!username || !password) {
    return res.status(500).json({ success: false, error: 'Server authentication is not configured' });
  }

  const match = /^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(req.get('Authorization') || '');
  if (!match) {
    return unauthorized(res);
  }

  const decoded = Buffer.from(match[1], 'base64').toString('utf8');
  const separator = decoded.indexOf(':');
  if (separator < 0) {
    return unauthorized(res);
  }

  const suppliedUsername = decoded.slice(0, separator);
  const suppliedPassword = decoded.slice(separator + 1);
  const validUsername = safeEqual(suppliedUsername, username);
  const validPassword = safeEqual(suppliedPassword, password);

  if (!validUsername || !validPassword) {
    return unauthorized(res);
  }
  return next();
}

module.exports = auth;
