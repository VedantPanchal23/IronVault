import { useMemo, useState } from 'react'
import { todayISO } from '@ironvault/core'
import { dayPhotosOf, fileProgressPhoto, serverTakesDayPhotos } from '@ironvault/core/day-photos.js'
import { workoutMediaOf } from '@ironvault/core/media-refs.js'
import { workoutDay } from '@ironvault/core/history.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { apiUploadMedia, mediaUrl } from '../lib/api.js'
import { t } from '../lib/i18n.js'
import Icon from './Icon.jsx'

export default function PhotosTab({ S, user, config, update }) {
  const showToast = useUI(s => s.showToast)
  const [photoDate, setPhotoDate] = useState(todayISO())
  const [uploading, setUploading] = useState(false)
  const [leftHash, setLeftHash] = useState('')
  const [rightHash, setRightHash] = useState('')
  const [splitPct, setSplitPct] = useState(50)

  const photos = useMemo(() => {
    const out = []
    for (const dp of dayPhotosOf(S)) out.push({ d: dp.d, m: dp.m })
    for (const w of S.workouts || []) {
      const d = workoutDay(w)
      if (!d) continue
      for (const m of workoutMediaOf(w)) out.push({ d, m })
    }
    return out.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : (b.m.at || 0) - (a.m.at || 0)))
  }, [S])

  const measureImage = file => new Promise(resolve => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => { URL.revokeObjectURL(url); resolve({ w: img.naturalWidth || 1080, h: img.naturalHeight || 1080 }) }
    img.onerror = () => { URL.revokeObjectURL(url); resolve({ w: 1080, h: 1080 }) }
    img.src = url
  })

  const handleUpload = async ev => {
    const file = ev.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const [res, dims] = await Promise.all([apiUploadMedia(file), measureImage(file)])
      const ref = { kind: 'image', hash: res.hash, mime: file.type || 'image/jpeg', size: file.size || 1024, width: dims.w, height: dims.h, at: Date.now() }
      let status
      update(s => { status = fileProgressPhoto(s, photoDate, ref, { canDay: serverTakesDayPhotos(user, config) }) })
      showToast(status === 'dup' ? t('Photo already saved') : t('Progress photo uploaded'))
    } catch (err) {
      showToast(err.message || t('Photo upload failed'))
    } finally {
      setUploading(false)
      ev.target.value = ''
    }
  }

  const left = photos.find(p => p.m.hash === leftHash) || photos.at(-1)
  const right = photos.find(p => p.m.hash === rightHash) || photos[0]

  return (
    <div className="stack">
      <div className="card card-pad stack-sm">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
          <div>
            <h3 style={{ fontSize: 'var(--text-base)', fontWeight: 700 }}>{t('Progress Photos')}</h3>
            <div className="subtle num">{photos.length} {t('saved')}</div>
          </div>
          {user ? (
            <div className="row" style={{ gap: 8 }}>
              <input type="date" className="input" style={{ width: 'auto', minHeight: 34 }} value={photoDate} onChange={e => setPhotoDate(e.target.value)} />
              <label className="btn btn-sm btn-primary" style={{ cursor: 'pointer' }}>
                <Icon name="upload" size={14} />
                {uploading ? t('Uploading…') : t('Add photo')}
                <input type="file" accept="image/*" hidden onChange={handleUpload} disabled={uploading} />
              </label>
            </div>
          ) : (
            <span className="subtle">{t('Sign in to sync and upload photos')}</span>
          )}
        </div>
      </div>

      {photos.length >= 2 && left && right && (
        <div className="card card-pad stack-sm">
          <strong style={{ fontSize: 'var(--text-sm)' }}>{t('Compare slider')}</strong>
          <div className="grid-2">
            <select className="select" value={left.m.hash} onChange={e => setLeftHash(e.target.value)}>
              {photos.map(p => <option key={'l-' + p.m.hash} value={p.m.hash}>{p.d}</option>)}
            </select>
            <select className="select" value={right.m.hash} onChange={e => setRightHash(e.target.value)}>
              {photos.map(p => <option key={'r-' + p.m.hash} value={p.m.hash}>{p.d}</option>)}
            </select>
          </div>
          <div style={{ position: 'relative', height: 280, borderRadius: 12, overflow: 'hidden', background: '#09090b' }}>
            <img src={mediaUrl(right.m.hash)} alt={right.d} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }} />
            <img
              src={mediaUrl(left.m.hash)}
              alt={left.d}
              style={{
                position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain',
                clipPath: `inset(0 ${100 - splitPct}% 0 0)`,
              }}
            />
          </div>
          <input type="range" min="0" max="100" value={splitPct} onChange={e => setSplitPct(Number(e.target.value))} aria-label={t('Comparison split')} />
        </div>
      )}

      {photos.length === 0 ? (
        <div className="card card-pad" style={{ textAlign: 'center', padding: '24px 16px' }}>
          <p className="muted">{t('No progress photos uploaded yet.')}</p>
        </div>
      ) : (
        <div className="grid-3">
          {photos.map(p => (
            <div key={p.m.hash} className="card" style={{ overflow: 'hidden' }}>
              <img src={mediaUrl(p.m.hash)} alt={p.d} style={{ width: '100%', height: 150, objectFit: 'cover', display: 'block' }} />
              <div className="subtle num" style={{ padding: '6px 8px' }}>{p.d}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
