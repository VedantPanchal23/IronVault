import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  DAYN,
  EXIDX,
  POLICY_NAME,
  activeProfile,
  buildPlannedEntry,
  chooseFixedWeek,
  chooseRotation,
  copyRoutine,
  deleteRoutine,
  endProgramme,
  glyphOf,
  groupRoutines,
  isRoutineArchived,
  pauseProgramme,
  profileEquipment,
  programmeChip,
  programmeStatus,
  repeatProgramme,
  resumeProgramme,
  routineColorOf,
  saveRotation,
  startNewPass,
  startProgramme,
  todayISO,
  uid,
  weekOrder,
  weekStartOf,
} from '@ironvault/core'
import { buildStarterPlan, buildStarterProgramme, starterPlanOptions, starterProgrammeOptions } from '@ironvault/core/starter.js'
import { exLine, lastBW } from '@ironvault/core/history.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { api } from '../lib/api.js'
import { exportPlanBundle, importPlanBundle } from '../lib/plan-share.js'
import { exerciseNameFor, t } from '../lib/i18n.js'
import Icon from '../components/Icon.jsx'

export default function Plan() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const user = useStore(s => s.user)
  const update = useStore(s => s.update)
  const openSheet = useUI(s => s.openSheet)
  const showToast = useUI(s => s.showToast)

  const [showArchived, setShowArchived] = useState(false)
  const [starterTab, setStarterTab] = useState(false)
  const [rotAddId, setRotAddId] = useState('')

  const today = todayISO()
  const ws = weekStartOf(S)
  const order = weekOrder(ws)
  const activeRoutines = (S.routines || []).filter(r => showArchived || !isRoutineArchived(r))
  const groups = groupRoutines(activeRoutines)
  const starterPlans = starterPlanOptions()
  const starterProgs = starterProgrammeOptions()
  const progSt = programmeStatus(S, today)
  const isRotation = S.scheduleMode === 'rotation' || !!S.queue
  const rotSeq = Array.isArray(S.rotation?.sequence) ? S.rotation.sequence : []

  const startRoutine = r => {
    const bw = lastBW(S)
    const entries = (r.ex || []).map(cfg => ({
      id: cfg.id,
      rid: r.id,
      ...buildPlannedEntry(S, cfg, r),
    }))
    update(s => {
      s.active = {
        id: uid(),
        d: today,
        start: Date.now(),
        routineId: r.id,
        routineIds: [r.id],
        name: r.name,
        bw: bw?.w || null,
        entries,
      }
    })
    nav('/workout')
  }

  const applyStarterPlan = id => {
    const prof = S.equipFilterOn ? activeProfile(S) : null
    const eq = prof ? profileEquipment(prof) : undefined
    const built = buildStarterPlan(id, eq)
    if (!built) return
    update(s => {
      s.routines = [...(s.routines || []), ...built.routines]
      const wk = { ...(s.week || {}) }
      for (const slot of built.schedule || []) {
        if (!wk[slot.day]) wk[slot.day] = slot.routineId
      }
      s.week = wk
    })
    showToast(t('Starter plan added'))
    setStarterTab(false)
  }

  const applyStarterProg = (id, label) => {
    const built = buildStarterProgramme(id, label)
    if (!built) return
    const { routines, programme } = built
    update(s => {
      s.routines = [...(s.routines || []), ...routines]
      s.programmes = { ...(s.programmes || {}), [programme.id]: programme }
      startProgramme(s, programme.id, today)
    })
    showToast(t('Programme activated'))
    setStarterTab(false)
  }

  const toggleScheduleMode = () => {
    update(s => {
      if (isRotation) {
        chooseFixedWeek(s, today)
      } else {
        if (!s.rotation?.sequence?.length && (s.routines || []).length) {
          saveRotation(s, s.routines.map(r => r.id), t('Rotation'), today)
        }
        chooseRotation(s, today)
      }
    })
  }

  const updateRotSeq = nextSeq => {
    update(s => {
      if (!nextSeq.length) {
        s.rotation = null
        s.queue = null
        return
      }
      saveRotation(s, nextSeq, s.rotation?.label || t('Rotation'), today)
    })
  }

  const moveRotItem = (idx, dir) => {
    const to = idx + dir
    if (to < 0 || to >= rotSeq.length) return
    const next = rotSeq.slice()
    const [item] = next.splice(idx, 1)
    next.splice(to, 0, item)
    updateRotSeq(next)
  }

  const shareToFriends = async r => {
    try {
      await api('/api/shared', {
        method: 'POST',
        body: JSON.stringify({
          title: r.name,
          summary: `${(r.ex || []).length} exercises`,
          routine: r,
        }),
      })
      showToast(t('Published to Friends Library'))
    } catch (err) {
      showToast(err.message || t('Could not share routine'))
    }
  }

  const handleExportPlan = () => {
    const bundle = exportPlanBundle(S)
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `ironvault-plan-${today}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
    showToast(t('Plan JSON downloaded'))
  }

  const handleImportPlan = async ev => {
    const file = ev.target.files?.[0]
    if (!file) return
    try {
      const parsed = JSON.parse(await file.text())
      const { addedRoutines, addedCustom, week } = importPlanBundle(S, parsed)
      update(s => {
        s.routines = [...(s.routines || []), ...addedRoutines]
        if (addedCustom.length) s.customEx = [...(s.customEx || []), ...addedCustom]
        s.week = week
      })
      showToast(t('Imported {0} routines', addedRoutines.length))
    } catch (err) {
      showToast(err.message || t('Invalid plan file'))
    } finally {
      ev.target.value = ''
    }
  }

  return (
    <div className="stack">
      <div className="page-header">
        <h1 className="page-title">{t('Plan')}</h1>
        <div className="row-wrap">
          <button type="button" className="btn btn-sm" onClick={() => setStarterTab(v => !v)}>
            <Icon name="coach" size={15} />
            {starterTab ? t('My Plan') : t('Starter Plans')}
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => openSheet('routine-edit')}>
            <Icon name="plus" size={15} />
            {t('New Routine')}
          </button>
        </div>
      </div>

      {starterTab ? (
        <div className="stack">
          <div className="section-hd">
            <h2>{t('Starter splits')}</h2>
          </div>
          <div className="grid-2 grid-2-sm-1">
            {starterPlans.map(p => (
              <div key={p.id} className="card card-pad row-between">
                <div>
                  <div style={{ fontWeight: 800, textTransform: 'capitalize' }}>{p.id.replace('-', ' / ')}</div>
                  <div className="subtle">{t('{0} days / week', p.days)}</div>
                </div>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => applyStarterPlan(p.id)}>
                  {t('Add plan')}
                </button>
              </div>
            ))}
          </div>

          <div className="section-hd" style={{ marginTop: 8 }}>
            <h2>{t('Multi-week programmes')}</h2>
          </div>
          <div className="grid-2 grid-2-sm-1">
            {starterProgs.map(p => (
              <div key={p.id} className="card card-pad row-between">
                <div>
                  <div style={{ fontWeight: 800, textTransform: 'capitalize' }}>{p.id.replace('-', ' ')}</div>
                  <div className="subtle">{t('{0} weeks · {1} days/wk', p.weeks, p.days)}</div>
                </div>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => applyStarterProg(p.id, p.id.replace('-', ' '))}>
                  {t('Start')}
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          {progSt && (
            <div className="card card-pad stack-sm" style={{ borderColor: 'var(--acc-line)' }}>
              <div className="row-between">
                <div>
                  <div className="subtle">{t('Active programme')} · {t('Cycle {0}', progSt.cycle)}</div>
                  <strong style={{ fontSize: 'var(--text-base)', textTransform: 'capitalize' }}>{progSt.programme.name}</strong>
                  <div className="subtle" style={{ color: 'var(--acc-ink)' }}>
                    {programmeChip(S, today)}{progSt.current?.deload ? ` · ${t('Deload week')}` : ''}
                  </div>
                </div>
                <div className="row-wrap">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => update(s => {
                      if (progSt.paused) resumeProgramme(s, today)
                      else pauseProgramme(s, today)
                    })}
                  >
                    {progSt.paused ? t('Resume') : t('Pause')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => update(s => { repeatProgramme(s, today, 2.5) })}
                  >
                    {t('Repeat +2.5%')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => update(s => { endProgramme(s, today) })}
                  >
                    {t('End')}
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="card card-pad stack-sm">
            <div className="row-between">
              <h2 style={{ fontSize: 'var(--text-base)', fontWeight: 700 }}>
                {isRotation ? t('Rotation loop') : t('Weekly schedule')}
              </h2>
              <button
                type="button"
                className={'pill-btn' + (isRotation ? ' active' : '')}
                onClick={toggleScheduleMode}
              >
                {isRotation ? t('Rotation Queue: ON') : t('Fixed Week')}
              </button>
            </div>

            {isRotation ? (
              <div className="stack-sm">
                {rotSeq.length === 0 ? (
                  <p className="subtle">{t('Add routines or rest days below to cycle through in order.')}</p>
                ) : (
                  rotSeq.map((id, idx) => {
                    const r = id === 'rest' ? null : (S.routines || []).find(x => x.id === id)
                    return (
                      <div key={`${id}-${idx}`} className="row-between card-subtle" style={{ padding: '6px 10px' }}>
                        <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                          {idx + 1}. {id === 'rest' ? t('Rest day') : (r?.name || id)}
                        </span>
                        <div className="row" style={{ gap: 2 }}>
                          <button type="button" className="icon-btn" aria-label={t('Move up')} disabled={idx === 0} onClick={() => moveRotItem(idx, -1)}>
                            <Icon name="chevronUp" size={14} />
                          </button>
                          <button type="button" className="icon-btn" aria-label={t('Move down')} disabled={idx === rotSeq.length - 1} onClick={() => moveRotItem(idx, 1)}>
                            <Icon name="chevronDown" size={14} />
                          </button>
                          <button type="button" className="icon-btn" aria-label={t('Remove')} onClick={() => updateRotSeq(rotSeq.filter((_, i) => i !== idx))}>
                            <Icon name="xmark" size={14} />
                          </button>
                        </div>
                      </div>
                    )
                  })
                )}
                <div className="row-wrap" style={{ gap: 6 }}>
                  <select className="select" style={{ flex: 1, minHeight: 36 }} value={rotAddId} onChange={e => setRotAddId(e.target.value)}>
                    <option value="">{t('Add step to rotation…')}</option>
                    <option value="rest">{t('Rest day')}</option>
                    {(S.routines || []).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </select>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={!rotAddId}
                    onClick={() => {
                      if (!rotAddId) return
                      updateRotSeq([...rotSeq, rotAddId])
                      setRotAddId('')
                    }}
                  >
                    {t('Add')}
                  </button>
                  {rotSeq.length > 0 && (
                    <button type="button" className="btn btn-sm" onClick={() => { update(s => { startNewPass(s, today) }); showToast(t('New pass started')) }}>
                      {t('Reset pass')}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="stack-sm">
                {order.map(dow => {
                  const rid = (S.week || {})[dow] || ''
                  return (
                    <div key={dow} className="row-between" style={{ gap: 10 }}>
                      <span style={{ width: 96, fontWeight: 600, fontSize: 'var(--text-sm)' }}>{t(DAYN[dow])}</span>
                      <select
                        className="select"
                        style={{ minHeight: 36 }}
                        value={rid}
                        onChange={e => update(s => {
                          const wk = { ...(s.week || {}) }
                          if (e.target.value) wk[dow] = e.target.value
                          else delete wk[dow]
                          s.week = wk
                        })}
                      >
                        <option value="">{t('Rest day')}</option>
                        {(S.routines || []).map(r => (
                          <option key={r.id} value={r.id}>{r.name}</option>
                        ))}
                      </select>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div className="row-between" style={{ marginTop: 4 }}>
            <div className="row-wrap">
              <button type="button" className="btn btn-sm" onClick={handleExportPlan}>
                <Icon name="download" size={14} />
                {t('Export Plan')}
              </button>
              <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                <Icon name="upload" size={14} />
                {t('Import Plan')}
                <input type="file" accept=".json,application/json" hidden onChange={handleImportPlan} />
              </label>
            </div>
            <button type="button" className={'pill-btn' + (showArchived ? ' active' : '')} onClick={() => setShowArchived(v => !v)}>
              <Icon name="archive" size={14} />
              {t('Show archived')}
            </button>
          </div>

          {groups.map(grp => (
            <div key={grp.folder || '_root'} className="stack-sm">
              {grp.folder && (
                <div className="row" style={{ gap: 6, paddingTop: 6 }}>
                  <Icon name="folder" size={15} />
                  <h3 style={{ fontSize: 'var(--text-sm)', fontWeight: 700, color: 'var(--ink-2)' }}>{grp.folder}</h3>
                </div>
              )}
              {grp.routines.map(r => {
                const color = routineColorOf(r)
                const iconName = glyphOf(r.glyph || r.emoji || 'figureStrength')
                return (
                  <div key={r.id} className="card" style={{ display: 'flex', overflow: 'hidden' }}>
                    {color && <div style={{ width: 6, background: color, flexShrink: 0 }} />}
                    <div className="card-pad stack-sm" style={{ flex: 1 }}>
                      <div className="row-between">
                        <div className="row" style={{ gap: 10 }}>
                          <span className="pill" style={color ? { borderColor: color } : undefined}>
                            <Icon name={iconName} size={16} />
                          </span>
                          <div>
                            <div style={{ fontWeight: 800, fontSize: 'var(--text-base)' }}>{r.name}</div>
                            <div className="subtle num">{(r.ex || []).length} {t('exercises')}</div>
                          </div>
                        </div>
                        <div className="row" style={{ gap: 4 }}>
                          <button type="button" className="btn btn-sm btn-primary" onClick={() => startRoutine(r)}>
                            <Icon name="play" size={13} />
                            {t('Start')}
                          </button>
                          <button type="button" className="icon-btn" aria-label={t('Edit')} onClick={() => openSheet('routine-edit', { routineId: r.id })}>
                            <Icon name="edit" size={16} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={t('Duplicate')}
                            onClick={() => update(s => { s.routines = [...(s.routines || []), copyRoutine(r)] })}
                          >
                            <Icon name="copy" size={16} />
                          </button>
                          {user && (
                            <button type="button" className="icon-btn" aria-label={t('Share to Friends')} onClick={() => shareToFriends(r)}>
                              <Icon name="share" size={16} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={t('Delete')}
                            onClick={() => update(s => { deleteRoutine(s, r.id) })}
                          >
                            <Icon name="trash" size={16} />
                          </button>
                        </div>
                      </div>
                      <div className="row-wrap">
                        {(r.ex || []).map((ex, i) => {
                          const exDef = EXIDX[ex.id] || (S.customEx || []).find(c => c.id === ex.id)
                          const exName = exDef ? exerciseNameFor(exDef) : ex.id
                          return (
                            <span key={i} className="pill" title={POLICY_NAME[ex.prog] || ''}>
                              {exName} · {exLine(ex, S.unit, S.speedUnit)} · {POLICY_NAME[ex.prog || 'linear'] || ex.prog}
                            </span>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          ))}

          {activeRoutines.length === 0 && (
            <div className="card card-pad stack-sm" style={{ textAlign: 'center', padding: '28px 18px' }}>
              <p className="muted">{t('No routines yet. Build one or add a Starter Plan.')}</p>
              <div className="row-wrap" style={{ justifyContent: 'center' }}>
                <button type="button" className="btn btn-primary" onClick={() => setStarterTab(true)}>{t('Browse Starter Plans')}</button>
                <button type="button" className="btn" onClick={() => openSheet('routine-edit')}>{t('Create Custom Routine')}</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
