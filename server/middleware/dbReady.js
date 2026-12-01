const mongoose = require('mongoose');

function requireDbReady(req, res, next) {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      ok: false,
      error: 'Database is unavailable.',
    });
  }
  return next();
}

module.exports = { requireDbReady };
