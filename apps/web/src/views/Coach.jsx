import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { DAYN, EXIDX, buildPlannedEntry, fatiguedMuscles, fmtVol, MUSCLE_NAME, streakInfo, todayISO, uid } from '@ironvault/core'
import { insightsFor } from '@ironvault/core/coach-insights.js'
import { applyAdapt } from '@ironvault/core/coach-adapt.js'
import { builtinIndex, entryToBundle } from '@ironvault/core/coach/routine-library.js'
import { lastBW } from '@ironvault/core/history.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { api } from '../lib/api.js'
import { applyCoachReview, coachSlotLabel, coachSlotsFor, readCoachConfig, runCoachRequest, runnableSlotsFor, writeCoachConfig } from '../lib/coach-config.js'
import { importPlanBundle } from '../lib/plan-share.js'
import { t } from '../lib/i18n.js'
import Icon from '../components/Icon.jsx'

const STARTER_CHIPS = [
  { kind: 'create', label: '5-day PPL + Upper/Lower', text: 'Build a 5-day Push, Pull, Legs, Upper, Lower plan matching my equipment' },
  { kind: 'ask', label: 'Weak muscle check', text: 'Which muscle groups are getting less weekly volume right now?' },
  { kind: 'ask', label: 'Break bench plateau', text: 'How should I break a plateau on my main pressing lift?' },
  { kind: 'review', label: 'Review current plan', text: 'Review my recent sessions and suggest improvements if stalled' },
]

