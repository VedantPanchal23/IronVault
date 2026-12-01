import { uid } from '@ironvault/core'
import { runPipeline } from '@ironvault/core/coach/pipeline.js'
import { build as buildPayload } from '@ironvault/core/coach/payload.js'
import { HTTP_PROVIDERS, validateBaseUrl } from '@ironvault/core/coach/providers.js'
import { builtinIndex, searchRoutines } from '@ironvault/core/coach/routine-library.js'
import openaiAdapter from '@ironvault/core/coach/adapters/openai.js'
import anthropicAdapter from '@ironvault/core/coach/adapters/anthropic.js'
import geminiAdapter from '@ironvault/core/coach/adapters/gemini.js'
import openrouterAdapter from '@ironvault/core/coach/adapters/openrouter.js'
import compatibleAdapter from '@ironvault/core/coach/adapters/compatible.js'
import minimaxAdapter from '@ironvault/core/coach/adapters/minimax.js'
import { api } from './api.js'

const KEY = 'ironvault_coach_cfg'
const HANDLE_KEY = 'ironvault_coach_handle'
const LOCAL_ENDPOINT_RE = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/i

const ADAPTERS = {
  openai: openaiAdapter,
  anthropic: anthropicAdapter,
  gemini: geminiAdapter,
  openrouter: openrouterAdapter,
  compatible: compatibleAdapter,
  minimax: minimaxAdapter,
}

export const COACH_PROVIDERS = [
  { id: '', label: 'Server default (shared AI)' },
  { id: 'gemini', label: 'Google Gemini (Free tier)' },
  { id: 'openrouter', label: 'OpenRouter (Free models + OAuth)' },
  { id: 'compatible', label: 'Groq / Ollama / OpenAI-Compatible' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'anthropic', label: 'Anthropic (Claude)' },
]

export const COACH_PRESETS = [
  {
    id: 'gemini',
    label: 'Google Gemini',
    badge: 'Best Free Cloud',
    provider: 'gemini',
    model: 'gemini-3.5-flash-lite',
    baseUrl: '',
    keyUrl: 'https://aistudio.google.com/apikey',
    keyPlaceholder: 'AIza… or AQ.…',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    badge: 'Free :free models',
    provider: 'openrouter',
    model: 'openrouter/auto',
    baseUrl: '',
    keyUrl: 'https://openrouter.ai/settings/keys',
    keyPlaceholder: 'sk-or-v1-…',
  },
  {
    id: 'groq',
    label: 'Groq',
    badge: 'Fast Free API',
    provider: 'compatible',
    model: 'openai/gpt-oss-120b',
    baseUrl: 'https://api.groq.com/openai/v1',
    keyUrl: 'https://console.groq.com/keys',
    keyPlaceholder: 'gsk_…',
  },
  {
    id: 'ollama',
    label: 'Ollama',
    badge: '100% Free Local',
    provider: 'compatible',
    model: 'qwen2.5:7b',
    baseUrl: 'http://127.0.0.1:11434/v1',
    keyUrl: 'https://ollama.com',
    keyPlaceholder: 'Optional for local Ollama',
  },
]

const EMPTY_SLOT = { provider: '', model: '', baseUrl: '', apiKey: '' }

const cleanSlot = raw => ({
  provider: String(raw?.provider || '').trim(),
  model: String(raw?.model || '').trim(),
  baseUrl: String(raw?.baseUrl || '').trim(),
  apiKey: String(raw?.apiKey || '').trim(),
})

export function providerMetaFor(cfg) {
  const provider = cfg?.provider || ''
  if (provider === 'compatible' && /groq\.com/i.test(cfg?.baseUrl || '')) return COACH_PRESETS.find(p => p.id === 'groq')
  if (provider === 'compatible' && LOCAL_ENDPOINT_RE.test(cfg?.baseUrl || '')) return COACH_PRESETS.find(p => p.id === 'ollama')
  const preset = COACH_PRESETS.find(p => p.provider === provider)
  const core = HTTP_PROVIDERS[provider]
  return preset || (core ? { provider, model: core.defaultModel || '', keyUrl: core.keyUrl, keyPlaceholder: core.keyPlaceholder } : null)
}

