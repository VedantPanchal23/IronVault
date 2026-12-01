import { useEffect, useState } from 'react'
import { generate } from 'lean-qr'
import { api } from '../lib/api.js'
import { t } from '../lib/i18n.js'

function QrSvg({ value, size = 210 }) {
  const mat = generate(value)
  const cells = []
  for (let y = 0; y < mat.size; y++) {
    for (let x = 0; x < mat.size; x++) {
      if (mat.get(x, y)) cells.push(<rect key={`${x}-${y}`} x={x + 2} y={y + 2} width="1" height="1" />)
    }
  }
  const box = mat.size + 4
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${box} ${box}`}
      style={{ background: '#ffffff', borderRadius: 14, display: 'block' }}
      shapeRendering="crispEdges"
      role="img"
      aria-label={t('Device pairing QR code')}
    >
      <rect width={box} height={box} fill="#ffffff" />
      <g fill="#09090b">{cells}</g>
    </svg>
  )
}

export default function PairDeviceSheet() {
  const [pair, setPair] = useState(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(true)

  const createCode = async () => {
    setLoading(true)
    setErr('')
    try {
      const data = await api('/api/pair/create', { method: 'POST', body: JSON.stringify({}) })
      setPair(data)
    } catch (e) {
      setErr(e.message || t('Could not generate pairing code'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { createCode() }, [])

  const payload = pair ? JSON.stringify({
    app: 'ironvault',
    url: window.location.origin,
    code: pair.code,
  }) : ''

  return (
    <div className="stack" style={{ alignItems: 'center', textAlign: 'center' }}>
      {loading && <p className="muted">{t('Generating one-time pairing code…')}</p>}
      {err && <p style={{ color: 'var(--danger-ink)' }}>{err}</p>}
      {pair && (
        <>
          <QrSvg value={payload} />
          <div>
            <div className="subtle">{t('Pairing code (expires in 10 minutes)')}</div>
            <div className="num" style={{ fontSize: '1.8rem', fontWeight: 800, letterSpacing: '0.14em', color: 'var(--acc-ink)', marginTop: 4 }}>
              {pair.code}
            </div>
            <div className="subtle" style={{ marginTop: 4 }}>{window.location.origin}</div>
          </div>
          <button type="button" className="btn btn-sm" onClick={createCode}>{t('Generate new code')}</button>
        </>
      )}
    </div>
  )
}
