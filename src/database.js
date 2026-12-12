const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');

const secondsPerDay = 24 * 60 * 60;
const retentionDays = Number(process.env.LOCATION_RETENTION_DAYS ?? 30);
if (!Number.isSafeInteger(retentionDays) || retentionDays < 1
  || !Number.isSafeInteger(retentionDays * secondsPerDay)) {
  throw new Error('LOCATION_RETENTION_DAYS must be a positive safe integer.');
}

const databasePath = process.env.DATABASE_PATH || path.join(__dirname, '..', 'data', 'locations.db');

if (databasePath !== ':memory:') {
  fs.mkdirSync(path.dirname(path.resolve(databasePath)), { recursive: true });
}

const db = new Database(databasePath);
db.pragma('journal_mode = WAL');
db.exec(`
  CREATE TABLE IF NOT EXISTS LOCATIONS (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    accuracy REAL,
    timestamp INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_locations_timestamp ON LOCATIONS(timestamp);
`);

const deleteExpired = db.prepare('DELETE FROM LOCATIONS WHERE timestamp < ?');

function deleteExpiredLocations(now = Math.floor(Date.now() / 1000)) {
  const cutoff = now - retentionDays * secondsPerDay;
  return deleteExpired.run(cutoff).changes;
}

module.exports = { db, deleteExpiredLocations, retentionDays };
