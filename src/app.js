require('dotenv').config();

const path = require('node:path');
const express = require('express');
const auth = require('./middleware/auth');
const { deleteExpiredLocations } = require('./database');
const locationRoutes = require('./routes/location');

const app = express();
const port = Number(process.env.PORT) || 3000;

app.disable('x-powered-by');
app.use(auth);
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use(express.json({ limit: '16kb' }));
app.use('/api', locationRoutes);
app.use(express.static(path.join(__dirname, '..', 'public')));

app.use((req, res) => {
  res.status(404).json({ success: false, error: 'Not found' });
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.status === 400 || error.status === 413) {
    const message = error.status === 413 ? 'Request body too large' : 'Invalid request';
    return res.status(error.status).json({ success: false, error: message });
  }
  console.error(error);
  return res.status(500).json({ success: false, error: 'Internal server error' });
});

if (require.main === module) {
  if (!process.env.AUTH_USER || !process.env.AUTH_PASSWORD) {
    console.error('AUTH_USER and AUTH_PASSWORD must be set.');
    process.exitCode = 1;
  } else {
    try {
      const deletedCount = deleteExpiredLocations();
      if (deletedCount > 0) {
        console.log(`Removed ${deletedCount} expired location(s).`);
      }

      const cleanupTimer = setInterval(() => {
        try {
          const removed = deleteExpiredLocations();
          if (removed > 0) {
            console.log(`Removed ${removed} expired location(s).`);
          }
        } catch (error) {
          console.error('Automatic location cleanup failed:', error);
        }
      }, 24 * 60 * 60 * 1000);
      cleanupTimer.unref();

      app.listen(port, '0.0.0.0', () => {
        console.log(`GPS Tracker listening on http://0.0.0.0:${port}`);
      });
    } catch (error) {
      console.error('Initial location cleanup failed:', error);
      process.exitCode = 1;
    }
  }
}

module.exports = app;
