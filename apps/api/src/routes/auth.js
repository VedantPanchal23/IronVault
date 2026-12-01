import crypto from 'node:crypto'
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse,
} from '@simplewebauthn/server'
import {
  hashPassword, verifyPassword, passwordProblem, nameKey, normalizeEmail, maskEmail,
} from '../lib/password.js'
import { json, readBody } from '../http/context.js'

const challenges = new Map() // key -> { challenge, uid?, name?, invite?, exp }
const CHALLENGE_TTL_MS = 5 * 60 * 1000

function setChallenge(key, data) {
  const now = Date.now()
  for (const [k, v] of challenges) if (v.exp < now) challenges.delete(k)
  challenges.set(key, { ...data, exp: now + CHALLENGE_TTL_MS })
}
function takeChallenge(key) {
  const c = challenges.get(key)
  challenges.delete(key)
  return c && c.exp >= Date.now() ? c : null
}

function publicUser(u, config) {
  if (!u) return null
  return {
    id: u.id,
    name: u.name,
    admin: !!(u.admin || config.adminUids.includes(u.id)),
    owner: !!u.owner,
    hasPassword: !!u.password_hash,
    email: u.email ? maskEmail(u.email) : null,
  }
}

export function registerAuthRoutes(routes, ctx) {
  const { db, auth, config, audit, limitAddr, limitLogin, limitSignup } = ctx

  const checkInvite = code => {
    if (!config.inviteOnly) return { ok: true }
    const clean = String(code || '').trim().toUpperCase()
    if (!clean) return { ok: false, status: 403, error: 'An invite code is required.' }
    const row = db.prepare('SELECT * FROM invites WHERE code = ? AND revoked = 0 AND used_by IS NULL').get(clean)
    if (!row) return { ok: false, status: 403, error: 'Invalid or already used invite code.' }
    return { ok: true, code: clean }
  }

  const createUser = ({ name, email = null, passwordHash = null, inviteCode = null }) => {
    const cleanName = String(name || '').trim().slice(0, 40)
    if (!cleanName) throw Object.assign(new Error('Name is required'), { status: 400 })
    const nk = nameKey(cleanName)
    if (db.prepare('SELECT id FROM users WHERE name_key = ?').get(nk)) {
      throw Object.assign(new Error('That profile name is already taken.'), { status: 409 })
    }
    const count = db.prepare('SELECT COUNT(*) AS c FROM users').get().c
    const firstAdmin = config.firstUserAdmin && count === 0 ? 1 : 0
    const id = 'u_' + crypto.randomBytes(8).toString('hex')
    const nowIso = new Date().toISOString()
    const ek = email ? normalizeEmail(email) : null
    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare(`INSERT INTO users (id, name, name_key, email, email_key, password_hash, admin, owner, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, cleanName, nk, email, ek, passwordHash, firstAdmin, firstAdmin, nowIso)
      db.prepare(`INSERT INTO state_docs (user_id, rev, wid, wids_json, ts, doc_json, updated_at)
        VALUES (?, 0, ?, '[]', 0, '{}', ?)`).run(id, crypto.randomBytes(8).toString('hex'), Date.now())
      if (inviteCode) {
        db.prepare('UPDATE invites SET used_by = ?, used_at = ? WHERE code = ?').run(id, nowIso, inviteCode)
      }
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
    return db.prepare('SELECT * FROM users WHERE id = ?').get(id)
  }

  routes['GET /api/health'] = async (_req, res) => {
    const dbOk = db.prepare('SELECT 1 AS ok').get()?.ok === 1
    json(res, dbOk ? 200 : 503, { ok: dbOk, app: 'IronVault', version: '2.0.0', storage: 'sqlite-wal' })
  }

  routes['GET /api/config'] = async (_req, res) => {
    json(res, 200, {
      app_name: 'IronVault',
      invite_only: config.inviteOnly,
      allow_guest: config.allowGuest,
      password_login: config.passwordLogin,
      library: { on: config.libraryOn },
      trainers: { on: config.trainersOn },
      coach: { enabled: !config.coachDisabled },
      media: { enabled: true, workouts: true, days: true, sets: true, sounds: true, builtin: true, avatar: true },
      sse: true,
    })
  }

  routes['GET /api/me'] = async (req, res) => {
    const user = auth.readSession(req)
    json(res, 200, { user: publicUser(user, config) })
  }

  // ---------- Passkeys (WebAuthn) ----------
  routes['POST /api/register/options'] = async (req, res) => {
    const body = await readBody(req)
    const name = String(body.name || '').trim().slice(0, 40)
    if (!name) return json(res, 400, { error: 'Enter a name' })
    const inv = checkInvite(body.code)
    if (!inv.ok) return json(res, inv.status, { error: inv.error })
    if (db.prepare('SELECT id FROM users WHERE name_key = ?').get(nameKey(name))) {
      return json(res, 409, { error: 'That profile name is already taken.' })
    }
    const uidHint = 'reg_' + crypto.randomBytes(12).toString('hex')
    const options = await generateRegistrationOptions({
      rpName: config.rpName,
      rpID: config.rpId,
      userName: name,
      userDisplayName: name,
      attestationType: 'none',
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
    })
    setChallenge(uidHint, { challenge: options.challenge, name, inviteCode: inv.code || null })
    json(res, 200, { options, token: uidHint })
  }

  routes['POST /api/register/verify'] = async (req, res) => {
    const body = await readBody(req)
    const ch = takeChallenge(body.token)
    if (!ch) return json(res, 400, { error: 'Registration expired, try again.' })
    const verification = await verifyRegistrationResponse({
      response: body.response,
      expectedChallenge: ch.challenge,
      expectedOrigin: config.origin,
      expectedRPID: config.rpId,
    })
    if (!verification.verified || !verification.registrationInfo) {
      return json(res, 400, { error: 'Passkey verification failed.' })
    }
    const { credential } = verification.registrationInfo
    const user = createUser({ name: ch.name, inviteCode: ch.inviteCode })
    db.prepare('INSERT INTO credentials (id, user_id, public_key, counter, transports, name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(
        credential.id,
        user.id,
        Buffer.from(credential.publicKey).toString('base64url'),
        credential.counter || 0,
        JSON.stringify(body.response?.response?.transports || []),
        'Passkey',
        new Date().toISOString()
      )
    audit('auth.register.passkey', user.id, { name: user.name })
    const token = auth.mintToken(user)
    json(res, 200, { user: publicUser(user, config), token }, { 'Set-Cookie': auth.sessionCookieHeader(token) })
  }

  routes['POST /api/login/options'] = async (_req, res) => {
    const options = await generateAuthenticationOptions({
      rpID: config.rpId,
      userVerification: 'preferred',
    })
    const key = 'login_' + crypto.randomBytes(12).toString('hex')
    setChallenge(key, { challenge: options.challenge })
    json(res, 200, { options, token: key })
  }

  routes['POST /api/login/verify'] = async (req, res) => {
    const body = await readBody(req)
    const ch = takeChallenge(body.token)
    if (!ch) return json(res, 400, { error: 'Sign-in timed out, try again.' })
    const credId = body.response?.id
    const cred = credId && db.prepare('SELECT * FROM credentials WHERE id = ?').get(credId)
    if (!cred) return json(res, 401, { error: 'Unknown passkey.' })
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(cred.user_id)
    if (!user || user.disabled) return json(res, 403, { error: 'Account disabled.' })

    const verification = await verifyAuthenticationResponse({
      response: body.response,
      expectedChallenge: ch.challenge,
      expectedOrigin: config.origin,
      expectedRPID: config.rpId,
      credential: {
        id: cred.id,
        publicKey: Buffer.from(cred.public_key, 'base64url'),
        counter: cred.counter,
        transports: JSON.parse(cred.transports || '[]'),
      },
    })
    if (!verification.verified) return json(res, 401, { error: 'Passkey verification failed.' })
    db.prepare('UPDATE credentials SET counter = ? WHERE id = ?').run(verification.authenticationInfo.newCounter, cred.id)
    audit('auth.login.passkey', user.id, {})
    const token = auth.mintToken(user)
    json(res, 200, { user: publicUser(user, config), token }, { 'Set-Cookie': auth.sessionCookieHeader(token) })
  }

  // ---------- Password Auth (LAN / HTTP iOS & Android friends support) ----------
  routes['POST /api/register/password'] = async (req, res) => {
    if (!config.passwordLogin) return json(res, 404, { error: 'Password sign-in disabled.' })
    const ip = ctx.clientIp(req)
    if (limitSignup.take(ip) > 0) return json(res, 429, { error: 'Too many signups. Try again later.' })
    const body = await readBody(req)
    const inv = checkInvite(body.code)
    if (!inv.ok) return json(res, inv.status, { error: inv.error })
    const problem = passwordProblem(body.password, body.name)
    if (problem) return json(res, 400, { error: problem === 'too-short' ? 'Password must be at least 10 characters.' : problem === 'too-common' ? 'Choose a less common password.' : 'Password is too long.' })
    const hash = await hashPassword(body.password)
    const user = createUser({ name: body.name, email: body.email || null, passwordHash: hash, inviteCode: inv.code })
    audit('auth.register.password', user.id, { name: user.name })
    const token = auth.mintToken(user)
    json(res, 200, { user: publicUser(user, config), token }, { 'Set-Cookie': auth.sessionCookieHeader(token) })
  }

  routes['POST /api/login/password'] = async (req, res) => {
    if (!config.passwordLogin) return json(res, 404, { error: 'Password sign-in disabled.' })
    const ip = ctx.clientIp(req)
    if (limitAddr.retryAfter(ip) > 0) return json(res, 429, { error: 'Too many attempts. Wait a minute.' })
    const body = await readBody(req)
    const nk = nameKey(body.name || '')
    const wait = limitLogin.retryAfter(nk)
    if (wait > 0) return json(res, 429, { error: `Too many wrong passwords. Wait ${wait}s.` })
    const user = db.prepare('SELECT * FROM users WHERE name_key = ?').get(nk)
    const attempt = limitLogin.attempt(nk)
    const ok = await verifyPassword(String(body.password || ''), user?.password_hash || '')
    if (!ok || !user) {
      limitAddr.fail(ip)
      return json(res, 401, { error: 'Wrong name or password.' })
    }
    attempt.undo()
    limitLogin.clear(nk)
    limitAddr.clear(ip)
    if (user.disabled) return json(res, 403, { error: 'Account disabled.' })
    audit('auth.login.password', user.id, {})
    const token = auth.mintToken(user)
    json(res, 200, { user: publicUser(user, config), token }, { 'Set-Cookie': auth.sessionCookieHeader(token) })
  }

  routes['POST /api/logout'] = async (_req, res) => {
    json(res, 200, { ok: true }, { 'Set-Cookie': auth.clearCookieHeader() })
  }

  // ---------- Device Pairing (Capacitor Android APK / second phone QR) ----------
  routes['POST /api/pair/create'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'Not signed in' })
    const code = crypto.randomBytes(4).toString('hex').toUpperCase()
    const hash = crypto.createHash('sha256').update(code).digest('hex')
    db.prepare('DELETE FROM pair_codes WHERE expires_at < ?').run(Date.now())
    db.prepare('INSERT INTO pair_codes (code_hash, user_id, expires_at) VALUES (?, ?, ?)').run(hash, user.id, Date.now() + 5 * 60000)
    json(res, 200, { code, expiresIn: 300 })
  }

  routes['POST /api/pair/redeem'] = async (req, res) => {
    const body = await readBody(req)
    const code = String(body.code || '').trim().toUpperCase()
    const hash = crypto.createHash('sha256').update(code).digest('hex')
    const row = db.prepare('SELECT * FROM pair_codes WHERE code_hash = ? AND expires_at >= ?').get(hash, Date.now())
    if (!row) return json(res, 401, { error: 'Invalid or expired pairing code.' })
    db.prepare('DELETE FROM pair_codes WHERE code_hash = ?').run(hash)
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(row.user_id)
    if (!user || user.disabled) return json(res, 403, { error: 'Account unavailable.' })
    const token = auth.mintToken(user)
    json(res, 200, { user: publicUser(user, config), token })
  }

  routes['GET /api/account/passkeys'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'Not signed in' })
    const list = db.prepare('SELECT id, name, created_at FROM credentials WHERE user_id = ?').all(user.id)
    json(res, 200, { passkeys: list })
  }

  routes['POST /api/account/passkeys/options'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'Not signed in' })
    const existing = db.prepare('SELECT id FROM credentials WHERE user_id = ?').all(user.id)
    const options = await generateRegistrationOptions({
      rpName: config.rpName,
      rpID: config.rpId,
      userName: user.name,
      userDisplayName: user.name,
      attestationType: 'none',
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
      excludeCredentials: existing.map(c => ({ id: c.id })),
    })
    const key = 'addpk_' + crypto.randomBytes(12).toString('hex')
    setChallenge(key, { challenge: options.challenge, uid: user.id })
    json(res, 200, { options, token: key })
  }

  routes['POST /api/account/passkeys/verify'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'Not signed in' })
    const body = await readBody(req)
    const ch = takeChallenge(body.token)
    if (!ch || ch.uid !== user.id) return json(res, 400, { error: 'Passkey enrollment expired, try again.' })
    const verification = await verifyRegistrationResponse({
      response: body.response,
      expectedChallenge: ch.challenge,
      expectedOrigin: config.origin,
      expectedRPID: config.rpId,
    })
    if (!verification.verified || !verification.registrationInfo) {
      return json(res, 400, { error: 'Passkey verification failed.' })
    }
    const { credential } = verification.registrationInfo
    const label = String(body.name || 'Passkey').trim().slice(0, 40) || 'Passkey'
    db.prepare('INSERT INTO credentials (id, user_id, public_key, counter, transports, name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(
        credential.id,
        user.id,
        Buffer.from(credential.publicKey).toString('base64url'),
        credential.counter || 0,
        JSON.stringify(body.response?.response?.transports || []),
        label,
        new Date().toISOString()
      )
    audit('account.passkey.add', user.id, { id: credential.id })
    json(res, 200, { ok: true, id: credential.id })
  }

  routes['POST /api/account/passkeys/delete'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'Not signed in' })
    const body = await readBody(req)
    db.prepare('DELETE FROM credentials WHERE id = ? AND user_id = ?').run(String(body.id || ''), user.id)
    audit('account.passkey.delete', user.id, { id: body.id || '' })
    json(res, 200, { ok: true })
  }

  routes['POST /api/account/delete'] = async (req, res) => {
    const user = auth.readSession(req)
    if (!user) return json(res, 401, { error: 'Not signed in' })
    db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    audit('account.delete', user.id, {})
    json(res, 200, { ok: true }, { 'Set-Cookie': auth.clearCookieHeader() })
  }
}
