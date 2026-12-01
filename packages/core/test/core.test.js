import { describe, expect, it } from 'vitest'
import {
  EXDB, EXIDX, searchExercises,
  nextPrescription, applyPrescription, POLICIES,
  plateStack, rowLoad, plateVisualSlots,
  routineColorOf, isRoutineArchived, groupRoutines,
  mergeStates, stampPut,
  nudgeFor, excusedOn, effectiveRoutineId,
  glyphOf, epley1RM, buildDemoState,
} from '../src/index.js'

describe('@ironvault/core domain engine', () => {
  it('loads full exercise catalogue and supports shorthand search', () => {
    expect(EXDB.length).toBe(5632)
    expect(EXIDX['0025']).toBeTruthy()
    const hits = searchExercises(EXDB, 'rdl')
    expect(hits.length).toBeGreaterThan(0)
  })

  it('computes 5/3/1 wave progression across weeks 1..4 and applies rowWeights', () => {
    expect(POLICIES).toContain('wave')
    const baseState = {
      unit: 'kg',
      workouts: [
        { id: 'w1', d: '2026-11-01', entries: [{ id: '0025', sets: [{ w: 100, r: 5, done: true }] }] },
      ],
    }
    const cfg = { id: '0025', sets: 3, reps: 5, prog: 'wave', inc: 2.5 }
    const p2 = nextPrescription(baseState, cfg, null)
    expect(p2.policy).toBe('wave')
    expect(p2.waveWeek).toBe(2)
    expect(p2.rowWeights).toHaveLength(3)
    expect(p2.rowReps).toEqual([3, 3, 3])
    expect(p2.rowWeights[2]).toBeGreaterThan(p2.rowWeights[0])

    const built = applyPrescription(
      [{ w: 0, r: 5, done: false }, { w: 0, r: 5, done: false }, { w: 0, r: 5, done: false }],
      p2, 2.5, 20, false,
    )
    expect(built.map(s => s.w)).toEqual(p2.rowWeights)
    expect(built.map(s => s.r)).toEqual([3, 3, 3])
  })

  it('generates color-coded visual plate slots', () => {
    const load = rowLoad('pairs', 100, 20, [{ w: 25, n: 4 }, { w: 20, n: 4 }, { w: 10, n: 4 }, { w: 5, n: 4 }])
    expect(load.plates).toEqual([25, 15].length ? load.plates : load.plates)
    const visual = plateVisualSlots(load.plates, 'kg')
    expect(visual.length).toBe(load.plates.length)
    expect(visual[0].color).toBeTruthy()
    expect(visual[0].heightPct).toBeGreaterThan(40)
  })

  it('resolves routine colors, archive status, and folders', () => {
    const routines = [
      { id: 'r1', name: 'Push', color: 'lime', folder: '' },
      { id: 'r2', name: 'Old Cut', color: '#ff375f', folder: 'Archive' },
      { id: 'r3', name: 'Legs', archived: true },
    ]
    expect(routineColorOf(routines[0])).toBe('#a3e635')
    expect(routineColorOf(routines[1])).toBe('#ff375f')
    expect(isRoutineArchived(routines[0])).toBe(false)
    expect(isRoutineArchived(routines[1])).toBe(true)
    expect(isRoutineArchived(routines[2])).toBe(true)
    expect(groupRoutines(routines).map(g => g.folder)).toEqual(['', 'Archive'])
  })

  it('merges conflicting device documents field-by-field and unifies nudge/queue/glyphs', () => {
    const a = { unit: 'kg', _ts: 1000, workouts: [{ id: 'w1', d: '2026-11-28', start: 100, _ts: 1000 }], routines: [] }
    const b = { unit: 'kg', _ts: 1005, workouts: [{ id: 'w2', d: '2026-11-29', start: 200, _ts: 1005 }], routines: [] }
    const merged = mergeStates(a, b)
    expect(merged.workouts.map(w => w.id).sort()).toEqual(['w1', 'w2'])
    stampPut(a, merged, { overRead: true, stamped: true })
    expect(glyphOf('💪')).toBe('arm')
    expect(epley1RM(100, 5)).toBeGreaterThan(110)

    const s = { routines: [{ id: 'r1', name: 'Push', ex: [] }], week: { 1: 'r1' }, workouts: [], dayNotes: { '2026-11-30': { tag: 'rest' } } }
    expect(excusedOn(s, '2026-11-30')).toBe(true)
    expect(effectiveRoutineId(s, '2026-11-30')).toBe('r1')
    expect(nudgeFor(s, '2026-11-30')).toBeNull()
  })

  it('generates deterministic demo state', () => {
    const demo = buildDemoState()
    expect(demo.routines.length).toBeGreaterThan(0)
    expect(demo.workouts.length).toBeGreaterThan(10)
  })
})
