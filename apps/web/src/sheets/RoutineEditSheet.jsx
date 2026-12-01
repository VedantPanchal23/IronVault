import { useState } from 'react'
import {
  EXIDX,
  GLYPH_GROUPS,
  POLICIES,
  POLICY_NAME,
  ROUTINE_COLORS,
  uid,
} from '@ironvault/core'
import { normalizeTempo } from '@ironvault/core/tempo.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { exerciseNameFor, t } from '../lib/i18n.js'
import Icon from '../components/Icon.jsx'

export default function RoutineEditSheet({ routineId = null, close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const openSheet = useUI(s => s.openSheet)
  const showToast = useUI(s => s.showToast)

  const existing = routineId ? (S.routines || []).find(r => r.id === routineId) : null

  const [name, setName] = useState(existing?.name || '')
  const [glyph, setGlyph] = useState(existing?.glyph || 'figureStrength')
  const [color, setColor] = useState(existing?.color || 'lime')
  const [folder, setFolder] = useState(existing?.folder || '')
  const [archived, setArchived] = useState(!!existing?.archived)
  const [items, setItems] = useState(() => (existing?.ex || []).map(e => ({ ...e })))

  const allKnownEx = id => EXIDX[id] || (S.customEx || []).find(c => c.id === id)

  const addPickedExercise = ex => {
    const mode = ex.bp === 'cardio' ? 'cardio' : 'reps'
    setItems(prev => [...prev, {
      id: ex.id,
      sets: mode === 'cardio' ? 1 : 3,
      ...(mode === 'cardio' ? { mode: 'cardio', min: 20 } : { reps: 10, weight: 0 }),
      prog: mode === 'cardio' ? 'off' : (S.progDefault || 'linear'),
      warmupSets: 0,
    }])
  }

  const updateItem = (idx, patch) => {
    setItems(prev => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)))
  }

  const moveItem = (idx, dir) => {
    setItems(prev => {
      const next = prev.slice()
      const to = idx + dir
      if (to < 0 || to >= next.length) return prev
      const [item] = next.splice(idx, 1)
      next.splice(to, 0, item)
      return next
    })
  }

  const toggleSuperset = idx => {
    if (idx >= items.length - 1) return
    setItems(prev => {
      const next = prev.slice()
      const cur = next[idx]
      const nxt = next[idx + 1]
      if (cur.sg && cur.sg === nxt.sg) {
        next[idx] = { ...cur, sg: undefined }
        next[idx + 1] = { ...nxt, sg: undefined }
      } else {
        const sg = cur.sg || nxt.sg || uid().slice(0, 6)
        next[idx] = { ...cur, sg }
        next[idx + 1] = { ...nxt, sg }
      }
      return next
    })
  }

  const handleSave = e => {
    e.preventDefault()
    const cleanName = name.trim() || t('Untitled routine')
    update(s => {
      const list = (s.routines || []).slice()
      const payload = {
        ...(existing || { id: uid() }),
        name: cleanName,
        glyph,
        color,
        folder: folder.trim() || undefined,
        archived: archived || undefined,
        ex: items,
        _ts: Date.now(),
      }
      if (existing) {
        const idx = list.findIndex(r => r.id === existing.id)
        if (idx >= 0) list[idx] = payload
        else list.push(payload)
      } else {
        list.push(payload)
      }
      s.routines = list
    })
    showToast(existing ? t('Routine updated') : t('Routine created'))
    close()
  }

  return (
    <form onSubmit={handleSave} className="stack">
      <div className="field">
        <label className="field-label">{t('Routine name')}</label>
        <input
          type="text"
          className="input"
          placeholder={t('Upper Push A')}
          value={name}
          onChange={e => setName(e.target.value)}
          required
        />
      </div>

      <div className="grid-2">
        <div className="field">
          <label className="field-label">{t('Color tag')}</label>
          <div className="row-wrap">
            {ROUTINE_COLORS.map(c => (
              <button
                key={c.id}
                type="button"
                className={'swatch' + (color === c.id ? ' active' : '')}
                style={{ background: c.hex }}
                aria-label={c.label}
                aria-pressed={color === c.id}
                onClick={() => setColor(c.id)}
              />
            ))}
          </div>
        </div>
        <div className="field">
          <label className="field-label">{t('Folder (optional)')}</label>
          <input
            type="text"
            className="input"
            placeholder={t('Hypertrophy Block')}
            value={folder}
            onChange={e => setFolder(e.target.value)}
          />
        </div>
      </div>

      <div className="field">
        <label className="field-label">{t('Icon')}</label>
        <div className="row-wrap">
          {GLYPH_GROUPS.flatMap(g => g.items).slice(0, 12).map(g => (
            <button
              key={g}
              type="button"
              className={'icon-btn' + (glyph === g ? ' pill-acc' : '')}
              style={{ border: glyph === g ? '1px solid var(--acc-line)' : '1px solid var(--line)' }}
              aria-label={g}
              onClick={() => setGlyph(g)}
            >
              <Icon name={g} size={18} />
            </button>
          ))}
        </div>
      </div>

      <div className="section-hd" style={{ marginTop: 4 }}>
        <h4 style={{ fontSize: 'var(--text-base)', fontWeight: 700 }}>{t('Exercises')} ({items.length})</h4>
        <button
          type="button"
          className="btn btn-sm btn-primary"
          onClick={() => openSheet('ex-picker', { title: t('Add exercise'), onPick: addPickedExercise })}
        >
          <Icon name="plus" size={14} />
          {t('Add exercise')}
        </button>
      </div>

      {items.length === 0 ? (
        <p className="subtle" style={{ textAlign: 'center', padding: '16px 0' }}>
          {t('Add exercises to build this routine.')}
        </p>
      ) : (
        <div className="stack-sm">
          {items.map((it, idx) => {
            const ex = allKnownEx(it.id)
            const title = ex ? exerciseNameFor(ex) : it.id
            const pairedNext = idx < items.length - 1 && it.sg && items[idx + 1].sg === it.sg
            return (
              <div key={`${it.id}-${idx}`} className="card-subtle card-pad stack-sm" style={it.sg ? { borderInlineStart: '3px solid var(--info)' } : undefined}>
                <div className="row-between">
                  <strong style={{ fontSize: 'var(--text-sm)' }}>{idx + 1}. {title}</strong>
                  <div className="row" style={{ gap: 2 }}>
                    <button type="button" className="icon-btn" aria-label={t('Move up')} onClick={() => moveItem(idx, -1)} disabled={idx === 0}>
                      <Icon name="chevronUp" size={15} />
                    </button>
                    <button type="button" className="icon-btn" aria-label={t('Move down')} onClick={() => moveItem(idx, 1)} disabled={idx === items.length - 1}>
                      <Icon name="chevronDown" size={15} />
                    </button>
                    {idx < items.length - 1 && (
                      <button
                        type="button"
                        className={'btn btn-sm' + (pairedNext ? ' btn-primary' : '')}
                        onClick={() => toggleSuperset(idx)}
                      >
                        {pairedNext ? t('Unlink SS') : t('Superset')}
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={t('Remove')}
                      onClick={() => setItems(prev => prev.filter((_, i) => i !== idx))}
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                </div>

                <div className="grid-3">
                  <div className="field">
                    <label className="field-label">{t('Sets')}</label>
                    <input
                      type="number"
                      min="1"
                      max="20"
                      className="input"
                      value={it.sets ?? 3}
                      onChange={e => updateItem(idx, { sets: Math.max(1, Number(e.target.value) || 1) })}
                    />
                  </div>
                  <div className="field">
                    <label className="field-label">{it.mode === 'time' ? t('Seconds') : it.mode === 'cardio' ? t('Minutes') : t('Reps')}</label>
                    <input
                      type="number"
                      min="1"
                      className="input"
                      value={it.mode === 'time' ? (it.sec ?? 45) : it.mode === 'cardio' ? (it.min ?? 20) : (it.reps ?? 10)}
                      onChange={e => {
                        const v = Math.max(1, Number(e.target.value) || 1)
                        updateItem(idx, it.mode === 'time' ? { sec: v } : it.mode === 'cardio' ? { min: v } : { reps: v })
                      }}
                    />
                  </div>
                  <div className="field">
                    <label className="field-label">{t('Progression')}</label>
                    <select
                      className="select"
                      value={it.prog || 'linear'}
                      onChange={e => updateItem(idx, { prog: e.target.value })}
                    >
                      {POLICIES.map(p => (
                        <option key={p} value={p}>{POLICY_NAME[p] || p}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid-3">
                  <div className="field">
                    <label className="field-label">{t('Mode')}</label>
                    <select
                      className="select"
                      value={it.mode || 'reps'}
                      onChange={e => updateItem(idx, e.target.value === 'time' ? { mode: 'time', sec: it.sec ?? 45 } : e.target.value === 'cardio' ? { mode: 'cardio', min: it.min ?? 20 } : { mode: 'reps', reps: it.reps ?? 10 })}
                    >
                      <option value="reps">{t('Reps')}</option>
                      <option value="time">{t('Timed (s)')}</option>
                      <option value="cardio">{t('Cardio (min)')}</option>
                    </select>
                  </div>
                  <div className="field">
                    <label className="field-label">{t('Rest (sec)')}</label>
                    <input
                      type="number"
                      min="0"
                      max="600"
                      step="15"
                      className="input"
                      placeholder={String(S.restSec ?? 90)}
                      value={it.restOff ? 0 : (it.restSec ?? '')}
                      onChange={e => {
                        const v = e.target.value
                        if (v === '') updateItem(idx, { restSec: undefined, restOff: undefined })
                        else if (Number(v) <= 0) updateItem(idx, { restSec: undefined, restOff: true })
                        else updateItem(idx, { restSec: Number(v), restOff: undefined })
                      }}
                    />
                  </div>
                  <div className="field">
                    <label className="field-label">{t('Tempo')}</label>
                    <input
                      type="text"
                      className="input"
                      placeholder="3-1-X-0"
                      value={it.tempo || ''}
                      onChange={e => updateItem(idx, { tempo: e.target.value })}
                      onBlur={e => {
                        const norm = normalizeTempo(e.target.value)
                        updateItem(idx, { tempo: norm || undefined })
                      }}
                    />
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {existing && (
        <label className="row-between card-subtle card-pad" style={{ cursor: 'pointer' }}>
          <span style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>{t('Archive routine (hide from active list)')}</span>
          <input type="checkbox" checked={archived} onChange={e => setArchived(e.target.checked)} />
        </label>
      )}

      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
        <button type="button" className="btn btn-ghost" onClick={close}>{t('Cancel')}</button>
        <button type="submit" className="btn btn-primary">{t('Save routine')}</button>
      </div>
    </form>
  )
}
