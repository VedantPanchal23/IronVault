import { useMemo, useState } from 'react'
import {
  EXIDX,
  FORMULA_NAMES,
  LEVEL_NAME,
  MUSCLE_NAME,
  computeBalance,
  e1rmSeries,
  fatigueOf,
  fmtNum,
  fmtVol,
  formulaOf,
  isoOf,
  levelsOf,
  loadOfWorkouts,
  streakInfo,
  strengthLevels,
  strengthOf,
  todayISO,
} from '@ironvault/core'
import { TEMPLATES, TEMPLATE_LIST } from '@ironvault/core/structuralBalanceTemplates.js'
import { insightsFor } from '@ironvault/core/coach-insights.js'
import { lastBW, workoutDay, workoutDuration, workoutVolume } from '@ironvault/core/history.js'
import { weightRate } from '@ironvault/core/bodyweight.js'
import { lifetimeTotals, likenessOf } from '@ironvault/core/lifetime.js'
import { MEASUREMENT_FIELDS, lengthUnitOf, measurementUnit, toMeasurementDisplay } from '@ironvault/core/measurements.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { exerciseNameFor, t } from '../lib/i18n.js'
import BodyMap from '../components/BodyMap.jsx'
import CalendarReadinessTab from '../components/CalendarReadinessTab.jsx'
import PhotosTab from '../components/PhotosTab.jsx'
import ToolsWrappedTab from '../components/ToolsWrappedTab.jsx'
import Icon from '../components/Icon.jsx'

function SparkChart({ points = [], unit = '', color = 'var(--acc)' }) {
  if (!points.length) return <p className="subtle">{t('Not enough logged sessions yet.')}</p>
  const valOf = p => Number(p?.y ?? p?.v) || 0
  if (points.length === 1) {
    return (
      <div className="num" style={{ fontSize: 'var(--text-xl)', fontWeight: 800 }}>
        {Math.round(valOf(points[0]) * 10) / 10} {unit}
      </div>
    )
  }
  const vals = points.map(valOf)
  const min = Math.min(...vals)
  const max = Math.max(...vals)
  const span = Math.max(1, max - min)
  const W = 520, H = 140, pad = 16
  const coords = points.map((p, i) => {
    const x = pad + (i / (points.length - 1)) * (W - pad * 2)
    const y = H - pad - ((valOf(p) - min) / span) * (H - pad * 2)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  const firstX = pad
  const lastX = pad + (W - pad * 2)
  const area = `${firstX},${H - pad} ${coords.join(' ')} ${lastX},${H - pad}`
  const lastVal = Math.round(vals.at(-1) * 10) / 10
  return (
    <div className="stack-sm">
      <div className="row-between">
        <span className="num" style={{ fontWeight: 800, fontSize: 'var(--text-xl)' }}>{lastVal} {unit}</span>
        <span className="subtle num">{points.at(0)?.d} → {points.at(-1)?.d}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 140, display: 'block' }} role="img" aria-label={t('Trend chart')}>
        <polygon points={area} fill={color} fillOpacity="0.14" />
        <polyline points={coords.join(' ')} fill="none" stroke={color} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  )
}

