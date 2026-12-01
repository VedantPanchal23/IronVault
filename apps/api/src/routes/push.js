import webpush from 'web-push'
import crypto from 'node:crypto'
import { pushEndpointError } from '../lib/net-guard.js'
import { testPush, restTimerPush } from '../lib/push-messages.js'
import { json, readBody } from '../http/context.js'

const MAX_SUBS_PER_USER = 12
const activeTimers = new Map() // `${uid}:${deviceId}` -> timeoutId

export function registerPushRoutes(routes, ctx) {
  const { db, auth, vapid } = ctx

  async function sendToUser(uid, payload, { deviceId = null } = {}) {
    const subs = db.prepare('SELECT * FROM push_subs WHERE user_id = ?').all(uid)
    for (const sub of subs) {
      if (deviceId && sub.device_id && sub.device_id !== deviceId) continue
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: JSON.parse(sub.keys_json) },
          JSON.stringify(payload)
        )
      } catch (err) {
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          db.prepare('DELETE FROM push_subs WHERE endpoint = ?').run(sub.endpoint)
        }
      }
    }
  }

  routes['GET /api/push/public-key'] = async (_req, res) => json(res, 200, { key: vapid.publicKey })

  routes['POST /api/push/subscribe'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const body = await readBody(req)
    const sub = body.subscription
    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
      return json(res, 400, { error: 'invalid subscription' })
    }
    const bad = pushEndpointError(sub.endpoint)
    if (bad) return json(res, 400, { error: bad })
    const keys = { p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) }
    const deviceId = typeof body.deviceId === 'string' && body.deviceId.length <= 64 ? body.deviceId : null

    const existing = db.prepare('SELECT user_id, keys_json FROM push_subs WHERE endpoint = ?').get(sub.endpoint)
    if (existing && existing.user_id !== user.id) {
      const ek = JSON.parse(existing.keys_json || '{}')
      const a = crypto.createHash('sha256').update(`${ek.p256dh}\n${ek.auth}`).digest()
      const b = crypto.createHash('sha256').update(`${keys.p256dh}\n${keys.auth}`).digest()
      if (!crypto.timingSafeEqual(a, b)) return json(res, 409, { error: 'subscription belongs to another account' })
    }

    db.prepare(`INSERT INTO push_subs (endpoint, user_id, device_id, keys_json, created_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, device_id = COALESCE(excluded.device_id, push_subs.device_id), keys_json = excluded.keys_json`)
      .run(sub.endpoint, user.id, deviceId, JSON.stringify(keys), new Date().toISOString())

    const mine = db.prepare('SELECT endpoint FROM push_subs WHERE user_id = ? ORDER BY created_at ASC').all(user.id)
    if (mine.length > MAX_SUBS_PER_USER) {
      for (const drop of mine.slice(0, mine.length - MAX_SUBS_PER_USER)) {
        db.prepare('DELETE FROM push_subs WHERE endpoint = ?').run(drop.endpoint)
      }
    }
    json(res, 200, { ok: true })
  }

  routes['GET /api/push/status'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const endpoint = new URL(req.url, 'http://x').searchParams.get('endpoint') || ''
    const row = db.prepare('SELECT device_id FROM push_subs WHERE user_id = ? AND endpoint = ?').get(user.id, endpoint)
    json(res, 200, row ? { subscribed: true, deviceId: row.device_id || null } : { subscribed: false })
  }

  routes['POST /api/push/unsubscribe'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const body = await readBody(req)
    if (body.endpoint) db.prepare('DELETE FROM push_subs WHERE user_id = ? AND endpoint = ?').run(user.id, body.endpoint)
    json(res, 200, { ok: true })
  }

  routes['POST /api/push/test'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    await sendToUser(user.id, testPush('en'))
    json(res, 200, { ok: true })
  }

  routes['POST /api/push/rest-timer'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const body = await readBody(req)
    const sec = Math.min(900, Math.max(1, Number(body.sec) || 90))
    const key = `${user.id}:${body.deviceId || 'all'}`
    clearTimeout(activeTimers.get(key))
    const id = setTimeout(() => {
      activeTimers.delete(key)
      sendToUser(user.id, restTimerPush('en', body.nextName), { deviceId: body.deviceId || null }).catch(() => {})
    }, sec * 1000)
    activeTimers.set(key, id)
    json(res, 200, { ok: true })
  }

  routes['POST /api/push/rest-timer/cancel'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const body = await readBody(req)
    const key = `${user.id}:${body.deviceId || 'all'}`
    clearTimeout(activeTimers.get(key))
    activeTimers.delete(key)
    json(res, 200, { ok: true })
  }
}
