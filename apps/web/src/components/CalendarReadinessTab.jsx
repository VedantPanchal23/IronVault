import { useMemo, useState } from 'react'
import { isoOf, todayISO, weekOrder, weekStartOf } from '@ironvault/core'
import { workoutDay, workoutVolume } from '@ironvault/core/history.js'
import { DAY_NOTE_LABEL, DAY_NOTE_TAGS, canNoteDay, dayNoteLine, dayNoteOf, withDayNote } from '@ironvault/core/day-notes.js'
import { FORM_KEYS, formOf, formScore, goLighter, isRough, withForm } from '@ironvault/core/daily-form.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import Icon from './Icon.jsx'

export default function CalendarReadinessTab({ S, update }) {
  const showToast = useUI(s => s.showToast)
  const today = todayISO()
  const [cursor, setCursor] = useState(() => {
    const d = new Date()
    return { y: d.getFullYear(), m: d.getMonth() }
  })
  const [selectedDay, setSelectedDay] = useState(today)

  const workoutsByDay = useMemo(() => {
    const map = new Map()
    for (const w of S.workouts || []) {
      const d = workoutDay(w)
      if (!d) continue
      const arr = map.get(d) || []
      arr.push(w)
      map.set(d, arr)
    }
    return map
  }, [S.workouts])

  const cells = useMemo(() => {
    const first = new Date(cursor.y, cursor.m, 1)
    const ws = weekStartOf(S)
    const order = weekOrder(ws)
    const leadBlanks = order.indexOf(first.getDay())
    const daysInMonth = new Date(cursor.y, cursor.m + 1, 0).getDate()
    const out = []
    for (let i = 0; i < (leadBlanks < 0 ? 0 : leadBlanks); i++) out.push(null)
    for (let d = 1; d <= daysInMonth; d++) {
      out.push(isoOf(new Date(cursor.y, cursor.m, d)))
    }
    return out
  }, [cursor, S])

  const monthLabel = new Date(cursor.y, cursor.m, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  const dayWorkouts = workoutsByDay.get(selectedDay) || []
  const note = dayNoteOf(S, selectedDay)
  const form = formOf(S, selectedDay) || { sleep: null, energy: null, sore: null, stress: null }
  const score = formScore(form)
  const rough = isRough(form)
  const [noteText, setNoteText] = useState(note?.text || '')

  const stepMonth = delta => {
    setCursor(c => {
      const d = new Date(c.y, c.m + delta, 1)
      return { y: d.getFullYear(), m: d.getMonth() }
    })
  }

  return (
    <div className="stack">
      <div className="card card-pad stack-sm">
        <div className="row-between">
          <button type="button" className="icon-btn" aria-label={t('Previous month')} onClick={() => stepMonth(-1)}>
            <Icon name="chevronLeft" size={18} />
          </button>
          <strong style={{ fontSize: 'var(--text-base)' }}>{monthLabel}</strong>
          <button type="button" className="icon-btn" aria-label={t('Next month')} onClick={() => stepMonth(1)}>
            <Icon name="chevronRight" size={18} />
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 5 }}>
          {cells.map((iso, i) => {
            if (!iso) return <div key={'b-' + i} />
            const trained = workoutsByDay.has(iso)
            const excused = !!dayNoteOf(S, iso)
            const active = iso === selectedDay
            return (
              <button
                key={iso}
                type="button"
                className={'heatmap-cell' + (active ? ' active' : '')}
                style={{
                  minHeight: 34,
                  borderRadius: 8,
                  border: active ? '2px solid var(--ink)' : '1px solid var(--line)',
                  background: trained ? 'var(--acc-soft)' : excused ? 'var(--info-soft)' : 'var(--surface-2)',
                  color: trained ? 'var(--acc-ink)' : 'var(--ink-2)',
                  fontSize: 12,
                  fontWeight: 700,
                }}
                onClick={() => {
                  setSelectedDay(iso)
                  setNoteText(dayNoteOf(S, iso)?.text || '')
                }}
              >
                {Number(iso.slice(8))}
              </button>
            )
          })}
        </div>
      </div>

      <div className="card card-pad stack-sm">
        <div className="row-between">
          <strong className="num">{selectedDay}</strong>
          {dayWorkouts.length > 0 && (
            <span className="pill pill-acc num">{dayWorkouts.length} {t('sessions')}</span>
          )}
        </div>

        {dayWorkouts.map(w => (
          <div key={w.id} className="card-subtle card-pad row-between">
            <span style={{ fontWeight: 700 }}>{w.name}</span>
            <span className="subtle num">{Math.round(workoutVolume(w, S))} {S.unit}</span>
          </div>
        ))}

        {canNoteDay(selectedDay, today) && (
          <div className="stack-sm">
            <div className="subtle">{t('Day status / excuse note')}</div>
            <div className="row-wrap">
              {DAY_NOTE_TAGS.map(tag => (
                <button
                  key={tag}
                  type="button"
                  className={'pill-btn' + (note?.tag === tag ? ' active' : '')}
                  onClick={() => {
                    const nextTag = note?.tag === tag ? null : tag
                    update(s => { s.dayNotes = withDayNote(s.dayNotes, selectedDay, { tag: nextTag, text: noteText }) })
                  }}
                >
                  {t(DAY_NOTE_LABEL[tag])}
                </button>
              ))}
            </div>
            <div className="row" style={{ gap: 6 }}>
              <input
                type="text"
                className="input"
                placeholder={t('Optional day note…')}
                value={noteText}
                onChange={e => setNoteText(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => {
                  update(s => { s.dayNotes = withDayNote(s.dayNotes, selectedDay, { tag: note?.tag || null, text: noteText }) })
                  showToast(t('Day note saved'))
                }}
              >
                {t('Save')}
              </button>
            </div>
            {note && <div className="subtle">{dayNoteLine(note, t)}</div>}
          </div>
        )}
      </div>

      <div className="card card-pad stack-sm">
        <div className="row-between">
          <h3 style={{ fontSize: 'var(--text-base)', fontWeight: 700 }}>{t('Daily readiness')} ({selectedDay})</h3>
          {score != null && (
            <span className={'pill num ' + (rough ? 'pill-warn' : 'pill-ok')}>
              {score}/5 {rough ? `· ${t('Rough day')}` : ''}
            </span>
          )}
        </div>
        {FORM_KEYS.map(key => (
          <div key={key} className="row-between">
            <span style={{ textTransform: 'capitalize', fontSize: 'var(--text-sm)', fontWeight: 600 }}>{t(key)}</span>
            <div className="row" style={{ gap: 4 }}>
              {[1, 2, 3, 4, 5].map(v => (
                <button
                  key={v}
                  type="button"
                  className={'pill-btn num' + (form[key] === v ? ' active' : '')}
                  style={{ minWidth: 32, minHeight: 30, padding: '0 8px' }}
                  onClick={() => update(s => { s.dayForm = withForm(s.dayForm, selectedDay, { ...form, [key]: v }) })}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
        ))}
        {rough && S.active && (
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => {
              let changed = 0
              update(s => { changed = goLighter(s, 'load') })
              showToast(changed ? t('Lightened open sets by 10%') : t('No weighted open sets left'))
            }}
          >
            {t('Adapt active workout (-10% load)')}
          </button>
        )}
      </div>
    </div>
  )
}