export default function Stats() {
  const S = useStore(s => s.S)
  const user = useStore(s => s.user)
  const config = useStore(s => s.config)
  const update = useStore(s => s.update)
  const openSheet = useUI(s => s.openSheet)

  const [tab, setTab] = useState('overview')
  const [mapMode, setMapMode] = useState('volume')
  const [selectedMuscle, setSelectedMuscle] = useState(null)
  const [pickedExId, setPickedExId] = useState(() => {
    const first = (S.workouts || []).at(-1)?.entries?.[0]?.id
    return first || '0025'
  })

  const today = todayISO()
  const now = Date.now()
  const workouts = S.workouts || []
  const insights = useMemo(() => insightsFor(S), [S])
  const streak = useMemo(() => streakInfo(S, today), [S, today])
  const bw = lastBW(S)
  const rate = useMemo(() => weightRate(S.bodyweight || []), [S.bodyweight])
  const lifetime = useMemo(() => lifetimeTotals(S), [S])
  const standards = useMemo(() => strengthLevels(S), [S])
  const totalVolLifetime = useMemo(() => workouts.reduce((sum, w) => sum + workoutVolume(w, S), 0), [workouts, S])
  const totalKgLifetime = S.unit === 'lb' ? totalVolLifetime * 0.45359237 : totalVolLifetime
  const likeness = likenessOf(totalKgLifetime)

  const mapLevels = useMemo(() => {
    if (mapMode === 'fatigue') {
      const f = fatigueOf(workouts, now)
      const out = {}
      for (const [k, v] of Object.entries(f)) {
        out[k] = v >= 0.75 ? 4 : v >= 0.5 ? 3 : v >= 0.25 ? 2 : v >= 0.08 ? 1 : 0
      }
      return out
    }
    if (mapMode === 'strength') {
      const st = strengthOf(workouts, now)
      const out = {}
      for (const [k, v] of Object.entries(st)) {
        out[k] = v >= 0.9 ? 4 : v >= 0.78 ? 3 : v >= 0.62 ? 2 : 1
      }
      return out
    }
    const cutoff = isoOf(new Date(now - 30 * 86400000))
    const recent = workouts.filter(w => workoutDay(w) >= cutoff)
    return levelsOf(loadOfWorkouts(recent))
  }, [workouts, mapMode, now])

  const formula = formulaOf(S)
  const e1Pts = useMemo(() => e1rmSeries(S, pickedExId, formula), [S, pickedExId, formula])
  const bwPts = useMemo(() => (S.bodyweight || []).slice(-30).map(b => ({ d: b.d, v: b.w })), [S.bodyweight])
  const measList = S.measurements || []
  const latestMeas = measList.at(-1) || null
  const lenUnit = lengthUnitOf(S)

  const tplKey = TEMPLATES[S.balanceTemplate] ? S.balanceTemplate : 'poliquin'
  const balanceTpl = TEMPLATES[tplKey]
  const balanceRows = useMemo(() => computeBalance(S, balanceTpl), [S, balanceTpl])

  const heatmapDays = useMemo(() => {
    const byDay = new Map()
    for (const w of workouts) {
      const d = workoutDay(w)
      if (!d) continue
      const score = S.heatmapMetric === 'volume' ? workoutVolume(w, S) : Math.max(1, workoutDuration(w) / 60000)
      byDay.set(d, (byDay.get(d) || 0) + score)
    }
    const maxScore = Math.max(1, ...byDay.values())
    const cells = []
    for (let i = 90; i >= 0; i--) {
      const d = isoOf(new Date(now - i * 86400000))
      const val = byDay.get(d) || 0
      const alpha = val <= 0 ? 0 : Math.min(1, 0.25 + (val / maxScore) * 0.75)
      cells.push({ d, val, alpha })
    }
    return cells
  }, [workouts, S, now])

  const pickedEx = EXIDX[pickedExId] || (S.customEx || []).find(c => c.id === pickedExId)

  return (
    <div className="stack">
      <div className="page-header">
        <h1 className="page-title">{t('Stats')}</h1>
        <div className="row" style={{ gap: 6 }}>
          <button type="button" className="btn btn-sm" onClick={() => openSheet('bw-log')}>+ {t('Weight')}</button>
          <button type="button" className="btn btn-sm" onClick={() => openSheet('meas-log')}>+ {t('Measure')}</button>
        </div>
      </div>

      <div className="row-wrap" role="tablist">
        {[
          ['overview', 'Overview'],
          ['calendar', 'Calendar & Check-In'],
          ['photos', 'Photos'],
          ['tools', 'Tools & Recap'],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={'pill-btn' + (tab === id ? ' active' : '')}
            onClick={() => setTab(id)}
          >
            {t(label)}
          </button>
        ))}
      </div>

      {tab === 'calendar' ? (
        <CalendarReadinessTab S={S} update={update} />
      ) : tab === 'photos' ? (
        <PhotosTab S={S} user={user} config={config} update={update} />
      ) : tab === 'tools' ? (
        <ToolsWrappedTab S={S} />
      ) : (
        <>
          <div className="grid-3">
            <div className="card card-pad">
              <div className="subtle">{t('Sessions (12w)')}</div>
              <div className="num" style={{ fontSize: 'var(--text-xl)', fontWeight: 800 }}>{fmtNum(insights.sessions)}</div>
            </div>
            <div className="card card-pad">
              <div className="subtle">{t('Volume (12w)')}</div>
              <div className="num" style={{ fontSize: 'var(--text-xl)', fontWeight: 800 }}>{fmtVol(insights.volume || 0, S.unit)}</div>
            </div>
            <div className="card card-pad">
              <div className="subtle">{t('Streak')}</div>
              <div className="num" style={{ fontSize: 'var(--text-xl)', fontWeight: 800 }}>{streak.current}w</div>
            </div>
          </div>

          {lifetime.workouts > 0 && (
            <div className="card card-pad stack-sm">
              <div className="row-between">
                <span style={{ fontWeight: 700 }}>{t('Lifetime Vault')}</span>
                <span className="subtle num">{lifetime.workouts} {t('workouts')} · {lifetime.sets} {t('sets')} · {Math.round(lifetime.hours * 10) / 10}h</span>
              </div>
              {likeness && <div className="subtle" style={{ color: 'var(--acc-ink)' }}>{fmtVol(totalVolLifetime, S.unit)} · {likeness}</div>}
            </div>
          )}

          <div className="card card-pad stack-sm">
            <div className="row-between">
              <h2 style={{ fontSize: 'var(--text-lg)', fontWeight: 700 }}>{t('Muscle map')}</h2>
              <div className="row" style={{ gap: 4 }}>
                {['volume', 'fatigue', 'strength'].map(m => (
                  <button
                    key={m}
                    type="button"
                    className={'pill-btn' + (mapMode === m ? ' active' : '')}
                    onClick={() => setMapMode(m)}
                  >
                    {t(m === 'volume' ? 'Volume' : m === 'fatigue' ? 'Fatigue' : 'Strength')}
                  </button>
                ))}
              </div>
            </div>
            <BodyMap
              body={S.body}
              levels={mapLevels}
              selectedMuscle={selectedMuscle}
              onSelectMuscle={slug => setSelectedMuscle(cur => (cur === slug ? null : slug))}
            />
            {selectedMuscle && (
              <div className="pill pill-acc" style={{ alignSelf: 'flex-start' }}>
                {t(MUSCLE_NAME[selectedMuscle] || selectedMuscle)} · {t('Level {0}/4', mapLevels[selectedMuscle] || 0)}
              </div>
            )}
          </div>

          <div className="card card-pad stack-sm">
            <div className="row-between">
              <div>
                <h2 style={{ fontSize: 'var(--text-lg)', fontWeight: 700 }}>{t('Est. 1RM Progression')}</h2>
                <div className="subtle">{pickedEx ? exerciseNameFor(pickedEx) : pickedExId} ({FORMULA_NAMES[formula] || formula})</div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => openSheet('ex-picker', { title: t('Track exercise'), onPick: ex => setPickedExId(ex.id) })}
              >
                <Icon name="swap" size={14} />
                {t('Change')}
              </button>
            </div>
            <SparkChart points={e1Pts} unit={S.unit} />
          </div>

          {standards.length > 0 && (
            <div className="card card-pad stack-sm">
              <h2 style={{ fontSize: 'var(--text-lg)', fontWeight: 700 }}>{t('Strength Standards')}</h2>
              <div className="row-wrap">
                {standards.slice(0, 6).map(lv => (
                  <div key={lv.lift} className="card-subtle card-pad" style={{ minWidth: 150, flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 'var(--text-sm)', textTransform: 'capitalize' }}>{lv.lift}</div>
                    <div className="pill pill-acc" style={{ marginTop: 4 }}>{t(LEVEL_NAME[lv.name] || lv.name)}</div>
                    <div className="subtle num" style={{ marginTop: 4 }}>{lv.ratio}× BW ({Math.round(lv.e1rm)} {S.unit})</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="card card-pad stack-sm">
            <div className="row-between">
              <h2 style={{ fontSize: 'var(--text-lg)', fontWeight: 700 }}>{t('Structural Balance')}</h2>
              <select
                className="select"
                style={{ width: 'auto', minHeight: 34 }}
                value={tplKey}
                onChange={e => update(s => { s.balanceTemplate = e.target.value })}
              >
                {TEMPLATE_LIST.map(tpl => <option key={tpl.id} value={tpl.id}>{tpl.label}</option>)}
              </select>
            </div>
            <div className="stack-sm">
              {balanceRows.map(row => {
                const roleDef = balanceTpl.roles.find(r => r.id === row.roleId)
                const toneClass = row.status === 'balanced' ? 'pill-ok' : row.status === 'borderline' || row.status === 'low' || row.status === 'high' ? 'pill-warn' : ''
                return (
                  <div key={row.roleId} className="row-between card-subtle" style={{ padding: '10px 12px' }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>{t(roleDef?.label || row.roleId)}</div>
                      <div className="subtle num">{t('Target: {0}%', row.targetPct)}</div>
                    </div>
                    <span className={`pill num ${toneClass}`}>
                      {row.actualPct != null ? `${Math.round(row.actualPct)}%` : (row.needsAnchor ? t('Anchor needed') : t('No data'))}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="card card-pad stack-sm">
            <div className="row-between">
              <div>
                <h2 style={{ fontSize: 'var(--text-lg)', fontWeight: 700 }}>{t('Body weight')}</h2>
                <div className="subtle num">
                  {bw?.w ? `${bw.w} ${S.unit}` : '—'}
                  {rate.enough ? ` · ${rate.perWeek > 0 ? '+' : ''}${Math.round(rate.perWeek * 100) / 100} ${S.unit}/wk` : ''}
                </div>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => openSheet('bw-log')}>+ {t('Log')}</button>
            </div>
            <SparkChart points={bwPts} unit={S.unit} color="var(--info)" />
          </div>

          {latestMeas && (
            <div className="card card-pad stack-sm">
              <div className="row-between">
                <h2 style={{ fontSize: 'var(--text-lg)', fontWeight: 700 }}>{t('Measurements')} ({latestMeas.d})</h2>
                <button type="button" className="btn btn-sm" onClick={() => openSheet('meas-log')}>+ {t('Log')}</button>
              </div>
              <div className="row-wrap">
                {MEASUREMENT_FIELDS.filter(f => latestMeas[f.key] != null).map(f => (
                  <span key={f.key} className="pill num">
                    {t(f.label)}: {toMeasurementDisplay(latestMeas[f.key], lenUnit, f)} {measurementUnit(lenUnit, f)}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="card card-pad stack-sm">
            <div className="row-between">
              <h2 style={{ fontSize: 'var(--text-lg)', fontWeight: 700 }}>{t('90-day consistency')}</h2>
              <span className="subtle num">{workouts.length} {t('total workouts')}</span>
            </div>
            <div className="heatmap-grid" role="img" aria-label={t('90-day workout heatmap')}>
              {heatmapDays.map(c => (
                <div
                  key={c.d}
                  className="heatmap-cell"
                  title={`${c.d}${c.val ? ' · ' + Math.round(c.val) : ''}`}
                  style={c.alpha > 0 ? { background: `color-mix(in srgb, var(--acc) ${Math.round(c.alpha * 100)}%, var(--surface-2))` } : undefined}
                />
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
