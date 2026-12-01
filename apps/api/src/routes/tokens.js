import crypto from 'node:crypto'
import { json, readBody } from '../http/context.js'

const hashToken = raw => crypto.createHash('sha256').update(raw).digest('hex')

export function registerTokenRoutes(routes, ctx) {
  const { db, auth } = ctx

  const readApiToken = req => {
    const raw = (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim()
    if (!raw.startsWith('ivt_') && !raw.startsWith('ogt_')) return null
    const row = db.prepare('SELECT * FROM api_tokens WHERE token_hash = ? AND revoked_at IS NULL').get(hashToken(raw))
    if (!row || (row.expires_at && Date.now() > row.expires_at)) return null
    const user = db.prepare('SELECT * FROM users WHERE id = ? AND disabled = 0').get(row.user_id)
    if (!user) return null
    db.prepare('UPDATE api_tokens SET last_used_at = ? WHERE id = ?').run(Date.now(), row.id)
    return { token: row, user, scopes: JSON.parse(row.scopes_json || '[]') }
  }

  routes['GET /api/tokens'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const tokens = db.prepare('SELECT id, label, prefix, scopes_json, expires_at, revoked_at, last_used_at, created_at FROM api_tokens WHERE user_id = ? ORDER BY created_at DESC').all(user.id)
    json(res, 200, { tokens: tokens.map(t => ({ ...t, scopes: JSON.parse(t.scopes_json || '[]') })) })
  }

  routes['POST /api/tokens'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const body = await readBody(req)
    const label = String(body.label || 'MCP / Automation').trim().slice(0, 60)
    const scopes = Array.isArray(body.scopes) && body.scopes.length ? body.scopes : ['read:workouts', 'read:plan', 'write:workouts', 'write:plan']
    const raw = 'ivt_' + crypto.randomBytes(24).toString('base64url')
    const id = 'tok_' + crypto.randomBytes(6).toString('hex')
    const days = Math.min(365, Math.max(1, Number(body.days) || 90))
    db.prepare(`INSERT INTO api_tokens (id, user_id, label, prefix, token_hash, scopes_json, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(id, user.id, label, raw.slice(0, 10), hashToken(raw), JSON.stringify(scopes), Date.now() + days * 86400000, Date.now())
    json(res, 201, { id, label, token: raw, scopes })
  }

  routes['POST /api/tokens/revoke'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const body = await readBody(req)
    db.prepare('UPDATE api_tokens SET revoked_at = ? WHERE id = ? AND user_id = ?').run(Date.now(), body.id, user.id)
    json(res, 200, { ok: true })
  }

  routes['GET /api/token/me'] = async (req, res) => {
    const t = readApiToken(req)
    if (!t) return json(res, 401, { error: 'invalid token' })
    json(res, 200, { user: { id: t.user.id, name: t.user.name }, scopes: t.scopes })
  }

  routes['GET /api/token/data'] = async (req, res) => {
    const t = readApiToken(req)
    if (!t) return json(res, 401, { error: 'invalid token' })
    const row = db.prepare('SELECT rev, wid, doc_json FROM state_docs WHERE user_id = ?').get(t.user.id)
    json(res, 200, { rev: row?.rev || 0, wid: row?.wid || '', state: JSON.parse(row?.doc_json || '{}') })
  }

  routes['PUT /api/token/data'] = async (req, res) => {
    const t = readApiToken(req)
    if (!t) return json(res, 401, { error: 'invalid token' })
    if (!t.scopes.includes('write:workouts')) {
      return json(res, 403, { error: 'token missing write:workouts scope' })
    }
    return ctx.putDataForUser(t.user, req, res)
  }
}
