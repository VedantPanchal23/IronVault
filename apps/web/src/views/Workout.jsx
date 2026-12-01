import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { EXIDX, dropGrid, fmtDur, fmtVol, isWarmupRow, saveWorkoutEdit, withWarmupBlock } from '@ironvault/core'
import { barFloor, lastEntryFor, workoutVolume as histVol } from '@ironvault/core/history.js'
import { canPause, elapsedMs, isPaused, pauseWorkout, resumeWorkout } from '@ironvault/core/workout-pause.js'
import { tempoOf } from '@ironvault/core/tempo.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { playTone, triggerVibrate } from '../lib/sound.js'
import { exerciseNameFor, t } from '../lib/i18n.js'
import Icon from '../components/Icon.jsx'
import PlateVisualizer from '../components/PlateVisualizer.jsx'

const RIR_CHIPS = [0, 1, 2, 3, 4]
const RPE_CHIPS = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10]

export default function Workout() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const setInspector = useStore(s => s.setInspector)
  const openSheet = useUI(s => s.openSheet)
  const showToast = useUI(s => s.showToast)
  const startRest = useUI(s => s.startRest)
  const pauseRest = useUI(s => s.pauseRest)
  const resumeRest = useUI(s => s.resumeRest)
  const startWork = useUI(s => s.startWork)

  const [now, setNow] = useState(Date.now())
  const [focusIdx, setFocusIdx] = useState(0)
  const [openNotes, setOpenNotes] = useState({})

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const active = S.active
  if (!active) {
    return (
      <div className="card card-pad stack-sm" style={{ textAlign: 'center', marginTop: 32 }}>
        <h2>{t('No active workout')}</h2>
        <p className="muted">{t('Start a scheduled workout or freestyle session from Home.')}</p>
        <button type="button" className="btn btn-primary" onClick={() => nav('/')}>{t('Back to Home')}</button>
      </div>
    )
  }

  const isEditingHistory = active.editingWorkoutId != null
  const viewMode = S.workoutView || 'cards'
  const effortScale = S.effort === 'rpe' ? 'rpe' : 'rir'
  const entries = active.entries || []
  const paused = isPaused(active)
  const elapsed = elapsedMs(active, now)
  const totalVol = histVol({ entries }, S)
  const doneCount = entries.reduce((sum, e) => sum + (e.sets || []).filter(s => s.done && !isWarmupRow(s)).length, 0)

  const exObj = id => EXIDX[id] || (S.customEx || []).find(c => c.id === id)

  const mutateSet = (eIdx, sIdx, fn) => {
    update(s => {
      if (!s.active?.entries?.[eIdx]?.sets?.[sIdx]) return
      fn(s.active.entries[eIdx].sets[sIdx], s.active.entries[eIdx], s)
    })
  }

  const toggleDone = (eIdx, sIdx) => {
    const row = entries[eIdx]?.sets?.[sIdx]
    const becomingDone = !row?.done
    mutateSet(eIdx, sIdx, (set, entry) => {
      set.done = !set.done
      if (set.done) set.at = Date.now()
      else delete set.at
      if (set.done && !isWarmupRow(set) && !isEditingHistory) {
        const restSec = entry.target?.restSec || S.restSec || 90
        if (!entry.target?.restOff) {
          startRest(restSec, { label: exerciseNameFor(exObj(entry.id) || { id: entry.id, n: entry.id }) })
        }
      }
    })
    if (becomingDone) {
      playTone('tick', S.sound !== false)
      triggerVibrate([30], S.vibrate !== false)
    }
  }

  const addSet = (eIdx, warmup = false) => {
    update(s => {
      const en = s.active?.entries?.[eIdx]
      if (!en) return
      const prev = en.sets?.at(-1) || {}
      const newRow = warmup
        ? { w: Math.round((Number(prev.w) || 20) * 0.5), r: 5, done: false, warmup: true, phase: 'warmup', edited: true }
        : { w: prev.w ?? 0, r: prev.r ?? (prev.sec ? undefined : 10), ...(prev.sec != null ? { sec: prev.sec } : {}), done: false }
      if (warmup) {
        const firstWork = en.sets.findIndex(x => !isWarmupRow(x))
        if (firstWork === -1) en.sets.push(newRow)
        else en.sets.splice(firstWork, 0, newRow)
      } else {
        en.sets.push(newRow)
      }
    })
  }

  const addAutoWarmups = eIdx => {
    update(s => {
      const en = s.active?.entries?.[eIdx]
      if (!en) return
      const cfg = { ...(en.target || {}), id: en.id, warmup: 'auto' }
      en.sets = withWarmupBlock(s, cfg, en.sets || [], {
        grid: dropGrid(s, cfg),
        floor: barFloor(s, en.id),
        unit: s.unit || 'kg',
      })
    })
    showToast(t('Warm-up ramp generated'))
  }

  const addExerciseToSession = ex => {
    update(s => {
      if (!s.active) return
      const isCardio = ex.bp === 'cardio'
      s.active.entries.push({
        id: ex.id,
        addedInSession: true,
        sets: isCardio
          ? [{ min: 15, done: false }]
          : [{ w: 0, r: 10, done: false }, { w: 0, r: 10, done: false }, { w: 0, r: 10, done: false }],
        target: { id: ex.id, sets: isCardio ? 1 : 3, reps: 10 },
      })
    })
  }

  const togglePauseSession = () => {
    if (!canPause(active)) return
    if (paused) {
      update(s => { if (s.active) resumeWorkout(s.active, Date.now()) })
      resumeRest()
    } else {
      update(s => { if (s.active) pauseWorkout(s.active, Date.now()) })
      pauseRest()
    }
  }

  const discardSession = () => {
    if (isEditingHistory) {
      update(s => { s.active = null })
      nav('/history')
      return
    }
    const snap = active
    update(s => { s.active = null })
    showToast(t('Workout discarded'), {
      label: t('Undo'),
      onAction: () => update(s => { s.active = snap }),
    })
    nav('/')
  }

  const saveHistoryEdits = () => {
    try {
      update(s => { saveWorkoutEdit(s) })
      showToast(t('Workout updated'))
      nav('/history')
    } catch (err) {
      showToast(err.message || t('Nothing logged yet'))
    }
  }

  const renderExerciseCard = (en, eIdx) => {
    const ex = exObj(en.id)
    const name = ex ? exerciseNameFor(ex) : en.id
    const last = lastEntryFor(S, en.id, en.rid)
    const activeWeight = (en.sets || []).find(s => !isWarmupRow(s) && s.w > 0)?.w ?? en.sets?.[0]?.w ?? 0
    const whyText = en.plan?.why ? t(...en.plan.why) : ''
    const tempo = tempoOf(en.target, null)
    const noteOpen = !!openNotes[eIdx] || !!en.note

    return (
      <section key={`${en.id}-${eIdx}`} className={'ex-card' + (en.sg ? ' superset' : '') + (viewMode === 'compact' ? ' compact' : '')}>
        <div className="ex-head">
          <button
            type="button"
            style={{ flex: 1, minWidth: 0, textAlign: 'start' }}
            onClick={() => {
              if (window.innerWidth >= 1280) setInspector({ kind: 'exercise', id: en.id, title: name })
              else openSheet('ex-info', { exId: en.id })
            }}
          >
            <div className="row-wrap" style={{ gap: 6 }}>
              <span style={{ fontWeight: 800, fontSize: 'var(--text-base)' }}>{name}</span>
              {tempo && <span className="pill num" style={{ padding: '1px 6px', fontSize: 11 }}>{tempo}</span>}
            </div>
            {whyText && <div className="subtle" style={{ color: 'var(--acc-ink)' }}>{whyText}</div>}
          </button>
          <div className="row" style={{ gap: 2 }}>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('Exercise note')}
              onClick={() => setOpenNotes(m => ({ ...m, [eIdx]: !m[eIdx] }))}
            >
              <Icon name="edit" size={14} />
            </button>
            <button
              type="button"
              className="btn btn-sm"
              aria-label={t('Swap exercise')}
              onClick={() => openSheet('ex-picker', {
                title: t('Swap exercise'),
                substituteFor: en.id,
                onPick: newEx => update(s => {
                  const target = s.active?.entries?.[eIdx]
                  if (target) target.id = newEx.id
                }),
              })}
            >
              <Icon name="swap" size={14} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('Remove exercise')}
              onClick={() => update(s => {
                s.active.entries = s.active.entries.filter((_, i) => i !== eIdx)
              })}
            >
              <Icon name="trash" size={15} />
            </button>
          </div>
        </div>

        {noteOpen && (
          <div style={{ padding: '8px 12px 0' }}>
            <input
              type="text"
              className="input"
              style={{ minHeight: 34, fontSize: 'var(--text-xs)' }}
              placeholder={t('Session cue or note for this exercise…')}
              value={en.note || ''}
              onChange={e => update(s => {
                const target = s.active?.entries?.[eIdx]
                if (target) target.note = e.target.value
              })}
            />
          </div>
        )}

        <div className="set-grid hdr">
          <span>#</span>
          <span>{t('Last')}</span>
          <span style={{ textAlign: 'center' }}>{S.unit}</span>
          <span style={{ textAlign: 'center' }}>{en.sets?.[0]?.sec != null ? t('Sec') : en.sets?.[0]?.min != null ? t('Min') : t('Reps')}</span>
          <span style={{ textAlign: 'center' }}>{effortScale.toUpperCase()}</span>
          <span style={{ textAlign: 'center' }}>✓</span>
        </div>

        <div className="stack-sm" style={{ paddingBottom: 8, gap: 3 }}>
          {(en.sets || []).map((row, sIdx) => {
            const isWu = isWarmupRow(row)
            const prevSet = last?.sets?.[sIdx]
            const prevStr = prevSet ? (prevSet.sec ? `${prevSet.sec}s` : `${prevSet.w ?? 0}×${prevSet.r ?? 0}`) : '—'
            const rowTag = isWu ? 'W' : row.tag === 'drop' ? 'D' : row.tag === 'failure' ? 'F' : (sIdx + 1)

            return (
              <div key={sIdx} className={'set-grid set-row' + (row.done ? ' done' : '') + (isWu ? ' warmup' : '')}>
                <button
                  type="button"
                  className={'set-num' + (isWu ? ' tag-w' : row.tag === 'drop' ? ' tag-d' : row.tag === 'failure' ? ' tag-f' : '')}
                  title={t('Tap to cycle set tag')}
                  onClick={() => mutateSet(eIdx, sIdx, st => {
                    if (!st.warmup && !st.tag) { st.warmup = true; st.phase = 'warmup' }
                    else if (st.warmup) { delete st.warmup; delete st.phase; st.tag = 'drop' }
                    else if (st.tag === 'drop') st.tag = 'failure'
                    else delete st.tag
                  })}
                >
                  {rowTag}
                </button>

                <span className="set-prev num">{prevStr}</span>

                {row.min != null ? (
                  <span />
                ) : (
                  <input
                    id={`w-${eIdx}-${sIdx}`}
                    name={`w-${eIdx}-${sIdx}`}
                    type="number"
                    step="0.5"
                    min="0"
                    className="set-input num"
                    aria-label={t('Weight')}
                    value={row.w ?? ''}
                    onChange={e => mutateSet(eIdx, sIdx, st => { st.w = Number(e.target.value) || 0 })}
                  />
                )}

                {row.sec != null ? (
                  <div className="row" style={{ gap: 2 }}>
                    <input
                      id={`sec-${eIdx}-${sIdx}`}
                      name={`sec-${eIdx}-${sIdx}`}
                      type="number"
                      min="1"
                      className="set-input num"
                      aria-label={t('Seconds')}
                      value={row.sec ?? ''}
                      onChange={e => mutateSet(eIdx, sIdx, st => { st.sec = Number(e.target.value) || 0 })}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 26, height: 32 }}
                      aria-label={t('Start timer')}
                      onClick={() => startWork(row.sec || 30, {
                        label: name,
                        onFinish: held => mutateSet(eIdx, sIdx, st => { st.sec = held; st.done = true; st.at = Date.now() }),
                      })}
                    >
                      <Icon name="play" size={13} />
                    </button>
                  </div>
                ) : (
                  <input
                    id={`r-${eIdx}-${sIdx}`}
                    name={`r-${eIdx}-${sIdx}`}
                    type="number"
                    min="0"
                    className="set-input num"
                    aria-label={row.min != null ? t('Minutes') : t('Reps')}
                    value={row.min != null ? (row.min ?? '') : (row.r ?? '')}
                    onChange={e => mutateSet(eIdx, sIdx, st => {
                      const v = Number(e.target.value) || 0
                      if (st.min != null) st.min = v
                      else st.r = v
                    })}
                  />
                )}

                <select
                  id={`eff-${eIdx}-${sIdx}`}
                  name={`eff-${eIdx}-${sIdx}`}
                  className="set-input num"
                  style={{ padding: 0, fontSize: 12 }}
                  aria-label={effortScale.toUpperCase()}
                  value={(effortScale === 'rpe' ? row.rpe : row.rir) ?? ''}
                  onChange={e => mutateSet(eIdx, sIdx, st => {
                    const val = e.target.value === '' ? undefined : Number(e.target.value)
                    if (effortScale === 'rpe') {
                      st.rpe = val
                      delete st.rir
                    } else {
                      st.rir = val
                      delete st.rpe
                    }
                  })}
                >
                  <option value="">—</option>
                  {(effortScale === 'rpe' ? RPE_CHIPS : RIR_CHIPS).map(v => <option key={v} value={v}>{v}</option>)}
                </select>

                <button
                  type="button"
                  className={'set-check' + (row.done ? ' checked' : '')}
                  aria-label={row.done ? t('Unmark set') : t('Complete set')}
                  aria-pressed={!!row.done}
                  onClick={() => toggleDone(eIdx, sIdx)}
                >
                  <Icon name="check" size={16} />
                </button>
              </div>
            )
          })}
        </div>

        <div style={{ padding: '0 12px 12px' }}>
          {viewMode !== 'compact' && <PlateVisualizer S={S} cfg={en.target || { id: en.id }} weight={activeWeight} />}
          <div className="row-wrap" style={{ marginTop: viewMode === 'compact' ? 2 : 8 }}>
            <button type="button" className="btn btn-sm" onClick={() => addSet(eIdx, false)}>
              <Icon name="plus" size={13} />
              {t('Add set')}
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => addSet(eIdx, true)}>
              +{t('Warm-up')}
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => addAutoWarmups(eIdx)}>
              {t('Auto ramp')}
            </button>
          </div>
        </div>
      </section>
    )
  }

  return (
    <div className="stack">
      <div className="card card-pad stack-sm" style={{ position: 'sticky', top: 'var(--conn)', zIndex: 25 }}>
        <div className="row-between">
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="icon-btn" aria-label={t('Minimize')} onClick={() => nav(isEditingHistory ? '/history' : '/')}>
              <Icon name="chevronLeft" size={20} />
            </button>
            <div>
              <h1 style={{ fontSize: 'var(--text-lg)', fontWeight: 800 }}>
                {isEditingHistory ? `${t('Edit')}: ${active.name || t('Workout')}` : (active.name || t('Workout'))}
              </h1>
              <div className="subtle num">
                {paused ? t('Paused') : fmtDur(elapsed)} · {fmtVol(totalVol, S.unit)} · {doneCount} {t('sets')}
              </div>
            </div>
          </div>
          <div className="row" style={{ gap: 6 }}>
            {canPause(active) && (
              <button type="button" className="icon-btn" aria-label={paused ? t('Resume workout') : t('Pause workout')} onClick={togglePauseSession}>
                <Icon name={paused ? 'play' : 'pause'} size={17} />
              </button>
            )}
            <button type="button" className="btn btn-sm btn-danger" onClick={discardSession}>
              {isEditingHistory ? t('Cancel') : t('Discard')}
            </button>
            {isEditingHistory ? (
              <button type="button" className="btn btn-sm btn-primary" onClick={saveHistoryEdits}>
                {t('Save edits')}
              </button>
            ) : (
              <button type="button" className="btn btn-sm btn-primary" onClick={() => openSheet('workout-finish')}>
                {t('Finish')}
              </button>
            )}
          </div>
        </div>

        <div className="row-between" style={{ gap: 8 }}>
          <div className="row" style={{ gap: 4 }}>
            {['cards', 'compact', 'focus'].map(m => (
              <button
                key={m}
                type="button"
                className={'pill-btn' + (viewMode === m ? ' active' : '')}
                onClick={() => update(s => { s.workoutView = m })}
              >
                {t(m === 'cards' ? 'Cards' : m === 'compact' ? 'Compact' : 'Focus')}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => openSheet('ex-picker', { title: t('Add exercise'), onPick: addExerciseToSession })}
          >
            <Icon name="plus" size={14} />
            {t('Exercise')}
          </button>
        </div>
      </div>

      {entries.length === 0 ? (
        <div className="card card-pad stack-sm" style={{ textAlign: 'center', padding: '28px 16px' }}>
          <p className="muted">{t('No exercises added yet.')}</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => openSheet('ex-picker', { title: t('Add first exercise'), onPick: addExerciseToSession })}
          >
            <Icon name="plus" size={16} />
            {t('Add exercise')}
          </button>
        </div>
      ) : viewMode === 'focus' ? (
        <div className="stack">
          <div className="row-between">
            <button type="button" className="btn btn-sm" disabled={focusIdx <= 0} onClick={() => setFocusIdx(i => Math.max(0, i - 1))}>
              <Icon name="chevronLeft" size={15} /> {t('Prev')}
            </button>
            <span className="subtle num">{Math.min(focusIdx + 1, entries.length)} / {entries.length}</span>
            <button type="button" className="btn btn-sm" disabled={focusIdx >= entries.length - 1} onClick={() => setFocusIdx(i => Math.min(entries.length - 1, i + 1))}>
              {t('Next')} <Icon name="chevronRight" size={15} />
            </button>
          </div>
          {renderExerciseCard(entries[Math.min(focusIdx, entries.length - 1)], Math.min(focusIdx, entries.length - 1))}
        </div>
      ) : (
        <div className="stack">
          {entries.map((en, i) => renderExerciseCard(en, i))}
        </div>
      )}
    </div>
  )
}
