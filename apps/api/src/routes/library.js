import crypto from 'node:crypto'
import { streakInfo } from '@ironvault/core/streak.js'
import { todayISO } from '@ironvault/core/format.js'
import { json, readBody } from '../http/context.js'

export function registerLibraryRoutes(routes, ctx) {
  const { db, auth, config } = ctx

  routes['GET /api/shared'] = async (req, res) => {
    if (!config.libraryOn) return json(res, 404, { error: 'Community library disabled.' })
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const rows = db.prepare('SELECT id, author_id, author_name, title, summary, routine_json, likes_json, created_at FROM shared_routines ORDER BY created_at DESC LIMIT 200').all()
    const items = rows.map(r => {
      const likes = JSON.parse(r.likes_json || '[]')
      return {
        id: r.id,
        authorId: r.author_id,
        authorName: r.author_name,
        title: r.title,
        summary: r.summary,
        routine: JSON.parse(r.routine_json),
        likesCount: likes.length,
        liked: likes.includes(user.id),
        mine: r.author_id === user.id,
        createdAt: r.created_at,
      }
    })
    json(res, 200, { items })
  }

  routes['POST /api/shared'] = async (req, res) => {
    if (!config.libraryOn) return json(res, 404, { error: 'Community library disabled.' })
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const body = await readBody(req)
    const routine = body.routine
    if (!routine || typeof routine !== 'object' || !Array.isArray(routine.ex) || !routine.ex.length) {
      return json(res, 400, { error: 'Routine with exercises is required.' })
    }
    const id = 'sr_' + crypto.randomBytes(8).toString('hex')
    const title = String(body.title || routine.name || 'Shared routine').trim().slice(0, 80)
    const summary = String(body.summary || '').trim().slice(0, 240)
    const cleanRoutine = {
      name: title,
      emoji: typeof routine.emoji === 'string' ? routine.emoji : 'figureStrength',
      color: typeof routine.color === 'string' ? routine.color : null,
      ex: routine.ex.slice(0, 40),
    }
    db.prepare(`INSERT INTO shared_routines (id, author_id, author_name, title, summary, routine_json, likes_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, '[]', ?)`).run(id, user.id, user.name, title, summary, JSON.stringify(cleanRoutine), Date.now())
    json(res, 201, { ok: true, id })
  }

  routes['POST /api/shared/{id}/like'] = async (req, res, params) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const row = db.prepare('SELECT likes_json FROM shared_routines WHERE id = ?').get(params.id)
    if (!row) return json(res, 404, { error: 'Not found' })
    const set = new Set(JSON.parse(row.likes_json || '[]'))
    if (set.has(user.id)) set.delete(user.id)
    else set.add(user.id)
    const arr = [...set]
    db.prepare('UPDATE shared_routines SET likes_json = ? WHERE id = ?').run(JSON.stringify(arr), params.id)
    json(res, 200, { liked: set.has(user.id), likesCount: arr.length })
  }

  routes['DELETE /api/shared/{id}'] = async (req, res, params) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const row = db.prepare('SELECT author_id FROM shared_routines WHERE id = ?').get(params.id)
    if (!row) return json(res, 404, { error: 'Not found' })
    if (row.author_id !== user.id && !user.admin) return json(res, 403, { error: 'Forbidden' })
    db.prepare('DELETE FROM shared_routines WHERE id = ?').run(params.id)
    json(res, 200, { ok: true })
  }

  // Friends training pulse & leaderboard for profiles on the same self-hosted server
  routes['GET /api/friends/pulse'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const today = todayISO()
    const rows = db.prepare(`
      SELECT u.id, u.name, s.doc_json
      FROM users u
      LEFT JOIN state_docs s ON s.user_id = u.id
      WHERE u.disabled = 0
      ORDER BY u.name ASC
      LIMIT 100
    `).all()
    const friends = rows.map(r => {
      let doc = {}
      try { doc = JSON.parse(r.doc_json || '{}') } catch { doc = {} }
      const workouts = Array.isArray(doc.workouts) ? doc.workouts : []
      if (doc.sharePulse === false && r.id !== user.id) {
        return { id: r.id, name: r.name, private: true, me: r.id === user.id }
      }
      const st = streakInfo(doc, today)
      const last = workouts.at(-1) || null
      return {
        id: r.id,
        name: r.name,
        me: r.id === user.id,
        totalWorkouts: workouts.length,
        streakWeeks: st.current,
        thisWeekDone: st.thisWeekDone,
        lastWorkoutDate: last?.d || null,
        lastWorkoutName: last?.name || null,
      }
    })
    json(res, 200, { friends })
  }
}
