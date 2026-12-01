import { create } from 'zustand'
import {
  registerCustom,
  mergeStates,
  buildDemoState,
  uid,
} from '@ironvault/core'
import { sanitizeAccent } from '@ironvault/core/accent.js'
import { registerExerciseAliases } from '@ironvault/core/exercise-aliases.js'
import { stateJson } from '@ironvault/core/state-json.js'
import { stampPut } from '@ironvault/core/sync-stamps.js'
import { DEFAULT_TEMPLATE_ID } from '@ironvault/core/structuralBalanceTemplates.js'
import { idbGet, idbSet } from './idb.js'
import { api, openRevStream, setRemoteAuth } from '../lib/api.js'
import { detectBrowserLang, setLanguage } from '../lib/i18n.js'
import { applyThemeAndAccent } from '../lib/themes.js'
import { loadRemoteConfig, MOBILE, nativeLoadState, nativeSaveState, saveRemoteConfig } from '../lib/mobile.js'

const LS_STATE = 'ironvault_state'
const LS_META = 'ironvault_meta'
const LS_GUEST = 'ironvault_guest'

export const DEF = {
  unit: 'kg',
  restSec: 90,
  restPauseSec: 15,
  sound: true,
  vibrate: true,
  theme: 'dark',
  accent: 'brand',
  accentCustom: null,
  body: 'male',
  targetW: null,
  rateGoal: null,
  bodyweight: [],
  routines: [],
  routineFolders: [],
  week: {},
  dayPlan: {},
  dayNotes: {},
  dayForm: {},
  measurements: [],
  measurementEnabled: null,
  customMeasurements: [],
  measureUnit: null,
  queue: null,
  rotation: null,
  scheduleMode: null,
  programmes: {},
  programme: null,
  exWeights: {},
  workouts: [],
  active: null,
  customEx: [],
  modules: {},
  workoutView: 'cards',
  collapseCompleted: false,
  exerciseView: 'list',
  heatmapMetric: 'time',
  volumeWarmups: false,
  volumeBodyweight: false,
  reminder: { on: false, time: '08:00', tz: null, nudge: false, tone: 'friendly' },
  effort: 'rir',
  equipProfiles: [],
  activeEquipId: null,
  equipFilterOn: false,
  exNotes: {},
  exAliases: {},
  exShownName: {},
  favEx: [],
  weekStart: 1,
  wdec: 1,
  speedUnit: null,
  barWeights: {},
  plates: {},
  loadKind: {},
  dbLoad: {},
  dumbbells: {},
  stackWeights: {},
  exUnit: {},
  gymCards: [],
  lastGymCardId: null,
  checkIn: true,
  showWeightCard: true,
  weighIn: false,
  connStatus: true,
  connLocal: true,
  startFrom: 'plan',
  warmupAuto: 'off',
  lastFrom: 'routine',
  progDefault: 'linear',
  enParens: {},
  enOnly: {},
  logRef: 'last',
  balanceTemplate: DEFAULT_TEMPLATE_ID,
  balanceOverrides: {},
  coach: { chat: [], profile: null, insights: [] },
  lang: 'en',
  langAuto: true,
  _ts: 0,
}

const clone = o => JSON.parse(JSON.stringify(o))

export function freshState(lang = detectBrowserLang()) {
  return sanitizeAccent({
    ...clone(DEF),
    lang,
    langAuto: true,
    _ts: Date.now(),
  })
}

export function hydrateState(raw) {
  if (!raw || typeof raw !== 'object') return freshState()
  return sanitizeAccent({
    ...clone(DEF),
    ...raw,
    lang: raw.lang || detectBrowserLang(),
  })
}

function draftOf(prev) {
  const base = {}
  for (const k of Object.keys(prev)) {
    let val = prev[k]
    let cloned = false
    Object.defineProperty(base, k, {
      enumerable: true,
      configurable: true,
      get() {
        if (!cloned && val && typeof val === 'object') {
          val = clone(val)
          cloned = true
        }
        return val
      },
      set(v) {
        val = v
        cloned = true
      },
    })
  }
  return base
}

