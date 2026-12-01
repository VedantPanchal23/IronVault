import { useState } from 'react'
import {
  ALL_EQUIPMENT,
  BAR_TYPES,
  PLATE_SIZES,
  barTypeWeight,
  inventoryFor,
  newProfile,
  profileEquipment,
  withBarDefault,
  withPlatePairs,
} from '@ironvault/core'
import { t } from '../lib/i18n.js'
import Icon from './Icon.jsx'

export default function EquipmentSettings({ S, update, showToast }) {
  const [openEquip, setOpenEquip] = useState(false)
  const [newName, setNewName] = useState('')
  const unit = S.unit === 'lb' ? 'lb' : 'kg'
  const profiles = S.equipProfiles || []
  const activeProfile = profiles.find(p => p.id === S.activeEquipId) || profiles[0] || null
  const invMap = new Map(inventoryFor(S).map(p => [p.w, p.n]))

  const addGymProfile = e => {
    e.preventDefault()
    const clean = newName.trim()
    if (!clean) return
    const p = newProfile(clean)
    p.equipment = ['barbell', 'dumbbell', 'body weight', 'bench', 'adjustable bench']
    update(s => {
      s.equipProfiles = [...(s.equipProfiles || []), p]
      s.activeEquipId = p.id
      s.equipFilterOn = true
    })
    setNewName('')
    showToast(t('Equipment profile added'))
  }

  const toggleEquipItem = eq => {
    if (!activeProfile) return
    const cur = new Set(profileEquipment(activeProfile))
    if (cur.has(eq)) cur.delete(eq)
    else cur.add(eq)
    update(s => {
      s.equipProfiles = (s.equipProfiles || []).map(p => (
        p.id === activeProfile.id ? { ...p, equipment: [...cur], accV: 3 } : p
      ))
    })
  }

  return (
    <section className="stack-sm">
      <div className="row-between">
        <h2 className="subtle" style={{ fontWeight: 700 }}>{t('Gym Equipment, Bars & Plates')}</h2>
        <button type="button" className="btn btn-sm" onClick={() => setOpenEquip(v => !v)}>
          {openEquip ? t('Hide') : t('Configure')}
        </button>
      </div>

      {openEquip && (
        <div className="card card-pad stack">
          <div className="row-between">
            <div>
              <strong>{t('Filter exercises by gym kit')}</strong>
              <div className="subtle">{t('Applies to starter plans and equipment filter')}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={!!S.equipFilterOn}
              className={'sw' + (S.equipFilterOn ? ' on' : '')}
              onClick={() => update(s => { s.equipFilterOn = !s.equipFilterOn })}
            >
              <span className="knob" />
            </button>
          </div>

          <form onSubmit={addGymProfile} className="row" style={{ gap: 8 }}>
            <input
              type="text"
              className="input"
              placeholder={t('Add gym profile (e.g. Home Garage)')}
              value={newName}
              onChange={e => setNewName(e.target.value)}
            />
            <button type="submit" className="btn btn-sm btn-primary">{t('Add')}</button>
          </form>

          {profiles.length > 0 && (
            <div className="stack-sm">
              <div className="row-between">
                <select
                  className="select"
                  value={activeProfile?.id || ''}
                  onChange={e => update(s => { s.activeEquipId = e.target.value })}
                >
                  {profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t('Delete profile')}
                  onClick={() => update(s => {
                    s.equipProfiles = (s.equipProfiles || []).filter(p => p.id !== activeProfile.id)
                    if (s.activeEquipId === activeProfile.id) s.activeEquipId = s.equipProfiles[0]?.id || null
                  })}
                >
                  <Icon name="trash" size={16} />
                </button>
              </div>
              {activeProfile && (
                <div className="row-wrap">
                  {ALL_EQUIPMENT.map(eq => {
                    const has = profileEquipment(activeProfile).includes(eq)
                    return (
                      <button
                        key={eq}
                        type="button"
                        className={'pill-btn' + (has ? ' active' : '')}
                        onClick={() => toggleEquipItem(eq)}
                      >
                        {eq}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          <div className="stack-sm">
            <strong style={{ fontSize: 'var(--text-sm)' }}>{t('Barbell weights ({0})', unit)}</strong>
            <div className="grid-2">
              {BAR_TYPES.map(eq => (
                <div key={eq} className="row-between card-subtle" style={{ padding: '6px 10px' }}>
                  <span style={{ fontSize: 'var(--text-xs)' }}>{eq}</span>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    className="input num"
                    style={{ width: 68, minHeight: 32, padding: '4px 6px', textAlign: 'center' }}
                    value={barTypeWeight(S, eq) ?? ''}
                    onChange={e => update(s => { s.barDefaults = withBarDefault(s, eq, e.target.value) })}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="stack-sm">
            <strong style={{ fontSize: 'var(--text-sm)' }}>{t('Available plate pairs ({0})', unit)}</strong>
            <div className="row-wrap">
              {(PLATE_SIZES[unit] || []).map(sz => (
                <label key={sz} className="card-subtle row" style={{ padding: '4px 8px', gap: 6, fontSize: 'var(--text-xs)' }}>
                  <span className="num" style={{ fontWeight: 700 }}>{sz}</span>
                  <input
                    type="number"
                    min="0"
                    max="20"
                    className="input num"
                    style={{ width: 52, minHeight: 28, padding: '2px 4px', textAlign: 'center' }}
                    value={invMap.get(sz) ?? 0}
                    onChange={e => update(s => { s.plates = withPlatePairs(s, sz, e.target.value) })}
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