export function coachSlotLabel(slot) {
  if (!slot?.provider) return ''
  return providerMetaFor(slot)?.label || HTTP_PROVIDERS[slot.provider]?.label || slot.provider
}

export function coachSlotsFor(cfg) {
  return [cleanSlot(cfg), cleanSlot(cfg?.backup)]
}

export function readCoachConfig() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}')
    const primary = cleanSlot(raw)
    const backup = cleanSlot(raw.backup)
    return {
      ...primary,
      backup,
      activeSlot: raw.activeSlot === 2 && backup.provider ? 2 : 1,
    }
  } catch {
    return { ...EMPTY_SLOT, backup: { ...EMPTY_SLOT }, activeSlot: 1 }
  }
}

export function writeCoachConfig(cfg) {
  try {
    const primary = cleanSlot(cfg)
    const backup = cleanSlot(cfg?.backup)
    const activeSlot = cfg?.activeSlot === 2 && backup.provider ? 2 : 1
    const hasPrimary = !!(primary.provider || primary.model || primary.baseUrl || primary.apiKey)
    const hasBackup = !!(backup.provider || backup.model || backup.baseUrl || backup.apiKey)
    if (!hasPrimary && !hasBackup) {
      localStorage.removeItem(KEY)
    } else {
      localStorage.setItem(KEY, JSON.stringify({ ...primary, backup, activeSlot }))
    }
  } catch {
    // ignore storage quota errors
  }
}

function getLocalHandle() {
  try {
    const existing = localStorage.getItem(HANDLE_KEY)
    if (existing && existing.length === 16) return existing
    let h = ''
    if (globalThis.crypto?.getRandomValues) {
      const bytes = new Uint8Array(8)
      globalThis.crypto.getRandomValues(bytes)
      h = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('')
    } else {
      h = (Math.random().toString(16).slice(2) + '0000000000000000').slice(0, 16)
    }
    localStorage.setItem(HANDLE_KEY, h)
    return h
  } catch {
    return 'localuser0000001'
  }
}

export function canRunDirectlyInBrowser(cfg) {
  const provider = cfg?.provider
  const meta = HTTP_PROVIDERS[provider]
  if (!provider || !ADAPTERS[provider] || !meta) return false
  if (!meta.web && provider !== 'compatible') return false
  if (provider === 'compatible') {
    const base = String(cfg?.baseUrl || '').trim()
    if (!base) return false
    if (/groq\.com/i.test(base) && !String(cfg?.apiKey || '').trim()) return false
  }
  if (!meta.keyOptional && !String(cfg?.apiKey || '').trim()) return false
  return true
}

export function shouldUseServerProxy({ user, cfg }) {
  if (!user) return false
  if (!cfg?.provider) return true
  const base = String(cfg?.baseUrl || '').trim()
  // Personal keys for browser-CORS cloud providers and local loopback endpoints talk directly from this device without passing keys to the host server.
  if (HTTP_PROVIDERS[cfg.provider]?.web) return false
  if (cfg.provider === 'compatible' && (/groq\.com/i.test(base) || LOCAL_ENDPOINT_RE.test(base))) return false
  return true
}

function browserAdapterArgs(localCfg) {
  const provider = localCfg.provider
  const meta = HTTP_PROVIDERS[provider]
  const adapter = ADAPTERS[provider]
  if (!adapter || !meta) throw new Error('Pick a provider and enter your API key first.')
  const rawBase = String(localCfg.baseUrl || '').trim()
  let baseUrl = ''
  if (rawBase) {
    const v = validateBaseUrl(rawBase)
    if (!v.ok) throw new Error(v.error)
    baseUrl = v.value
  }
  if (provider === 'compatible' && !baseUrl) throw new Error('Enter your OpenAI-compatible API endpoint URL.')
  const key = String(localCfg.apiKey || '').trim()
  if (!meta.keyOptional && !key) throw new Error(`Paste your API key for ${meta.label}.`)
  const cfg = baseUrl ? { providerOptions: { [provider]: { baseUrl } } } : {}
  const env = key ? { [meta.apiKeyEnv]: key } : {}
  return { adapter, meta, cfg, env, model: String(localCfg.model || '').trim() || null }
}

