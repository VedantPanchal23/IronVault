import { useUI } from '../store/useUI.js'
import Icon from './Icon.jsx'
import { t } from '../lib/i18n.js'

export default function Toast() {
  const msg = useUI(s => s.toastMsg)
  const action = useUI(s => s.toastAction)
  const { pauseToast, resumeToast, runToastAction, dismissToast } = useUI.getState()
  const live = !!(msg && action)

  return (
    <div
      role="status"
      className={'toast' + (msg ? ' show' : '')}
      onPointerEnter={live ? pauseToast : undefined}
      onPointerDown={live ? pauseToast : undefined}
      onPointerLeave={live ? resumeToast : undefined}
      onPointerUp={live ? () => resumeToast() : undefined}
    >
      {live && (
        <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} aria-label={t('Close')} onClick={dismissToast}>
          <Icon name="xmark" size={16} />
        </button>
      )}
      <span>{msg}</span>
      {live && (
        <button type="button" className="btn btn-sm btn-primary" onClick={runToastAction}>
          <Icon name="undo" size={14} />
          {action.label}
        </button>
      )}
    </div>
  )
}
