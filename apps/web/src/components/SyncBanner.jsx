import { useLayoutEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import Icon from './Icon.jsx'

export default function SyncBanner() {
  const nav = useNavigate()
  const sync = useStore(s => s.sync)
  const user = useStore(s => s.user)
  const guest = useStore(s => s.guest)
  const tourSandbox = useStore(s => s.tourSandbox)
  const exitTourSandbox = useStore(s => s.exitTourSandbox)
  const connStatus = useStore(s => s.S.connStatus !== false)
  const connLocal = useStore(s => s.S.connLocal !== false)
  const update = useStore(s => s.update)
  const pushSync = useStore(s => s.pushSync)
  const ref = useRef(null)

  let tone = null
  let text = ''
  let actLabel = ''
  let onAct = null

  if (tourSandbox) {
    tone = 'warn'
    text = t('Interactive Demo Tour active — your real profile is safely paused.')
    actLabel = t('Exit Tour')
    onAct = () => exitTourSandbox()
  } else if (sync.status === 'auth') {
    tone = 'bad'
    text = t('Session expired. Changes are saved safely on this device.')
    actLabel = t('Sign in')
    onAct = () => nav('/login')
  } else if (sync.status === 'offline' && user) {
    tone = 'warn'
    text = t('Offline — changes queued locally and will sync automatically.')
    actLabel = t('Retry')
    onAct = () => pushSync()
  } else if (sync.status === 'error' && user) {
    tone = 'bad'
    text = t('Sync paused: {0}', sync.error || 'network error')
    actLabel = t('Retry')
    onAct = () => pushSync()
  } else if (guest && !user && connLocal) {
    tone = 'quiet'
    text = t('Local-only mode on this device.')
    actLabel = t('Connect account')
    onAct = () => nav('/login')
  }

  const show = connStatus && !!tone

  useLayoutEffect(() => {
    const root = document.documentElement
    const el = ref.current
    if (!show || !el) {
      root.style.setProperty('--conn', '0px')
      return
    }
    const fit = () => root.style.setProperty('--conn', el.offsetHeight + 'px')
    fit()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null
    ro?.observe(el)
    return () => {
      ro?.disconnect()
      root.style.setProperty('--conn', '0px')
    }
  }, [show])

  if (!show) return null

  return (
    <div ref={ref} className={`sync-banner tone-${tone}`} role="status">
      <div className="row" style={{ gap: 8, minWidth: 0 }}>
        <span>{text}</span>
      </div>
      <div className="row" style={{ gap: 6, flexShrink: 0 }}>
        {actLabel && (
          <button type="button" className="btn btn-sm" onClick={onAct}>{actLabel}</button>
        )}
        {tone === 'quiet' && (
          <button
            type="button"
            className="icon-btn"
            style={{ width: 28, height: 28 }}
            aria-label={t('Hide')}
            onClick={() => update(s => { s.connLocal = false })}
          >
            <Icon name="xmark" size={14} />
          </button>
        )}
      </div>
    </div>
  )
}
