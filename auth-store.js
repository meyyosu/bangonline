'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const tokenHash = (token) => crypto.createHash('sha256').update(token).digest('hex');

class AuthStorageError extends Error {
  constructor() { super('Không thể kết nối nơi lưu tài khoản. Vui lòng thử lại sau.'); }
}

// Reuse a small TCP pool across requests on the long-running Render server.
function neonQuery(databaseUrl, PoolClass) {
  let url;
  try { url = new URL(databaseUrl); } catch { throw new AuthStorageError(); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.username || !url.password
      || !/^ep-[a-z0-9.-]+\.neon\.tech$/.test(url.hostname) || (url.port && url.port !== '5432')) {
    throw new AuthStorageError();
  }
  // Keep certificate verification on, regardless of sslmode in the copied URL.
  for (const key of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert']) url.searchParams.delete(key);
  const Pool = PoolClass || require('pg').Pool;
  const pool = new Pool({ connectionString: url.toString(), ssl: { rejectUnauthorized: true },
    max: 5, connectionTimeoutMillis: 15000, idleTimeoutMillis: 30000,
    query_timeout: 20000, statement_timeout: 15000, allowExitOnIdle: true,
    enableChannelBinding: true });
  pool.on('error', () => console.error('Kết nối Neon tạm thời bị gián đoạn.'));
  const query = async (sql, params = []) => {
    try { return (await pool.query(sql, params)).rows; }
    catch { throw new AuthStorageError(); }
  };
  query.close = () => pool.end();
  return query;
}

function createNeonStore(query, namespace) {
  return {
    mode: 'neon',
    async close() { if (query.close) await query.close(); },
    async init(schemaQuery = query) {
      await schemaQuery(`CREATE TABLE IF NOT EXISTS bang_users (
        namespace text NOT NULL, username text NOT NULL, name text NOT NULL,
        salt text NOT NULL, hash text NOT NULL, created bigint NOT NULL,
        PRIMARY KEY (namespace, username))`);
      await schemaQuery(`CREATE TABLE IF NOT EXISTS bang_sessions (
        namespace text NOT NULL, token_hash text NOT NULL, username text NOT NULL,
        expires_at bigint NOT NULL, PRIMARY KEY (namespace, token_hash),
        FOREIGN KEY (namespace, username) REFERENCES bang_users(namespace, username) ON DELETE CASCADE)`);
      await schemaQuery('DELETE FROM bang_sessions WHERE namespace = $1 AND expires_at <= $2', [namespace, Date.now()]);
    },
    async getAccount(key) {
      const rows = await query('SELECT name, salt, hash, created FROM bang_users WHERE namespace = $1 AND username = $2', [namespace, key]);
      return rows[0] || null;
    },
    async register(key, account) {
      const rows = await query(`INSERT INTO bang_users (namespace, username, name, salt, hash, created)
        VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (namespace, username) DO NOTHING RETURNING name`,
      [namespace, key, account.name, account.salt, account.hash, account.created]);
      return rows.length > 0;
    },
    async createSession(token, key) {
      await query('INSERT INTO bang_sessions (namespace, token_hash, username, expires_at) VALUES ($1, $2, $3, $4)',
        [namespace, tokenHash(token), key, Date.now() + SESSION_MS]);
    },
    async getUser(token) {
      const rows = await query(`SELECT u.name FROM bang_sessions s JOIN bang_users u
        ON u.namespace = s.namespace AND u.username = s.username
        WHERE s.namespace = $1 AND s.token_hash = $2 AND s.expires_at > $3`,
      [namespace, tokenHash(token), Date.now()]);
      return rows[0]?.name || null;
    },
    async deleteSession(token) {
      await query('DELETE FROM bang_sessions WHERE namespace = $1 AND token_hash = $2', [namespace, tokenHash(token)]);
    },
  };
}

function createFileStore(dataDir) {
  const usersFile = path.join(dataDir, 'users.json');
  const sessionsFile = path.join(dataDir, 'sessions.json');
  let users, sessions;
  function read(file) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return {}; throw new AuthStorageError(); }
  }
  function write(file, value) {
    try {
      fs.writeFileSync(file + '.tmp', JSON.stringify(value, null, 2));
      fs.renameSync(file + '.tmp', file);
    } catch { throw new AuthStorageError(); }
  }
  return {
    mode: 'file',
    async init() {
      fs.mkdirSync(dataDir, { recursive: true });
      users = Object.assign(Object.create(null), read(usersFile));
      sessions = Object.assign(Object.create(null), read(sessionsFile));
      // Older installations stored token -> username without an expiry.
      const legacyExpiry = fs.existsSync(sessionsFile) ? fs.statSync(sessionsFile).mtimeMs + SESSION_MS : 0;
      for (const token of Object.keys(sessions)) {
        if (typeof sessions[token] === 'string') sessions[token] = { key: sessions[token], expires: legacyExpiry };
        if (!sessions[token] || sessions[token].expires <= Date.now()) delete sessions[token];
      }
    },
    async getAccount(key) { return users[key] || null; },
    async register(key, account) {
      if (users[key]) return false;
      const next = Object.assign(Object.create(null), users, { [key]: account });
      write(usersFile, next);
      users = next;
      return true;
    },
    async createSession(token, key) {
      const next = Object.assign(Object.create(null), sessions, { [token]: { key, expires: Date.now() + SESSION_MS } });
      write(sessionsFile, next);
      sessions = next;
    },
    async getUser(token) {
      const session = sessions[token];
      return session?.expires > Date.now() ? users[session.key]?.name || null : null;
    },
    async deleteSession(token) {
      const next = Object.assign(Object.create(null), sessions);
      delete next[token];
      write(sessionsFile, next);
      sessions = next;
    },
  };
}

function createAuthStore({ dataDir, databaseUrl = '', databaseUrlUnpooled = '', namespace = 'main' }) {
  if (databaseUrl) {
    const store = createNeonStore(neonQuery(databaseUrl), namespace);
    if (databaseUrlUnpooled) {
      const init = store.init.bind(store);
      store.init = async () => {
        const schemaQuery = neonQuery(databaseUrlUnpooled);
        try { await init(schemaQuery); } finally { await schemaQuery.close(); }
      };
    }
    return store;
  }
  return createFileStore(dataDir);
}

module.exports = { createAuthStore, createNeonStore, neonQuery, AuthStorageError, SESSION_MS };
