import { useState } from 'react'
import { BODYPARTS, EXIDX, MUSCLE_NAME, e1rmSeries, formulaOf, FORMULA_NAMES } from '@ironvault/core'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { apiUploadMedia } from '../lib/api.js'
import { exerciseNameFor, t } from '../lib/i18n.js'
import ExerciseVisual from '../components/ExerciseVisual.jsx'
import Icon from '../components/Icon.jsx'

export default function ExerciseInfoSheet({ exId, close }) {
  const S = useStore(s => s.S)
  const user = useStore(s => s.user)
  const update = useStore(s => s.update)
  const showToast = useUI(s => s.showToast)

  const ex = EXIDX[exId] || (S.customEx || []).find(c => c.id === exId)
  const [note, setNote] = useState((S.exNotes || {})[exId] || '')
  const [uploading, setUploading] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editName, setEditName] = useState(ex?.n || '')
  const [editBp, setEditBp] = useState(ex?.bp || 'chest')
  const [editEq, setEditEq] = useState(ex?.eq || 'barbell')
  const [editTg, setEditTg] = useState(ex?.tg || 'chest')

  if (!ex) return <p className="muted">{t('Exercise not found.')}</p>

  const unit = (S.exUnit || {})[exId]?.unit || null
  const loadKind = (S.loadKind || {})[exId] || 'auto'
  const formula = formulaOf(S)
  const pts = e1rmSeries(S, exId, formula)
  const latest1RM = pts.at(-1)

  const saveNote = nextVal => {
    setNote(nextVal)
    update(s => {
      s.exNotes = { ...(s.exNotes || {}), [exId]: nextVal }
    })
  }

  const handleUpload = async ev => {
    const file = ev.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const res = await apiUploadMedia(file)
      update(s => {
        const list = (s.customEx || []).slice()
        const idx = list.findIndex(c => c.id === exId)
        if (idx >= 0) {
          list[idx] = { ...list[idx], media: [{ hash: res.hash, kind: file.type.startsWith('video/') ? 'video' : 'image' }] }
          s.customEx = list
        }
        s.exMedia = { ...(s.exMedia || {}), [exId]: { hash: res.hash, _ts: Date.now() } }
      })
      showToast(t('Media uploaded'))
    } catch (err) {
      showToast(err.message || t('Upload failed'))
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <h4 style={{ fontSize: 'var(--text-lg)', fontWeight: 800 }}>{exerciseNameFor(ex)}</h4>
          {latest1RM && (
            <div className="subtle num">
              {t('Est. 1RM')} ({FORMULA_NAMES[formula] || formula}): <strong>{Math.round(latest1RM.v * 10) / 10} {S.unit}</strong>
            </div>
          )}
        </div>
        {user && (
          <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
            <Icon name="upload" size={14} />
            {uploading ? t('Uploading…') : t('Attach photo')}
            <input type="file" accept="image/*,video/*" hidden onChange={handleUpload} disabled={uploading} />
          </label>
        )}
      </div>

      {ex.custom && (
        <div className="row-wrap" style={{ gap: 6 }}>
          <button type="button" className="btn btn-sm" onClick={() => setEditing(v => !v)}>
            <Icon name="edit" size={14} />
            {editing ? t('Cancel') : t('Edit custom exercise')}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-danger"
            onClick={() => {
              if (!window.confirm(t('Delete custom exercise {0}?', ex.n))) return
              update(s => { s.customEx = (s.customEx || []).filter(c => c.id !== exId) })
              showToast(t('Custom exercise removed'))
              if (close) close()
            }}
          >
            <Icon name="trash" size={14} />
            {t('Delete')}
          </button>
        </div>
      )}

      {editing && ex.custom && (
        <form
          className="card-subtle card-pad stack-sm"
          onSubmit={e => {
            e.preventDefault()
            update(s => {
              s.customEx = (s.customEx || []).map(c => (c.id === exId ? { ...c, n: editName.trim() || c.n, bp: editBp, eq: editEq, tg: editTg } : c))
            })
            setEditing(false)
            showToast(t('Custom exercise updated'))
          }}
        >
          <input type="text" className="input" value={editName} onChange={e => setEditName(e.target.value)} required />
          <div className="grid-3">
            <select className="select" value={editBp} onChange={e => setEditBp(e.target.value)}>
              {BODYPARTS.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
            <select className="select" value={editEq} onChange={e => setEditEq(e.target.value)}>
              {['barbell', 'dumbbell', 'cable', 'leverage machine', 'kettlebell', 'body weight', 'band', 'smith machine'].map(eq => (
                <option key={eq} value={eq}>{eq}</option>
              ))}
            </select>
            <select className="select" value={editTg} onChange={e => setEditTg(e.target.value)}>
              {Object.entries(MUSCLE_NAME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <button type="submit" className="btn btn-sm btn-primary" style={{ alignSelf: 'flex-start' }}>{t('Save')}</button>
        </form>
      )}

      <ExerciseVisual
        ex={ex}
        body={S.body}
        customMedia={(S.exMedia || {})[exId]}
      />

      <div className="card card-pad stack-sm">
        <label className="field-label" htmlFor="ex-note-box">{t('Pinned exercise cue / note')}</label>
        <textarea
          id="ex-note-box"
          className="textarea"
          placeholder={t('Seat pin #4, pause 1s at bottom…')}
          value={note}
          onChange={e => saveNote(e.target.value)}
        />

        <div className="grid-2" style={{ marginTop: 6 }}>
          <div className="field">
            <label className="field-label">{t('Weight unit override')}</label>
            <select
              className="select"
              value={unit || ''}
              onChange={e => update(s => {
                const v = e.target.value || null
                s.exUnit = { ...(s.exUnit || {}), [exId]: { unit: v, _ts: Date.now() } }
              })}
            >
              <option value="">{t('Profile default ({0})', S.unit)}</option>
              <option value="kg">kg</option>
              <option value="lb">lb</option>
            </select>
          </div>
          <div className="field">
            <label className="field-label">{t('Plate loading mode')}</label>
            <select
              className="select"
              value={loadKind}
              onChange={e => update(s => {
                const v = e.target.value
                s.loadKind = { ...(s.loadKind || {}), [exId]: v === 'auto' ? null : v }
              })}
            >
              <option value="auto">{t('Auto')}</option>
              <option value="pairs">{t('Barbell pairs')}</option>
              <option value="single">{t('Single stack / belt')}</option>
              <option value="none">{t('None (DB/machine)')}</option>
            </select>
          </div>
        </div>

        <label className="row-between" style={{ marginTop: 8, cursor: 'pointer' }}>
          <span style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}>{t('No bar weight (Smith counterbalance / machine)')}</span>
          <input
            type="checkbox"
            checked={(S.barWeights || {})[exId] === 0}
            onChange={e => update(s => {
              const bw = { ...(s.barWeights || {}) }
              if (e.target.checked) bw[exId] = 0
              else delete bw[exId]
              s.barWeights = bw
            })}
          />
        </label>
      </div>
    </div>
  )
}
