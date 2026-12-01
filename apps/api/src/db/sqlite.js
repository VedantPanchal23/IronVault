import { DatabaseSync } from 'node:sqlite'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

export function openDatabase(dataDir, dbPath) {
  fs.mkdirSync(dataDir, { recursive: true })
  const resolved = dbPath || path.join(dataDir, 'ironvault.db')
  const db = new DatabaseSync(resolved)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS kv (
      k TEXT PRIMARY KEY,
      v TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      name_key TEXT UNIQUE NOT NULL,
      email TEXT,
      email_key TEXT UNIQUE,
      password_hash TEXT,
      admin INTEGER NOT NULL DEFAULT 0,
      owner INTEGER NOT NULL DEFAULT 0,
      disabled INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      last_pull INTEGER
    );

    CREATE TABLE IF NOT EXISTS credentials (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      public_key TEXT NOT NULL,
      counter INTEGER NOT NULL DEFAULT 0,
      transports TEXT NOT NULL DEFAULT '[]',
      name TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_cred_user ON credentials(user_id);

    CREATE TABLE IF NOT EXISTS invites (
      code TEXT PRIMARY KEY,
      created_by TEXT,
      created_at TEXT NOT NULL,
      used_by TEXT,
      used_at TEXT,
      revoked INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS push_subs (
      endpoint TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device_id TEXT,
      keys_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_push_user ON push_subs(user_id);

    CREATE TABLE IF NOT EXISTS state_docs (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      rev INTEGER NOT NULL DEFAULT 0,
      wid TEXT NOT NULL DEFAULT '',
      wids_json TEXT NOT NULL DEFAULT '[]',
      ts INTEGER NOT NULL DEFAULT 0,
      doc_json TEXT NOT NULL DEFAULT '{}',
      updated_at INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS api_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      prefix TEXT NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      scopes_json TEXT NOT NULL,
      expires_at INTEGER,
      revoked_at INTEGER,
      last_used_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS shared_routines (
      id TEXT PRIMARY KEY,
      author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      author_name TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      routine_json TEXT NOT NULL,
      likes_json TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS device_links (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pair_codes (
      code_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts INTEGER NOT NULL,
      event TEXT NOT NULL,
      user_id TEXT,
      detail_json TEXT
    );
  `)
  return db
}

export function getOrCreateKv(db, key, factory) {
  const row = db.prepare('SELECT v FROM kv WHERE k = ?').get(key)
  if (row) return row.v
  const val = factory()
  db.prepare('INSERT INTO kv (k, v) VALUES (?, ?)').run(key, val)
  return val
}

/**
 * One-time automatic migration if an existing Backup (openGym) data directory
 * with db.json + state-<uid>.json is mounted on an empty IronVault database.
 */
export function migrateLegacyJsonIfEmpty(db, dataDir) {
  const count = db.prepare('SELECT COUNT(*) AS c FROM users').get().c
  if (count > 0) return false
  const dbJsonPath = path.join(dataDir, 'db.json')
  if (!fs.existsSync(dbJsonPath)) return false
  let legacy
  try { legacy = JSON.parse(fs.readFileSync(dbJsonPath, 'utf8')) } catch { return false }
  if (!legacy || !Array.isArray(legacy.users) || !legacy.users.length) return false

  db.exec('BEGIN IMMEDIATE')
  try {
    const insUser = db.prepare(`INSERT OR IGNORE INTO users
      (id, name, name_key, email, email_key, password_hash, admin, owner, disabled, created_at, last_pull)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    const insCred = db.prepare(`INSERT OR IGNORE INTO credentials
      (id, user_id, public_key, counter, transports, name, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
    const insInv = db.prepare(`INSERT OR IGNORE INTO invites
      (code, created_by, created_at, used_by, used_at, revoked)
      VALUES (?, ?, ?, ?, ?, ?)`)
    const insSub = db.prepare(`INSERT OR IGNORE INTO push_subs
      (endpoint, user_id, device_id, keys_json, created_at)
      VALUES (?, ?, ?, ?, ?)`)
    const insState = db.prepare(`INSERT OR IGNORE INTO state_docs
      (user_id, rev, wid, wids_json, ts, doc_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)

    for (const u of legacy.users) {
      const name = String(u.name || 'User')
      const nk = String(u.nameKey || name.normalize('NFKC').trim().toLowerCase())
      insUser.run(
        u.id, name, nk, u.email || null, u.emailKey || null, u.passwordHash || null,
        u.admin ? 1 : 0, u.owner ? 1 : 0, u.disabled ? 1 : 0,
        u.created || new Date().toISOString(), u.lastPull || null
      )
      const stPath = path.join(dataDir, `state-${String(u.id).replace(/[^a-zA-Z0-9_-]/g, '')}.json`)
      if (fs.existsSync(stPath)) {
        try {
          const doc = JSON.parse(fs.readFileSync(stPath, 'utf8'))
          insState.run(
            u.id, Number(doc._rev) || 0, String(doc._wid || crypto.randomBytes(8).toString('hex')),
            JSON.stringify(Array.isArray(doc._wids) ? doc._wids : []),
            Number(doc._ts) || 0, JSON.stringify(doc), Date.now()
          )
        } catch { /* unreadable state skipped cleanly */ }
      }
    }
    for (const c of legacy.creds || []) {
      insCred.run(
        c.id, c.userId, c.publicKey, Number(c.counter) || 0,
        JSON.stringify(Array.isArray(c.transports) ? c.transports : []),
        c.name || null, c.created || new Date().toISOString()
      )
    }
    for (const inv of legacy.invites || []) {
      insInv.run(inv.code, inv.createdBy || null, inv.created || new Date().toISOString(), inv.usedBy || null, inv.usedAt || null, inv.revoked ? 1 : 0)
    }
    for (const sub of legacy.subs || []) {
      insSub.run(sub.endpoint, sub.userId, sub.deviceId || null, JSON.stringify(sub.keys || {}), sub.created || new Date().toISOString())
    }
    db.exec('COMMIT')
    return true
  } catch (err) {
    db.exec('ROLLBACK')
    console.error('Legacy db.json migration skipped:', err.message)
    return false
  }
}
