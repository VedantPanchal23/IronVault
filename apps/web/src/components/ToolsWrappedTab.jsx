import { useMemo, useState } from 'react'
import { EXIDX, fmtDur, fmtNum, fmtVol, formulaOf } from '@ironvault/core'
import { bmi, bmiBand, dots, ffmi, ipfGl, navyBodyFat, oneRmOf, percentTable, pace, rpeLoad, wilks } from '@ironvault/core/calculators.js'
import { yearStats, wrappedYears } from '@ironvault/core/wrapped.js'
import { lastBW } from '@ironvault/core/history.js'
import { exerciseNameFor, t } from '../lib/i18n.js'

export default function ToolsWrappedTab({ S }) {
  const unit = S.unit === 'lb' ? 'lb' : 'kg'
  const bwKg = useMemo(() => {
    const w = lastBW(S)?.w || 75
    return unit === 'lb' ? Math.round((w / 2.20462) * 10) / 10 : w
  }, [S, unit])

  const [weight, setWeight] = useState(100)
  const [reps, setReps] = useState(5)
  const [rpe, setRpe] = useState(8)
  const [total, setTotal] = useState(500)
  const [bodyKg, setBodyKg] = useState(bwKg)
  const [heightCm, setHeightCm] = useState(178)
  const [waistCm, setWaistCm] = useState(80)
  const [neckCm, setNeckCm] = useState(38)
  const [hipCm, setHipCm] = useState(95)
  const [distKm, setDistKm] = useState(5)
  const [timeMin, setTimeMin] = useState(25)

  const formula = formulaOf(S)
  const est1Rm = oneRmOf(Number(weight) || 0, Number(reps) || 1, formula) || 0
  const pctRows = percentTable(est1Rm, { formula }).slice(0, 7)
  const rpeSuggestion = rpeLoad(est1Rm, Number(reps) || 5, Number(rpe) || 8)
  const totalKg = unit === 'lb' ? Number(total) / 2.20462 : Number(total)
  const sex = S.sex === 'female' ? 'female' : 'male'
  const dotsVal = dots(totalKg, Number(bodyKg), sex)
  const wilksVal = wilks(totalKg, Number(bodyKg), sex)
  const ipfVal = ipfGl(totalKg, Number(bodyKg), sex)
  const bfPct = navyBodyFat({ sex, heightCm, neckCm, waistCm, hipCm })
  const bmiVal = bmi(Number(bodyKg), Number(heightCm))
  const ffmiRes = bfPct != null ? ffmi(Number(bodyKg), Number(heightCm), bfPct) : null
  const paceRes = pace(Number(distKm), (Number(timeMin) || 0) * 60)

  const years = wrappedYears(S)
  const [selYear, setSelYear] = useState(() => years[0] || new Date().getFullYear())
  const wrapped = useMemo(() => (years.includes(selYear) ? yearStats(S, selYear) : null), [S, selYear, years])

  return (
    <div className="stack">
      <div className="card card-pad stack-sm">
        <div className="row-between">
          <h3 style={{ fontSize: 'var(--text-base)', fontWeight: 700 }}>{t('1RM & % Load Table')}</h3>
          <span className="pill pill-acc num">{Math.round(est1Rm * 10) / 10} {unit}</span>
        </div>
        <div className="grid-3">
          <label className="field">
            <span className="field-label">{t('Weight')} ({unit})</span>
            <input type="number" className="input num" value={weight} onChange={e => setWeight(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">{t('Reps')}</span>
            <input type="number" min="1" max="30" className="input num" value={reps} onChange={e => setReps(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">{t('Target RPE')}</span>
            <input type="number" step="0.5" min="6" max="10" className="input num" value={rpe} onChange={e => setRpe(e.target.value)} />
          </label>
        </div>
        {rpeSuggestion && (
          <div className="subtle num">
            @{rpe} RPE ({rpeSuggestion.pct}% 1RM): <strong>{rpeSuggestion.w} {unit}</strong> × {reps}
          </div>
        )}
        <div className="row-wrap">
          {pctRows.map(r => (
            <span key={r.pct} className="pill num">{r.pct}%: {r.w} ({r.reps || '—'}r)</span>
          ))}
        </div>
      </div>

      <div className="card card-pad stack-sm">
        <h3 style={{ fontSize: 'var(--text-base)', fontWeight: 700 }}>{t('Powerlifting & Body Composition')}</h3>
        <div className="grid-2">
          <label className="field">
            <span className="field-label">{t('SBD Total')} ({unit})</span>
            <input type="number" className="input num" value={total} onChange={e => setTotal(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">{t('Body weight')} (kg)</span>
            <input type="number" step="0.5" className="input num" value={bodyKg} onChange={e => setBodyKg(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">{t('Height')} (cm)</span>
            <input type="number" className="input num" value={heightCm} onChange={e => setHeightCm(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">{t('Waist / Neck')} (cm)</span>
            <div className="row" style={{ gap: 6 }}>
              <input type="number" className="input num" value={waistCm} onChange={e => setWaistCm(e.target.value)} />
              <input type="number" className="input num" value={neckCm} onChange={e => setNeckCm(e.target.value)} />
            </div>
          </label>
        </div>
        {sex === 'female' && (
          <label className="field">
            <span className="field-label">{t('Hip')} (cm)</span>
            <input type="number" className="input num" value={hipCm} onChange={e => setHipCm(e.target.value)} />
          </label>
        )}
        <div className="row-wrap">
          {dotsVal && <span className="pill pill-acc num">DOTS: {dotsVal}</span>}
          {wilksVal && <span className="pill num">Wilks: {wilksVal}</span>}
          {ipfVal && <span className="pill num">IPF GL: {ipfVal}</span>}
          {bmiVal && <span className="pill num">BMI: {bmiVal} ({bmiBand(bmiVal)})</span>}
          {bfPct != null && <span className="pill num">Navy BF: {bfPct}%</span>}
          {ffmiRes && <span className="pill num">FFMI: {ffmiRes.normalized}</span>}
        </div>
      </div>

      <div className="card card-pad stack-sm">
        <h3 style={{ fontSize: 'var(--text-base)', fontWeight: 700 }}>{t('Pace Estimator')}</h3>
        <div className="grid-2">
          <label className="field">
            <span className="field-label">{t('Distance')} (km)</span>
            <input type="number" step="0.5" className="input num" value={distKm} onChange={e => setDistKm(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">{t('Time')} (min)</span>
            <input type="number" className="input num" value={timeMin} onChange={e => setTimeMin(e.target.value)} />
          </label>
        </div>
        {paceRes && (
          <div className="subtle num">
            {t('Speed')}: <strong>{paceRes.speed} km/h</strong> · {(paceRes.secPer / 60).toFixed(2)} min/km
          </div>
        )}
      </div>

      {years.length > 0 && wrapped && (
        <div className="card card-pad stack-sm" style={{ borderColor: 'var(--acc-line)' }}>
          <div className="row-between">
            <h3 style={{ fontSize: 'var(--text-lg)', fontWeight: 800 }}>{t('Year in Review')}</h3>
            <select className="select" style={{ width: 'auto', minHeight: 34 }} value={selYear} onChange={e => setSelYear(Number(e.target.value))}>
              {years.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
          <div className="grid-3">
            <div className="card-subtle card-pad">
              <div className="subtle">{t('Workouts')}</div>
              <div className="num" style={{ fontWeight: 800, fontSize: 'var(--text-lg)' }}>{fmtNum(wrapped.workouts)}</div>
            </div>
            <div className="card-subtle card-pad">
              <div className="subtle">{t('Total volume')}</div>
              <div className="num" style={{ fontWeight: 800, fontSize: 'var(--text-lg)' }}>{fmtVol(wrapped.volume, unit)}</div>
            </div>
            <div className="card-subtle card-pad">
              <div className="subtle">{t('PRs')}</div>
              <div className="num" style={{ fontWeight: 800, fontSize: 'var(--text-lg)' }}>{fmtNum(wrapped.prs)}</div>
            </div>
          </div>
          <div className="subtle num">
            {wrapped.topExercise ? `${t('Top lift')}: ${EXIDX[wrapped.topExercise.id] ? exerciseNameFor(EXIDX[wrapped.topExercise.id]) : wrapped.topExercise.name}` : ''}
            {wrapped.ms > 0 ? ` · ${fmtDur(wrapped.ms)}` : ''}
            {wrapped.streak?.weeks > 0 ? ` · ${t('Longest streak')}: ${wrapped.streak.weeks}w` : ''}
          </div>
        </div>
      )}
    </div>
  )
}