function readLocalSync() {
  try {
    const raw = localStorage.getItem(LS_STATE) || localStorage.getItem('gym_state')
    return raw ? hydrateState(JSON.parse(raw)) : freshState()
  } catch {
    return freshState()
  }
}

function readMetaSync() {
  try {
    const raw = localStorage.getItem(LS_META)
    return raw ? JSON.parse(raw) : { rev: 0, wid: null, dirty: false }
  } catch {
    return { rev: 0, wid: null, dirty: false }
  }
}

function writeLocalMeta(meta) {
  try { localStorage.setItem(LS_META, JSON.stringify(meta)) } catch { /* ignore */ }
  idbSet('kv', 'meta', meta).catch(() => {})
}

function syncRegistries(S) {
  try { registerCustom(S.customEx || []) } catch { /* ignore */ }
  try { registerExerciseAliases(S.exAliases || {}, S.exShownName || {}) } catch { /* ignore */ }
}

export const useStore = create((set, get) => {
  const initial = readLocalSync()
  const initialMeta = readMetaSync()
  syncRegistries(initial)

  let pushTimer = null
  let saveTimer = null
  let pushInFlight = null
  let pullInFlight = null
  let closeSse = null
  let pollTimer = null
  let forceReplace = false
  let sandbox = null

  const persistNow = async stateObj => {
    const json = stateJson(stateObj)
    try { localStorage.setItem(LS_STATE, json) } catch { /* quota */ }
    await idbSet('kv', 'state', stateObj)
    if (MOBILE) await nativeSaveState(json)
  }

  const schedulePersist = stateObj => {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => { persistNow(stateObj) }, 120)
  }

  const stopSyncWatchers = () => {
    if (closeSse) { closeSse(); closeSse = null }
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null }
  }

  const startSyncWatchers = () => {
    stopSyncWatchers()
    if (!get().user) return
    closeSse = openRevStream(
      ({ rev }) => {
        if (!pushInFlight && Number(rev) > get().rev) get().pullSync()
      },
      () => {}
    )
    pollTimer = setInterval(() => {
      if (get().user && !document.hidden) get().checkRev()
    }, 30000)
  }

  return {
    S: initial,
    user: null,
    config: {
      app_name: 'IronVault',
      password_login: true,
      library: { on: true },
      trainers: { on: true },
      coach: { enabled: false },
      sse: true,
    },
    rev: initialMeta.rev || 0,
    wid: initialMeta.wid || null,
    dirty: !!initialMeta.dirty,
    guest: (() => { try { return localStorage.getItem(LS_GUEST) === '1' } catch { return false } })(),
    ready: false,
    sync: { status: MOBILE ? 'local' : 'idle', lastAt: 0 },
    inspector: null,
    tourSandbox: false,

    setInspector: inspector => set({ inspector }),

    update: fn => {
      const cur = get().S
      const draft = draftOf(cur)
      const res = fn(draft)
      const next = sanitizeAccent((res && typeof res === 'object') ? res : draft)
      next._ts = Date.now()
      if (next.customEx !== cur.customEx || next.exAliases !== cur.exAliases || next.exShownName !== cur.exShownName) {
        syncRegistries(next)
      }
      if (next.theme !== cur.theme || next.accent !== cur.accent || next.accentCustom !== cur.accentCustom) {
        applyThemeAndAccent(next)
      }
      if (next.lang !== cur.lang || next.enParens !== cur.enParens || next.enOnly !== cur.enOnly) {
        setLanguage(next.lang, { enParens: next.enParens, enOnly: next.enOnly }).catch(() => {})
      }

      set({ S: next, dirty: sandbox ? get().dirty : true })
      if (sandbox) return

      const meta = { rev: get().rev, wid: get().wid, dirty: true }
      writeLocalMeta(meta)
      schedulePersist(next)

      if (get().user) {
        set({ sync: { ...get().sync, status: 'pending' } })
        clearTimeout(pushTimer)
        pushTimer = setTimeout(() => { get().pushSync() }, 700)
      }
    },

    enterTourSandbox: sampleState => {
      if (!sandbox) sandbox = { real: get().S, rev: get().rev }
      const demo = hydrateState(sampleState || buildDemoState())
      set({ S: demo, tourSandbox: true })
    },

    exitTourSandbox: () => {
      if (!sandbox) return
      const real = sandbox.real
      sandbox = null
      syncRegistries(real)
      applyThemeAndAccent(real)
      set({ S: real, tourSandbox: false })
    },

    loadDemo: () => {
      const demo = hydrateState(buildDemoState())
      syncRegistries(demo)
      applyThemeAndAccent(demo)
      try { localStorage.setItem(LS_GUEST, '1') } catch { /* ignore */ }
      set({ S: demo, guest: true, sync: { status: 'local', lastAt: Date.now() } })
      persistNow(demo)
    },

    enterGuest: () => {
      try { localStorage.setItem(LS_GUEST, '1') } catch { /* ignore */ }
      set({ guest: true, sync: { status: 'local', lastAt: Date.now() } })
    },

    checkRev: async () => {
      if (!get().user) return
      try {
        const { rev } = await api('/api/data/rev')
        if (Number(rev) > get().rev) await get().pullSync()
      } catch { /* ignore transient poll failure */ }
    },

    pullSync: async () => {
      if (!get().user || sandbox) return null
      if (pullInFlight) return pullInFlight
      pullInFlight = (async () => {
        try {
          const res = await api('/api/data')
          const local = get().S
          const remote = res.state
          let next = local
          if (remote && Object.keys(remote).length) {
            next = get().dirty
              ? hydrateState(mergeStates(local, remote))
              : hydrateState(remote)
            if (local.active && !next.active) next.active = local.active
          }
          syncRegistries(next)
          applyThemeAndAccent(next)
          await setLanguage(next.lang, { enParens: next.enParens, enOnly: next.enOnly })
          const meta = { rev: res.rev || 0, wid: res.wid || null, dirty: get().dirty }
          writeLocalMeta(meta)
          await persistNow(next)
          set({
            S: next,
            rev: res.rev || 0,
            wid: res.wid || null,
            sync: { status: get().dirty ? 'pending' : 'synced', lastAt: Date.now() },
          })
          if (get().dirty) await get().pushSync()
          return next
        } catch (e) {
          if (e?.status === 401) {
            set({ sync: { status: 'auth', error: e.message } })
          } else {
            set({ sync: { status: navigator.onLine === false ? 'offline' : 'error', error: e?.message } })
          }
          return null
        } finally {
          pullInFlight = null
        }
      })()
      return pullInFlight
    },

    pushSync: async () => {
      if (!get().user || sandbox) return false
      if (pushInFlight) return pushInFlight
      pushInFlight = (async () => {
        try {
          let attemptState = get().S
          let baseRev = get().rev
          let baseWid = get().wid
          for (let i = 0; i < 3; i++) {
            try {
              const stampedState = stampPut(attemptState, attemptState, { stamped: true })
              const res = await api('/api/data', {
                method: 'PUT',
                body: JSON.stringify({
                  baseRev,
                  baseWid,
                  stamped: true,
                  replace: forceReplace,
                  state: stampedState,
                }),
              })
              forceReplace = false
              const meta = { rev: res.rev || baseRev + 1, wid: res.wid || uid(), dirty: false }
              writeLocalMeta(meta)
              set({
                rev: meta.rev,
                wid: meta.wid,
                dirty: false,
                sync: { status: 'synced', lastAt: Date.now() },
              })
              return true
            } catch (err) {
              if (err?.status === 409 && err?.data?.state) {
                attemptState = hydrateState(mergeStates(err.data.state, attemptState))
                baseRev = err.data.rev ?? baseRev
                baseWid = err.data.wid ?? baseWid
                set({ S: attemptState })
                await persistNow(attemptState)
                continue
              }
              throw err
            }
          }
          return false
        } catch (err) {
          if (err?.status === 401) {
            set({ sync: { status: 'auth', error: err.message } })
          } else {
            set({ sync: { status: navigator.onLine === false ? 'offline' : 'error', error: err?.message } })
          }
          return false
        } finally {
          pushInFlight = null
        }
      })()
      return pushInFlight
    },

    boot: async () => {
      const idbState = await idbGet('kv', 'state')
      const nativeState = MOBILE ? await nativeLoadState() : null
      const bestLocal = [initial, idbState && hydrateState(idbState), nativeState && hydrateState(nativeState)]
        .filter(Boolean)
        .sort((a, b) => (b._ts || 0) - (a._ts || 0))[0] || initial

      syncRegistries(bestLocal)
      applyThemeAndAccent(bestLocal)
      await setLanguage(bestLocal.lang, { enParens: bestLocal.enParens, enOnly: bestLocal.enOnly })
      set({ S: bestLocal })

      const remoteCfg = await loadRemoteConfig()
      if (remoteCfg?.base && remoteCfg?.token) {
        setRemoteAuth(remoteCfg.base, remoteCfg.token)
      }

      try {
        const cfg = await api('/api/config')
        set({ config: { ...get().config, ...cfg } })
      } catch { /* offline or mobile local */ }

      try {
        const me = await api('/api/me')
        if (me?.user) {
          set({ user: me.user, guest: false, ready: true, sync: { status: 'pending', lastAt: Date.now() } })
          await get().pullSync()
          startSyncWatchers()
          return
        }
      } catch { /* signed out or offline */ }

      set({ ready: true, sync: { status: get().guest ? 'local' : 'idle', lastAt: Date.now() } })
    },

    setSessionUser: async userObj => {
      try { localStorage.removeItem(LS_GUEST) } catch { /* ignore */ }
      set({ user: userObj, guest: false })
      await get().pullSync()
      startSyncWatchers()
    },

    redeemPairCode: async (serverUrl, code) => {
      const base = String(serverUrl || '').trim().replace(/\/+$/, '')
      if (!/^https?:\/\//i.test(base)) throw new Error('Enter a full http:// or https:// server URL')
      const res = await fetch(base + '/api/pair/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: String(code || '').trim().toUpperCase(), deviceName: navigator.userAgent.slice(0, 60) }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      setRemoteAuth(base, data.token)
      await saveRemoteConfig({ base, token: data.token })
      await get().setSessionUser(data.user)
      return data.user
    },

    logout: async () => {
      stopSyncWatchers()
      if (get().dirty && get().user) await get().pushSync().catch(() => {})
      try { await api('/api/logout', { method: 'POST' }) } catch { /* ignore */ }
      setRemoteAuth('', '')
      await saveRemoteConfig(null)
      const fresh = freshState(get().S.lang)
      syncRegistries(fresh)
      applyThemeAndAccent(fresh)
      writeLocalMeta({ rev: 0, wid: null, dirty: false })
      await persistNow(fresh)
      set({ S: fresh, user: null, rev: 0, wid: null, dirty: false, guest: false, sync: { status: 'idle', lastAt: Date.now() } })
    },

    exportBackup: () => {
      const s = get().S
      return JSON.stringify({
        app: 'ironvault',
        version: 2,
        exportedAt: new Date().toISOString(),
        state: s,
      }, null, 2)
    },

    importBackup: async rawJson => {
      const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson
      const nextRaw = parsed?.state && typeof parsed.state === 'object' ? parsed.state : parsed
      if (!nextRaw || typeof nextRaw !== 'object') throw new Error('Invalid backup JSON')
      const next = hydrateState({ ...nextRaw, _ts: Date.now() })
      forceReplace = true
      syncRegistries(next)
      applyThemeAndAccent(next)
      await setLanguage(next.lang, { enParens: next.enParens, enOnly: next.enOnly })
      writeLocalMeta({ rev: get().rev, wid: get().wid, dirty: true })
      await persistNow(next)
      set({ S: next, dirty: true })
      if (get().user) await get().pushSync()
    },

    resetAllData: async () => {
      const fresh = freshState(get().S.lang)
      fresh.resetAt = Date.now()
      forceReplace = true
      syncRegistries(fresh)
      applyThemeAndAccent(fresh)
      writeLocalMeta({ rev: get().rev, wid: get().wid, dirty: true })
      await persistNow(fresh)
      set({ S: fresh, dirty: true })
      if (get().user) await get().pushSync()
    },
  }
})
