import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { api } from '../lib/api.js'
import { createPasskeyCredential, getPasskeyAssertion, passkeySupported } from '../lib/passkey.js'
import { t } from '../lib/i18n.js'
import BrandLogo from '../components/BrandLogo.jsx'
import Icon from '../components/Icon.jsx'

export default function Login() {
  const nav = useNavigate()
  const config = useStore(s => s.config)
  const setSessionUser = useStore(s => s.setSessionUser)
  const redeemPairCode = useStore(s => s.redeemPairCode)
  const enterGuest = useStore(s => s.enterGuest)
  const loadDemo = useStore(s => s.loadDemo)
  const showToast = useUI(s => s.showToast)

  const [tab, setTab] = useState('signin')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [invite, setInvite] = useState('')
  const [serverUrl, setServerUrl] = useState(typeof window !== 'undefined' ? window.location.origin : '')
  const [pairCode, setPairCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const handlePasswordAuth = async e => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      const endpoint = tab === 'register' ? '/api/register/password' : '/api/login/password'
      const body = tab === 'register'
        ? { name: username.trim(), password, ...(invite.trim() ? { code: invite.trim() } : {}) }
        : { name: username.trim(), password }
      const data = await api(endpoint, { method: 'POST', body: JSON.stringify(body) })
      await setSessionUser(data.user)
      showToast(tab === 'register' ? t('Account ready') : t('Signed in'))
      nav('/')
    } catch (ex) {
      setErr(ex.message || t('Authentication failed'))
    } finally {
      setBusy(false)
    }
  }

  const handlePasskeyLogin = async () => {
    if (!passkeySupported()) {
      setErr(t('Passkeys are not supported in this browser.'))
      return
    }
    setErr('')
    setBusy(true)
    try {
      const { options, token } = await api('/api/login/options', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim() }),
      })
      const response = await getPasskeyAssertion(options)
      const res = await api('/api/login/verify', {
        method: 'POST',
        body: JSON.stringify({ token, response }),
      })
      await setSessionUser(res.user)
      showToast(t('Signed in with passkey'))
      nav('/')
    } catch (ex) {
      setErr(ex.message || t('Passkey sign-in failed'))
    } finally {
      setBusy(false)
    }
  }

  const handlePasskeyRegister = async () => {
    if (!passkeySupported()) {
      setErr(t('Passkeys are not supported in this browser.'))
      return
    }
    const clean = username.trim()
    if (!clean) {
      setErr(t('Enter a username first.'))
      return
    }
    setErr('')
    setBusy(true)
    try {
      const { options, token } = await api('/api/register/options', {
        method: 'POST',
        body: JSON.stringify({ name: clean, ...(invite.trim() ? { code: invite.trim() } : {}) }),
      })
      const response = await createPasskeyCredential(options)
      const res = await api('/api/register/verify', {
        method: 'POST',
        body: JSON.stringify({ token, response }),
      })
      await setSessionUser(res.user)
      showToast(t('Account ready with passkey'))
      nav('/')
    } catch (ex) {
      setErr(ex.message || t('Passkey registration failed'))
    } finally {
      setBusy(false)
    }
  }

  const handlePair = async e => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      await redeemPairCode(serverUrl, pairCode)
      showToast(t('Device paired to server'))
      nav('/')
    } catch (ex) {
      setErr(ex.message || t('Pairing failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ minHeight: '85dvh', display: 'grid', placeItems: 'center', padding: '16px 0' }}>
      <div className="card card-pad stack" style={{ width: '100%', maxWidth: 430 }}>
        <div className="row-between">
          <BrandLogo size={34} />
          <span className="pill pill-acc">v2.0</span>
        </div>

        <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>
          {t('Self-hosted strength ledger, smart progression, plate calculator, and friends hub.')}
        </p>

        <div className="row-wrap" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'signin'} className={'pill-btn' + (tab === 'signin' ? ' active' : '')} onClick={() => { setTab('signin'); setErr('') }}>
            {t('Sign in')}
          </button>
          <button type="button" role="tab" aria-selected={tab === 'register'} className={'pill-btn' + (tab === 'register' ? ' active' : '')} onClick={() => { setTab('register'); setErr('') }}>
            {t('Create account')}
          </button>
          <button type="button" role="tab" aria-selected={tab === 'pair'} className={'pill-btn' + (tab === 'pair' ? ' active' : '')} onClick={() => { setTab('pair'); setErr('') }}>
            {t('Pair device')}
          </button>
        </div>

        {err && (
          <div className="card-subtle card-pad" style={{ background: 'var(--danger-soft)', color: 'var(--danger-ink)', fontSize: 'var(--text-sm)' }} role="alert">
            {err}
          </div>
        )}

        {tab === 'pair' ? (
          <form onSubmit={handlePair} className="stack-sm">
            <div className="field">
              <label className="field-label" htmlFor="login-server-url">{t('Server URL')}</label>
              <input
                id="login-server-url"
                name="serverUrl"
                type="url"
                className="input"
                value={serverUrl}
                onChange={e => setServerUrl(e.target.value)}
                placeholder="https://gym.example.com"
                required
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="login-pair-code">{t('Pairing code')}</label>
              <input
                id="login-pair-code"
                name="pairCode"
                type="text"
                className="input"
                value={pairCode}
                onChange={e => setPairCode(e.target.value.toUpperCase())}
                placeholder="ABCD-1234"
                required
              />
            </div>
            <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
              <Icon name="qr" size={16} />
              {busy ? t('Connecting…') : t('Connect device')}
            </button>
          </form>
        ) : (
          <form onSubmit={handlePasswordAuth} className="stack-sm">
            <div className="field">
              <label className="field-label" htmlFor="login-username">{t('Username')}</label>
              <input
                id="login-username"
                name="username"
                type="text"
                className="input"
                autoComplete="username"
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="alex"
                required
              />
            </div>
            {config.password_login !== false && (
              <div className="field">
                <label className="field-label" htmlFor="login-password">{t('Password')}</label>
                <input
                  id="login-password"
                  name="password"
                  type="password"
                  className="input"
                  autoComplete={tab === 'register' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  minLength={tab === 'register' ? 10 : 1}
                  required
                />
              </div>
            )}
            {tab === 'register' && (
              <div className="field">
                <label className="field-label" htmlFor="login-invite">{t('Invite code (if server requires it)')}</label>
                <input
                  id="login-invite"
                  name="inviteCode"
                  type="text"
                  className="input"
                  value={invite}
                  onChange={e => setInvite(e.target.value)}
                  placeholder={t('First user needs none')}
                />
              </div>
            )}
            <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
              {busy ? t('Working…') : (tab === 'register' ? t('Create account') : t('Sign in'))}
            </button>
            {tab === 'signin' && passkeySupported() && (
              <button type="button" className="btn btn-block" disabled={busy} onClick={handlePasskeyLogin}>
                <Icon name="shield" size={16} />
                {t('Sign in with Passkey')}
              </button>
            )}
            {tab === 'register' && passkeySupported() && (
              <button type="button" className="btn btn-block" disabled={busy} onClick={handlePasskeyRegister}>
                <Icon name="shield" size={16} />
                {t('Create with Passkey')}
              </button>
            )}
          </form>
        )}

        <div className="divider" style={{ borderTop: '1px solid var(--line)', margin: '4px 0' }} />

        <div className="grid-2">
          <button
            type="button"
            className="btn"
            onClick={() => {
              enterGuest()
              nav('/')
            }}
          >
            {t('Use locally')}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              loadDemo()
              showToast(t('Demo profile loaded'))
              nav('/')
            }}
          >
            <Icon name="coach" size={15} />
            {t('Try Demo')}
          </button>
        </div>
      </div>
    </div>
  )
}
