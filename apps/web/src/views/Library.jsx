import { useMemo, useState } from 'react'
import { BODYPARTS, EXDB, searchExercises } from '@ironvault/core'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { exerciseNameFor, t } from '../lib/i18n.js'
import Icon from '../components/Icon.jsx'

export default function Library() {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const setInspector = useStore(s => s.setInspector)
  const openSheet = useUI(s => s.openSheet)

  const [query, setQuery] = useState('')
  const [bp, setBp] = useState('all')
  const [favOnly, setFavOnly] = useState(false)

  const allExercises = useMemo(() => [...(S.customEx || []), ...EXDB], [S.customEx])
  const favSet = useMemo(() => new Set(S.favEx || []), [S.favEx])

  const filtered = useMemo(() => {
    let list = allExercises
    if (favOnly) list = list.filter(e => favSet.has(e.id))
    if (bp !== 'all') list = list.filter(e => e.bp === bp)
    if (query.trim()) list = searchExercises(list, query.trim())
    return list.slice(0, 100)
  }, [allExercises, favOnly, favSet, bp, query])

  const inspectEx = ex => {
    if (typeof window !== 'undefined' && window.innerWidth >= 1280) {
      setInspector({ kind: 'exercise', id: ex.id, title: exerciseNameFor(ex) })
    } else {
      openSheet('ex-info', { exId: ex.id })
    }
  }

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Exercises')}</h1>
          <div className="subtle num">{t('{0} movements in catalogue', allExercises.length)}</div>
        </div>
        <button type="button" className="btn btn-sm btn-primary" onClick={() => openSheet('ex-picker', { title: t('Create custom exercise'), initialCreating: true, onPick: inspectEx })}>
          <Icon name="plus" size={15} />
          {t('Custom')}
        </button>
      </div>

      <div className="row">
        <input
          type="search"
          className="input"
          placeholder={t('Search bench press, squats, cable…')}
          value={query}
          onChange={e => setQuery(e.target.value)}
          aria-label={t('Search exercise library')}
        />
        <button
          type="button"
          className={'pill-btn' + (favOnly ? ' active' : '')}
          onClick={() => setFavOnly(v => !v)}
        >
          <Icon name="star" size={14} />
          {t('Favorites')}
        </button>
      </div>

      <div className="row-wrap">
        <button type="button" className={'pill-btn' + (bp === 'all' ? ' active' : '')} onClick={() => setBp('all')}>
          {t('All')}
        </button>
        {BODYPARTS.map(part => (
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

      <div className="catalogue-box">
        <div className="catalogue-grid">
          {filtered.map(ex => {
            const isFav = favSet.has(ex.id)
            return (
              <div key={ex.id} className="card card-interactive" style={{ display: 'flex', alignItems: 'center', padding: '12px 14px', gap: 10 }}>
                <button
                  type="button"
                  style={{ flex: 1, minWidth: 0, textAlign: 'start' }}
                  onClick={() => inspectEx(ex)}
                >
                  <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {exerciseNameFor(ex)}
                  </div>
                  <div className="subtle">{ex.eq || t('body weight')} · {ex.bp}</div>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={isFav ? t('Remove favorite') : t('Favorite')}
                  style={{ color: isFav ? 'var(--acc-ink)' : 'var(--ink-3)' }}
                  onClick={() => update(s => {
                    const next = new Set(s.favEx || [])
                    if (next.has(ex.id)) next.delete(ex.id)
                    else next.add(ex.id)
                    s.favEx = [...next]
                  })}
                >
                  <Icon name="star" size={16} />
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
