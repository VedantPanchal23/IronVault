import { describe, expect, it } from 'vitest'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { createIronVaultMcp } from '../src/index.js'

describe('IronVault MCP server', () => {
  it('registers and executes all 5 MCP tools cleanly via Client + InMemoryTransport', async () => {
    let storedDoc = {
      rev: 2,
      wid: 'w1',
      state: {
        unit: 'kg',
        routines: [{ id: 'r1', name: 'Push A', ex: [] }],
        workouts: [{
          id: 'w0',
          d: '2026-11-30',
          start: Date.now() - 3600000,
          name: 'Push A',
          entries: [{ id: '0025', sets: [{ w: 80, r: 8, done: true }] }],
        }],
      },
    }

    const mockFetch = async (url, opts = {}) => {
      if (url.endsWith('/api/token/me')) {
        return new Response(JSON.stringify({ user: { id: 'u1', name: 'alex' }, scopes: ['read:workouts', 'write:workouts'] }), { status: 200 })
      }
      if (url.endsWith('/api/token/data') && (!opts.method || opts.method === 'GET')) {
        return new Response(JSON.stringify(storedDoc), { status: 200 })
      }
      if (url.endsWith('/api/token/data') && opts.method === 'PUT') {
        const body = JSON.parse(opts.body)
        storedDoc = { rev: 3, wid: 'w2', state: body.state }
        return new Response(JSON.stringify({ ok: true, rev: 3, wid: 'w2' }), { status: 200 })
      }
      return new Response(JSON.stringify({ error: 'unexpected url' }), { status: 404 })
    }

    const { server } = createIronVaultMcp({
      baseUrl: 'http://127.0.0.1:3000',
      token: 'ivt_test_token',
      fetchImpl: mockFetch,
    })
    const client = new Client({ name: 'test-client', version: '1.0.0' })
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])

    const listed = await client.listTools()
    expect(listed.tools.map(t => t.name).sort()).toEqual([
      'get_muscle_recovery',
      'get_profile',
      'get_recent_workouts',
      'get_routines',
      'log_bodyweight',
      'log_workout',
      'preview_session',
      'save_routine',
      'search_exercises',
    ])

    const searchRes = await client.callTool({ name: 'search_exercises', arguments: { query: 'bench press', limit: 3 } })
    expect(JSON.parse(searchRes.content[0].text).length).toBeGreaterThan(0)

    const routinesRes = await client.callTool({ name: 'get_routines', arguments: {} })
    expect(JSON.parse(routinesRes.content[0].text).routines).toHaveLength(1)

    const previewRes = await client.callTool({ name: 'preview_session', arguments: { routineId: 'r1' } })
    expect(JSON.parse(previewRes.content[0].text).name).toBe('Push A')

    const profileRes = await client.callTool({ name: 'get_profile', arguments: {} })
    const profile = JSON.parse(profileRes.content[0].text)
    expect(profile.user.name).toBe('alex')
    expect(profile.workoutsCount).toBe(1)

    const recentRes = await client.callTool({ name: 'get_recent_workouts', arguments: { limit: 2 } })
    expect(JSON.parse(recentRes.content[0].text)).toHaveLength(1)

    const recRes = await client.callTool({ name: 'get_muscle_recovery', arguments: {} })
    expect(Array.isArray(JSON.parse(recRes.content[0].text))).toBe(true)

    const logRes = await client.callTool({
      name: 'log_workout',
      arguments: {
        name: 'Evening Bench',
        entries: [{ exerciseId: '0025', sets: [{ w: 100, r: 5, rir: 2 }] }],
      },
    })
    const logged = JSON.parse(logRes.content[0].text)
    expect(logged.ok).toBe(true)
    expect(logged.rev).toBe(3)
    expect(storedDoc.state.workouts).toHaveLength(2)

    const saveRoutineRes = await client.callTool({
      name: 'save_routine',
      arguments: { name: 'Upper Pull', exercises: [{ exerciseId: '0027', sets: 3, reps: 8 }] },
    })
    expect(JSON.parse(saveRoutineRes.content[0].text).ok).toBe(true)
    expect(storedDoc.state.routines).toHaveLength(2)

    const bwRes = await client.callTool({ name: 'log_bodyweight', arguments: { weight: 78.5 } })
    expect(JSON.parse(bwRes.content[0].text).reading.w).toBe(78.5)
    expect(storedDoc.state.bodyweight).toHaveLength(1)

    await Promise.all([client.close(), server.close()])
  })
})
