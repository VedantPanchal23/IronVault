import { uid, convertWeight } from '@ironvault/core'
import { t } from './i18n.js'

export function exportPlanBundle(S, routineIds = null) {
  const chosen = routineIds
    ? (S?.routines || []).filter(r => routineIds.includes(r.id))
    : (S?.routines || [])
  const usedIds = new Set(chosen.flatMap(r => (r.ex || []).map(e => e.id)))
  const customEx = (S?.customEx || []).filter(c => usedIds.has(c.id))
  return {
    app: 'ironvault',
    type: 'plan',
    fmt: 1,
    unit: S?.unit || 'kg',
    exportedAt: new Date().toISOString(),
    routines: chosen.map(r => ({
      ...r,
      ex: (r.ex || []).map(e => ({ ...e })),
    })),
    week: routineIds ? {} : { ...(S?.week || {}) },
    customEx,
  }
}

export function importPlanBundle(S, bundle) {
  if (!bundle || typeof bundle !== 'object' || !Array.isArray(bundle.routines)) {
    throw new Error(t('Invalid plan file'))
  }
  const srcUnit = bundle.unit === 'lb' ? 'lb' : bundle.unit === 'kg' ? 'kg' : null
  const dstUnit = S?.unit === 'lb' ? 'lb' : 'kg'
  const idMap = new Map()
  const addedRoutines = bundle.routines.map(r => {
    const newId = uid()
    if (r.id) idMap.set(r.id, newId)
    return {
      ...r,
      id: newId,
      _ts: Date.now(),
      ex: (r.ex || []).map(e => ({
        ...e,
        ...(srcUnit && srcUnit !== dstUnit && e.weight > 0 ? { weight: convertWeight(e.weight, srcUnit, dstUnit) } : {}),
      })),
    }
  })

  const existingCustomIds = new Set((S?.customEx || []).map(c => c.id))
  const addedCustom = Array.isArray(bundle.customEx)
    ? bundle.customEx.filter(c => c && c.id && !existingCustomIds.has(c.id))
    : []

  const week = { ...(S?.week || {}) }
  if (bundle.week && typeof bundle.week === 'object') {
    for (const [day, rid] of Object.entries(bundle.week)) {
      if (!week[day] && idMap.has(rid)) week[day] = idMap.get(rid)
    }
  }

  return {
    addedRoutines,
    addedCustom,
    week,
  }
}