export default function Coach() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const user = useStore(s => s.user)
  const update = useStore(s => s.update)
  const showToast = useUI(s => s.showToast)

  const [status, setStatus] = useState(null)
  const [kind, setKind] = useState('ask')
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [applyWeek, setApplyWeek] = useState(true)
  const [localCfg, setLocalCfg] = useState(() => readCoachConfig())

  useEffect(() => {
    if (!user) return
    api('/api/coach/status').then(setStatus).catch(() => setStatus(null))
  }, [user])

  const insights = insightsFor(S)
  const streak = streakInfo(S)
  const fatigued = fatiguedMuscles(S.workouts || [], Date.now())
  const messages = S.coach?.chat || []
  const [slot1, slot2] = coachSlotsFor(localCfg)
  const readyList = runnableSlotsFor(localCfg, user)
  const providerReady = readyList.length > 0 || (!slot1.provider && !slot2.provider && !!user && !!status?.ready)
  const activeOption = readyList[0] || null

  const submitPrompt = async (textOverride, kindOverride) => {
    const text = String(textOverride ?? prompt).trim()
    const reqKind = kindOverride || kind
    if (!text || busy) return
    setErr('')
    if (textOverride == null) setPrompt('')
    const userMsg = { id: uid(), role: 'user', kind: 'text', text }
    update(s => {
      s.coach = { ...(s.coach || {}), chat: [...(s.coach?.chat || []), userMsg].slice(-40) }
    })
    setBusy(true)
    try {
      const res = await runCoachRequest({ state: S, kind: reqKind, question: text, cfg: localCfg, user })
      const proposal = res.result || res.proposal || null
      const replyText = res.reading
        || proposal?.answer
        || proposal?.summary
        || proposal?.reading
        || res.reply
        || res.text
        || ''
      const resKind = res.kind || reqKind
      const hasProposal = !!(proposal?.bundle?.routines?.length || proposal?.changes?.length || proposal?.actions?.length)
      const replyMsg = {
        id: uid(),
        role: 'coach',
        kind: res.nochange ? 'nochange' : hasProposal ? 'proposal' : 'text',
        text: replyText,
        proposal,
        resKind,
        ...(res.fallbackFrom ? { note: `${res.fallbackFrom} unavailable -> ${res.slotLabel || res.provider}` } : {}),
      }
      update(s => {
        s.coach = { ...(s.coach || {}), chat: [...(s.coach?.chat || []), replyMsg].slice(-40) }
      })
    } catch (ex) {
      setErr(ex.message || t('Coach request failed'))
    } finally {
      setBusy(false)
    }
  }

  const applyProposal = msg => {
    const bundle = msg?.proposal?.bundle
    if (bundle?.routines?.length) {
      update(s => {
        const res = importPlanBundle(s, bundle)
        s.routines = [...(s.routines || []), ...res.addedRoutines]
        if (res.addedCustom.length) s.customEx = [...(s.customEx || []), ...res.addedCustom]
        if (applyWeek && bundle.week && Object.keys(bundle.week).length) {
          const addedByOld = new Map()
          bundle.routines.forEach((orig, idx) => {
            if (orig.id && res.addedRoutines[idx]?.id) addedByOld.set(orig.id, res.addedRoutines[idx].id)
          })
          const nextWeek = { ...(s.week || {}) }
          Object.entries(bundle.week).forEach(([d, rid]) => {
            if (addedByOld.has(rid)) nextWeek[d] = addedByOld.get(rid)
          })
          s.week = nextWeek
        }
      })
      showToast(t('Added {0} routines to Plan', bundle.routines.length))
      nav('/plan')
      return
    }
    if (msg?.proposal?.changes?.length && msg?.resKind === 'review') {
      update(s => {
        applyCoachReview(s, msg.proposal.changes)
      })
      showToast(t('Applied {0} plan updates', msg.proposal.changes.length))
      nav('/plan')
      return
    }
    if (msg?.proposal?.changes?.length && S.active) {
      update(s => {
        applyAdapt(s, { ...msg.proposal, kind: 'adapt' }, msg.proposal.changes.map(c => c.id))
      })
      showToast(t('Applied adaptation to active workout'))
      nav('/workout')
    }
  }

  const runAction = act => {
    if (act.type === 'import') {
      const entry = builtinIndex().find(e => e.id === act.libraryId)
      if (!entry) return
      const bundle = entryToBundle(entry)
      applyProposal({ proposal: { bundle } })
    } else if (act.type === 'workout') {
      if (S.active && !window.confirm(t('Replace your current active workout with this session?'))) return
      const bw = lastBW(S)
      update(s => {
        s.active = {
          id: uid(),
          d: todayISO(),
          start: Date.now(),
          name: act.name || 'Coach Workout',
          bw: bw?.w || null,
          entries: (act.items || []).map(it => ({ id: it.id, ...buildPlannedEntry(s, it, null) })),
        }
      })
      nav('/workout')
    } else if (act.type === 'start') {
      const r = (S.routines || []).find(x => x.id === act.routineId)
      if (!r) return
      if (S.active && !window.confirm(t('Replace your current active workout with this routine?'))) return
      const bw = lastBW(S)
      update(s => {
        s.active = {
          id: uid(),
          d: todayISO(),
          start: Date.now(),
          routineId: r.id,
          routineIds: [r.id],
          name: r.name,
          bw: bw?.w || null,
          entries: (r.ex || []).map(cfg => ({ id: cfg.id, rid: r.id, ...buildPlannedEntry(s, cfg, r) })),
        }
      })
      nav('/workout')
    } else if (act.type === 'note' && act.text) {
      update(s => {
        s.coach = { ...(s.coach || {}), notes: [...(s.coach?.notes || []), { id: uid(), text: act.text, at: Date.now() }].slice(-20) }
      })
      showToast(t('Saved coach note'))
    } else if (act.type === 'exercise' && act.name) {
      update(s => {
        s.customEx = [...(s.customEx || []), { id: 'cx_' + uid().slice(0, 8), n: act.name, bp: act.bp || 'full body', eq: 'body weight', ...(act.mode === 'time' ? { time: true } : {}) }]
      })
      showToast(t('Added custom exercise: {0}', act.name))
    } else if (act.type === 'show' && act.exId) {
      showToast(EXIDX[act.exId]?.n || act.name || act.exId)
      nav('/exercises')
    }
  }

  return (
    <div className="stack">
      <div className="page-header">
        <h1 className="page-title">{t('Coach')}</h1>
        <div className="row-wrap" style={{ gap: 6 }}>
          {readyList.length > 1 ? (
            [1, 2].map(num => {
              const s = num === 2 ? slot2 : slot1
              const active = activeOption?.slot === num
              return (
                <button
                  key={num}
                  type="button"
                  className={'pill-btn' + (active ? ' active' : '')}
                  onClick={() => {
                    const next = { ...localCfg, activeSlot: num }
                    setLocalCfg(next)
                    writeCoachConfig(next)
                  }}
                >
                  {num}: {coachSlotLabel(s)}
                </button>
              )
            })
          ) : (activeOption || status?.provider) && (
            <span className="pill pill-acc">
              {activeOption ? activeOption.label : status.provider}
              {(activeOption?.cfg?.model || status?.model) ? ` · ${activeOption?.cfg?.model || status.model}` : ''}
            </span>
          )}
          <button type="button" className="btn btn-sm" onClick={() => nav('/settings?focus=ai')}>{t('Configure')}</button>
        </div>
      </div>

      <div className="card card-pad stack-sm">
        <h2 style={{ fontSize: 'var(--text-base)', fontWeight: 700 }}>{t('Automatic training read')}</h2>
        <div className="grid-2">
          <div className="card-subtle card-pad">
            <div className="subtle">{t('Last 12 weeks')}</div>
            <div className="num" style={{ fontWeight: 800, fontSize: 'var(--text-lg)' }}>
              {insights.sessions} {t('sessions')} · {fmtVol(insights.volume || 0, S.unit)}
            </div>
          </div>
          <div className="card-subtle card-pad">
            <div className="subtle">{t('Consistency & Recovery')}</div>
            <div style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>
              {t('{0}-week streak', streak.current)} · {fatigued.length ? t('Recovering: {0}', fatigued.slice(0, 3).map(m => MUSCLE_NAME[m] || m).join(', ')) : t('Fresh across all groups')}
            </div>
          </div>
        </div>
        {(insights.strength || []).length > 0 && (
          <div className="row-wrap" style={{ marginTop: 4 }}>
            {insights.strength.slice(0, 4).map(st => (
              <span key={st.id} className="pill pill-acc num">
                {st.name}: {st.delta > 0 ? '+' : ''}{st.delta} {S.unit}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="card card-pad stack">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
          <div className="row-wrap" style={{ gap: 4 }}>
            {[
              ['ask', 'Ask'],
              ['review', 'Review Plan'],
              ['create', 'Build Plan'],
              ...(S.active ? [['adapt', 'Adapt Workout']] : []),
            ].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                className={'pill-btn' + (kind === k ? ' active' : '')}
                onClick={() => setKind(k)}
              >
                {t(lbl)}
              </button>
            ))}
          </div>
          {messages.length > 0 && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => update(s => { s.coach = { ...(s.coach || {}), chat: [] } })}>
              {t('Clear')}
            </button>
          )}
        </div>

        {!providerReady ? (
          <div className="stack-sm">
            <p className="muted" style={{ margin: 0 }}>
              {t('Paste your own free API key (Google Gemini, Groq, OpenRouter, or local Ollama) in Settings. Your personal key stays only on this device — never saved on the host server.')}
            </p>
            <div className="row-wrap" style={{ gap: 8 }}>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => nav('/settings?focus=ai')}>
                {t('Add Free AI Key in Settings')}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="row-wrap" style={{ gap: 6 }}>
              {STARTER_CHIPS.map(ch => (
                <button
                  key={ch.label}
                  type="button"
                  className="pill-btn"
                  disabled={busy}
                  onClick={() => { setKind(ch.kind); submitPrompt(ch.text, ch.kind) }}
                >
                  {t(ch.label)}
                </button>
              ))}
            </div>

            <div className="chat-thread">
              {messages.length === 0 && (
                <p className="subtle">{t('Ask about plateau fixes, volume distribution, deload timing, or request a new routine.')}</p>
              )}
              {messages.map(m => {
                const isUser = m.role === 'user'
                const bundle = m.proposal?.bundle
                const changes = m.proposal?.changes
                const actions = m.proposal?.actions
                const canApplyBundle = !!bundle?.routines?.length
                const canApplyReview = !!changes?.length && m.resKind === 'review'
                const canApplyAdapt = !!changes?.length && m.resKind === 'adapt' && !!S.active
                return (
                  <div key={m.id} className={`chat-msg ${isUser ? 'user' : 'assistant'}`}>
                    {m.note && <div className="subtle" style={{ fontSize: 'var(--text-xs)', marginBottom: 4 }}>{m.note}</div>}
                    <div style={{ whiteSpace: 'pre-wrap' }}>{m.text}</div>

                    {bundle?.routines?.length > 0 && (
                      <div className="stack-sm" style={{ gap: 6, marginTop: 8 }}>
                        <div className="row-wrap" style={{ gap: 4 }}>
                          {bundle.routines.map((r, idx) => (
                            <span key={r.id || idx} className="pill">{r.name} ({r.ex?.length || 0})</span>
                          ))}
                        </div>
                        {bundle.week && Object.keys(bundle.week).length > 0 && (
                          <label className="row" style={{ gap: 6, fontSize: 'var(--text-xs)' }}>
                            <input type="checkbox" checked={applyWeek} onChange={e => setApplyWeek(e.target.checked)} />
                            <span>
                              {t('Schedule')}: {Object.entries(bundle.week).map(([d, rid]) => {
                                const r = bundle.routines.find(x => x.id === rid)
                                return r ? `${DAYN[+d] || d} ${r.name}` : null
                              }).filter(Boolean).join(', ')}
                            </span>
                          </label>
                        )}
                      </div>
                    )}

                    {changes?.length > 0 && (
                      <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 'var(--text-xs)' }}>
                        {changes.map(c => (
                          <li key={c.id}>{c.type}: {c.why}</li>
                        ))}
                      </ul>
                    )}

                    {(canApplyBundle || canApplyReview || canApplyAdapt) && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        style={{ marginTop: 8 }}
                        onClick={() => applyProposal(m)}
                      >
                        {canApplyBundle ? t('Apply Plan to Vault') : canApplyReview ? t('Apply Plan Changes') : t('Apply Adaptation')}
                      </button>
                    )}

                    {actions?.length > 0 && (
                      <div className="row-wrap" style={{ gap: 6, marginTop: 8 }}>
                        {actions.map((act, i) => (
                          <button key={i} type="button" className="btn btn-sm btn-primary" onClick={() => runAction(act)}>
                            {act.type === 'import' ? `${t('Import')}: ${act.title}`
                              : act.type === 'workout' ? `${t('Start')}: ${act.name}`
                              : act.type === 'start' ? t('Start Routine')
                              : act.type === 'note' ? t('Save Note')
                              : act.type === 'exercise' ? `${t('Add')}: ${act.name}`
                              : act.name || act.type}
                          </button>
                        ))}
                      </div>
                    )}

                    {m.proposal?.sources?.length > 0 && (
                      <div className="row-wrap" style={{ gap: 6, marginTop: 6 }}>
                        {m.proposal.sources.map((src, i) => (
                          <a key={i} href={src.url} target="_blank" rel="noopener noreferrer" className="subtle" style={{ fontSize: 'var(--text-xs)', textDecoration: 'underline' }}>
                            {src.title || src.url}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            {err && <div style={{ color: 'var(--danger-ink)', fontSize: 'var(--text-sm)' }}>{err}</div>}

            <form onSubmit={e => { e.preventDefault(); submitPrompt() }} className="row" style={{ gap: 8 }}>
              <input
                type="text"
                className="input"
                placeholder={t('Ask your coach…')}
                value={prompt}
                onChange={e => setPrompt(e.target.value)}
                disabled={busy}
              />
              <button type="submit" className="btn btn-primary" disabled={busy || !prompt.trim()}>
                <Icon name="coach" size={16} />
                {busy ? t('Thinking…') : t('Ask')}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  )
}
