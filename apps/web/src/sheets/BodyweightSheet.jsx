import { useState } from 'react'
import { todayISO } from '@ironvault/core'
import { addWeighIn } from '@ironvault/core/weigh-ins.js'
import { MEASUREMENT_FIELDS, enabledMeasurementFields, normalizeMeasurementEntry } from '@ironvault/core/measurements.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'

export default function BodyweightSheet({ mode = 'bw', close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const showToast = useUI(s => s.showToast)

  const latestBw = (S.bodyweight || []).slice().sort((a, b) => String(a.d).localeCompare(String(b.d))).at(-1)?.w || ''
  const [day, setDay] = useState(todayISO())
  const [weight, setWeight] = useState(latestBw ? String(latestBw) : '')
  const [targetW, setTargetW] = useState(S.targetW ? String(S.targetW) : '')
  const [measVals, setMeasVals] = useState({})

  const saveBw = e => {
    e.preventDefault()
    const w = Number(weight)
    if (!(w > 0)) return
    update(s => {
      addWeighIn(s, { d: day, w: Math.round(w * 10) / 10, t: Date.now() })
      const tw = Number(targetW)
      s.targetW = tw > 0 ? Math.round(tw * 10) / 10 : null
    })
    showToast(t('Weight logged'))
    close()
  }

  const saveMeas = e => {
    e.preventDefault()
    const clean = {}
    for (const [k, v] of Object.entries(measVals)) {
      const n = Number(v)
      if (n > 0) clean[k] = n
    }
    if (!Object.keys(clean).length) return
    const entry = normalizeMeasurementEntry({ d: day, ...clean, t: Date.now() })
    update(s => {
      const rest = (s.measurements || []).filter(m => m.d !== day)
      s.measurements = [...rest, entry].sort((a, b) => String(a.d).localeCompare(String(b.d)))
    })
    showToast(t('Measurements saved'))
    close()
  }

  if (mode === 'meas') {
    const fields = enabledMeasurementFields(S).slice(0, 10)
    return (
      <form onSubmit={saveMeas} className="stack">
        <div className="field">
          <label className="field-label">{t('Date')}</label>
          <input type="date" className="input" value={day} onChange={e => setDay(e.target.value)} />
        </div>
        <div className="grid-2">
          {fields.map(f => (
            <div key={f.key} className="field">
              <label className="field-label">{t(f.label)} ({S.measureUnit || (S.unit === 'lb' ? 'in' : 'cm')})</label>
              <input
                type="number"
                step="0.1"
                min="0"
                className="input"
                placeholder="—"
                value={measVals[f.key] || ''}
                onChange={e => setMeasVals(v => ({ ...v, [f.key]: e.target.value }))}
              />
            </div>
          ))}
        </div>
        <button type="submit" className="btn btn-primary btn-block">{t('Save measurements')}</button>
      </form>
    )
  }

  return (
    <form onSubmit={saveBw} className="stack">
      <div className="field">
        <label className="field-label">{t('Date')}</label>
        <input type="date" className="input" value={day} onChange={e => setDay(e.target.value)} />
      </div>
      <div className="grid-2">
        <div className="field">
          <label className="field-label">{t('Body weight')} ({S.unit})</label>
          <input
            type="number"
            step="0.1"
            min="20"
            className="input"
            value={weight}
            onChange={e => setWeight(e.target.value)}
            autoFocus
            required
          />
        </div>
        <div className="field">
          <label className="field-label">{t('Goal weight (optional)')} ({S.unit})</label>
          <input
            type="number"
            step="0.1"
            min="20"
            className="input"
            placeholder="—"
            value={targetW}
            onChange={e => setTargetW(e.target.value)}
          />
        </div>
      </div>
      <button type="submit" className="btn btn-primary btn-block">{t('Save weigh-in')}</button>
    </form>
  )
}
