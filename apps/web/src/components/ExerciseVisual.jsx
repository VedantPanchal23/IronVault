import { useEffect, useState } from 'react'
import { musclesOf, MUSCLE_NAME } from '@ironvault/core'
import BodyMap from './BodyMap.jsx'
import { descFor, exerciseNameFor, instrFor, loadExerciseDetails, t } from '../lib/i18n.js'
import { mediaUrl } from '../lib/api.js'

export default function ExerciseVisual({ ex, body = 'male', customMedia = null, showSteps = true }) {
  const [, setLoaded] = useState(0)

  useEffect(() => {
    let live = true
    loadExerciseDetails().then(() => { if (live) setLoaded(n => n + 1) }).catch(() => {})
    return () => { live = false }
  }, [ex?.id])

  if (!ex) return null

  const weights = musclesOf(ex)
  const levels = {}
  const primaries = []
  const secondaries = []
  for (const [slug, w] of Object.entries(weights)) {
    levels[slug] = w >= 0.8 ? 4 : 2
    if (w >= 0.8) primaries.push(MUSCLE_NAME[slug] || slug)
    else secondaries.push(MUSCLE_NAME[slug] || slug)
  }

  const steps = instrFor(ex) || []
  const desc = descFor(ex)
  const mediaHash = customMedia?.hash || (Array.isArray(ex.media) && ex.media[0]?.hash)

  return (
    <div className="stack">
      {mediaHash && (
        <div className="card" style={{ overflow: 'hidden', maxHeight: 240, display: 'grid', placeItems: 'center', background: '#09090b' }}>
          <img
            src={mediaUrl(mediaHash)}
            alt={exerciseNameFor(ex)}
            style={{ maxWidth: '100%', maxHeight: 240, objectFit: 'contain' }}
          />
        </div>
      )}

      <div className="card card-pad">
        <div className="row-between" style={{ marginBottom: 10 }}>
          <span className="pill pill-acc">{ex.eq || t('Bodyweight')}</span>
          <span className="subtle">{ex.bp || ''}</span>
        </div>
        <BodyMap body={body} levels={levels} compact />
        <div className="row-wrap" style={{ marginTop: 10 }}>
          {primaries.map(m => (
            <span key={m} className="pill pill-acc">{t('Primary')}: {t(m)}</span>
          ))}
          {secondaries.map(m => (
            <span key={m} className="pill">{t('Secondary')}: {t(m)}</span>
          ))}
        </div>
      </div>

      {desc && <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>{desc}</p>}

      {showSteps && steps.length > 0 && (
        <div className="card card-pad stack-sm">
          <h4 style={{ fontSize: 'var(--text-sm)', fontWeight: 700 }}>{t('How to perform')}</h4>
          <ol style={{ margin: 0, paddingInlineStart: 20, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 'var(--text-sm)', color: 'var(--ink-2)' }}>
            {steps.map((step, i) => <li key={i}>{step}</li>)}
          </ol>
        </div>
      )}
    </div>
  )
}
