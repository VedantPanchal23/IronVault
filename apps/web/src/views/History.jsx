import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  EXIDX,
  fmtDate,
  fmtDur,
  fmtNum,
  fmtVol,
  isWarmupRow,
  todayISO,
  uid,
} from '@ironvault/core'
import { doneUnits, workoutDay, workoutDuration, workoutVolume } from '@ironvault/core/history.js'
import { workoutsCSV } from '@ironvault/core/export-csv.js'
import { mergeImport, parseImport } from '@ironvault/core/import-csv.js'
import { editCompletedSession } from '@ironvault/core/session-edit.js'
import { saveSessionAsRoutine } from '@ironvault/core/session-routines.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { buildWorkoutSummaryText, renderWorkoutCardPng } from '../lib/workout-card.js'
import { shareTextOrUrl } from '../lib/mobile.js'
import { exerciseNameFor, t } from '../lib/i18n.js'
import Icon from '../components/Icon.jsx'

export default function History() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const showToast = useUI(s => s.showToast)

  const [query, setQuery] = useState('')
  const [expandedId, setExpandedId] = useState(null)

  const workouts = useMemo(() => {
    const list = (S.workouts || []).slice().sort((a, b) => (b.start || 0) - (a.start || 0))
    const q = query.trim().toLowerCase()
    if (!q) return list
    return list.filter(w =>
      (w.name || '').toLowerCase().includes(q)
      || (workoutDay(w) || '').includes(q)
      || (w.entries || []).some(en => {
        const ex = EXIDX[en.id]
        return (ex ? exerciseNameFor(ex) : en.id).toLowerCase().includes(q)
      })
    )
  }, [S.workouts, query])

  const handleExportCsv = () => {
    const csv = workoutsCSV(S)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `ironvault-workouts-${todayISO()}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
    showToast(t('Workouts CSV exported'))
  }

  const handleImportCsv = async ev => {
    const file = ev.target.files?.[0]
    if (!file) return
    try {
      const parsed = parseImport(await file.text(), { unit: S.unit })
      let imported
      update(s => { imported = mergeImport(s, parsed) })
      showToast(t('Imported {0} workouts', imported?.added ?? (parsed.workouts || []).length))
    } catch (err) {
      showToast(err.message || t('CSV import failed'))
    } finally {
      ev.target.value = ''
    }
  }

  const repeatWorkout = w => {
    update(s => {
      s.active = {
        id: uid(),
        d: todayISO(),
        start: Date.now(),
        routineId: w.routineId || null,
        routineIds: w.routineIds || [],
        name: w.name || t('Workout'),
        entries: (w.entries || []).map(en => ({
          id: en.id,
          rid: en.rid || w.routineId,
          sets: (en.sets || []).map(row => ({ ...row, done: false, at: undefined })),
        })),
      }
    })
    nav('/workout')
  }

  const downloadCard = async w => {
    const blob = await renderWorkoutCardPng(w, { unit: S.unit })
    if (!blob) return
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `ironvault-${workoutDay(w) || 'workout'}.png`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
    showToast(t('Card PNG downloaded'))
  }

  return (
    <div className="stack">
      <div className="page-header">
        <h1 className="page-title">{t('History')}</h1>
        <div className="row-wrap">
          <button type="button" className="btn btn-sm" onClick={handleExportCsv}>
            <Icon name="download" size={14} />
            CSV
          </button>
          <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
            <Icon name="upload" size={14} />
            {t('Import CSV')}
            <input type="file" accept=".csv,text/csv" hidden onChange={handleImportCsv} />
          </label>
        </div>
      </div>

      <input
        type="search"
        className="input"
        placeholder={t('Filter workouts, dates, or exercises…')}
        value={query}
        onChange={e => setQuery(e.target.value)}
        aria-label={t('Filter workout history')}
      />

      {workouts.length === 0 ? (
        <div className="card card-pad" style={{ textAlign: 'center', padding: '28px 16px' }}>
          <p className="muted">{t('No workouts logged yet.')}</p>
        </div>
      ) : (
        <div className="stack">
          {workouts.map(w => {
            const open = expandedId === w.id
            const day = workoutDay(w)
            const dur = workoutDuration(w)
            const vol = workoutVolume(w, S)
            const sets = (w.entries || []).reduce((sum, e) => sum + (e.sets || []).reduce((m, s) => m + (isWarmupRow(s) ? 0 : doneUnits(s)), 0), 0)
            return (
              <article key={w.id} className="card card-pad stack-sm">
                <div className="row-between">
                  <button type="button" style={{ flex: 1, textAlign: 'start' }} onClick={() => setExpandedId(open ? null : w.id)}>
                    <div style={{ fontWeight: 800, fontSize: 'var(--text-base)' }}>{w.name || t('Workout')}</div>
                    <div className="subtle num">
                      {day ? fmtDate(day, true, true) : ''} · {fmtVol(vol, S.unit)} · {fmtNum(sets)} {t('sets')}
                      {dur >= 60000 ? ` · ${fmtDur(dur)}` : ''}
                    </div>
                  </button>
                  <div className="row" style={{ gap: 2 }}>
                    {(w.prs || []).length > 0 && <span className="pill pill-acc num">★ {w.prs.length} PR</span>}
                    <button type="button" className="icon-btn" aria-label={t('Share PNG')} onClick={() => downloadCard(w)}>
                      <Icon name="share" size={16} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={t('Repeat')}
                      onClick={() => repeatWorkout(w)}
                    >
                      <Icon name="play" size={16} />
                    </button>
                  </div>
                </div>

                {open && (
                  <div className="stack-sm" style={{ paddingTop: 8, borderTop: '1px solid var(--line)' }}>
                    {(w.entries || []).map((en, idx) => {
                      const ex = EXIDX[en.id] || (S.customEx || []).find(c => c.id === en.id)
                      const doneSets = (en.sets || []).filter(s => s.done && !isWarmupRow(s))
                      return (
                        <div key={idx} className="row-between">
                          <span style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>
                            {ex ? exerciseNameFor(ex) : en.id}
                          </span>
                          <span className="subtle num">
                            {doneSets.map(s => (s.sec ? `${s.sec}s` : s.min ? `${s.min}m` : `${s.w || 0}×${s.r || 0}`)).join(' · ')}
                          </span>
                        </div>
                      )
                    })}
                    <div className="row-wrap" style={{ marginTop: 4, justifyContent: 'space-between' }}>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            try {
                              update(s => { editCompletedSession(s, w.id) })
                              nav('/workout')
                            } catch (err) {
                              showToast(err.message || t('Finish active workout first'))
                            }
                          }}
                        >
                          <Icon name="edit" size={14} />
                          {t('Edit')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            try {
                              update(s => { saveSessionAsRoutine(s, w, w.name) })
                              showToast(t('Saved as routine'))
                            } catch (err) {
                              showToast(err.message || t('Cannot save routine'))
                            }
                          }}
                        >
                          <Icon name="plus" size={14} />
                          {t('Save routine')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={async () => {
                            await shareTextOrUrl({ title: w.name, text: buildWorkoutSummaryText(w, S.unit) })
                            showToast(t('Summary copied'))
                          }}
                        >
                          <Icon name="copy" size={14} />
                          {t('Copy text')}
                        </button>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => {
                          const removed = w
                          update(s => { s.workouts = (s.workouts || []).filter(x => x.id !== w.id) })
                          showToast(t('Workout deleted'), {
                            label: t('Undo'),
                            onAction: () => update(s => { s.workouts = [...(s.workouts || []), removed] }),
                          })
                        }}
                      >
                        <Icon name="trash" size={14} />
                        {t('Delete')}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
