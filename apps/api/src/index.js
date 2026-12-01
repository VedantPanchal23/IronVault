import http from 'node:http'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import webpush from 'web-push'
import { openDatabase, getOrCreateKv, migrateLegacyJsonIfEmpty } from './db/sqlite.js'
import { createAuthHelpers, createSseHub, json } from './http/context.js'
import { createBackoff, createWindow } from './lib/rate-limit.js'
import { warmUp } from './lib/password.js'
import { registerAuthRoutes } from './routes/auth.js'
import { registerDataRoutes } from './routes/data.js'
import { registerLibraryRoutes } from './routes/library.js'
import { registerPushRoutes } from './routes/push.js'
import { registerAdminRoutes } from './routes/admin.js'
import { registerTokenRoutes } from './routes/tokens.js'
import { registerMediaRoutes } from './routes/media.js'
import { registerCoachRoutes } from './routes/coach.js'

const truthy = (v, def = false) => (v == null || v === '' ? def : /^(1|true|yes|on)$/i.test(String(v)))

export function createApiApp(opts = {}) {
  const env = opts.env || process.env
  const dataDir = opts.dataDir || env.DATA_DIR || path.resolve(process.cwd(), 'data')
  fs.mkdirSync(dataDir, { recursive: true })
  const db = openDatabase(dataDir, opts.dbPath || env.DB_PATH)
  migrateLegacyJsonIfEmpty(db, dataDir)

  const config = {
    port: +(opts.port ?? env.PORT ?? 3000),
    rpId: env.RP_ID || 'localhost',
    rpName: env.RP_NAME || 'IronVault',
    origin: env.ORIGIN || 'http://localhost:8080',
    originExplicit: Boolean(env.ORIGIN && env.ORIGIN.trim()),
    sessionDays: Math.max(1, +(env.SESSION_DAYS || 90) || 90),
    adminUids: (env.ADMIN_UIDS || '').split(',').map(s => s.trim()).filter(Boolean),
    inviteOnly: truthy(env.INVITE_ONLY, false),
    firstUserAdmin: truthy(env.FIRST_USER_ADMIN, true),
    allowGuest: truthy(env.ALLOW_GUEST, true),
    passwordLogin: truthy(env.PASSWORD_LOGIN, true),
    libraryOn: truthy(env.LIBRARY, true),
    trainersOn: truthy(env.TRAINERS, true),
    coachDisabled: truthy(env.COACH_DISABLED, false),
    trustProxy: truthy(env.TRUST_PROXY, false),
  }

  const secret = getOrCreateKv(db, 'secret', () => crypto.randomBytes(32).toString('hex'))
  const vapid = JSON.parse(getOrCreateKv(db, 'vapid', () => JSON.stringify(webpush.generateVAPIDKeys())))
  const vapidSubject = env.VAPID_SUBJECT || (/^https:/i.test(config.origin) ? config.origin : 'mailto:admin@localhost')
  try { webpush.setVapidDetails(vapidSubject, vapid.publicKey, vapid.privateKey) } catch { /* custom test origin */ }

  const auth = createAuthHelpers({ db, secret, origin: config.origin, originExplicit: config.originExplicit, sessionDays: config.sessionDays, adminUids: config.adminUids })
  const sse = createSseHub()
  const limitAddr = createBackoff({ free: 10, baseMs: 30000 })
  const limitLogin = createBackoff({ free: 5, baseMs: 60000 })
  const limitSignup = createWindow({ max: 10, windowMs: 3600000 })

  const audit = (event, userId = null, detail = {}) => {
    try {
      db.prepare('INSERT INTO audit_log (ts, event, user_id, detail_json) VALUES (?, ?, ?, ?)').run(Date.now(), event, userId, JSON.stringify(detail))
    } catch { /* non-fatal */ }
  }

  const clientIp = req => {
    if (config.trustProxy) {
      const fwd = req.headers['cf-connecting-ip'] || req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0]
      if (fwd && String(fwd).trim()) return String(fwd).trim()
    }
    return req.socket?.remoteAddress || '0.0.0.0'
  }

  const ctx = { db, auth, sse, config, dataDir, vapid, audit, clientIp, limitAddr, limitLogin, limitSignup, env, secret, coachFetch: opts.coachFetch, coachLookup: opts.coachLookup }
  const routes = {}
  registerAuthRoutes(routes, ctx)
  registerDataRoutes(routes, ctx)
  registerLibraryRoutes(routes, ctx)
  registerPushRoutes(routes, ctx)
  registerAdminRoutes(routes, ctx)
  registerTokenRoutes(routes, ctx)
  registerMediaRoutes(routes, ctx)
  registerCoachRoutes(routes, ctx)

  // Compile parameterized routes like 'GET /api/media/{hash}'
  const compiled = Object.entries(routes).map(([key, handler]) => {
    const [method, pattern] = key.split(' ')
    const names = []
    const regexStr = '^' + pattern.replace(/\{([^}]+)\}/g, (_, n) => { names.push(n); return '([^/]+)' }) + '$'
    return { key, method, regex: new RegExp(regexStr), names, handler }
  })

  const CSRF_EXEMPT = new Set(['POST /api/pair/redeem'])

  const server = http.createServer(async (req, res) => {
    const urlPath = new URL(req.url || '/', 'http://x').pathname
    const method = (req.method || 'GET').toUpperCase()
    const match = compiled.find(r => r.method === method && r.regex.test(urlPath))
    if (!match) return json(res, 404, { error: 'Not found' })
    if (!auth.csrfOk(req, method, match.key, CSRF_EXEMPT)) {
      return json(res, 403, { error: 'Cross-origin request refused.', code: 'origin-mismatch', expected: config.origin })
    }
    const params = {}
    const m = match.regex.exec(urlPath)
    match.names.forEach((n, i) => { params[n] = decodeURIComponent(m[i + 1]) })
    try {
      await match.handler(req, res, params)
    } catch (err) {
      if (err?.status) return json(res, err.status, { error: err.message })
      console.error('[api]', match.key, err)
      if (!res.headersSent) json(res, 500, { error: 'Internal server error' })
    }
  })

  warmUp()
  return {
    server,
    db,
    close: () => new Promise(resolve => server.close(() => { db.close(); resolve() })),
  }
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('index.js')) {
  const app = createApiApp()
  const port = +(process.env.PORT || 3000)
  app.server.listen(port, () => {
    console.log(`IronVault API listening on http://127.0.0.1:${port} (SQLite WAL)`)
  })
}
