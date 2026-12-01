import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  DAYN,
  EXIDX,
  buildPlannedEntry,
  fatiguedMuscles,
  fmtVol,
  glyphOf,
  isoOf,
  MUSCLE_NAME,
  queueNext,
  queueView,
  routineColorOf,
  streakInfo,
  todayISO,
  uid,
  weekOrder,
  weekStartOf,
} from '@ironvault/core'
import { effectiveRoutines, exLine, lastBW, workoutDay } from '@ironvault/core/history.js'
import { checkinMode, withForm } from '@ironvault/core/daily-form.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { api } from '../lib/api.js'
import { exerciseNameFor, t } from '../lib/i18n.js'
import BrandLogo from '../components/BrandLogo.jsx'
import Icon from '../components/Icon.jsx'

function weekDatesFor(today, weekStart) {
  const anchor = new Date(today + 'T12:00:00')
  const curDow = anchor.getDay()
  const order = weekOrder(weekStart)
  const pos = order.indexOf(curDow)
  const start = new Date(anchor)
  start.setDate(anchor.getDate() - (pos >= 0 ? pos : 0))
  return order.map((dow, i) => {
    const d = new Date(start)
    d.setDate(start.getDate() + i)
    return { dow, iso: isoOf(d), dayNum: d.getDate() }
  })
}

