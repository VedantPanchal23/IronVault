import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import {
  EXDB,
  EXIDX,
  MUSCLE_NAME,
  buildSessionEntries,
  fatigueOf,
  searchExercises,
  sessionPrs,
  streakInfo,
  todayISO,
  uid,
} from '@ironvault/core'
import { workoutVolume } from '@ironvault/core/history.js'
import { addWeighIn } from '@ironvault/core/weigh-ins.js'
import { stampPut } from '@ironvault/core/sync-stamps.js'

export function createIronVaultMcp({
  baseUrl = process.env.IRONVAULT_URL || 'http://127.0.0.1:3000',
  token = process.env.IRONVAULT_TOKEN || '',
  fetchImpl = globalThis.fetch,
} = {}) {
  const apiFetch = async (path, opts = {}) => {
    if (!token) throw new Error('IRONVAULT_TOKEN is not set')
    const url = baseUrl.replace(/\/+$/, '') + path
    const res = await fetchImpl(url, {
      ...opts,
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token,
        ...(opts.headers || {}),
      },
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
    return data
  }

  const putState = async (doc, nextState) => apiFetch('/api/token/data', {
    method: 'PUT',
    body: JSON.stringify({
      baseRev: doc.rev,
      baseWid: doc.wid,
      stamped: true,
      state: stampPut(doc.state || {}, nextState, { stamped: true }),
    }),
  })

  const server = new McpServer({ name: 'ironvault', version: '2.0.0' })

  server.tool(
    'get_profile',
    'Fetch IronVault account summary, streak, routines, and workout count',
    {},
    async () => {
      const [me, doc] = await Promise.all([apiFetch('/api/token/me'), apiFetch('/api/token/data')])
      const state = doc.state || {}
      const streak = streakInfo(state, todayISO())
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            user: me.user,
            scopes: me.scopes,
            rev: doc.rev,
            unit: state.unit || 'kg',
            workoutsCount: (state.workouts || []).length,
            routinesCount: (state.routines || []).length,
            streak,
          }, null, 2),
        }],
      }
    }
  )

  server.tool(
    'search_exercises',
    'Search IronVault catalogue of 5,632 exercises by keyword',
    { query: z.string().min(1), limit: z.number().int().min(1).max(30).optional() },
    async ({ query, limit = 10 }) => {
      const matches = searchExercises(EXDB, query).slice(0, limit).map(e => ({
        id: e.id,
        name: e.n,
        equipment: e.eq,
        bodyPart: e.bp,
        targetMuscle: e.tg,
      }))
      return { content: [{ type: 'text', text: JSON.stringify(matches, null, 2) }] }
    }
  )

  server.tool(
    'get_recent_workouts',
    'List recent workouts with exercises and volume',
    { limit: z.number().int().min(1).max(20).optional() },
    async ({ limit = 5 }) => {
      const { state = {} } = await apiFetch('/api/token/data')
      const list = (state.workouts || [])
        .slice()
        .sort((a, b) => (b.start || 0) - (a.start || 0))
        .slice(0, limit)
        .map(w => ({
          id: w.id,
          date: w.d,
          name: w.name,
          volume: workoutVolume(w, state),
          prs: w.prs || [],
          exercises: (w.entries || []).map(e => ({
            id: e.id,
            name: EXIDX[e.id]?.n || e.id,
            sets: (e.sets || []).filter(s => s.done).length,
          })),
        }))
      return { content: [{ type: 'text', text: JSON.stringify(list, null, 2) }] }
    }
  )

  server.tool(
    'get_muscle_recovery',
    'Compute current muscle fatigue levels and recovery readiness',
    {},
    async () => {
      const { state = {} } = await apiFetch('/api/token/data')
      const f = fatigueOf(state.workouts || [], Date.now())
      const muscles = Object.entries(f)
        .filter(([, score]) => score > 0.05)
        .sort((a, b) => b[1] - a[1])
        .map(([slug, score]) => ({
          muscle: MUSCLE_NAME[slug] || slug,
          fatigue: Math.round(score * 100) / 100,
          status: score > 0.5 ? 'fatigued' : score >= 0.25 ? 'recovering' : 'ready',
        }))
      return { content: [{ type: 'text', text: JSON.stringify(muscles, null, 2) }] }
    }
  )

  server.tool(
    'log_workout',
    'Log a completed workout directly to IronVault and sync live via SSE',
    {
      name: z.string().min(1).max(80),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      entries: z.array(z.object({
        exerciseId: z.string().min(1),
        sets: z.array(z.object({
          w: z.number().min(0).default(0),
          r: z.number().int().min(1),
          rir: z.number().min(0).max(5).optional(),
        })).min(1),
      })).min(1),
    },
    async ({ name, date = todayISO(), entries }) => {
      const doc = await apiFetch('/api/token/data')
      const state = doc.state || {}
      const normalizedEntries = entries.map(e => ({
        id: e.exerciseId,
        sets: e.sets.map(s => ({ w: s.w, r: s.r, done: true, ...(s.rir != null ? { rir: s.rir } : {}) })),
      }))
      const { prs } = sessionPrs(state, normalizedEntries)
      const now = Date.now()
      const workout = {
        id: uid(),
        d: date,
        start: now - 45 * 60000,
        end: now,
        name,
        entries: normalizedEntries,
        prs,
      }
      const next = {
        ...state,
        workouts: [...(state.workouts || []), workout],
        _ts: now,
      }
      const saved = await putState(doc, next)
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({ ok: true, rev: saved.rev, workoutId: workout.id, prs }, null, 2),
        }],
      }
    }
  )

  server.tool(
    'get_routines',
    'List saved workout routines and weekday/rotation schedule assignments',
    {},
    async () => {
      const { state = {} } = await apiFetch('/api/token/data')
      const routines = (state.routines || []).map(r => ({
        id: r.id,
        name: r.name,
        folder: r.folder || null,
        archived: !!r.archived,
        exercises: (r.ex || []).map(e => ({
          id: e.id,
          name: EXIDX[e.id]?.n || e.id,
          sets: e.sets || 3,
          reps: e.reps,
          sec: e.sec,
          prog: e.prog || state.progDefault || 'linear',
        })),
      }))
      return { content: [{ type: 'text', text: JSON.stringify({ week: state.week || {}, scheduleMode: state.scheduleMode || 'week', routines }, null, 2) }] }
    }
  )

  server.tool(
    'preview_session',
    'Preview the prescribed sets, reps, and weights a routine will open with today',
    { routineId: z.string().min(1) },
    async ({ routineId }) => {
      const { state = {} } = await apiFetch('/api/token/data')
      const routine = (state.routines || []).find(r => r.id === routineId)
      if (!routine) throw new Error(`Routine ${routineId} not found`)
      const entries = buildSessionEntries(state, routine).map(en => ({
        exerciseId: en.id,
        name: EXIDX[en.id]?.n || en.id,
        why: en.plan?.why || null,
        sets: en.sets,
      }))
      return { content: [{ type: 'text', text: JSON.stringify({ routineId: routine.id, name: routine.name, entries }, null, 2) }] }
    }
  )

  server.tool(
    'save_routine',
    'Create or update a workout routine in IronVault and sync live via SSE',
    {
      id: z.string().optional(),
      name: z.string().min(1).max(80),
      folder: z.string().max(40).optional(),
      exercises: z.array(z.object({
        exerciseId: z.string().min(1),
        sets: z.number().int().min(1).max(20).default(3),
        reps: z.number().int().min(1).max(100).optional(),
        sec: z.number().int().min(1).max(3600).optional(),
        prog: z.string().optional(),
      })).min(1),
    },
    async ({ id, name, folder, exercises }) => {
      const doc = await apiFetch('/api/token/data')
      const state = doc.state || {}
      const now = Date.now()
      const existing = id ? (state.routines || []).find(r => r.id === id) : null
      const routine = {
        ...(existing || { id: id || uid() }),
        name,
        ...(folder ? { folder } : {}),
        ex: exercises.map(e => ({
          id: e.exerciseId,
          sets: e.sets,
          ...(e.sec != null ? { mode: 'time', sec: e.sec } : { reps: e.reps ?? 10 }),
          prog: e.prog || state.progDefault || 'linear',
          weight: 0,
        })),
        _ts: now,
      }
      const list = (state.routines || []).filter(r => r.id !== routine.id)
      list.push(routine)
      const saved = await putState(doc, { ...state, routines: list, _ts: now })
      return { content: [{ type: 'text', text: JSON.stringify({ ok: true, rev: saved.rev, routineId: routine.id }, null, 2) }] }
    }
  )

  server.tool(
    'log_bodyweight',
    'Log a body-weight weigh-in to IronVault and sync live via SSE',
    {
      weight: z.number().positive(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    },
    async ({ weight, date = todayISO() }) => {
      const doc = await apiFetch('/api/token/data')
      const next = structuredClone(doc.state || { unit: 'kg', bodyweight: [] })
      const now = Date.now()
      const reading = addWeighIn(next, { d: date, w: weight, t: now })
      next._ts = now
      const saved = await putState(doc, next)
      return { content: [{ type: 'text', text: JSON.stringify({ ok: true, rev: saved.rev, reading }, null, 2) }] }
    }
  )

  return { server, apiFetch }
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('index.js')) {
  if (!process.env.VITEST) {
    const { server } = createIronVaultMcp()
    const transport = new StdioServerTransport()
    await server.connect(transport)
  }
}
