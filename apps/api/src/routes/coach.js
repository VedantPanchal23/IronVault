import crypto from 'node:crypto'
import dns from 'node:dns'
import net from 'node:net'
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
import { json, readBody } from '../http/context.js'
import { outboundUrlError, outboundAddrOk } from '../lib/net-guard.js'

const ADAPTERS = {
  openai: openaiAdapter,
  anthropic: anthropicAdapter,
  gemini: geminiAdapter,
  openrouter: openrouterAdapter,
  compatible: compatibleAdapter,
  minimax: minimaxAdapter,
}

const VALID_KINDS = new Set(['ask', 'create', 'review', 'adapt', 'debrief'])
const ROUTINE_INDEX = builtinIndex()
const truthy = v => /^(1|true|yes|on)$/i.test(String(v || ''))

function detectServerProvider(env) {
  const explicit = String(env.COACH_PROVIDER || '').trim().toLowerCase()
  if (explicit && ADAPTERS[explicit]) return explicit
  if (env.GEMINI_API_KEY) return 'gemini'
  if (env.OPENROUTER_API_KEY) return 'openrouter'
  if (env.OPENAI_API_KEY) return 'openai'
  if (env.ANTHROPIC_API_KEY) return 'anthropic'
  if (env.MINIMAX_API_KEY) return 'minimax'
  if (env.OLLAMA_BASE_URL || env.COACH_BASE_URL || env.OPENAI_COMPAT_API_KEY) return 'compatible'
  return ''
}

function serverBaseUrlFor(provider, serverProvider, env) {
  if (provider === 'compatible') return String(env.COACH_BASE_URL || env.OLLAMA_BASE_URL || '').trim()
  return provider === serverProvider ? String(env.COACH_BASE_URL || '').trim() : ''
}

async function checkCoachBaseUrl(rawUrl, serverBaseUrl, allowLan, lookupImpl) {
  const v = validateBaseUrl(rawUrl)
  if (!v.ok) return { ok: false, error: v.error }
  const normalized = v.value
  const serverNorm = serverBaseUrl ? (validateBaseUrl(serverBaseUrl).value || serverBaseUrl) : ''
  if (serverNorm && normalized === serverNorm) return { ok: true, value: normalized }
  const err = outboundUrlError(normalized, { allowLan })
  if (err) return { ok: false, error: err }
  const u = new URL(normalized)
  const host = u.hostname.replace(/^\[|\]$/g, '')
  if (!net.isIP(host) && lookupImpl !== false) {
    const fn = lookupImpl || dns.promises.lookup
    let addrs
    try {
      addrs = await fn(host, { all: true })
    } catch {
      return { ok: false, error: `Could not resolve host "${host}"` }
    }
    const list = Array.isArray(addrs) ? addrs : [addrs]
    if (!list.length || list.some(a => !outboundAddrOk(a.address, { allowLan, plain: u.protocol === 'http:' }))) {
      return { ok: false, error: 'Refusing to connect to a private or local endpoint address' }
    }
  }
  return { ok: true, value: normalized }
}

async function resolveCoachInput(body, ctx) {
  const env = ctx.env || process.env
  const allowLan = truthy(env.INTEGRATIONS_ALLOW_LAN)
  const serverProvider = detectServerProvider(env)
  const provider = String(body.provider || serverProvider || '').trim().toLowerCase()
  const adapter = ADAPTERS[provider]
  const meta = HTTP_PROVIDERS[provider]
  if (!adapter || !meta) {
    return {
      ok: false,
      status: 400,
      error: 'No AI provider configured yet. Pick a provider and paste your API key in Settings -> AI Coach Provider, or configure GEMINI_API_KEY / OPENROUTER_API_KEY on the server.',
    }
  }
  const apiKey = String(
    body.apiKey
      || env[meta.apiKeyEnv]
      || (provider === serverProvider ? env.COACH_API_KEY : '')
      || '',
  ).trim()
  const serverBase = serverBaseUrlFor(provider, serverProvider, env)
  let baseUrl = ''
  if (body.baseUrl && String(body.baseUrl).trim()) {
    const checked = await checkCoachBaseUrl(body.baseUrl, serverBase, allowLan, ctx.coachLookup)
    if (!checked.ok) return { ok: false, status: 400, error: checked.error }
    baseUrl = checked.value
  } else if (serverBase) {
    const checked = validateBaseUrl(serverBase)
    if (checked.ok) baseUrl = checked.value
  }
  if (provider === 'compatible' && !baseUrl) {
    return { ok: false, status: 400, error: 'Enter an OpenAI-compatible API endpoint URL (for example Groq or your Ollama server).' }
  }
  if (!meta.keyOptional && !apiKey) {
    return { ok: false, status: 400, error: `Missing API key for ${meta.label}. Paste your key in Settings -> AI Coach Provider.` }
  }
  const model = String(body.model || (provider === serverProvider ? env.COACH_MODEL : '') || '').trim() || null
  const cfg = baseUrl ? { providerOptions: { [provider]: { baseUrl } } } : {}
  const adapterEnv = apiKey ? { [meta.apiKeyEnv]: apiKey } : {}
  return { ok: true, provider, meta, adapter, cfg, adapterEnv, model, fetch: ctx.coachFetch || globalThis.fetch }
}

