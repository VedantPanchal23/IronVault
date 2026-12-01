import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { uid } from '@ironvault/core'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { api } from '../lib/api.js'
import { t } from '../lib/i18n.js'
import Icon from '../components/Icon.jsx'

export default function Friends() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const user = useStore(s => s.user)
  const update = useStore(s => s.update)
  const showToast = useUI(s => s.showToast)

  const [tab, setTab] = useState('pulse')
  const [pulse, setPulse] = useState([])
  const [shared, setShared] = useState([])
  const [busy, setBusy] = useState(false)
  const [publishId, setPublishId] = useState('')

  const loadData = useCallback(async () => {
    setBusy(true)
    try {
      const [pRes, sRes] = await Promise.all([
        user ? api('/api/friends/pulse').catch(() => ({ friends: [] })) : Promise.resolve({ friends: [] }),
        api('/api/shared').catch(() => ({ items: [] })),
      ])
      setPulse(pRes.friends || [])
      setShared(sRes.items || [])
    } finally {
      setBusy(false)
    }
  }, [user])

  useEffect(() => { loadData() }, [loadData])

  const importShared = item => {
    const r = item.routine || item
    update(s => {
      s.routines = [...(s.routines || []), { ...r, id: uid(), name: item.title || r.name, _ts: Date.now() }]
    })
    showToast(t('Added to your routines'))
  }

  const toggleLike = async id => {
    try {
      const res = await api(`/api/shared/${id}/like`, { method: 'POST' })
      setShared(prev => prev.map(x => (x.id === id ? { ...x, likesCount: res.likesCount, liked: res.liked } : x)))
    } catch (err) {
      showToast(err.message || t('Action failed'))
    }
  }

  const handlePublish = async e => {
    e.preventDefault()
    const r = (S.routines || []).find(x => x.id === publishId)
    if (!r) return
    try {
      await api('/api/shared', {
        method: 'POST',
        body: JSON.stringify({ title: r.name, summary: `${(r.ex || []).length} exercises`, routine: r }),
      })
      showToast(t('Published routine'))
      setPublishId('')
      loadData()
    } catch (err) {
      showToast(err.message || t('Publish failed'))
    }
  }

  return (
    <div className="stack">
      <div className="page-header">
        <h1 className="page-title">{t('Friends')}</h1>
        <button type="button" className="btn btn-sm" onClick={loadData} disabled={busy}>
          {busy ? t('Refreshing…') : t('Refresh')}
        </button>
      </div>

      {!user && (
        <div className="card card-pad row-between">
          <div>
            <strong>{t('Sign in to sync with friends')}</strong>
            <div className="subtle">{t('Share routines and view weekly training volume together.')}</div>
          </div>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => nav('/login')}>{t('Sign in')}</button>
        </div>
      )}

      <div className="row" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'pulse'} className={'pill-btn' + (tab === 'pulse' ? ' active' : '')} onClick={() => setTab('pulse')}>
          {t('Weekly Pulse')}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'library'} className={'pill-btn' + (tab === 'library' ? ' active' : '')} onClick={() => setTab('library')}>
          {t('Shared Routines')} ({shared.length})
        </button>
      </div>

      {tab === 'pulse' ? (
        <div className="stack-sm">
          {pulse.length === 0 ? (
            <div className="card card-pad" style={{ textAlign: 'center', padding: '26px 16px' }}>
              <p className="muted">{t('No recent activity from friends on this server yet.')}</p>
            </div>
          ) : (
            pulse.map((f, idx) => (
              <div key={f.id || f.name} className="card card-pad row-between">
                <div className="row" style={{ gap: 12 }}>
                  <span className="pill num">#{idx + 1}</span>
                  <div>
                    <strong style={{ fontSize: 'var(--text-base)' }}>{f.name}{f.me ? ` (${t('You')})` : ''}</strong>
                    <div className="subtle num">
                      {f.private ? t('Private profile') : t('{0} total workouts · {1} wk streak', f.totalWorkouts || 0, f.streakWeeks || 0)}
                    </div>
                  </div>
                </div>
                <div style={{ textAlign: 'end' }}>
                  <span className={'pill ' + (f.thisWeekDone ? 'pill-acc' : '')}>
                    {f.thisWeekDone ? t('Trained this week') : (f.lastWorkoutDate || '—')}
                  </span>
                  {f.lastWorkoutName && (
                    <div className="subtle" style={{ marginTop: 4 }}>{f.lastWorkoutName}</div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="stack">
          {user && (S.routines || []).length > 0 && (
            <form onSubmit={handlePublish} className="card card-pad row" style={{ gap: 8 }}>
              <select className="select" value={publishId} onChange={e => setPublishId(e.target.value)} style={{ flex: 1 }}>
                <option value="">{t('Publish one of your routines…')}</option>
                {(S.routines || []).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
              <button type="submit" className="btn btn-primary" disabled={!publishId}>{t('Publish')}</button>
            </form>
          )}

          {shared.length === 0 ? (
            <div className="card card-pad" style={{ textAlign: 'center', padding: '26px 16px' }}>
              <p className="muted">{t('No shared routines published on this server yet.')}</p>
            </div>
          ) : (
            shared.map(item => (
              <div key={item.id} className="card card-pad stack-sm">
                <div className="row-between">
                  <div>
                    <strong style={{ fontSize: 'var(--text-base)' }}>{item.title}</strong>
                    <div className="subtle">{item.authorName || 'Member'} · {item.summary || ''}</div>
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className={'pill-btn' + (item.liked ? ' active' : '')}
                      onClick={() => toggleLike(item.id)}
                    >
                      <Icon name="heart" size={14} />
                      <span className="num">{item.likesCount || 0}</span>
                    </button>
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => importShared(item)}>
                      <Icon name="download" size={14} />
                      {t('Import')}
                    </button>
                    {(item.mine || user?.admin) && (
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={t('Delete shared routine')}
                        onClick={async () => {
                          try {
                            await api(`/api/shared/${item.id}`, { method: 'DELETE' })
                            setShared(list => list.filter(x => x.id !== item.id))
                            showToast(t('Shared routine removed'))
                          } catch (ex) {
                            showToast(ex.message || t('Delete failed'))
                          }
                        }}
                      >
                        <Icon name="trash" size={15} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}
