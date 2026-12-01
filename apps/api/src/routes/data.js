import crypto from 'node:crypto'
import { stampPut } from '@ironvault/core/sync-stamps.js'
import { nudgeFor, excusedOn } from '@ironvault/core/nudge.js'
import { json, readBody } from '../http/context.js'

const WID_KEEP = 50
const PULL_NOTE_MS = 10 * 60 * 1000

const record = x => !!x && typeof x === 'object' && !Array.isArray(x)
const records = v => (Array.isArray(v) ? v.filter(record) : [])

function forClient(S) {
  if (!S || typeof S !== 'object') return null
  if (!('_unstamped' in S || '_prior' in S)) return S
  const { _unstamped, _prior, ...rest } = S
  return rest
}

export function registerDataRoutes(routes, ctx) {
  const { db, auth, sse } = ctx

  function readDoc(uid) {
    const row = db.prepare('SELECT rev, wid, wids_json, ts, doc_json FROM state_docs WHERE user_id = ?').get(uid)
    if (!row) return { rev: 0, wid: '', wids: [], ts: 0, doc: null }
    let doc = null
    try { doc = JSON.parse(row.doc_json || '{}') } catch { doc = {} }
    return { rev: row.rev, wid: row.wid, wids: JSON.parse(row.wids_json || '[]'), ts: row.ts, doc }
  }

  routes['GET /api/data'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const now = Date.now()
    if (!user.last_pull || now - user.last_pull >= PULL_NOTE_MS) {
      // O(1) single-row column update — never rewrites db.json
      db.prepare('UPDATE users SET last_pull = ? WHERE id = ?').run(now, user.id)
    }
    const { rev, wid, doc } = readDoc(user.id)
    const state = doc && Object.keys(doc).length ? { ...forClient(doc), _rev: rev, _wid: wid } : null
    json(res, 200, { state, rev, wid })
  }

  routes['GET /api/data/rev'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const row = db.prepare('SELECT rev, wid FROM state_docs WHERE user_id = ?').get(user.id)
    json(res, 200, { rev: row?.rev || 0, wid: row?.wid || '' })
  }

  // Real-time SSE live sync stream for instant multi-device updates
  routes['GET /api/events'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    sse.subscribe(user.id, res)
  }

  ctx.putDataForUser = async (user, req, res) => {
    const body = await readBody(req)
    if (!body.state || typeof body.state !== 'object' || Array.isArray(body.state)) {
      return json(res, 400, { error: 'invalid state' })
    }
    if (!Object.keys(body.state).some(k => k !== '_rev' && k !== '_ts')) {
      return json(res, 400, { error: 'state required' })
    }
    const listOk = v => v == null || Array.isArray(v)
    if (!listOk(body.state.workouts) || !listOk(body.state.routines)) {
      return json(res, 400, { error: 'invalid state' })
    }
    for (const k of ['workouts', 'routines']) {
      if (Array.isArray(body.state[k])) body.state[k] = records(body.state[k])
    }

    db.exec('BEGIN IMMEDIATE')
    let result
    try {
      const { rev: curRev, wid: curWid, wids: curWids, doc: cur } = readDoc(user.id)
      if (
        (body.baseRev != null && body.baseRev !== curRev) ||
        (body.baseRev != null && typeof body.baseWid === 'string' && curWid && body.baseWid !== curWid)
      ) {
        db.exec('ROLLBACK')
        return json(res, 409, {
          error: 'conflict',
          rev: curRev,
          wid: curWid,
          state: cur ? { ...forClient(cur), _rev: curRev, _wid: curWid } : null,
        })
      }

      const next = body.state
      delete next.active
      const storedReset = Number(cur?.resetAt) || 0
      if (storedReset > (Number(next.resetAt) || 0)) {
        next.resetAt = cur.resetAt
        if (cur.resetIds && typeof cur.resetIds === 'object') next.resetIds = cur.resetIds
        else delete next.resetIds
      }

      const report = {}
      stampPut(cur, next, {
        overRead: body.baseRev != null && body.baseRev === curRev,
        stamped: body.stamped === true,
        report,
      })
      const nextRev = report.changed ? curRev + 2 : curRev + 1
      const nextWid = crypto.randomBytes(8).toString('hex')
      const nextWids = [...curWids, ...(curWid ? [curWid] : [])].filter(x => typeof x === 'string').slice(-WID_KEEP)
      next._rev = nextRev
      next._wid = nextWid
      next._wids = nextWids
      const text = JSON.stringify(next)

      db.prepare(`INSERT INTO state_docs (user_id, rev, wid, wids_json, ts, doc_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          rev = excluded.rev, wid = excluded.wid, wids_json = excluded.wids_json,
          ts = excluded.ts, doc_json = excluded.doc_json, updated_at = excluded.updated_at`)
        .run(user.id, nextRev, nextWid, JSON.stringify(nextWids), Number(next._ts) || Date.now(), text, Date.now())

      db.exec('COMMIT')
      result = { ok: true, ts: next._ts || null, rev: nextRev, wid: nextWid }
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }

    sse.emit(user.id, 'rev', { rev: result.rev, wid: result.wid })
    json(res, 200, result)
  }

  routes['PUT /api/data'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    return ctx.putDataForUser(user, req, res)
  }

  routes['GET /api/nudge-check'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const date = new URL(req.url, 'http://x').searchParams.get('date') || ''
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date + 'T00:00:00Z'))) {
      return json(res, 400, { error: 'date must be YYYY-MM-DD' })
    }
    const { rev, doc } = readDoc(user.id)
    const d = doc || {}
    const done = (Array.isArray(d.workouts) ? d.workouts : []).some(w => w?.d === date) || excusedOn(d, date)
    let nudge = false
    try { nudge = !done && !!nudgeFor(d, date) } catch { nudge = true }
    json(res, 200, { date, done, nudge, rev })
  }

  // Full backup export compatible with IronVault JSON format
  routes['GET /api/data/export'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const { rev, doc } = readDoc(user.id)
    json(res, 200, { exportedAt: new Date().toISOString(), app: 'IronVault', rev, state: forClient(doc || {}) })
  }

  // RFC 5545 iCalendar workout log feed
  routes['GET /api/data/calendar.ics'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const { doc } = readDoc(user.id)
    const fmtUtc = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
    const esc = s => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n')
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//IronVault//Training Log//EN']
    for (const w of Array.isArray(doc?.workouts) ? doc.workouts.slice(-250) : []) {
      if (!w?.d) continue
      const startMs = Number(w.start) || Date.parse(`${w.d}T12:00:00Z`) || Date.now()
      const endMs = Number(w.end) > startMs ? Number(w.end) : startMs + 45 * 60000
      lines.push(
        'BEGIN:VEVENT',
        `UID:${esc(w.id || `${w.d}-${startMs}`)}@ironvault`,
        `DTSTAMP:${fmtUtc(Date.now())}`,
        `DTSTART:${fmtUtc(startMs)}`,
        `DTEND:${fmtUtc(endMs)}`,
        `SUMMARY:${esc(w.name || 'Workout')}`,
        'END:VEVENT'
      )
    }
    lines.push('END:VCALENDAR', '')
    res.writeHead(200, {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="ironvault-workouts.ics"',
      'Cache-Control': 'no-store',
    })
    res.end(lines.join('\r\n'))
  }
}
