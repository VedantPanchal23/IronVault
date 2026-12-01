import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  ACCENTS,
  FORMULA_NAMES,
  POLICIES,
  POLICY_NAME,
  convertWeight,
  todayISO,
} from '@ironvault/core'
import { WARMUP_AUTO } from '@ironvault/core/warmup-ramp.js'
import { convertBodyWeight } from '@ironvault/core/units.js'
import { workoutsCSV } from '@ironvault/core/export-csv.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { api, apiUrl } from '../lib/api.js'
import { createPasskeyCredential, passkeySupported } from '../lib/passkey.js'
import { getWebPushStatus, pushSupported, subscribeWebPush, unsubscribeWebPush } from '../lib/push.js'
import {
  COACH_PRESETS,
  COACH_PROVIDERS,
  coachSlotLabel,
  coachSlotsFor,
  listCoachModels,
  providerMetaFor,
  readCoachConfig,
  testCoachConnection,
  writeCoachConfig,
} from '../lib/coach-config.js'
import { LANGS, t } from '../lib/i18n.js'
import Icon from '../components/Icon.jsx'
import EquipmentSettings from '../components/EquipmentSettings.jsx'
import AdminSettings from '../components/AdminSettings.jsx'

export default function Settings() {
  const nav = useNavigate()
  const [searchParams] = useSearchParams()
  const aiSectionRef = useRef(null)
  const S = useStore(s => s.S)
  const user = useStore(s => s.user)
  const sync = useStore(s => s.sync)
  const update = useStore(s => s.update)
  const pushSync = useStore(s => s.pushSync)
  const logout = useStore(s => s.logout)
  const exportBackup = useStore(s => s.exportBackup)
  const importBackup = useStore(s => s.importBackup)
  const resetAllData = useStore(s => s.resetAllData)
  const enterTourSandbox = useStore(s => s.enterTourSandbox)
  const openSheet = useUI(s => s.openSheet)
  const showToast = useUI(s => s.showToast)

  const [invites, setInvites] = useState([])
  const [users, setUsers] = useState([])
  const [tokens, setTokens] = useState([])
  const [passkeys, setPasskeys] = useState([])
  const [pushState, setPushState] = useState({ supported: pushSupported(), subscribed: false })
  const [newTokenName, setNewTokenName] = useState('')
  const [createdToken, setCreatedToken] = useState('')
  const [coachCfg, setCoachCfg] = useState(() => readCoachConfig())
  const [editingSlot, setEditingSlot] = useState(1)
  const [coachStatus, setCoachStatus] = useState(null)
  const [coachModels, setCoachModels] = useState([])
  const [coachTestMsg, setCoachTestMsg] = useState('')
  const [coachTesting, setCoachTesting] = useState(false)

  useEffect(() => {
    if (searchParams.get('focus') === 'ai') {
      aiSectionRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
    }
  }, [searchParams])

  useEffect(() => {
    if (!user) return
    api('/api/tokens').then(d => setTokens(d.tokens || [])).catch(() => {})
    api('/api/account/passkeys').then(d => setPasskeys(d.passkeys || [])).catch(() => {})
    api('/api/coach/status').then(setCoachStatus).catch(() => setCoachStatus(null))
    getWebPushStatus().then(setPushState).catch(() => {})
    if (user.admin) {
      api('/api/admin/invites').then(d => setInvites(d.invites || [])).catch(() => {})
      api('/api/admin/users').then(d => setUsers(d.users || [])).catch(() => {})
    }
  }, [user])

  const switchUnit = nextUnit => {
    if (nextUnit === S.unit) return
    const from = S.unit === 'lb' ? 'lb' : 'kg'
    update(s => {
      s.unit = nextUnit
      s.unitSet = { unit: nextUnit, at: Date.now(), convert: true }
      if (s.targetW > 0) s.targetW = convertBodyWeight(s.targetW, from, nextUnit)
      s.bodyweight = (s.bodyweight || []).map(b => ({ ...b, w: convertBodyWeight(b.w, from, nextUnit) }))
      s.routines = (s.routines || []).map(r => ({
        ...r,
        ex: (r.ex || []).map(e => (e.weight > 0 ? { ...e, weight: convertWeight(e.weight, from, nextUnit) } : e)),
      }))
    })
    showToast(t('Unit switched to {0}', nextUnit))
  }

  const addPasskey = async () => {
    try {
      const { options, token } = await api('/api/account/passkeys/options', { method: 'POST', body: '{}' })
      const response = await createPasskeyCredential(options)
      await api('/api/account/passkeys/verify', { method: 'POST', body: JSON.stringify({ token, response, name: navigator.platform || 'Passkey' }) })
      const list = await api('/api/account/passkeys')
      setPasskeys(list.passkeys || [])
      showToast(t('Passkey added'))
    } catch (err) {
      showToast(err.message || t('Could not add passkey'))
    }
  }

  const togglePush = async () => {
    try {
      if (pushState.subscribed) {
        await unsubscribeWebPush()
        setPushState(s => ({ ...s, subscribed: false }))
        showToast(t('Push notifications disabled'))
      } else {
        await subscribeWebPush()
        setPushState(s => ({ ...s, subscribed: true }))
        showToast(t('Push notifications enabled'))
      }
    } catch (err) {
      showToast(err.message || t('Push update failed'))
    }
  }

  const handleExportJson = () => {
    const json = exportBackup()
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `ironvault-backup-${todayISO()}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
    showToast(t('Full JSON backup exported'))
  }

  const handleImportJson = async ev => {
    const file = ev.target.files?.[0]
    if (!file) return
    try {
      await importBackup(await file.text())
      showToast(t('Backup restored'))
    } catch (err) {
      showToast(err.message || t('Invalid backup file'))
    } finally {
      ev.target.value = ''
    }
  }

  const handleExportCsv = () => {
    const csv = workoutsCSV(S)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `ironvault-workouts-${todayISO()}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
  }

  const createApiToken = async e => {
    e.preventDefault()
    if (!newTokenName.trim()) return
    try {
      const res = await api('/api/tokens', { method: 'POST', body: JSON.stringify({ label: newTokenName.trim() }) })
      setCreatedToken(res.token || '')
      setNewTokenName('')
      const list = await api('/api/tokens')
      setTokens(list.tokens || [])
    } catch (err) {
      showToast(err.message || t('Failed to create token'))
    }
  }

  return (
    <div className="stack">
      <div className="page-header">
        <h1 className="page-title">{t('Settings')}</h1>
        <button type="button" className="btn btn-sm" onClick={() => { enterTourSandbox(); nav('/') }}>
          {t('Demo Tour')}
        </button>
      </div>

      <section className="stack-sm">
        <h2 className="subtle" style={{ fontWeight: 700 }}>{t('Account & Sync')}</h2>
        <div className="pref-group">
          {user ? (
            <>
              <div className="pref-row">
                <div>
                  <strong>{user.name || user.username}</strong>
                  <div className="subtle">{user.admin ? t('Server admin') : t('Member')} · {t('Sync')}: {sync.status}</div>
                </div>
                <button type="button" className="btn btn-sm" onClick={() => pushSync()}>{t('Sync now')}</button>
              </div>
              <div className="pref-row">
                <span>{t('Pair phone / Android APK')}</span>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => openSheet('pair-device')}>
                  <Icon name="qr" size={15} />
                  {t('Show QR')}
                </button>
              </div>
              {passkeySupported() && (
                <div className="pref-row" style={{ flexWrap: 'wrap' }}>
                  <div>
                    <span>{t('Passkeys')}</span>
                    <div className="subtle num">{passkeys.length} {t('registered')}</div>
                  </div>
                  <div className="row-wrap">
                    {passkeys.map(pk => (
                      <button
                        key={pk.id}
                        type="button"
                        className="btn btn-sm"
                        title={t('Remove passkey')}
                        onClick={async () => {
                          await api('/api/account/passkeys/delete', { method: 'POST', body: JSON.stringify({ id: pk.id }) })
                          setPasskeys(list => list.filter(x => x.id !== pk.id))
                        }}
                      >
                        {pk.name || 'Passkey'} ×
                      </button>
                    ))}
                    <button type="button" className="btn btn-sm" onClick={addPasskey}>+ {t('Add passkey')}</button>
                  </div>
                </div>
              )}
              <div className="pref-row">
                <span>{t('Sign out')}</span>
                <div className="row" style={{ gap: 6 }}>
                  <button type="button" className="btn btn-sm" onClick={async () => { await logout(); nav('/login') }}>
                    {t('Sign out')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={async () => {
                      if (!window.confirm(t('Permanently delete your server account and all cloud data?'))) return
                      await api('/api/account/delete', { method: 'POST', body: '{}' })
                      await logout()
                      nav('/login')
                    }}
                  >
                    {t('Delete account')}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="pref-row">
              <span>{t('Not signed in to a server')}</span>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => nav('/login')}>{t('Sign in / Pair')}</button>
            </div>
          )}
        </div>
      </section>

      {user && pushState.supported && (
        <section className="stack-sm">
          <h2 className="subtle" style={{ fontWeight: 700 }}>{t('Notifications')}</h2>
          <div className="pref-group">
            <div className="pref-row">
              <span>{t('Web Push notifications')}</span>
              <div className="row" style={{ gap: 6 }}>
                {pushState.subscribed && (
                  <button type="button" className="btn btn-sm" onClick={() => api('/api/push/test', { method: 'POST', body: '{}' }).then(() => showToast(t('Test push sent')))}>
                    {t('Test')}
                  </button>
                )}
                <button type="button" className={'btn btn-sm' + (pushState.subscribed ? '' : ' btn-primary')} onClick={togglePush}>
                  {pushState.subscribed ? t('Disable') : t('Enable')}
                </button>
              </div>
            </div>
            <div className="pref-row">
              <span>{t('Training day nudge')}</span>
              <button
                type="button"
                role="switch"
                aria-checked={!!S.reminder?.nudge}
                className={'sw' + (S.reminder?.nudge ? ' on' : '')}
                onClick={() => update(s => { s.reminder = { ...(s.reminder || {}), nudge: !s.reminder?.nudge } })}
              >
                <span className="knob" />
              </button>
            </div>
          </div>
        </section>
      )}

      <section className="stack-sm">
        <h2 className="subtle" style={{ fontWeight: 700 }}>{t('Appearance & Language')}</h2>
        <div className="pref-group">
          <div className="pref-row">
            <label htmlFor="pref-theme">{t('Theme')}</label>
            <select id="pref-theme" name="theme" className="select" style={{ width: 'auto', minHeight: 36 }} value={S.theme || 'dark'} onChange={e => update(s => { s.theme = e.target.value })}>
              <option value="dark">{t('Dark')}</option>
              <option value="light">{t('Light')}</option>
              <option value="system">{t('System')}</option>
            </select>
          </div>
          <div className="pref-row" style={{ flexWrap: 'wrap' }}>
            <span>{t('Accent color')}</span>
            <div className="row-wrap">
              {Object.entries(ACCENTS).map(([key, hex]) => (
                <button
                  key={key}
                  type="button"
                  className={'swatch' + (S.accent === key ? ' active' : '')}
                  style={{ background: hex }}
                  aria-label={key}
                  onClick={() => update(s => { s.accent = key })}
                />
              ))}
              <input
                id="pref-accent-custom"
                name="accentCustom"
                type="color"
                aria-label={t('Custom accent color')}
                value={S.accentCustom || '#a3e635'}
                onChange={e => update(s => { s.accent = 'custom'; s.accentCustom = e.target.value })}
                style={{ width: 32, height: 32, border: 'none', background: 'none', padding: 0, cursor: 'pointer' }}
              />
            </div>
          </div>
          <div className="pref-row">
            <label htmlFor="pref-lang">{t('Language')}</label>
            <select
              id="pref-lang"
              name="lang"
              className="select"
              style={{ width: 'auto', minHeight: 36 }}
              value={S.lang || 'en'}
              onChange={e => update(s => { s.lang = e.target.value; s.langAuto = false })}
            >
              {Object.entries(LANGS).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
          </div>
          <div className="pref-row">
            <label htmlFor="pref-body">{t('Body map silhouette')}</label>
            <select id="pref-body" name="body" className="select" style={{ width: 'auto', minHeight: 36 }} value={S.body || 'male'} onChange={e => update(s => { s.body = e.target.value })}>
              <option value="male">{t('Male')}</option>
              <option value="female">{t('Female')}</option>
            </select>
          </div>
          <div className="pref-row">
            <label htmlFor="pref-heatmap">{t('Heatmap metric')}</label>
            <select id="pref-heatmap" className="select" style={{ width: 'auto', minHeight: 36 }} value={S.heatmapMetric || 'time'} onChange={e => update(s => { s.heatmapMetric = e.target.value })}>
              <option value="time">{t('Duration')}</option>
              <option value="volume">{t('Volume')}</option>
            </select>
          </div>
        </div>
      </section>

      <section className="stack-sm">
        <h2 className="subtle" style={{ fontWeight: 700 }}>{t('Training')}</h2>
        <div className="pref-group">
          <div className="pref-row">
            <span>{t('Weight unit')}</span>
            <div className="row" style={{ gap: 4 }}>
              {['kg', 'lb'].map(u => (
                <button key={u} type="button" className={'pill-btn' + (S.unit === u ? ' active' : '')} onClick={() => switchUnit(u)}>
                  {u}
                </button>
              ))}
            </div>
          </div>
          <div className="pref-row">
            <span>{t('Effort scale')}</span>
            <div className="row" style={{ gap: 4 }}>
              {['rir', 'rpe'].map(ef => (
                <button key={ef} type="button" className={'pill-btn' + ((S.effort || 'rir') === ef ? ' active' : '')} onClick={() => update(s => { s.effort = ef })}>
                  {ef.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <div className="pref-row">
            <label htmlFor="pref-rest">{t('Default rest (sec)')}</label>
            <input
              id="pref-rest"
              name="restSec"
              type="number"
              min="15"
              max="600"
              step="15"
              className="input"
              style={{ width: 96, minHeight: 36, textAlign: 'center' }}
              value={S.restSec ?? 90}
              onChange={e => update(s => { s.restSec = Math.max(15, Number(e.target.value) || 90) })}
            />
          </div>
          <div className="pref-row">
            <label htmlFor="pref-warmup">{t('Auto warm-ups')}</label>
            <select id="pref-warmup" className="select" style={{ width: 'auto', minHeight: 36 }} value={S.warmupAuto || 'off'} onChange={e => update(s => { s.warmupAuto = e.target.value })}>
              {WARMUP_AUTO.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div className="pref-row">
            <label htmlFor="pref-prog">{t('Default progression')}</label>
            <select id="pref-prog" name="progDefault" className="select" style={{ width: 'auto', minHeight: 36 }} value={S.progDefault || 'linear'} onChange={e => update(s => { s.progDefault = e.target.value })}>
              {POLICIES.map(p => <option key={p} value={p}>{POLICY_NAME[p] || p}</option>)}
            </select>
          </div>
          <div className="pref-row">
            <label htmlFor="pref-1rm">{t('Est. 1RM formula')}</label>
            <select id="pref-1rm" name="oneRmFormula" className="select" style={{ width: 'auto', minHeight: 36 }} value={S.oneRmFormula || 'epley'} onChange={e => update(s => { s.oneRmFormula = e.target.value })}>
              <option value="weighted">{t('Weighted ensemble')}</option>
              {Object.entries(FORMULA_NAMES).map(([k, name]) => <option key={k} value={k}>{name}</option>)}
            </select>
          </div>
          <div className="pref-row">
            <span>{t('Daily readiness prompt')}</span>
            <button
              type="button"
              role="switch"
              aria-checked={S.dailyForm === true}
              className={'sw' + (S.dailyForm === true ? ' on' : '')}
              onClick={() => update(s => { s.dailyForm = s.dailyForm !== true })}
            >
              <span className="knob" />
            </button>
          </div>
          <div className="pref-row">
            <span>{t('Rest chime sound')}</span>
            <button
              type="button"
              role="switch"
              aria-label={t('Rest chime sound')}
              aria-checked={S.sound !== false}
              className={'sw' + (S.sound !== false ? ' on' : '')}
              onClick={() => update(s => { s.sound = s.sound === false })}
            >
              <span className="knob" />
            </button>
          </div>
          <div className="pref-row">
            <span>{t('Standards profile (Sex / Birth year)')}</span>
            <div className="row" style={{ gap: 6 }}>
              <select className="select" style={{ width: 'auto', minHeight: 34 }} value={S.sex || ''} onChange={e => update(s => { s.sex = e.target.value || null })}>
                <option value="">{t('Unset')}</option>
                <option value="male">{t('Male')}</option>
                <option value="female">{t('Female')}</option>
              </select>
              <input
                type="number"
                className="input num"
                placeholder="1995"
                style={{ width: 82, minHeight: 34, textAlign: 'center' }}
                value={S.birthYear || ''}
                onChange={e => update(s => { s.birthYear = Number(e.target.value) || null })}
              />
            </div>
          </div>
        </div>
      </section>

      <EquipmentSettings S={S} update={update} showToast={showToast} />

      <section id="ai-coach" ref={aiSectionRef} className="stack-sm">
        {(() => {
          const [slot1, slot2] = coachSlotsFor(coachCfg)
          const editCfg = editingSlot === 2 ? slot2 : slot1
          const setEditCfg = updater => setCoachCfg(prev => {
            const cur = editingSlot === 2 ? coachSlotsFor(prev)[1] : coachSlotsFor(prev)[0]
            const nextSlot = typeof updater === 'function' ? updater(cur) : updater
            return editingSlot === 2 ? { ...prev, backup: { ...nextSlot } } : { ...prev, ...nextSlot }
          })
          const activeNum = coachCfg.activeSlot === 2 && slot2.provider ? 2 : 1
          return (
            <>
              <div className="row-between">
                <h2 className="subtle" style={{ fontWeight: 700 }}>{t('AI Coach Provider (This device)')}</h2>
                {(slot1.provider || slot2.provider) ? (
                  <span className="pill pill-acc">{t('Active')}: #{activeNum} {coachSlotLabel(activeNum === 2 ? slot2 : slot1)}</span>
                ) : coachStatus?.ready ? (
                  <span className="pill pill-acc">{t('Server AI ready')}: {coachStatus.provider}</span>
                ) : (
                  <span className="pill">{t('Add personal key below')}</span>
                )}
              </div>
              <form
                id="ai-coach-form"
                className="card card-pad stack-sm"
                onSubmit={e => { e.preventDefault(); writeCoachConfig(coachCfg); showToast(t('AI Coach keys saved')) }}
              >
                <p className="subtle" style={{ fontSize: 'var(--text-xs)', margin: 0 }}>
                  {t('Save up to two personal API keys on this device. Your keys talk directly to providers and if the active option fails or hits a limit, Option 2 takes over automatically.')}
                </p>
                <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    {[1, 2].map(num => {
                      const s = num === 2 ? slot2 : slot1
                      const lbl = s.provider ? `${t('Option')} ${num} · ${coachSlotLabel(s)}${s.apiKey ? ' ✓' : ''}` : `${t('Option')} ${num} (${num === 1 ? t('Primary') : t('Backup')})`
                      return (
                        <button
                          key={num}
                          type="button"
                          className={'pill-btn' + (editingSlot === num ? ' active' : '')}
                          onClick={() => { setEditingSlot(num); setCoachModels([]); setCoachTestMsg('') }}
                        >
                          {lbl}
                        </button>
                      )
                    })}
                  </div>
                  {editCfg.provider && activeNum !== editingSlot && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        const next = { ...coachCfg, activeSlot: editingSlot }
                        setCoachCfg(next)
                        writeCoachConfig(next)
                        showToast(`${t('Option')} ${editingSlot} ${t('set as default')}`)
                      }}
                    >
                      {t('Use as default')}
                    </button>
                  )}
                </div>
                <div className="row-wrap" style={{ gap: 6 }}>
                  {COACH_PRESETS.map(p => (
                    <button
                      key={p.id}
                      type="button"
                      className={'pill-btn' + (editCfg.provider === p.provider && (editCfg.baseUrl || '') === p.baseUrl ? ' active' : '')}
                      onClick={() => {
                        setEditCfg(c => ({ ...c, provider: p.provider, baseUrl: p.baseUrl, model: p.model }))
                        setCoachModels([])
                        setCoachTestMsg('')
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="grid-2">
                  <select
                    id="coach-provider"
                    name="coachProvider"
                    aria-label={t('AI Provider')}
                    className="select"
                    value={editCfg.provider}
                    onChange={e => {
                      setEditCfg(c => ({ ...c, provider: e.target.value, baseUrl: '' }))
                      setCoachModels([])
                      setCoachTestMsg('')
                    }}
                  >
                    {COACH_PROVIDERS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </select>
                  <input
                    id="coach-model"
                    name="coachModel"
                    type="text"
                    list="coach-models-list"
                    aria-label={t('AI Model')}
                    className="input"
                    placeholder={providerMetaFor(editCfg)?.model || t('Model (optional)')}
                    value={editCfg.model}
                    onChange={e => setEditCfg(c => ({ ...c, model: e.target.value }))}
                  />
                  <datalist id="coach-models-list">
                    {coachModels.map(m => <option key={m} value={m} />)}
                  </datalist>
                </div>
                {editCfg.provider === 'compatible' && (
                  <input
                    id="coach-base-url"
                    name="coachBaseUrl"
                    type="url"
                    aria-label={t('Endpoint URL')}
                    className="input"
                    placeholder="https://api.groq.com/openai/v1 or http://127.0.0.1:11434/v1"
                    value={editCfg.baseUrl}
                    onChange={e => setEditCfg(c => ({ ...c, baseUrl: e.target.value }))}
                  />
                )}
                {editCfg.provider && (
                  <div className="stack-sm" style={{ gap: 4 }}>
                    <input
                      id="coach-api-key"
                      name="coachApiKey"
                      type="password"
                      autoComplete="off"
                      aria-label={t('API Key')}
                      className="input"
                      placeholder={providerMetaFor(editCfg)?.keyPlaceholder || t('API Key (stored locally on this device)')}
                      value={editCfg.apiKey}
                      onChange={e => setEditCfg(c => ({ ...c, apiKey: e.target.value }))}
                    />
                    {providerMetaFor(editCfg)?.keyUrl && (
                      <a
                        href={providerMetaFor(editCfg).keyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="subtle"
                        style={{ fontSize: 'var(--text-xs)', textDecoration: 'underline' }}
                      >
                        {t('Get a key from')} {providerMetaFor(editCfg).label} ↗
                      </a>
                    )}
                  </div>
                )}
                {coachModels.length > 0 && (
                  <div className="row" style={{ gap: 8 }}>
                    <label htmlFor="coach-model-select" className="subtle" style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap' }}>{t('Detected models')}</label>
                    <select
                      id="coach-model-select"
                      name="coachModelSelect"
                      className="select"
                      value={editCfg.model}
                      onChange={e => setEditCfg(c => ({ ...c, model: e.target.value }))}
                    >
                      <option value="">{t('Use default model')}</option>
                      {coachModels.map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </div>
                )}
                {coachTestMsg && (
                  <div className="subtle" style={{ fontSize: 'var(--text-xs)', color: coachTestMsg.startsWith('Error:') ? 'var(--danger-ink)' : 'var(--accent-ink)' }}>
                    {coachTestMsg}
                  </div>
                )}
                <div className="row-wrap" style={{ gap: 8 }}>
                  <button type="submit" className="btn btn-sm btn-primary">
                    {t('Save Coach config')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={coachTesting}
                    onClick={async () => {
                      setCoachTesting(true)
                      setCoachTestMsg('')
                      try {
                        writeCoachConfig(coachCfg)
                        const check = await testCoachConnection({ cfg: editCfg, user })
                        let models = check.models || []
                        if (!models.length) {
                          const m = await listCoachModels({ cfg: editCfg, user }).catch(() => ({ models: [] }))
                          models = m.models || []
                        }
                        setCoachModels(models)
                        if (!editCfg.model && (check.defaultModel || models[0])) {
                          const nextModel = check.defaultModel || models[0]
                          setEditCfg(c => ({ ...c, model: nextModel }))
                        }
                        setCoachTestMsg(`${t('Option')} ${editingSlot} ${t('Connected')}: ${check.version || check.provider} (${models.length} ${t('models')})`)
                        showToast(t('AI connection verified'))
                      } catch (ex) {
                        setCoachTestMsg(`Error: ${ex.message || t('Connection failed')}`)
                      } finally {
                        setCoachTesting(false)
                      }
                    }}
                  >
                    {coachTesting ? t('Testing…') : t('Test & Load Models')}
                  </button>
                  {editCfg.provider && (
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() => {
                        const emptySlot = { provider: '', model: '', baseUrl: '', apiKey: '' }
                        const next = editingSlot === 2
                          ? { ...coachCfg, backup: emptySlot, activeSlot: 1 }
                          : { ...coachCfg, ...emptySlot, activeSlot: slot2.provider ? 2 : 1 }
                        setCoachCfg(next)
                        writeCoachConfig(next)
                        setCoachModels([])
                        setCoachTestMsg('')
                        showToast(`${t('Cleared Option')} ${editingSlot}`)
                      }}
                    >
                      {t('Clear Option')}
                    </button>
                  )}
                </div>
              </form>
            </>
          )
        })()}
      </section>

      <section className="stack-sm">
        <h2 className="subtle" style={{ fontWeight: 700 }}>{t('Backups & Data')}</h2>
        <div className="pref-group">
          <div className="pref-row">
            <span>{t('Full JSON backup')}</span>
            <div className="row" style={{ gap: 6 }}>
              <button type="button" className="btn btn-sm" onClick={handleExportJson}>{t('Export')}</button>
              <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                {t('Restore')}
                <input type="file" accept=".json,application/json" hidden onChange={handleImportJson} />
              </label>
            </div>
          </div>
          <div className="pref-row">
            <span>{t('Export workout log CSV')}</span>
            <div className="row" style={{ gap: 6 }}>
              <button type="button" className="btn btn-sm" onClick={handleExportCsv}>CSV</button>
              {user && (
                <a className="btn btn-sm" href={apiUrl('/api/data/calendar.ics')} download="ironvault-workouts.ics">.ICS</a>
              )}
            </div>
          </div>
          <div className="pref-row">
            <span>{t('Reset all profile data')}</span>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={() => {
                if (window.confirm(t('Reset all routines, workouts, and settings on this profile?'))) {
                  resetAllData()
                  showToast(t('Profile reset'))
                }
              }}
            >
              {t('Reset')}
            </button>
          </div>
        </div>
      </section>

      {user && (
        <section className="stack-sm">
          <h2 className="subtle" style={{ fontWeight: 700 }}>{t('MCP & API Tokens')}</h2>
          <div className="card card-pad stack-sm">
            <form onSubmit={createApiToken} className="row" style={{ gap: 8 }}>
              <input type="text" className="input" placeholder={t('Token label (e.g. Claude MCP)')} value={newTokenName} onChange={e => setNewTokenName(e.target.value)} />
              <button type="submit" className="btn btn-primary">{t('Create')}</button>
            </form>
            {createdToken && (
              <div className="card-subtle card-pad" style={{ wordBreak: 'break-all', fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)' }}>
                {createdToken}
              </div>
            )}
            {tokens.filter(tk => !tk.revoked_at).map(tk => (
              <div key={tk.id} className="row-between">
                <span>{tk.label || tk.name}</span>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={async () => {
                    await api('/api/tokens/revoke', { method: 'POST', body: JSON.stringify({ id: tk.id }) })
                    setTokens(prev => prev.filter(x => x.id !== tk.id))
                  }}
                >
                  {t('Revoke')}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {user?.admin && (
        <AdminSettings
          user={user}
          users={users}
          setUsers={setUsers}
          invites={invites}
          setInvites={setInvites}
          showToast={showToast}
        />
      )}
    </div>
  )
}
