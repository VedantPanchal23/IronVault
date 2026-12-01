import crypto from 'node:crypto'
import { json, readBody } from '../http/context.js'

export function registerAdminRoutes(routes, ctx) {
  const { db, auth, config, audit } = ctx

  const requireAdmin = (req, res) => {
    const user = auth.readSession(req)
    if (!user) { json(res, 401, { error: 'not signed in' }); return null }
    if (!user.admin) { json(res, 403, { error: 'admin only' }); return null }
    return user
  }

  routes['GET /api/admin/users'] = async (req, res) => {
    const admin = requireAdmin(req, res)
    if (!admin) return
    const rows = db.prepare(`
      SELECT u.id, u.name, u.admin, u.owner, u.disabled, u.created_at, u.last_pull,
             s.rev, s.ts, s.doc_json,
             (SELECT COUNT(*) FROM credentials c WHERE c.user_id = u.id) AS passkeys
      FROM users u
      LEFT JOIN state_docs s ON s.user_id = u.id
      ORDER BY u.created_at ASC
    `).all()
    const users = rows.map(r => {
      let workouts = 0, routines = 0
      try {
        const d = JSON.parse(r.doc_json || '{}')
        workouts = Array.isArray(d.workouts) ? d.workouts.length : 0
        routines = Array.isArray(d.routines) ? d.routines.length : 0
      } catch { /* ignore */ }
      return {
        id: r.id,
        name: r.name,
        admin: !!(r.admin || config.adminUids.includes(r.id)),
        owner: !!r.owner,
        disabled: !!r.disabled,
        created: r.created_at,
        lastSync: Math.max(r.ts || 0, r.last_pull || 0) || null,
        rev: r.rev || 0,
        passkeys: r.passkeys,
        workouts,
        routines,
      }
    })
    json(res, 200, { users })
  }

  routes['POST /api/admin/user/disable'] = async (req, res) => {
    const admin = requireAdmin(req, res)
    if (!admin) return
    const body = await readBody(req)
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(body.uid)
    if (!target) return json(res, 404, { error: 'User not found' })
    if (target.owner) return json(res, 403, { error: 'Cannot disable instance owner' })
    db.prepare('UPDATE users SET disabled = ? WHERE id = ?').run(body.disabled ? 1 : 0, target.id)
    audit('admin.user.disable', admin.id, { target: target.id, disabled: !!body.disabled })
    json(res, 200, { ok: true })
  }

  routes['POST /api/admin/user/delete'] = async (req, res) => {
    const admin = requireAdmin(req, res)
    if (!admin) return
    const body = await readBody(req)
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(body.uid)
    if (!target) return json(res, 404, { error: 'User not found' })
    if (target.owner || (target.admin && !admin.owner)) return json(res, 403, { error: 'Forbidden' })
    db.prepare('DELETE FROM users WHERE id = ?').run(target.id)
    audit('admin.user.delete', admin.id, { target: target.id, name: target.name })
    json(res, 200, { ok: true })
  }

  routes['POST /api/admin/user/role'] = async (req, res) => {
    const admin = requireAdmin(req, res)
    if (!admin) return
    if (!admin.owner) return json(res, 403, { error: 'Owner only' })
    const body = await readBody(req)
    db.prepare('UPDATE users SET admin = ? WHERE id = ?').run(body.admin ? 1 : 0, body.uid)
    audit('admin.user.role', admin.id, { target: body.uid, admin: !!body.admin })
    json(res, 200, { ok: true })
  }

  routes['GET /api/admin/invites'] = async (req, res) => {
    const admin = requireAdmin(req, res)
    if (!admin) return
    const invites = db.prepare('SELECT * FROM invites ORDER BY created_at DESC LIMIT 100').all()
    json(res, 200, { invites })
  }

  routes['POST /api/admin/invites/new'] = async (req, res) => {
    const admin = requireAdmin(req, res)
    if (!admin) return
    const code = crypto.randomBytes(4).toString('hex').toUpperCase()
    db.prepare('INSERT INTO invites (code, created_by, created_at) VALUES (?, ?, ?)').run(code, admin.id, new Date().toISOString())
    audit('admin.invite.new', admin.id, { code })
    json(res, 200, { code })
  }

  routes['POST /api/admin/invites/revoke'] = async (req, res) => {
    const admin = requireAdmin(req, res)
    if (!admin) return
    const body = await readBody(req)
    db.prepare('UPDATE invites SET revoked = 1 WHERE code = ?').run(String(body.code || '').toUpperCase())
    audit('admin.invite.revoke', admin.id, { code: body.code })
    json(res, 200, { ok: true })
  }

  routes['GET /api/admin/audit'] = async (req, res) => {
    const admin = requireAdmin(req, res)
    if (!admin) return
    const rows = db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 200').all()
    json(res, 200, { events: rows.map(r => ({ ...r, detail: JSON.parse(r.detail_json || '{}') })) })
  }
}
