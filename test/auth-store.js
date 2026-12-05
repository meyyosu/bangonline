'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { createAuthStore, createNeonStore, neonQuery, AuthStorageError, SESSION_MS } = require('../auth-store');

const account = { name: 'Alice', salt: 'salt', hash: 'password-hash', created: 1234 };

test('HTTP login, cookie, reconnect and logout remain correct across server restarts', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bang-auth-http-'));
  const root = path.join(__dirname, '..');
  let child, base;
  async function start() {
    const env = { ...process.env, PORT: '0', NODE_ENV: 'test', BANG_RULES_PREVIEW: '0' };
    delete env.DATABASE_URL;
    // server defaults to 3000 for PORT=0, so reserve an available test port first.
    const probe = require('node:net').createServer();
    await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
    env.PORT = String(probe.address().port);
    base = `http://127.0.0.1:${env.PORT}`;
    await new Promise((resolve) => probe.close(resolve));
    child = spawn(process.execPath, [path.join(dir, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Auth test server did not start')), 10000);
      child.stdout.once('data', () => { clearTimeout(timer); resolve(); });
      child.once('error', (error) => { clearTimeout(timer); reject(error); });
      child.once('exit', () => { clearTimeout(timer); reject(new Error('Auth test server exited')); });
    });
  }
  async function stop() {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const done = new Promise((resolve) => child.once('exit', resolve));
    child.kill();
    await done;
  }
  const post = (route, body, cookie = '') => fetch(base + route, { method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) });
  try {
    for (const file of ['server.js', 'auth-store.js', 'game.js', 'power.js', 'room-timer.js', 'room-pause.js', 'room-bots.js', 'dodge-city.json', 'valley-of-shadow.json']) {
      fs.copyFileSync(path.join(root, file), path.join(dir, file));
    }
    await start();
    let response = await post('/api/register', { username: 'Alice', password: 'test-password' });
    assert.equal(response.status, 200);
    const cookie = response.headers.get('set-cookie').split(';')[0];
    assert.match(response.headers.get('set-cookie'), /HttpOnly/);
    assert.equal((await post('/api/register', { username: 'ALICE', password: 'other-password' })).status, 400);
    assert.equal((await post('/api/login', { username: 'Alice', password: 'wrong' })).status, 401);
    await stop();
    await start();
    response = await fetch(base + '/api/me', { headers: { Cookie: cookie } });
    assert.equal((await response.json()).user, 'Alice');
    assert.equal((await post('/api/login', { username: 'alice', password: 'test-password' })).status, 200);
    assert.equal((await post('/api/logout', {}, cookie)).status, 200);
    await stop();
    await start();
    response = await fetch(base + '/api/me', { headers: { Cookie: cookie } });
    assert.equal((await response.json()).user, null);
    assert.equal((await fetch(base + '/api/health')).status, 200);
  } finally {
    await stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('file accounts and sessions survive reopening; logout stays revoked', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bang-auth-'));
  try {
    let store = createAuthStore({ dataDir });
    await store.init();
    assert.equal(await store.register('alice', account), true);
    assert.equal(await store.register('alice', { ...account, name: 'ALICE' }), false);
    await store.createSession('token', 'alice');
    store = createAuthStore({ dataDir });
    await store.init();
    assert.deepEqual(await store.getAccount('alice'), account);
    assert.equal(await store.getUser('token'), 'Alice');
    await store.deleteSession('token');
    store = createAuthStore({ dataDir });
    await store.init();
    assert.equal(await store.getUser('token'), null);
  } finally { fs.rmSync(dataDir, { recursive: true, force: true }); }
});

test('existing file accounts and legacy sessions work; expired sessions are rejected', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bang-auth-legacy-'));
  try {
    fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify({ alice: account }));
    const sessionsFile = path.join(dataDir, 'sessions.json');
    fs.writeFileSync(sessionsFile, JSON.stringify({ legacy: 'alice', expired: { key: 'alice', expires: Date.now() - 1 } }));
    let store = createAuthStore({ dataDir });
    await store.init();
    assert.equal(await store.getUser('legacy'), 'Alice');
    assert.equal(await store.getUser('expired'), null);
    const old = new Date(Date.now() - SESSION_MS - 1000);
    fs.utimesSync(sessionsFile, old, old);
    store = createAuthStore({ dataDir });
    await store.init();
    assert.equal(await store.getUser('legacy'), null);
    fs.writeFileSync(path.join(dataDir, 'users.json'), '{broken');
    await assert.rejects(createAuthStore({ dataDir }).init(), AuthStorageError);
  } finally { fs.rmSync(dataDir, { recursive: true, force: true }); }
});

