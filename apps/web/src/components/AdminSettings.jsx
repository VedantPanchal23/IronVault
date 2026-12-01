import { useState } from 'react'
import { api } from '../lib/api.js'
import { t } from '../lib/i18n.js'
import Icon from './Icon.jsx'

export default function AdminSettings({ user, users, setUsers, invites, setInvites, showToast }) {
  const [auditEvents, setAuditEvents] = useState([])
  const [showAudit, setShowAudit] = useState(false)

  const refreshAdmin = async () => {
    const [u, i] = await Promise.all([api('/api/admin/users'), api('/api/admin/invites')])
    setUsers(u.users || [])
    setInvites(i.invites || [])
  }

  const createInvite = async () => {
    try {
      await api('/api/admin/invites/new', { method: 'POST', body: '{}' })
      await refreshAdmin()
      showToast(t('Invite created'))
    } catch (err) {
      showToast(err.message || t('Failed'))
    }
  }

  const revokeInvite = async code => {
    try {
      await api('/api/admin/invites/revoke', { method: 'POST', body: JSON.stringify({ code }) })
      await refreshAdmin()
      showToast(t('Invite revoked'))
    } catch (err) {
      showToast(err.message || t('Failed'))
    }
  }

  const toggleDisable = async u => {
    try {
      await api('/api/admin/user/disable', { method: 'POST', body: JSON.stringify({ uid: u.id, disabled: !u.disabled }) })
      await refreshAdmin()
      showToast(u.disabled ? t('User enabled') : t('User disabled'))
    } catch (err) {
      showToast(err.message || t('Failed'))
    }
  }

  const toggleRole = async u => {
    try {
      await api('/api/admin/user/role', { method: 'POST', body: JSON.stringify({ uid: u.id, admin: !u.admin }) })
      await refreshAdmin()
      showToast(t('Role updated'))
    } catch (err) {
      showToast(err.message || t('Failed'))
    }
  }

  const deleteUser = async u => {
    if (!window.confirm(t('Permanently delete user {0} and their data?', u.name))) return
    try {
      await api('/api/admin/user/delete', { method: 'POST', body: JSON.stringify({ uid: u.id }) })
      await refreshAdmin()
      showToast(t('User deleted'))
    } catch (err) {
      showToast(err.message || t('Failed'))
    }
  }

  const toggleAudit = async () => {
    if (!showAudit) {
      try {
        const res = await api('/api/admin/audit')
        setAuditEvents(res.events || [])
      } catch { /* ignore */ }
    }
    setShowAudit(v => !v)
  }

  return (
    <section className="stack-sm">
      <div className="row-between">
        <h2 className="subtle" style={{ fontWeight: 700 }}>{t('Server Admin')}</h2>
        <div className="row" style={{ gap: 6 }}>
          <button type="button" className="btn btn-sm" onClick={toggleAudit}>
            {showAudit ? t('Hide audit') : t('Audit log')}
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={createInvite}>+ {t('New Invite')}</button>
        </div>
      </div>

      <div className="card card-pad stack-sm">
        <div className="subtle">{t('Users')} ({users.length})</div>
        {users.map(u => (
          <div key={u.id} className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
            <div>
              <strong>{u.name}</strong> · <span className="subtle">{u.owner ? t('Owner') : u.admin ? t('Admin') : t('Member')}</span>
              <div className="subtle num">{u.workouts || 0} {t('workouts')} · {u.passkeys || 0} {t('passkeys')}</div>
            </div>
            <div className="row" style={{ gap: 4 }}>
              <span className={'pill' + (u.disabled ? '' : ' pill-ok')}>{u.disabled ? t('Disabled') : t('Active')}</span>
              {!u.owner && (
                <>
                  <button type="button" className="btn btn-sm" onClick={() => toggleDisable(u)}>
                    {u.disabled ? t('Enable') : t('Disable')}
                  </button>
                  {user.owner && (
                    <button type="button" className="btn btn-sm" onClick={() => toggleRole(u)}>
                      {u.admin ? t('Demote') : t('Make admin')}
                    </button>
                  )}
                  <button type="button" className="icon-btn" aria-label={t('Delete user')} onClick={() => deleteUser(u)}>
                    <Icon name="trash" size={15} />
                  </button>
                </>
              )}
            </div>
          </div>
        ))}

        {invites.length > 0 && (
          <>
            <div className="subtle" style={{ marginTop: 6 }}>{t('Invites')}</div>
            {invites.map(inv => (
              <div key={inv.id || inv.code} className="row-between">
                <code style={{ fontFamily: 'var(--font-mono)' }}>{inv.code}</code>
                <div className="row" style={{ gap: 6 }}>
                  <span className="subtle">{inv.revoked ? t('Revoked') : inv.used_by || inv.used ? t('Used') : t('Open')}</span>
                  {!inv.revoked && !inv.used_by && !inv.used && (
                    <button type="button" className="btn btn-sm btn-danger" onClick={() => revokeInvite(inv.code)}>
                      {t('Revoke')}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </>
        )}

        {showAudit && (
          <div className="stack-sm" style={{ marginTop: 8 }}>
            <div className="subtle">{t('Recent audit events')}</div>
            {auditEvents.slice(0, 20).map(ev => (
              <div key={ev.id} className="card-subtle" style={{ padding: '6px 8px', fontSize: 'var(--text-xs)' }}>
                <strong>{ev.event}</strong> · <span className="subtle">{new Date(ev.ts).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
