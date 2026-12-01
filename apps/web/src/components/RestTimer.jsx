import { useUI } from '../store/useUI.js'
import Icon from './Icon.jsx'
import { t } from '../lib/i18n.js'

const fmtClock = sec => `${Math.floor(sec / 60)}:${String(Math.max(0, sec) % 60).padStart(2, '0')}`

export default function RestTimer({ inWorkout = false }) {
  const timer = useUI(s => s.timer)
  const work = useUI(s => s.work)
  const { addRest, skipRest, pauseRest, resumeRest, stopWork } = useUI.getState()

  if (!timer && !work) return null

  if (work) {
    const pct = work.total > 0 ? Math.min(100, Math.round(((work.total - work.left) / work.total) * 100)) : 100
    return (
      <div className={'rest-dock' + (inWorkout ? ' in-workout' : '')} role="region" aria-label={t('Timed set')}>
        <div className="rest-progress">
          <div className="rest-progress-fill" style={{ width: pct + '%', background: 'var(--info)' }} />
        </div>
        <div className="rest-row">
          <div>
            <div className="rest-clock timer-clock" style={{ color: 'var(--info-ink)' }}>{fmtClock(work.left)}</div>
            <div className="subtle">{work.label || t('Hold')}</div>
          </div>
          <div className="row">
            <button type="button" className="btn btn-sm btn-primary" onClick={() => {
              const doneSec = Math.max(1, work.total - work.left)
              const cb = work.onFinish
              stopWork()
              if (cb) cb(doneSec)
            }}>
              <Icon name="check" size={15} />
              {t('Done')}
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={stopWork}>
              {t('Cancel')}
            </button>
          </div>
        </div>
      </div>
    )
  }

  const pct = timer.total > 0
    ? (timer.ready ? 100 : Math.min(100, Math.max(0, Math.round(((timer.total - timer.left) / timer.total) * 100))))
    : 100

  return (
    <div className={'rest-dock' + (inWorkout ? ' in-workout' : '')} role="region" aria-label={t('Rest timer')}>
      <div className="rest-progress">
        <div className="rest-progress-fill" style={{ width: pct + '%' }} />
      </div>
      <div className="rest-row">
        <div>
          <div className="rest-clock timer-clock">
            {timer.ready ? t('Ready!') : fmtClock(timer.left)}
          </div>
          {timer.label && <div className="subtle">{timer.label}</div>}
        </div>
        <div className="row" style={{ gap: 6 }}>
          {!timer.ready && (
            <>
              <button type="button" className="btn btn-sm" onClick={() => addRest(-15)}>−15s</button>
              <button type="button" className="btn btn-sm" onClick={() => addRest(15)}>+15s</button>
              <button
                type="button"
                className="icon-btn"
                aria-label={timer.paused ? t('Resume') : t('Pause')}
                onClick={() => (timer.paused ? resumeRest() : pauseRest())}
              >
                <Icon name={timer.paused ? 'play' : 'pause'} size={16} />
              </button>
            </>
          )}
          <button type="button" className="btn btn-sm btn-primary" onClick={skipRest}>
            {timer.ready ? t('Dismiss') : t('Skip')}
          </button>
        </div>
      </div>
    </div>
  )
}
