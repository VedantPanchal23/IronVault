import crypto from 'node:crypto'

export const SESSION_COOKIE = 'iv_session'

export function createAuthHelpers({ db, secret, origin, originExplicit = false, sessionDays = 90, adminUids = [] }) {
  const secure = /^https:/i.test(origin) ? ' Secure;' : ''

  function sign(payloadObj) {
    const data = Buffer.from(JSON.stringify(payloadObj)).toString('base64url')
    const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url')
    return `${data}.${sig}`
  }

  function verify(token) {
    if (!token || typeof token !== 'string') return null
    const dot = token.indexOf('.')
    if (dot < 1) return null
    const data = token.slice(0, dot)
    const sig = token.slice(dot + 1)
    const expected = crypto.createHmac('sha256', secret).update(data).digest('base64url')
    if (sig.length !== expected.length) return null
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null
    try {
      const p = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'))
      if (!p?.uid || (p.exp && Date.now() > p.exp)) return null
      return p
    } catch { return null }
  }

  function mintToken(user) {
    return sign({ uid: user.id, v: user.session_ver || 1, exp: Date.now() + sessionDays * 86400000 })
  }

  function sessionCookieHeader(token) {
    return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax;${secure} Max-Age=${sessionDays * 86400}`
  }

  function clearCookieHeader() {
    return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax;${secure} Max-Age=0`
  }

  function parseCookies(req) {
    const raw = req.headers.cookie || ''
    const out = {}
    for (const part of raw.split(';')) {
      const i = part.indexOf('=')
      if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim())
    }
    return out
  }

  function readSession(req) {
    const auth = req.headers.authorization || ''
    let raw = null
    if (auth.startsWith('Bearer ') && !auth.startsWith('Bearer ivt_') && !auth.startsWith('Bearer ogt_')) {
      raw = auth.slice(7).trim()
    } else {
      raw = parseCookies(req)[SESSION_COOKIE]
    }
    const payload = verify(raw)
    if (!payload) return null
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.uid)
    if (!u || u.disabled) return null
    return {
      ...u,
      admin: !!(u.admin || adminUids.includes(u.id)),
      owner: !!u.owner,
    }
  }

  function csrfOk(req, method, routeKey, exemptSet) {
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true
    if (exemptSet.has(routeKey)) return true
    const auth = req.headers.authorization || ''
    if (auth.startsWith('Bearer ')) return true
    const reqOrigin = req.headers.origin
    if (reqOrigin) {
      try {
        const parsed = new URL(reqOrigin)
        if (originExplicit) {
          return origin.split(',').map(s => s.trim()).filter(Boolean).some(allowed => new URL(allowed).origin === parsed.origin)
        }
        const fwdHost = (req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim()
        const fwdProto = (req.headers['x-forwarded-proto'] || (parsed.protocol.replace(':', '')) || 'http').split(',')[0].trim()
        if (fwdHost && `${fwdProto}://${fwdHost}` === parsed.origin) return true
        return parsed.origin === new URL(origin).origin
      } catch { return false }
    }
    const secFetch = req.headers['sec-fetch-site']
    if (secFetch && secFetch !== 'same-origin' && secFetch !== 'none') return false
    return true
  }

  return { sign, verify, mintToken, sessionCookieHeader, clearCookieHeader, readSession, csrfOk }
}

export function json(res, status, body, extraHeaders = {}) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  })
  res.end(payload)
}

export async function readBody(req, maxBytes = 5 * 1024 * 1024) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > maxBytes) throw Object.assign(new Error('Request body too large'), { status: 413 })
    chunks.push(chunk)
  }
  const text = Buffer.concat(chunks).toString('utf8').trim()
  if (!text) return {}
  try { return JSON.parse(text) }
  catch { throw Object.assign(new Error('Invalid JSON body'), { status: 400 }) }
}

export function createSseHub() {
  const clients = new Map() // uid -> Set<res>
  return {
    subscribe(uid, res) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      })
      res.write(': connected\n\n')
      let set = clients.get(uid)
      if (!set) { set = new Set(); clients.set(uid, set) }
      set.add(res)
      const hb = setInterval(() => { try { res.write(': ping\n\n') } catch { /* closed */ } }, 25000)
      res.on('close', () => {
        clearInterval(hb)
        set.delete(res)
        if (!set.size) clients.delete(uid)
      })
    },
    emit(uid, event, data) {
      const set = clients.get(uid)
      if (!set) return
      const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
      for (const res of set) {
        try { res.write(msg) } catch { /* cleaned on close */ }
      }
    },
    count() {
      let n = 0
      for (const s of clients.values()) n += s.size
      return n
    },
  }
}
