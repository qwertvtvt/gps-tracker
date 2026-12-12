const express = require('express');
const { db } = require('../database');

const router = express.Router();
const insertLocation = db.prepare(`
  INSERT INTO LOCATIONS (latitude, longitude, accuracy, timestamp)
  VALUES (@latitude, @longitude, @accuracy, @timestamp)
`);
const getLatestLocation = db.prepare(`
  SELECT latitude, longitude, accuracy, timestamp
  FROM LOCATIONS
  ORDER BY timestamp DESC, id DESC
  LIMIT 1
`);
const deleteAllLocations = db.prepare('DELETE FROM LOCATIONS');

function isNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function isTimestamp(value) {
  return Number.isSafeInteger(value);
}

router.post('/location', (req, res, next) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || !isNumber(body.latitude) || body.latitude < -90 || body.latitude > 90
    || !isNumber(body.longitude) || body.longitude < -180 || body.longitude > 180
    || (body.accuracy !== undefined
      && (!isNumber(body.accuracy) || body.accuracy < 0))
    || !isTimestamp(body.timestamp)) {
    return res.status(400).json({ success: false, error: 'Invalid request' });
  }

  try {
    const result = insertLocation.run({
      latitude: body.latitude,
      longitude: body.longitude,
      accuracy: body.accuracy ?? null,
      timestamp: body.timestamp
    });
    return res.status(201).json({ success: true, id: Number(result.lastInsertRowid) });
  } catch (error) {
    return next(error);
  }
});

router.get('/location', (req, res, next) => {
  try {
    return res.json(getLatestLocation.get() || null);
  } catch (error) {
    return next(error);
  }
});

router.get('/history', (req, res, next) => {
  const { from, to, limit } = req.query;
  const parsed = {};
  for (const [name, value] of Object.entries({ from, to, limit })) {
    if (value === undefined) continue;
    const pattern = name === 'limit' ? /^\d+$/ : /^-?\d+$/;
    if (typeof value !== 'string' || !pattern.test(value)) {
      return res.status(400).json({ success: false, error: 'Invalid request' });
    }

    const number = Number(value);
    if (!Number.isSafeInteger(number) || (name === 'limit' && number < 1)) {
      return res.status(400).json({ success: false, error: 'Invalid request' });
    }
    parsed[name] = number;
  }

  if (parsed.from !== undefined && parsed.to !== undefined && parsed.from > parsed.to) {
    return res.status(400).json({ success: false, error: 'Invalid request' });
  }

  const conditions = [];
  const parameters = {};
  if (parsed.from !== undefined) {
    conditions.push('timestamp >= @from');
    parameters.from = parsed.from;
  }
  if (parsed.to !== undefined) {
    conditions.push('timestamp <= @to');
    parameters.to = parsed.to;
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const limitClause = parsed.limit === undefined ? '' : 'LIMIT @limit';
  if (parsed.limit !== undefined) parameters.limit = parsed.limit;

  try {
    const locations = db.prepare(`
      SELECT latitude, longitude, accuracy, timestamp
      FROM LOCATIONS
      ${where}
      ORDER BY timestamp ASC, id ASC
      ${limitClause}
    `).all(parameters);
    return res.json({ locations });
  } catch (error) {
    return next(error);
  }
});

router.delete('/history', (req, res, next) => {
  try {
    const result = deleteAllLocations.run();
    return res.json({ success: true, deletedCount: result.changes });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