export async function testCoachConnection({ cfg, user }) {
  if (shouldUseServerProxy({ user, cfg })) {
    return api('/api/coach/test', { method: 'POST', body: JSON.stringify(cfg) })
  }
  const args = browserAdapterArgs(cfg)
  const out = await args.adapter.check(args.cfg, args.env, { model: args.model || args.meta.defaultModel, timeoutMs: 15000 })
  if (!out.ok) throw new Error(out.error || 'Connection check failed')
  return { ok: true, provider: cfg.provider, version: out.version || null, models: out.models || [], defaultModel: args.model || args.meta.defaultModel || null }
}

export async function listCoachModels({ cfg, user }) {
  if (shouldUseServerProxy({ user, cfg })) {
    return api('/api/coach/models', { method: 'POST', body: JSON.stringify(cfg) })
  }
  const args = browserAdapterArgs(cfg)
  const out = await args.adapter.models(args.cfg, args.env, { timeoutMs: 15000 })
  if (!out.ok) throw new Error(out.error || 'Could not load models')
  return { ok: true, provider: cfg.provider, models: out.models || [], defaultModel: args.model || args.meta.defaultModel || null }
}

let routineIdxCache = null
const getRoutineIndex = () => (routineIdxCache ||= builtinIndex())

async function runSingleCoachRequest({ state, kind, question, focus, cfg, user }) {
  if (shouldUseServerProxy({ user, cfg })) {
    return api('/api/coach/ask', {
      method: 'POST',
      body: JSON.stringify({
        kind,
        question,
        today: state.active || undefined,
        ...(focus ? { focus } : {}),
        ...(state.lang ? { lang: state.lang } : {}),
        ...(cfg?.provider ? {
          provider: cfg.provider,
          ...(cfg.model ? { model: cfg.model } : {}),
          ...(cfg.baseUrl ? { baseUrl: cfg.baseUrl } : {}),
          ...(cfg.apiKey ? { apiKey: cfg.apiKey } : {}),
        } : {}),
      }),
    })
  }
  const args = browserAdapterArgs(cfg)
  const routines = kind === 'ask' && question ? searchRoutines(getRoutineIndex(), { text: question, limit: 4 }) : []
  const payload = buildPayload(state, {
    handle: getLocalHandle(),
    kind,
    note: question,
    ...(kind === 'create' && question ? { refine: question } : {}),
    ...(state.active ? { today: state.active } : {}),
    ...(focus ? { focus } : kind === 'adapt' ? { focus: { entry: 0, reason: 'other' } } : {}),
    ...(state.lang ? { lang: state.lang } : {}),
    ...(routines.length ? { routines } : {}),
  })
  if (/groq\.com/i.test(cfg?.baseUrl || '') && payload.library?.length > 60) {
    payload.library = payload.library.slice(0, 60)
  }
  const out = await runPipeline({
    adapter: args.adapter,
    cfg: args.cfg,
    kind,
    payload,
    model: args.model,
    timeoutMs: 45000,
    invokeOpts: { env: args.env },
  })
  if (!out.ok) throw new Error(out.detail || out.errors?.join('; ') || 'Coach request failed')
  return { provider: cfg.provider, model: args.model || args.meta.defaultModel || null, kind: out.kind || kind, ...out }
}

export function runnableSlotsFor(cfg, user) {
  const [s1, s2] = coachSlotsFor(cfg)
  const isReady = s => !!(
    s?.provider && (
      canRunDirectlyInBrowser(s)
      || (user && shouldUseServerProxy({ user, cfg: s }) && (HTTP_PROVIDERS[s.provider]?.keyOptional || s.apiKey))
    )
  )
  const list = []
  if (cfg?.activeSlot === 2) {
    if (isReady(s2)) list.push({ slot: 2, cfg: s2, label: coachSlotLabel(s2) })
    if (isReady(s1)) list.push({ slot: 1, cfg: s1, label: coachSlotLabel(s1) })
  } else {
    if (isReady(s1)) list.push({ slot: 1, cfg: s1, label: coachSlotLabel(s1) })
    if (isReady(s2)) list.push({ slot: 2, cfg: s2, label: coachSlotLabel(s2) })
  }
  return list
}

