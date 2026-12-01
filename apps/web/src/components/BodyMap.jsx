import { INERT, MUSCLE_NAME } from '@ironvault/core'
import { regionLevel } from '@ironvault/core/body-geometry-level.js'
import { splitBody } from '@ironvault/core/body-geometry.js'
import { t } from '../lib/i18n.js'

const SPLIT_BODIES = splitBody()
const INERT_SET = new Set(INERT)

const HEAT_FILLS = [
  'var(--surface-3)',
  'color-mix(in srgb, var(--acc) 26%, var(--surface-2))',
  'color-mix(in srgb, var(--acc) 48%, var(--surface-2))',
  'color-mix(in srgb, var(--acc) 72%, var(--surface-2))',
  'var(--acc)',
]

export default function BodyMap({
  body = 'male',
  levels = {},
  onSelectMuscle,
  selectedMuscle = null,
  compact = false,
}) {
  const geom = SPLIT_BODIES[body === 'female' ? 'female' : 'male'] || SPLIT_BODIES.male

  const renderSide = sideKey => {
    const view = geom[sideKey]
    if (!view) return null
    const entries = Object.entries(view.p)
    return (
      <svg
        key={sideKey}
        viewBox={view.vb}
        className="bodymap-svg"
        style={compact ? { maxHeight: 190 } : undefined}
        role="img"
        aria-label={t(sideKey === 'front' ? 'Front body muscles' : 'Back body muscles')}
      >
        {entries.map(([slug, paths]) => {
          const inert = INERT_SET.has(slug)
          const lvl = inert ? 0 : Math.min(4, Math.max(0, regionLevel(levels, slug, view)))
          const fill = inert ? 'var(--surface-2)' : HEAT_FILLS[lvl]
          const isSel = selectedMuscle === slug
          const interactive = !inert && typeof onSelectMuscle === 'function'
          return (
            <g
              key={slug}
              onClick={interactive ? () => onSelectMuscle(slug) : undefined}
              style={{ cursor: interactive ? 'pointer' : 'default' }}
            >
              {interactive && <title>{t(MUSCLE_NAME[slug] || slug)}</title>}
              {paths.map((d, idx) => (
                <path
                  key={idx}
                  d={d}
                  fill={fill}
                  stroke={isSel ? 'var(--ink)' : 'var(--bg)'}
                  strokeWidth={isSel ? 5 : 2}
                />
              ))}
            </g>
          )
        })}
      </svg>
    )
  }

  return (
    <div className="bodymap-wrap">
      {renderSide('front')}
      {renderSide('back')}
    </div>
  )
}
