'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { neonQuery } = require('../auth-store');

const root = path.join(__dirname, '..');
const envFile = ['.env', '.env.local'].map((file) => path.join(root, file)).find((file) => fs.existsSync(file));
if (envFile) process.loadEnvFile(envFile);

// Explicit opt-in command only: creates a unique test account, then deletes only that account.
test('live Neon: HTTP auth, SQL persistence, SSE, restart, expiry and revocation', { timeout: 120000 }, async () => {
  assert.ok(process.env.DATABASE_URL, 'Run neon deploy to obtain DATABASE_URL first');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bang-neon-live-'));
  const name = 'Neon' + crypto.randomBytes(5).toString('hex');
  const key = name.toLowerCase();
  const password = crypto.randomBytes(20).toString('hex');
  const query = neonQuery(process.env.DATABASE_URL);
  let child, base, created = false;
  async function start() {
    const probe = net.createServer();
    await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
    const port = probe.address().port;
    await new Promise((resolve) => probe.close(resolve));
    base = `http://127.0.0.1:${port}`;
    child = spawn(process.execPath, [path.join(dir, 'server.js')], {
      env: { ...process.env, NODE_PATH: path.join(root, 'node_modules'), NODE_ENV: 'test',
        PORT: String(port), BANG_RULES_PREVIEW: '0' },
      stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Server startup failed; check database connectivity')), 40000);
      child.stdout.once('data', () => { clearTimeout(timer); resolve(); });
      child.once('error', () => { clearTimeout(timer); reject(new Error('Could not start server')); });
      child.once('exit', () => { clearTimeout(timer); reject(new Error('Server exited before readiness')); });
    });
  }
  async function stop() {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const done = new Promise((resolve) => child.once('exit', resolve));
    child.kill();
    await done;
  }
  async function request(route, body, cookie = '') {
    return fetch(base + route, { method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(25000) });
  }
  const cookieOf = (response) => response.headers.get('set-cookie').split(';')[0];
  try {
    for (const file of ['server.js', 'auth-store.js', 'game.js', 'power.js', 'room-timer.js', 'room-pause.js', 'room-bots.js', 'dodge-city.json', 'valley-of-shadow.json']) {
      fs.copyFileSync(path.join(root, file), path.join(dir, file));
    }
    fs.mkdirSync(path.join(dir, 'public'));
    for (const file of ['index.html', 'app.js', 'style.css', 'mobile.css', 'sounds.js']) {
      fs.copyFileSync(path.join(root, 'public', file), path.join(dir, 'public', file));
    }
    await start();
    assert.equal((await (await request('/api/health')).json()).authStorage, 'neon');
    assert.equal((await request('/')).status, 200);
    console.log('PASS app started with live Neon; health and frontend HTTP 200');
    let response = await request('/api/register', { username: name, password });
    assert.equal(response.status, 200);
    created = true;
    const cookie = cookieOf(response);
    const token = cookie.split('=')[1];
    const rows = await query('SELECT salt, hash FROM bang_users WHERE namespace = $1 AND username = $2', ['main', key]);
    assert.equal(rows.length, 1);
    assert.notEqual(rows[0].hash, password);
    assert.equal(rows[0].hash, crypto.scryptSync(password, rows[0].salt, 64).toString('hex'));
    const session = await query('SELECT token_hash FROM bang_sessions WHERE namespace = $1 AND username = $2', ['main', key]);
    assert.equal(session[0].token_hash, crypto.createHash('sha256').update(token).digest('hex'));
    console.log('PASS registration persisted scrypt password hash and hashed session token in PostgreSQL');
    assert.equal((await request('/api/register', { username: name.toUpperCase(), password })).status, 400);
    assert.equal((await request('/api/login', { username: name, password: 'wrong' })).status, 401);
    response = await request('/api/rooms', { name: 'Neon verification', characterChoices: 1 }, cookie);
    assert.equal(response.status, 200);
    const code = (await response.json()).code;
    const controller = new AbortController();
    try {
      const stream = await fetch(base + `/api/rooms/${code}/stream`, { headers: { Cookie: cookie },
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) });
      assert.equal(stream.status, 200);
      assert.match(stream.headers.get('content-type'), /text\/event-stream/);
      const { value } = await stream.body.getReader().read();
      assert.match(new TextDecoder().decode(value), /"type":"room"/);
    } finally { controller.abort(); }
    console.log('PASS authenticated room creation and live SSE through database-backed session');
    await stop();
    await start();
    assert.equal((await (await request('/api/me', null, cookie)).json()).user, name);
    response = await request('/api/login', { username: name.toUpperCase(), password });
    assert.equal(response.status, 200);
    const secondCookie = cookieOf(response);
    console.log('PASS server restart preserved account and existing login cookie');
    assert.equal((await request('/api/logout', {}, cookie)).status, 200);
    await stop();
    await start();
    assert.equal((await (await request('/api/me', null, cookie)).json()).user, null);
    assert.equal((await (await request('/api/me', null, secondCookie)).json()).user, name);
    await query('UPDATE bang_sessions SET expires_at = 0 WHERE namespace = $1 AND username = $2', ['main', key]);
    assert.equal((await (await request('/api/me', null, secondCookie)).json()).user, null);
    console.log('PASS logout revocation survived restart; other session remained valid until expiry');
  } finally {
    await stop();
    if (created) await query('DELETE FROM bang_users WHERE namespace = $1 AND username = $2', ['main', key]);
    await query.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
