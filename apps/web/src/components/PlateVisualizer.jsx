import { loadKindFor, baseWeightFor, inventoryFor, rowLoad, plateVisualSlots } from '@ironvault/core'
import { t } from '../lib/i18n.js'

export default function PlateVisualizer({ S, cfg, weight, prevWeight = null }) {
  const unit = S?.unit === 'lb' ? 'lb' : 'kg'
  const w = Number(weight) || 0
  if (!(w > 0)) return null

  const kind = loadKindFor(S, cfg)
  if (kind !== 'pairs' && kind !== 'single') return null

  const base = baseWeightFor(S, cfg?.id)
  const inv = inventoryFor(S)
  const load = rowLoad(kind, w, base, inv)
  if (!load) return null

  const slots = plateVisualSlots(load.plates, unit)
  const prevSlots = prevWeight > 0 ? rowLoad(kind, prevWeight, base, inv)?.plates : null
  const perText = load.barOnly
    ? (load.underBar ? t('Below bar ({0}{1})', load.bar, unit) : t('Empty bar ({0}{1})', base, unit))
    : `${load.kind === 'pairs' ? t('Per side') : t('Plates')}: ${load.plates.join(' + ')} ${unit}`

  return (
    <div className="sleeve-wrap" style={{ marginTop: 8 }}>
      <div className="sleeve-bar" aria-label={perText}>
        <div className="sleeve-collar" title={`${base}${unit}`} />
        {slots.map((p, idx) => (
          <div
            key={`${p.w}-${idx}`}
            className="sleeve-plate num"
            title={`${p.w}${unit}`}
            style={{
              height: Math.max(20, Math.round((p.heightPct / 100) * 48)) + 'px',
              width: Math.max(14, p.widthPx + 4) + 'px',
              background: p.color,
              color: p.w === 5 || p.w === 10 || p.w === 15 ? '#09090b' : '#ffffff',
            }}
          >
            {p.w}
          </div>
        ))}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="num" style={{ fontSize: 'var(--text-xs)', fontWeight: 700 }}>{perText}</div>
        {load.missing > 0 && (
          <div className="subtle" style={{ color: 'var(--warn-ink)' }}>
            {t('{0}{1} not in inventory', load.missing, unit)}
          </div>
        )}
        {prevSlots && (
          <div className="subtle" style={{ fontSize: '11px' }}>
            {t('Base {0}{1}', base, unit)}
          </div>
        )}
      </div>
    </div>
  )
}