function handleForUser(ctx, userId) {
  return crypto.createHmac('sha256', ctx.secret || 'ironvault-coach').update(String(userId)).digest('hex').slice(0, 16)
}

export function registerCoachRoutes(routes, ctx) {
  const { db, auth, config } = ctx

  routes['GET /api/coach/status'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const env = ctx.env || process.env
    const provider = detectServerProvider(env)
    const meta = HTTP_PROVIDERS[provider]
    const hasKey = !!(meta && (env[meta.apiKeyEnv] || env.COACH_API_KEY))
    const hasBase = !!(provider === 'compatible' && (env.OLLAMA_BASE_URL || env.COACH_BASE_URL))
    const ready = !config.coachDisabled && !!(meta && (hasKey || (meta.keyOptional && hasBase)))
    json(res, 200, {
      enabled: !config.coachDisabled,
      ready,
      provider: ready ? provider : null,
      model: ready ? (env.COACH_MODEL || meta.defaultModel || null) : null,
    })
  }

  routes['POST /api/coach/test'] = async (req, res) => {
    if (config.coachDisabled) return json(res, 404, { error: 'AI Coach disabled.' })
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const body = await readBody(req)
    const resolved = await resolveCoachInput(body, ctx)
    if (!resolved.ok) return json(res, resolved.status, { error: resolved.error })
    const out = await resolved.adapter.check(resolved.cfg, resolved.adapterEnv, {
      fetch: resolved.fetch,
      model: resolved.model || resolved.meta.defaultModel,
      timeoutMs: 15000,
    })
    json(res, out.ok ? 200 : 502, {
      ok: !!out.ok,
      provider: resolved.provider,
      version: out.version || null,
      models: out.models || [],
      defaultModel: resolved.model || resolved.meta.defaultModel || null,
      ...(out.ok ? {} : { error: out.error || 'Connection check failed' }),
    })
  }

  routes['POST /api/coach/models'] = async (req, res) => {
    if (config.coachDisabled) return json(res, 404, { error: 'AI Coach disabled.' })
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const body = await readBody(req)
    const resolved = await resolveCoachInput(body, ctx)
    if (!resolved.ok) return json(res, resolved.status, { error: resolved.error })
    const out = await resolved.adapter.models(resolved.cfg, resolved.adapterEnv, {
      fetch: resolved.fetch,
      timeoutMs: 15000,
    })
    json(res, out.ok ? 200 : 502, {
      ok: !!out.ok,
      provider: resolved.provider,
      models: out.models || [],
      prices: out.prices || null,
      defaultModel: resolved.meta.defaultModel || null,
      ...(out.ok ? {} : { error: out.error || 'Could not load models' }),
    })
  }

  routes['POST /api/coach/ask'] = async (req, res) => {
    if (config.coachDisabled) return json(res, 404, { error: 'AI Coach disabled.' })
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'not signed in' })
    const body = await readBody(req)
    const resolved = await resolveCoachInput(body, ctx)
    if (!resolved.ok) return json(res, resolved.status, { error: resolved.error })

    const row = db.prepare('SELECT doc_json FROM state_docs WHERE user_id = ?').get(user.id)
    const state = JSON.parse(row?.doc_json || '{}')
    const kind = VALID_KINDS.has(body.kind) ? body.kind : 'ask'
    const question = String(body.question || '').slice(0, 4000)
    const routines = kind === 'ask' && question ? searchRoutines(ROUTINE_INDEX, { text: question, limit: 4 }) : []
    const payload = buildPayload(state, {
      handle: handleForUser(ctx, user.id),
      kind,
      note: question,
      ...(kind === 'create' && question ? { refine: question } : {}),
      ...(body.today || state.active ? { today: body.today || state.active } : {}),
      ...(body.focus ? { focus: body.focus } : kind === 'adapt' ? { focus: { entry: 0, reason: 'other' } } : {}),
      ...(body.intake ? { intake: body.intake } : {}),
      ...(body.lang ? { lang: body.lang } : {}),
      ...(body.web === true ? { web: true } : {}),
      ...(body.workoutId ? { workoutId: body.workoutId } : {}),
      ...(routines.length ? { routines } : {}),
    })
    if (/groq\.com/i.test(resolved.cfg?.providerOptions?.[resolved.provider]?.baseUrl || '') && payload.library?.length > 60) {
      payload.library = payload.library.slice(0, 60)
    }

    const out = await runPipeline({
      adapter: resolved.adapter,
      cfg: resolved.cfg,
      kind,
      payload,
      model: resolved.model,
      timeoutMs: 45000,
      invokeOpts: {
        env: resolved.adapterEnv,
        fetch: resolved.fetch,
      },
    })
    if (!out.ok) {
      return json(res, 502, {
        error: out.detail || out.errors?.join('; ') || 'Coach request failed',
        errorClass: out.errorClass,
      })
    }
    json(res, 200, {
      provider: resolved.provider,
      model: resolved.model || resolved.meta.defaultModel || null,
      kind: out.kind || kind,
      ...out,
    })
  }
}