export default function Home() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const user = useStore(s => s.user)
  const update = useStore(s => s.update)
  const openSheet = useUI(s => s.openSheet)

  const today = todayISO()
  const [selectedDay, setSelectedDay] = useState(today)
  const [pulse, setPulse] = useState(null)

  useEffect(() => {
    if (!user) return
    let live = true
    api('/api/friends/pulse').then(data => { if (live) setPulse(data) }).catch(() => {})
    return () => { live = false }
  }, [user])

  const ws = weekStartOf(S)
  const days = weekDatesFor(today, ws)
  const trainedSet = new Set((S.workouts || []).map(w => workoutDay(w)))
  const streak = streakInfo(S, today)
  const bw = lastBW(S)
  const fatigued = fatiguedMuscles(S.workouts || [], Date.now()).slice(0, 4)

  const qView = queueView(S, today)
  const dayRoutines = effectiveRoutines(S, selectedDay)
  const nextQueueItem = selectedDay === today && S.scheduleMode === 'rotation' ? queueNext(S, today, today) : null
  const primaryRoutine = dayRoutines[0] || nextQueueItem?.routine || null

  const startSession = routine => {
    const entries = (routine?.ex || []).map(cfg => ({
      id: cfg.id,
      rid: routine.id,
      ...buildPlannedEntry(S, cfg, routine),
    }))
    update(s => {
      s.active = {
        id: uid(),
        d: todayISO(),
        start: Date.now(),
        routineId: routine?.id || null,
        routineIds: routine?.id ? [routine.id] : [],
        name: routine?.name || t('Freestyle Workout'),
        bw: bw?.w || null,
        entries,
      }
    })
    nav('/workout')
  }

  return (
    <div className="stack">
      <header className="row-between" style={{ marginBottom: 4 }}>
        <div className="row" style={{ gap: 10 }}>
          <BrandLogo size={28} />
          <span className="pill">{t(DAYN[new Date(today + 'T12:00:00').getDay()])}</span>
        </div>
        <div className="row" style={{ gap: 4 }}>
          <button type="button" className="icon-btn" aria-label={t('Coach')} onClick={() => nav('/coach')}>
            <Icon name="coach" size={20} />
          </button>
          <button type="button" className="icon-btn" aria-label={t('History')} onClick={() => nav('/history')}>
            <Icon name="history" size={20} />
          </button>
          <button type="button" className="icon-btn" aria-label={t('Settings')} onClick={() => nav('/settings')}>
            <Icon name="settings" size={20} />
          </button>
        </div>
      </header>

      <div className="week-strip" role="group" aria-label={t('This week')}>
        {days.map(d => {
          const trained = trainedSet.has(d.iso)
          const isToday = d.iso === today
          const isSel = d.iso === selectedDay
          return (
            <button
              key={d.iso}
              type="button"
              className={'week-day' + (isToday ? ' today' : '') + (isSel ? ' selected' : '')}
              onClick={() => setSelectedDay(d.iso)}
            >
              <span style={{ fontWeight: 700 }}>{t(DAYN[d.dow]).slice(0, 3)}</span>
              <span className="num" style={{ fontSize: 'var(--text-base)', fontWeight: 800, color: 'var(--ink)' }}>{d.dayNum}</span>
              <span className="week-dot" style={{ opacity: trained ? 1 : 0.15 }} />
            </button>
          )
        })}
      </div>

      {S.active ? (
        <div className="card card-pad hero-session stack-sm">
          <div className="row-between">
            <span className="pill pill-acc">{t('Workout in progress')}</span>
            <span className="subtle num">{(S.active.entries || []).length} {t('exercises')}</span>
          </div>
          <h2 style={{ fontSize: 'var(--text-xl)', fontWeight: 800 }}>{S.active.name || t('Workout')}</h2>
          <button type="button" className="btn btn-primary btn-lg btn-block" onClick={() => nav('/workout')}>
            <Icon name="play" size={18} />
            {t('Resume session')}
          </button>
        </div>
      ) : primaryRoutine ? (
        <div className="card card-pad hero-session stack-sm" style={{ borderInlineStart: `5px solid ${routineColorOf(primaryRoutine) || 'var(--acc)'}` }}>
          <div className="row-between">
            <span className="pill pill-acc">
              <Icon name={glyphOf(primaryRoutine.glyph)} size={14} />
              {selectedDay === today ? t('Today’s session') : t('Planned')}
            </span>
            <span className="subtle num">{(primaryRoutine.ex || []).length} {t('exercises')}</span>
          </div>
          <h2 style={{ fontSize: 'var(--text-xl)', fontWeight: 800 }}>{primaryRoutine.name}</h2>
          <div className="stack-sm" style={{ gap: 4 }}>
            {(primaryRoutine.ex || []).slice(0, 4).map((it, idx) => {
              const ex = EXIDX[it.id] || (S.customEx || []).find(c => c.id === it.id)
              return (
                <div key={idx} className="muted" style={{ fontSize: 'var(--text-sm)' }}>
                  {ex ? exerciseNameFor(ex) : it.id} · <span className="num">{exLine(it, S.unit, S.speedUnit)}</span>
                </div>
              )
            })}
            {(primaryRoutine.ex || []).length > 4 && (
              <div className="subtle">+{primaryRoutine.ex.length - 4} {t('more')}</div>
            )}
          </div>
          <div className="row" style={{ marginTop: 4 }}>
            <button type="button" className="btn btn-primary btn-lg" style={{ flex: 1 }} onClick={() => startSession(primaryRoutine)}>
              <Icon name="play" size={17} />
              {t('Start workout')}
            </button>
            <button type="button" className="btn btn-lg" onClick={() => startSession(null)}>
              {t('Empty')}
            </button>
          </div>
        </div>
      ) : (
        <div className="card card-pad stack-sm">
          <h2 style={{ fontSize: 'var(--text-lg)', fontWeight: 800 }}>
            {selectedDay === today ? t('No routine scheduled today') : t('Rest day')}
          </h2>
          <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>
            {(S.routines || []).length > 0
              ? t('Start an empty session or pick one of your routines below.')
              : t('Start a quick freestyle session or pick a starter plan in Plan.')}
          </p>
          <div className="row-wrap">
            <button type="button" className="btn btn-primary" onClick={() => startSession(null)}>
              <Icon name="play" size={16} />
              {t('Start empty workout')}
            </button>
            <button type="button" className="btn" onClick={() => nav('/plan')}>
              {t('Browse plans')}
            </button>
          </div>
        </div>
      )}

      {checkinMode(S, today) === 'ask' && (
        <div className="card card-pad stack-sm">
          <div className="row-between">
            <strong style={{ fontSize: 'var(--text-base)' }}>{t('How do you feel today?')}</strong>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => nav('/stats')}>{t('Details')}</button>
          </div>
          <div className="row-wrap" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => update(s => { s.dayForm = withForm(s.dayForm, today, { sleep: 4, energy: 4, sore: 2, stress: 2 }) })}
            >
              {t('Ready to push')}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => update(s => { s.dayForm = withForm(s.dayForm, today, { sleep: 2, energy: 2, sore: 4, stress: 4 }) })}
            >
              {t('Low energy / sore')}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => update(s => { s.dailyForm = false })}
            >
              {t('Hide')}
            </button>
          </div>
        </div>
      )}

      {(qView?.items || []).length > 0 && (
        <div className="card card-pad stack-sm">
          <div className="row-between">
            <h3 style={{ fontSize: 'var(--text-base)', fontWeight: 700 }}>{t('Up next in rotation')}</h3>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => nav('/plan')}>{t('Edit')}</button>
          </div>
          <div className="row-wrap">
            {qView.items.slice(0, 4).map((item, idx) => (
              <button
                key={`${item.id}-${idx}`}
                type="button"
                className="pill-btn"
                onClick={() => item.routine && startSession(item.routine)}
              >
                <Icon name={glyphOf(item.routine?.glyph)} size={14} />
                {item.routine?.name || item.id}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid-2 grid-2-sm-1">
        <div className="card card-pad stack-sm">
          <div className="row-between">
            <span className="subtle">{t('Week streak')}</span>
            <Icon name="flame" size={18} style={{ color: 'var(--acc-ink)' }} />
          </div>
          <div className="num" style={{ fontSize: 'var(--text-2xl)', fontWeight: 800 }}>
            {streak.current} <span style={{ fontSize: 'var(--text-sm)', fontWeight: 600, color: 'var(--ink-2)' }}>{t('weeks')}</span>
          </div>
          <div className="subtle">
            {t('Best: {0} · Freezes: {1}', streak.best, streak.freezes)}
          </div>
        </div>

        {S.showWeightCard !== false && (
          <div className="card card-pad stack-sm">
            <div className="row-between">
              <span className="subtle">{t('Body weight')}</span>
              <button type="button" className="btn btn-sm" onClick={() => openSheet('bw-log')}>
                <Icon name="plus" size={14} />
                {t('Log')}
              </button>
            </div>
            <div className="num" style={{ fontSize: 'var(--text-2xl)', fontWeight: 800 }}>
              {bw?.w ? `${bw.w} ${S.unit}` : '—'}
            </div>
            <div className="subtle">
              {S.targetW ? t('Goal: {0} {1}', S.targetW, S.unit) : t('Tap Log to track morning trend')}
            </div>
          </div>
        )}
      </div>

      {fatigued.length > 0 && (
        <div className="card card-pad stack-sm">
          <div className="row-between">
            <h3 style={{ fontSize: 'var(--text-base)', fontWeight: 700 }}>{t('Recovery status')}</h3>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => nav('/stats')}>{t('Map')}</button>
          </div>
          <div className="row-wrap">
            {fatigued.map(m => (
              <span key={m} className="pill pill-warn">{t(MUSCLE_NAME[m] || m)}</span>
            ))}
          </div>
        </div>
      )}

      {pulse && Array.isArray(pulse.friends) && pulse.friends.length > 0 && (
        <div className="card card-pad stack-sm">
          <div className="row-between">
            <h3 style={{ fontSize: 'var(--text-base)', fontWeight: 700 }}>{t('Friends Pulse')}</h3>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => nav('/friends')}>{t('See all')}</button>
          </div>
          {pulse.friends.slice(0, 3).map(f => (
            <div key={f.id || f.name} className="row-between card-subtle" style={{ padding: '9px 12px' }}>
              <div>
                <strong>{f.name}</strong>
                <div className="subtle">{f.totalWorkouts ?? 0} {t('workouts')} · {f.streakWeeks ?? 0}w {t('streak')}</div>
              </div>
              <span className={'pill num ' + (f.thisWeekDone ? 'pill-acc' : '')}>
                {f.thisWeekDone ? t('Trained this week') : (f.lastWorkoutDate || '—')}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
