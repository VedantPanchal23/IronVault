import { useMemo, useState } from 'react'
import { BODYPARTS, EXDB, EXIDX, MUSCLE_NAME, exAvailable, searchExercises, uid } from '@ironvault/core'
import { relatedSubstitutes, suggestedSubstitutes } from '@ironvault/core/exercise-substitutes.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { exerciseNameFor, t } from '../lib/i18n.js'
import Icon from '../components/Icon.jsx'

export default function ExercisePickerSheet({ onPick, title, initialCreating = false, substituteFor = null, close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const showToast = useUI(s => s.showToast)
  const openSheet = useUI(s => s.openSheet)

  const [query, setQuery] = useState('')
  const [bp, setBp] = useState('all')
  const [favOnly, setFavOnly] = useState(false)
  const [creating, setCreating] = useState(Boolean(initialCreating))
  const [customName, setCustomName] = useState('')
  const [customBp, setCustomBp] = useState('chest')
  const [customEq, setCustomEq] = useState('barbell')
  const [customMuscle, setCustomMuscle] = useState('chest')

  const allExercises = useMemo(() => {
    const base = [...(S.customEx || []), ...EXDB]
    return S.equipFilterOn ? base.filter(e => exAvailable(S, e)) : base
  }, [S])
  const favSet = useMemo(() => new Set(S.favEx || []), [S.favEx])
  const substitutes = useMemo(() => {
    if (!substituteFor || query.trim()) return []
    const src = EXIDX[substituteFor] || (S.customEx || []).find(c => c.id === substituteFor)
    if (!src) return []
    const direct = suggestedSubstitutes(allExercises, src)
    return direct.length ? direct : relatedSubstitutes(allExercises, src)
  }, [substituteFor, allExercises, query, S.customEx])

  const filtered = useMemo(() => {
    let base = allExercises
    if (favOnly) base = base.filter(e => favSet.has(e.id))
    if (bp !== 'all') base = base.filter(e => e.bp === bp)
    if (query.trim()) base = searchExercises(base, query.trim())
    return base.slice(0, 80)
  }, [allExercises, favOnly, favSet, bp, query])

  const toggleFav = (e, id) => {
    e.stopPropagation()
    update(s => {
      const list = new Set(s.favEx || [])
      if (list.has(id)) list.delete(id)
      else list.add(id)
      s.favEx = [...list]
    })
  }

  const createCustom = e => {
    e.preventDefault()
    const name = customName.trim()
    if (!name) return
    const item = {
      id: 'c-' + uid(),
      n: name,
      bp: customBp,
      eq: customEq,
      tg: customMuscle,
      custom: true,
      mv: 2,
    }
    update(s => {
      s.customEx = [item, ...(s.customEx || [])]
    })
    showToast(t('Custom exercise created'))
    setCreating(false)
    setCustomName('')
    if (onPick) {
      onPick(item)
      close()
    }
  }

  return (
    <div className="stack">
      <div className="row">
        <div style={{ position: 'relative', flex: 1 }}>
          <input
            type="search"
            className="input"
            placeholder={t('Search {0} exercises…', allExercises.length)}
            value={query}
            onChange={e => setQuery(e.target.value)}
            autoFocus
            aria-label={title || t('Search exercises')}
          />
        </div>
        <button
          type="button"
          className={'pill-btn' + (favOnly ? ' active' : '')}
          onClick={() => setFavOnly(v => !v)}
          aria-pressed={favOnly}
        >
          <Icon name="star" size={14} />
          {t('Favorites')}
        </button>
      </div>

      <div className="row-wrap" role="group" aria-label={t('Filter by body part')}>
        <button type="button" className={'pill-btn' + (bp === 'all' ? ' active' : '')} onClick={() => setBp('all')}>
          {t('All')}
        </button>
        {BODYPARTS.slice(0, 10).map(part => (
          <button
            key={part}
            type="button"
            className={'pill-btn' + (bp === part ? ' active' : '')}
            onClick={() => setBp(bp === part ? 'all' : part)}
          >
            {t(part)}
          </button>
        ))}
      </div>

      {!creating ? (
        <button type="button" className="btn btn-sm" onClick={() => setCreating(true)}>
          <Icon name="plus" size={15} />
          {t('Create custom exercise')}
        </button>
      ) : (
        <form onSubmit={createCustom} className="card-subtle card-pad stack-sm">
          <div className="field">
            <label className="field-label">{t('Exercise name')}</label>
            <input
              type="text"
              className="input"
              value={customName}
              onChange={e => setCustomName(e.target.value)}
              placeholder={t('e.g. Viking Press')}
              required
            />
          </div>
          <div className="grid-3">
            <div className="field">
              <label className="field-label">{t('Body part')}</label>
              <select className="select" value={customBp} onChange={e => setCustomBp(e.target.value)}>
                {BODYPARTS.map(part => <option key={part} value={part}>{part}</option>)}
              </select>
            </div>
            <div className="field">
              <label className="field-label">{t('Equipment')}</label>
              <select className="select" value={customEq} onChange={e => setCustomEq(e.target.value)}>
                {['barbell', 'dumbbell', 'cable', 'leverage machine', 'kettlebell', 'body weight', 'band', 'smith machine'].map(eq => (
                  <option key={eq} value={eq}>{eq}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label className="field-label">{t('Primary muscle')}</label>
              <select className="select" value={customMuscle} onChange={e => setCustomMuscle(e.target.value)}>
                {Object.entries(MUSCLE_NAME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setCreating(false)}>{t('Cancel')}</button>
            <button type="submit" className="btn btn-sm btn-primary">{t('Save & Pick')}</button>
          </div>
        </form>
      )}

      <div className="stack-sm">
        {substitutes.length > 0 && (
          <div className="stack-sm" style={{ marginBottom: 6 }}>
            <div className="subtle" style={{ fontWeight: 700, color: 'var(--acc-ink)' }}>{t('Suggested substitutes')}</div>
            {substitutes.map(ex => (
              <button
                key={'sub-' + ex.id}
                type="button"
                className="card-subtle row-between"
                style={{ padding: '10px 12px', borderColor: 'var(--acc-line)', textAlign: 'start' }}
                onClick={() => { if (onPick) onPick(ex); close() }}
              >
                <div>
                  <div style={{ fontWeight: 700 }}>{exerciseNameFor(ex)}</div>
                  <div className="subtle">{ex.eq || t('body weight')} · {ex.bp || ''}</div>
                </div>
                <span className="pill pill-acc">{t('Swap')}</span>
              </button>
            ))}
          </div>
        )}
        {filtered.length === 0 ? (
          <p className="muted" style={{ padding: '24px 0', textAlign: 'center' }}>{t('No exercises match this filter.')}</p>
        ) : (
          filtered.map(ex => {
            const name = exerciseNameFor(ex)
            const isFav = favSet.has(ex.id)
            return (
              <div key={ex.id} className="card-subtle" style={{ display: 'flex', alignItems: 'center', padding: '10px 12px', gap: 10 }}>
                <button
                  type="button"
                  style={{ flex: 1, minWidth: 0, textAlign: 'start' }}
                  onClick={() => {
                    if (onPick) onPick(ex)
                    close()
                  }}
                >
                  <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</div>
                  <div className="subtle">{ex.eq || t('body weight')} · {ex.bp || ''}</div>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t('Inspect exercise')}
                  onClick={() => openSheet('ex-info', { exId: ex.id })}
                >
                  <Icon name="info" size={17} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={isFav ? t('Unfavorite') : t('Favorite')}
                  style={{ color: isFav ? 'var(--acc-ink)' : 'var(--ink-3)' }}
                  onClick={e => toggleFav(e, ex.id)}
                >
                  <Icon name="star" size={17} />
                </button>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