test('Neon transport uses HTTPS, bound parameters, timeout and safe errors', async () => {
  const connection = 'postgresql://owner:secret@ep-test-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require';
  let request;
  const query = neonQuery(connection, async (url, options) => {
    request = { url, ...options };
    return { ok: true, json: async () => ({ fields: [{ name: 'name' }], rows: [['Alice']] }) };
  });
  assert.deepEqual(await query('SELECT $1 AS name', ["Alice'; DROP TABLE bang_users; --"]), [{ name: 'Alice' }]);
  assert.equal(request.url, 'https://ep-test-pooler.ap-southeast-1.aws.neon.tech/sql');
  assert.equal(request.headers['Neon-Connection-String'], connection);
  assert.equal(request.redirect, 'error');
  assert.ok(request.signal instanceof AbortSignal);
  assert.deepEqual(JSON.parse(request.body), { query: 'SELECT $1 AS name', params: ["Alice'; DROP TABLE bang_users; --"] });
  for (const fetchSql of [async () => { throw new Error(connection); }, async () => ({ ok: false }),
    async () => ({ ok: true, json: async () => ({ error: connection }) })]) {
    await assert.rejects(neonQuery(connection, fetchSql)('SELECT 1'), (error) => {
      assert.ok(error instanceof AuthStorageError);
      assert.ok(!error.stack.includes('secret'));
      return true;
    });
  }
  for (const url of ['not-a-url', 'https://example.com', 'postgresql://u:p@neon.tech.evil.test/db']) {
    assert.throws(() => createAuthStore({ databaseUrl: url }), AuthStorageError);
  }
});

// Execute the SQL against a local SQL engine rather than mocking each query's answer.
// This checks storage behavior, not a live Neon/PostgreSQL connection.
let DatabaseSync;
try { ({ DatabaseSync } = require('node:sqlite')); } catch {}
test('Neon SQL adapter: durable sessions, duplicate registration, expiry and namespace isolation',
  { skip: !DatabaseSync && 'SQL adapter test requires Node.js 22.13+' }, async () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON');
    const query = async (sql, params = []) => {
      const statement = db.prepare(sql);
      const bindings = Object.fromEntries(params.map((value, i) => [`$${i + 1}`, value]));
      return params.length ? statement.all(bindings) : statement.all();
    };
    try {
      let store = createNeonStore(query, 'main');
      await store.init();
      assert.equal(await store.register('alice', account), true);
      assert.equal(await store.register('alice', account), false);
      await store.createSession('private-token', 'alice');
      const saved = db.prepare('SELECT * FROM bang_sessions').get();
      assert.equal(saved.token_hash, crypto.createHash('sha256').update('private-token').digest('hex'));
      assert.ok(!JSON.stringify(saved).includes('private-token'));
      store = createNeonStore(query, 'main');
      await store.init();
      assert.equal(await store.getUser('private-token'), 'Alice');
      assert.equal((await store.getAccount('alice')).hash, account.hash);
      const preview = createNeonStore(query, 'preview');
      await preview.init();
      assert.equal(await preview.getUser('private-token'), null);
      assert.equal(await preview.getAccount('alice'), null);
      assert.equal(await preview.register('alice', { ...account, name: 'PreviewAlice' }), true);
      await store.deleteSession('private-token');
      assert.equal(await createNeonStore(query, 'main').getUser('private-token'), null);
      await store.createSession('expired', 'alice');
      db.prepare('UPDATE bang_sessions SET expires_at = 0').run();
      assert.equal(await store.getUser('expired'), null);
      await store.init();
      assert.equal(db.prepare('SELECT count(*) AS n FROM bang_sessions').get().n, 0);
    } finally { db.close(); }
  });
