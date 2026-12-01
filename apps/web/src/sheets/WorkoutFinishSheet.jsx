import {
  buildCompletedWorkout,
  sessionPrs,
  fmtDur,
  fmtVol,
  fmtNum,
  levelsOf,
  loadOfWorkouts,
  EXIDX,
  isWarmupRow,
  refillAfter,
  todayISO,
} from '@ironvault/core'
import { workoutVolume, workoutDuration, doneUnits } from '@ironvault/core/history.js'
import { addToRoutine, routineAdditions } from '@ironvault/core/session-routines.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { buildWorkoutSummaryText, renderWorkoutCardPng } from '../lib/workout-card.js'
import { shareTextOrUrl } from '../lib/mobile.js'
import { exerciseNameFor, t } from '../lib/i18n.js'
import BodyMap from '../components/BodyMap.jsx'
import Icon from '../components/Icon.jsx'
import { useNavigate } from 'react-router-dom'

export default function WorkoutFinishSheet({ close }) {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const showToast = useUI(s => s.showToast)
  const skipRest = useUI(s => s.skipRest)
  const stopWork = useUI(s => s.stopWork)

  if (!S.active) return <p className="muted">{t('No active session.')}</p>

  const { prs, e1prs } = sessionPrs(S, S.active.entries || [])
  const preview = buildCompletedWorkout(S.active, { end: Date.now(), prs })
  const dur = workoutDuration(preview)
  const vol = workoutVolume(preview)
  const workSets = (preview.entries || []).reduce(
    (sum, en) => sum + (en.sets || []).reduce((m, s) => m + (isWarmupRow(s) ? 0 : doneUnits(s)), 0),
    0
  )
  const levels = levelsOf(loadOfWorkouts([preview]))
  const additions = routineAdditions(S.active, S.routines)

  const handleSave = () => {
    skipRest()
    stopWork()
    update(s => {
      if (!s.active) return
      const done = buildCompletedWorkout(s.active, { end: Date.now(), prs })
      s.workouts = [...(s.workouts || []), done]
      refillAfter(s, done, todayISO())
      s.active = null
    })
    close()
    showToast(t('Workout saved to vault'))
    nav('/')
  }

  const handleShareText = async () => {
    const text = buildWorkoutSummaryText(preview, S.unit)
    const ok = await shareTextOrUrl({ title: preview.name || 'IronVault Workout', text })
    if (ok) showToast(t('Copied / shared summary'))
  }

  const handleShareImage = async () => {
    const blob = await renderWorkoutCardPng(preview, { unit: S.unit })
    if (!blob) return
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `ironvault-${preview.d || 'workout'}.png`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
    showToast(t('Workout card PNG downloaded'))
  }

  return (
    <div className="stack">
      <div className="card card-pad stack-sm" style={{ borderColor: 'var(--acc-line)' }}>
        <div style={{ fontSize: 'var(--text-xl)', fontWeight: 800 }}>{preview.name || t('Workout')}</div>
        <div className="grid-3" style={{ marginTop: 6 }}>
          <div>
            <div className="subtle">{t('Volume')}</div>
            <div className="num" style={{ fontWeight: 800, fontSize: 'var(--text-lg)' }}>{fmtVol(vol, S.unit)}</div>
          </div>
          <div>
            <div className="subtle">{t('Duration')}</div>
            <div className="num" style={{ fontWeight: 800, fontSize: 'var(--text-lg)' }}>{fmtDur(dur)}</div>
          </div>
          <div>
            <div className="subtle">{t('Work sets')}</div>
            <div className="num" style={{ fontWeight: 800, fontSize: 'var(--text-lg)' }}>{fmtNum(workSets)}</div>
          </div>
        </div>
      </div>

      {(prs.length > 0 || e1prs.length > 0) && (
        <div className="card card-pad stack-sm" style={{ background: 'var(--acc-soft)', borderColor: 'var(--acc-line)' }}>
          <div className="row" style={{ color: 'var(--acc-ink)', fontWeight: 800 }}>
            <Icon name="trophy" size={18} />
            {t('New Personal Records')}
          </div>
          <div className="row-wrap">
            {prs.map(id => (
              <span key={id} className="pill pill-acc">★ {EXIDX[id] ? exerciseNameFor(EXIDX[id]) : id}</span>
            ))}
            {e1prs.map(r => (
              <span key={r.id} className="pill">1RM {EXIDX[r.id] ? exerciseNameFor(EXIDX[r.id]) : r.id}</span>
            ))}
          </div>
        </div>
      )}

      <div className="card card-pad">
        <BodyMap body={S.body} levels={levels} compact />
      </div>

      {additions.map(add => (
        <div key={add.routineId} className="card-subtle card-pad row-between">
          <span style={{ fontSize: 'var(--text-sm)' }}>
            {t('Keep +{0} added exercises in {1}?', add.ex.length, add.name)}
          </span>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => {
              update(s => {
                const rt = (s.routines || []).find(r => r.id === add.routineId)
                if (rt) addToRoutine(rt, add.ex)
              })
              showToast(t('Routine updated'))
            }}
          >
            {t('Update routine')}
          </button>
        </div>
      ))}

      <div className="grid-2">
        <button type="button" className="btn" onClick={handleShareImage}>
          <Icon name="download" size={16} />
          {t('Save PNG Card')}
        </button>
        <button type="button" className="btn" onClick={handleShareText}>
          <Icon name="share" size={16} />
          {t('Copy Summary')}
        </button>
      </div>

      <button type="button" className="btn btn-primary btn-lg btn-block" onClick={handleSave}>
        <Icon name="check" size={18} />
        {t('Finish & Save Workout')}
      </button>
    </div>
  )
}
