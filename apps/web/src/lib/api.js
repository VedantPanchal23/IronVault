import { t } from './i18n.js'

const DEVICE_ID_KEY = 'ironvault_device_id'

let remoteBase = ''
let remoteToken = ''

export function setRemoteAuth(base = '', token = '') {
  remoteBase = base ? String(base).replace(/\/+$/, '') : ''
  remoteToken = token || ''
}

export function remoteAuth() {
  return remoteBase && remoteToken ? { base: remoteBase, token: remoteToken } : null
}

export function apiUrl(path) {
  if (/^https?:\/\//i.test(path)) return path
  const p = path.startsWith('/') ? path : '/' + path
  if (remoteBase) return remoteBase + p
  return '.' + p
}

export function mediaUrl(hash) {
  return apiUrl('/api/media/' + encodeURIComponent(hash))
}

export function deviceId() {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY)
    if (!id) {
      id = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : 'dev-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)
      localStorage.setItem(DEVICE_ID_KEY, id)
    }
    return id
  } catch {
    return 'dev-ephemeral'
  }
}

export async function api(path, opts = {}) {
  const { timeout, headers: customHeaders = {}, ...rest } = opts
  const method = (rest.method || 'GET').toUpperCase()
  const ms = timeout != null ? timeout : (method === 'GET' ? 20000 : 60000)

  const headers = {
    ...(rest.body && typeof rest.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
    ...customHeaders,
    ...(remoteToken ? { Authorization: 'Bearer ' + remoteToken } : {}),
  }

  const ctl = typeof AbortController === 'function' ? new AbortController() : null
  const timer = ms > 0 && ctl ? setTimeout(() => ctl.abort(), ms) : null

  try {
    const res = await fetch(apiUrl(path), {
      credentials: remoteBase ? 'omit' : 'same-origin',
      ...rest,
      headers,
      ...(ctl ? { signal: ctl.signal } : {}),
    })

    let data = null
    try { data = await res.json() } catch { data = null }

    if (!res.ok) {
      const err = new Error((data && data.error) || `HTTP ${res.status}`)
      err.status = res.status
      err.code = data?.code || 'http'
      err.data = data || {}
      throw err
    }

    if (!data || typeof data !== 'object') {
      const err = new Error(t('The server answered with an unexpected format.'))
      err.status = res.status
      err.code = 'bad-response'
      throw err
    }
    return data
  } catch (e) {
    if (e?.name === 'AbortError') {
      const err = new Error(t('The server did not answer in time.'))
      err.code = 'timeout'
      throw err
    }
    throw e
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export async function sha256Hex(buffer) {
  if (!crypto?.subtle?.digest) {
    throw new Error('Secure hashing requires HTTPS or localhost.')
  }
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')
}

export async function apiUploadMedia(fileOrBlob) {
  const buf = await fileOrBlob.arrayBuffer()
  const hash = await sha256Hex(buf)
  const mime = fileOrBlob.type || 'image/jpeg'
  return api(`/api/media/${hash}`, {
    method: 'PUT',
    headers: { 'Content-Type': mime },
    body: fileOrBlob,
    timeout: 90000,
  })
}

export function openRevStream(onRev, onError) {
  if (typeof EventSource === 'undefined' || remoteBase) return null
  const es = new EventSource(apiUrl('/api/events'))
  es.addEventListener('rev', ev => {
    try {
      const data = JSON.parse(ev.data)
      onRev(data)
    } catch { /* ignore malformed frame */ }
  })
  es.onerror = err => {
    if (onError) onError(err)
  }
  return () => es.close()
}
