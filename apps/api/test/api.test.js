import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createApiApp } from '../src/index.js'

let app, baseUrl, tmpDir

before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ironvault-api-test-'))
  app = createApiApp({
    dataDir: tmpDir,
    env: {
      PORT: '0',
      RP_ID: 'localhost',
      ORIGIN: 'http://localhost',
      PASSWORD_LOGIN: '1',
      FIRST_USER_ADMIN: '1',
      LIBRARY: '1',
      TRUST_PROXY: '0',
    },
  })
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve))
  const { port } = app.server.address()
  baseUrl = `http://127.0.0.1:${port}`
})

after(async () => {
  await app.close()
  fs.rmSync(tmpDir, { recursive: true, force: true })
})

async function req(p, opts = {}) {
  const res = await fetch(baseUrl + p, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
  })
  const data = await res.json()
  return { status: res.status, headers: res.headers, data }
}

describe('IronVault SQLite API', () => {
  let cookieA = ''
  let cookieB = ''
  let bearerA = ''

  it('serves health and config', async () => {
    const h = await req('/api/health')
    assert.equal(h.status, 200)
    assert.equal(h.data.ok, true)
    assert.equal(h.data.storage, 'sqlite-wal')
    const c = await req('/api/config')
    assert.equal(c.data.app_name, 'IronVault')
    assert.equal(c.data.sse, true)
  })

  it('registers first user as owner/admin, second as standard friend', async () => {
    const r1 = await req('/api/register/password', {
      method: 'POST',
      body: JSON.stringify({ name: 'Vedant', password: 'strong-password-123' }),
    })
    assert.equal(r1.status, 200)
    assert.equal(r1.data.user.admin, true)
    assert.equal(r1.data.user.owner, true)
    cookieA = r1.headers.get('set-cookie').split(';')[0]

    const r2 = await req('/api/register/password', {
      method: 'POST',
      body: JSON.stringify({ name: 'Alex', password: 'friend-password-123' }),
    })
    assert.equal(r2.status, 200)
    assert.equal(r2.data.user.admin, false)
    cookieB = r2.headers.get('set-cookie').split(';')[0]
  })

  it('enforces optimistic _rev/_wid concurrency with 409 conflicts', async () => {
    const put1 = await req('/api/data', {
      method: 'PUT',
      headers: { Cookie: cookieA },
      body: JSON.stringify({
        baseRev: 0,
        stamped: true,
        state: {
          unit: 'kg', _ts: 1000,
          routines: [{ id: 'r1', name: 'Push A', ex: [{ id: '0025', sets: 3, reps: 5 }], _ts: 1000 }],
          workouts: [{ id: 'w1', d: '2026-11-30', start: 1000, name: 'Push A', entries: [], _ts: 1000 }],
        },
      }),
    })
    assert.equal(put1.status, 200)
    assert.equal(put1.data.rev, 1)

    const stale = await req('/api/data', {
      method: 'PUT',
      headers: { Cookie: cookieA },
      body: JSON.stringify({
        baseRev: 0,
        stamped: true,
        state: { unit: 'kg', _ts: 2000, workouts: [] },
      }),
    })
    assert.equal(stale.status, 409)
    assert.equal(stale.data.rev, 1)
    assert.equal(stale.data.state.routines[0].name, 'Push A')
  })

  it('supports device pairing codes for Capacitor Android app', async () => {
    const p = await req('/api/pair/create', { method: 'POST', headers: { Cookie: cookieA } })
    assert.equal(p.status, 200)
    assert.ok(p.data.code)
    const redeem = await req('/api/pair/redeem', {
      method: 'POST',
      body: JSON.stringify({ code: p.data.code }),
    })
    assert.equal(redeem.status, 200)
    bearerA = redeem.data.token
    const me = await req('/api/me', { headers: { Authorization: `Bearer ${bearerA}` } })
    assert.equal(me.data.user.name, 'Vedant')
  })

  it('supports friends routine sharing, likes, and pulse leaderboard', async () => {
    const pub = await req('/api/shared', {
      method: 'POST',
      headers: { Cookie: cookieA },
      body: JSON.stringify({
        title: 'Heavy Push Day',
        summary: '5x5 Bench + Incline DB',
        routine: { name: 'Heavy Push Day', ex: [{ id: '0025', sets: 5, reps: 5 }] },
      }),
    })
    assert.equal(pub.status, 201)

    const list = await req('/api/shared', { headers: { Cookie: cookieB } })
    assert.equal(list.data.items.length, 1)
    const like = await req(`/api/shared/${pub.data.id}/like`, { method: 'POST', headers: { Cookie: cookieB } })
    assert.equal(like.data.liked, true)
    assert.equal(like.data.likesCount, 1)

    const pulse = await req('/api/friends/pulse', { headers: { Cookie: cookieB } })
    assert.equal(pulse.data.friends.length, 2)
    assert.equal(pulse.data.friends.find(f => f.name === 'Vedant').totalWorkouts, 1)
  })

  it('streams live revision updates via SSE on PUT /api/data', async () => {
    const ctl = new AbortController()
    const streamRes = await fetch(baseUrl + '/api/events', { headers: { Cookie: cookieA }, signal: ctl.signal })
    assert.equal(streamRes.status, 200)
    const reader = streamRes.body.getReader()
    const dec = new TextDecoder()
    // Read initial ": connected" line
    await reader.read()

    await req('/api/data', {
      method: 'PUT',
      headers: { Cookie: cookieA },
      body: JSON.stringify({
        baseRev: 1,
        stamped: true,
        state: { unit: 'kg', _ts: 3000, routines: [{ id: 'r1', name: 'Push A+', ex: [] }], workouts: [] },
      }),
    })
    const { value } = await reader.read()
    const chunk = dec.decode(value)
    assert.match(chunk, /event: rev/)
    assert.match(chunk, /"rev":2/)
    ctl.abort()
  })

  it('serves iCalendar feed, passkey list, invite revoke, and shared routine deletion', async () => {
    const icsRes = await fetch(baseUrl + '/api/data/calendar.ics', { headers: { Cookie: cookieA } })
    assert.equal(icsRes.status, 200)
    const ics = await icsRes.text()
    assert.match(ics, /BEGIN:VCALENDAR/)

    const pks = await req('/api/account/passkeys', { headers: { Cookie: cookieA } })
    assert.equal(pks.status, 200)
    assert.ok(Array.isArray(pks.data.passkeys))

    const inv = await req('/api/admin/invites/new', { method: 'POST', headers: { Cookie: cookieA }, body: '{}' })
    assert.equal(inv.status, 200)
    const rev = await req('/api/admin/invites/revoke', {
      method: 'POST',
      headers: { Cookie: cookieA },
      body: JSON.stringify({ code: inv.data.code }),
    })
    assert.equal(rev.status, 200)

    const list = await req('/api/shared', { headers: { Cookie: cookieA } })
    const ownId = list.data.items.find(x => x.mine)?.id
    assert.ok(ownId)
    const del = await req(`/api/shared/${ownId}`, { method: 'DELETE', headers: { Cookie: cookieA } })
    assert.equal(del.status, 200)
  })

  it('auto-migrates legacy db.json and state-<uid>.json into SQLite WAL', async () => {
    const legacyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ironvault-legacy-'))
    fs.writeFileSync(path.join(legacyDir, 'db.json'), JSON.stringify({
      users: [{ id: 'u_legacy1', name: 'Sam', nameKey: 'sam', admin: true, owner: true }],
      creds: [], invites: [], subs: [],
    }))
    fs.writeFileSync(path.join(legacyDir, 'state-u_legacy1.json'), JSON.stringify({
      _rev: 4, _ts: 9999, unit: 'lb', workouts: [{ id: 'wl1', d: '2026-10-01', entries: [] }], routines: [],
    }))
    const migrated = createApiApp({ dataDir: legacyDir, env: { PORT: '0', ORIGIN: 'http://localhost' } })
    const row = migrated.db.prepare('SELECT rev, doc_json FROM state_docs WHERE user_id = ?').get('u_legacy1')
    assert.equal(row.rev, 4)
    assert.equal(JSON.parse(row.doc_json).unit, 'lb')
    await migrated.close()
    fs.rmSync(legacyDir, { recursive: true, force: true })
  })

  it('routes AI Coach test/models/ask with BYO Gemini & Groq keys and enforces SSRF guards', async () => {
    const coachDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ironvault-coach-'))
    const calls = []
    const coachFetch = async (url, init = {}) => {
      const headers = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), v]))
      calls.push({ url: String(url), method: init.method || 'GET', headers, body: init.body ? JSON.parse(init.body) : null })
      const s = String(url)
      if (s.includes('generativelanguage.googleapis.com') && s.includes('/models') && !/generateContent/i.test(s)) {
        return new Response(JSON.stringify({ models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] }), { status: 200 })
      }
      if (s.includes('generativelanguage.googleapis.com') && /generateContent/i.test(s)) {
        return new Response(JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ coach_contract: 1, answer: 'Use 3 sets of 8-10 reps and rest 2 minutes.' }) }] } }],
        }), { status: 200 })
      }
      if (s.includes('api.groq.com/openai/v1/models')) {
        return new Response(JSON.stringify({ data: [{ id: 'llama-3.3-70b-versatile' }] }), { status: 200 })
      }
      if (s.includes('api.groq.com/openai/v1/chat/completions')) {
        return new Response(JSON.stringify({
          choices: [{
            message: {
              content: JSON.stringify({
                coach_contract: 1,
                opengym_plan: 1,
                name: 'PPL + Upper/Lower',
                summary: '5-day balanced split covering chest, back, legs, and arms.',
                basedOn: 'barbell equipment',
                week: { 0: 'rest', 1: 'r1', 2: 'r2', 3: 'r3', 4: 'rest', 5: 'r4', 6: 'rest' },
                routines: [
                  { id: 'r1', name: 'Push', ex: [{ id: '0025', sets: 3, mode: 'reps', reps: 8 }] },
                  { id: 'r2', name: 'Pull', ex: [{ id: '0027', sets: 3, mode: 'reps', reps: 8 }] },
                  { id: 'r3', name: 'Legs', ex: [{ id: '0043', sets: 3, mode: 'reps', reps: 6 }] },
                  { id: 'r4', name: 'Upper', ex: [{ id: '0025', sets: 3, mode: 'reps', reps: 10 }] },
                ],
                customEx: [],
              }),
            },
          }],
        }), { status: 200 })
      }
      return new Response('not found', { status: 404 })
    }
    const coachLookup = async host => {
      if (host === 'rebind.test') return [{ address: '127.0.0.1', family: 4 }]
      return [{ address: '104.18.0.1', family: 4 }]
    }
    const coachApp = createApiApp({
      dataDir: coachDir,
      env: { PORT: '0', ORIGIN: 'http://localhost', PASSWORD_LOGIN: '1', COACH_DISABLED: '0' },
      coachFetch,
      coachLookup,
    })
    try {
      await new Promise(resolve => coachApp.server.listen(0, '127.0.0.1', resolve))
      const { port } = coachApp.server.address()
      const coachUrl = `http://127.0.0.1:${port}`
      const cReq = async (p, opts = {}) => {
        const r = await fetch(coachUrl + p, {
          ...opts,
          headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
        })
        return { status: r.status, data: await r.json(), headers: r.headers }
      }
      const reg = await cReq('/api/register/password', { method: 'POST', body: JSON.stringify({ name: 'Friend', password: 'friend-password-123' }) })
      assert.equal(reg.status, 200)
      const cookie = reg.headers.get('set-cookie').split(';')[0]

      // 1. SSRF protection blocks loopback literal, metadata IP, and DNS rebinding to private IP
      const ssrf1 = await cReq('/api/coach/test', {
        method: 'POST',
        headers: { Cookie: cookie },
        body: JSON.stringify({ provider: 'compatible', baseUrl: 'http://127.0.0.1:11434/v1', apiKey: 'x' }),
      })
      assert.equal(ssrf1.status, 400)
      const ssrf2 = await cReq('/api/coach/ask', {
        method: 'POST',
        headers: { Cookie: cookie },
        body: JSON.stringify({ provider: 'compatible', baseUrl: 'https://rebind.test/v1', apiKey: 'x', question: 'hi' }),
      })
      assert.equal(ssrf2.status, 400)

      // 2. Gemini BYO key: test, models, and ask send x-goog-api-key and validate answer
      const gTest = await cReq('/api/coach/test', {
        method: 'POST',
        headers: { Cookie: cookie },
        body: JSON.stringify({ provider: 'gemini', apiKey: 'AIzaTestFriendKey12345678901234567890' }),
      })
      assert.equal(gTest.status, 200)
      assert.equal(gTest.data.ok, true)
      assert.ok(gTest.data.models.includes('gemini-3.8-flash'))

      const gAsk = await cReq('/api/coach/ask', {
        method: 'POST',
        headers: { Cookie: cookie },
        body: JSON.stringify({ provider: 'gemini', apiKey: 'AIzaTestFriendKey12345678901234567890', kind: 'ask', question: 'How many reps for bench?' }),
      })
      assert.equal(gAsk.status, 200)
      assert.equal(gAsk.data.ok, true)
      assert.equal(gAsk.data.result.answer, 'Use 3 sets of 8-10 reps and rest 2 minutes.')
      assert.ok(calls.some(c => /generateContent/i.test(c.url) && c.headers['x-goog-api-key'] === 'AIzaTestFriendKey12345678901234567890'))

      // 3. Groq / OpenAI-compatible BYO endpoint + key forwards baseUrl into cfg.providerOptions and creates plan bundle
      const groqCreate = await cReq('/api/coach/ask', {
        method: 'POST',
        headers: { Cookie: cookie },
        body: JSON.stringify({
          provider: 'compatible',
          baseUrl: 'https://api.groq.com/openai/v1',
          model: 'llama-3.3-70b-versatile',
          apiKey: 'gsk_friend_secret',
          kind: 'create',
          question: 'Build PPL + Upper plan',
        }),
      })
      assert.equal(groqCreate.status, 200)
      assert.equal(groqCreate.data.result.bundle.routines.length, 4)
      assert.equal(groqCreate.data.result.bundle.week[1], 'r1')
      assert.ok(calls.some(c => c.url.startsWith('https://api.groq.com/openai/v1/chat/completions') && c.headers.authorization === 'Bearer gsk_friend_secret'))
    } finally {
      await coachApp.close()
      fs.rmSync(coachDir, { recursive: true, force: true })
    }
  })
})
