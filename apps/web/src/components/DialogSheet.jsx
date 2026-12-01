import { useEffect, useId, useRef } from 'react'
import Icon from './Icon.jsx'
import { t } from '../lib/i18n.js'

const supportsClosedBy = typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype

export default function DialogSheet({ open = true, title, wide = false, onClose, children }) {
  const dialogRef = useRef(null)
  const headingId = useId()
  const downOutside = useRef(false)

  useEffect(() => {
    const el = dialogRef.current
    if (!el) return
    if (open) {
      el.returnValue = ''
      if (!el.open && typeof el.showModal === 'function') {
        el.showModal()
      }
    } else if (el.open) {
      el.close()
    }
  }, [open])

  const handleClose = () => {
    const el = dialogRef.current
    if (el) el.returnValue = ''
    if (onClose) onClose()
  }

  const isOutside = (el, e) => {
    const rect = el.getBoundingClientRect()
    return e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom
  }

  return (
    <dialog
      ref={dialogRef}
      className={'sheet' + (wide ? ' wide' : '')}
      aria-labelledby={title ? headingId : undefined}
      closedby={supportsClosedBy ? 'any' : undefined}
      onCancel={e => {
        e.preventDefault()
        dialogRef.current?.close()
      }}
      onClose={handleClose}
      onPointerDown={!supportsClosedBy ? e => {
        const el = dialogRef.current
        downOutside.current = !!el && e.target === el && isOutside(el, e)
      } : undefined}
      onPointerUp={!supportsClosedBy ? e => {
        const el = dialogRef.current
        const wasOutside = downOutside.current
        downOutside.current = false
        if (wasOutside && el && e.target === el && isOutside(el, e)) {
          el.close()
        }
      } : undefined}
    >
      <div className="sheet-head">
        {title ? <h3 id={headingId}>{title}</h3> : <span />}
        <button
          type="button"
          className="icon-btn"
          aria-label={t('Close')}
          onClick={() => dialogRef.current?.close()}
        >
          <Icon name="xmark" size={20} />
        </button>
      </div>
      <div className="sheet-body">{children}</div>
    </dialog>
  )
}
