const assert = require('node:assert/strict');
const test = require('node:test');

process.env.AUTH_USER = 'test-user';
process.env.AUTH_PASSWORD = 'test-password';
process.env.DATABASE_PATH = ':memory:';

const app = require('../src/app');
const { db, deleteExpiredLocations, retentionDays } = require('../src/database');

function authHeader(username = process.env.AUTH_USER, password = process.env.AUTH_PASSWORD) {
  return `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
}

test('location API authenticates, validates, saves, and filters location history', async (t) => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => {
    server.closeAllConnections();
    return new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const unauthorized = await fetch(`${baseUrl}/api/location`);
  assert.equal(unauthorized.status, 401);
  assert.match(unauthorized.headers.get('www-authenticate'), /^Basic/);
  assert.equal((await fetch(`${baseUrl}/`)).status, 401);

  const headers = {
    Authorization: authHeader(),
    'Content-Type': 'application/json'
  };
  const page = await fetch(`${baseUrl}/`, { headers });
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);

  const emptyLatest = await fetch(`${baseUrl}/api/location`, { headers });
  assert.equal(emptyLatest.status, 200);
  assert.equal(await emptyLatest.json(), null);

  const invalid = await fetch(`${baseUrl}/api/location`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      latitude: 91,
      longitude: 136,
      timestamp: 100
    })
  });
  assert.equal(invalid.status, 400);

  const first = await fetch(`${baseUrl}/api/location`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      latitude: 35.3912,
      longitude: 136.7222,
      accuracy: 5,
      timestamp: 101
    })
  });
  assert.equal(first.status, 201);
  assert.deepEqual(await first.json(), { success: true, id: 1 });

  const second = await fetch(`${baseUrl}/api/location`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      latitude: 35.392,
      longitude: 136.723,
      timestamp: 100
    })
  });
  assert.equal(second.status, 201);

  const latest = await fetch(`${baseUrl}/api/location`, { headers });
  assert.deepEqual(await latest.json(), {
    latitude: 35.3912,
    longitude: 136.7222,
    accuracy: 5,
    timestamp: 101
  });

  const history = await fetch(`${baseUrl}/api/history?from=100&to=101&limit=1`, { headers });
  assert.deepEqual(await history.json(), {
    locations: [{
      latitude: 35.392,
      longitude: 136.723,
      accuracy: null,
      timestamp: 100
    }]
  });

  const invalidQuery = await fetch(`${baseUrl}/api/history?limit=0`, { headers });
  assert.equal(invalidQuery.status, 400);

  const unauthorizedDelete = await fetch(`${baseUrl}/api/history`, { method: 'DELETE' });
  assert.equal(unauthorizedDelete.status, 401);

  const deleted = await fetch(`${baseUrl}/api/history`, {
    method: 'DELETE',
    headers
  });
  assert.deepEqual(await deleted.json(), { success: true, deletedCount: 2 });
  assert.equal(await (await fetch(`${baseUrl}/api/location`, { headers })).json(), null);
  assert.deepEqual(await (await fetch(`${baseUrl}/api/history`, { headers })).json(), {
    locations: []
  });

  const cutoff = 1_000_000;
  const insert = db.prepare(`
    INSERT INTO LOCATIONS (latitude, longitude, accuracy, timestamp)
    VALUES (35, 136, NULL, ?)
  `);
  insert.run(cutoff - retentionDays * 24 * 60 * 60 - 1);
  insert.run(cutoff - retentionDays * 24 * 60 * 60);
  assert.equal(deleteExpiredLocations(cutoff), 1);
});