export async function runCoachRequest({ state, kind, question, focus, cfg, user }) {
  const candidates = runnableSlotsFor(cfg, user)
  if (!candidates.length && user) {
    return runSingleCoachRequest({ state, kind, question, focus, cfg: EMPTY_SLOT, user })
  }
  if (!candidates.length) {
    throw new Error('Add a valid AI provider and API key in Settings -> AI Coach Provider.')
  }
  let lastErr = null
  for (let i = 0; i < candidates.length; i++) {
    try {
      const res = await runSingleCoachRequest({ state, kind, question, focus, cfg: candidates[i].cfg, user })
      return {
        ...res,
        slot: candidates[i].slot,
        slotLabel: candidates[i].label,
        ...(i > 0 ? { fallbackFrom: candidates[0].label } : {}),
      }
    } catch (ex) {
      lastErr = ex
    }
  }
  throw lastErr
}

/** Apply validated review changes cleanly onto mutable store state S. */
export function applyCoachReview(s, changes = []) {
  s.routines = [...(s.routines || [])]
  s.week = { ...(s.week || {}) }
  const findR = id => s.routines.find(r => r.id === id)
  for (const c of changes) {
    const t = c?.target || {}
    const r = t.routineId ? findR(t.routineId) : null
    const ex = r ? (r.ex || []).find(e => e.id === t.exId) : null
    switch (c?.type) {
      case 'swap-exercise':
        if (r && ex && c.after?.id) {
          Object.assign(ex, { id: c.after.id, ...(c.after.sets ? { sets: c.after.sets } : {}), ...(c.after.reps ? { reps: c.after.reps } : {}), ...(c.after.weight ? { weight: c.after.weight } : {}) })
        }
        break
      case 'add-exercise':
        if (r && c.after?.id) {
          const item = { id: c.after.id, sets: c.after.sets || 3, mode: c.after.mode || 'reps', ...(c.after.reps ? { reps: c.after.reps } : {}), ...(c.after.sec ? { sec: c.after.sec } : {}), ...(c.after.weight ? { weight: c.after.weight } : {}), ...(c.after.prog ? { prog: c.after.prog } : {}) }
          r.ex = [...(r.ex || [])]
          const pos = Number.isInteger(c.after.position) ? Math.min(r.ex.length, Math.max(0, c.after.position)) : r.ex.length
          r.ex.splice(pos, 0, item)
        }
        break
      case 'remove-exercise':
        if (r) r.ex = (r.ex || []).filter(e => e.id !== t.exId)
        break
      case 'sets':
      case 'reps':
      case 'repsMin':
      case 'repsMax':
      case 'sec':
      case 'inc':
        if (ex && c.after != null) ex[c.type] = c.after
        break
      case 'exercise-prog':
        if (ex && c.after) ex.prog = c.after
        break
      case 'routine-prog':
        if (r && c.after) r.prog = c.after
        break
      case 'cardio':
        if (ex && c.after) Object.assign(ex, { ...(c.after.min ? { min: c.after.min } : {}), ...(c.after.speed ? { speed: c.after.speed } : {}) })
        break
      case 'reorder':
        if (r && Array.isArray(c.after)) {
          const byId = new Map((r.ex || []).map(e => [e.id, e]))
          r.ex = c.after.map(id => byId.get(id)).filter(Boolean)
        }
        break
      case 'warmup':
        if (ex && c.after?.mode) {
          ex.warmup = c.after.mode
          if (c.after.mode === 'own' && Array.isArray(c.after.rows)) ex.warmupRows = c.after.rows
        }
        break
      case 'add-routine':
        if (c.after?.ex?.length) s.routines.push({ ...c.after, id: uid(), _ts: Date.now() })
        break
      case 'remove-routine':
        s.routines = s.routines.filter(x => x.id !== t.routineId)
        Object.keys(s.week).forEach(d => { if (s.week[d] === t.routineId) delete s.week[d] })
        break
      case 'rename-routine':
        if (r && c.after) r.name = String(c.after)
        break
      case 'week':
        if (Number.isInteger(t.weekday)) {
          if (!c.after || c.after === 'rest') delete s.week[t.weekday]
          else s.week[t.weekday] = c.after
        }
        break
      default:
        break
    }
  }
}
