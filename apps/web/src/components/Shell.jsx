import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { EXIDX } from '@ironvault/core'
import { exerciseNameFor, t } from '../lib/i18n.js'
import BrandLogo from './BrandLogo.jsx'
import Icon from './Icon.jsx'
import SyncBanner from './SyncBanner.jsx'
import RestTimer from './RestTimer.jsx'
import Toast from './Toast.jsx'
import ExerciseVisual from './ExerciseVisual.jsx'

const RAIL_LINKS = [
  { to: '/', icon: 'home', label: 'Home' },
  { to: '/plan', icon: 'calendar', label: 'Plan' },
  { to: '/stats', icon: 'stats', label: 'Stats' },
  { to: '/history', icon: 'history', label: 'History' },
  { to: '/library', icon: 'library', label: 'Exercises' },
  { to: '/friends', icon: 'friends', label: 'Friends' },
  { to: '/coach', icon: 'coach', label: 'Coach' },
  { to: '/settings', icon: 'settings', label: 'Settings' },
]

const MOBILE_TABS = [
  { to: '/', icon: 'home', label: 'Home' },
  { to: '/plan', icon: 'calendar', label: 'Plan' },
  { to: '/stats', icon: 'stats', label: 'Stats' },
  { to: '/library', icon: 'library', label: 'Library' },
  { to: '/friends', icon: 'friends', label: 'Friends' },
]

export default function Shell({ children, sheetsNode = null }) {
  const { pathname } = useLocation()
  const nav = useNavigate()
  const user = useStore(s => s.user)
  const S = useStore(s => s.S)
  const sync = useStore(s => s.sync)
  const update = useStore(s => s.update)
  const inspector = useStore(s => s.inspector)
  const setInspector = useStore(s => s.setInspector)

  const inWorkout = pathname === '/workout'
  const showTabs = !inWorkout && pathname !== '/login'
  const trouble = sync.status === 'offline' || sync.status === 'error' || sync.status === 'auth'

  const inspectedEx = inspector?.kind === 'exercise' ? EXIDX[inspector.id] || (S.customEx || []).find(c => c.id === inspector.id) : null

  const syncColor = sync.status === 'synced'
    ? 'var(--ok)'
    : sync.status === 'pending'
      ? 'var(--warn)'
      : trouble
        ? 'var(--danger)'
        : 'var(--ink-3)'

  return (
    <div className="app-shell">
      <SyncBanner />

      <aside className="rail" aria-label={t('Primary navigation')}>
        <div className="rail-brand">
          <BrandLogo size={30} />
          <button
            type="button"
            className="icon-btn"
            aria-label={t('Toggle theme')}
            onClick={() => update(s => { s.theme = s.theme === 'light' ? 'dark' : 'light' })}
          >
            <Icon name={S.theme === 'light' ? 'moon' : 'sun'} size={18} />
          </button>
        </div>

        {S.active && !inWorkout && (
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => nav('/workout')}
          >
            <Icon name="play" size={16} />
            {S.active.name || t('Resume workout')}
          </button>
        )}

        <nav className="rail-nav">
          {RAIL_LINKS.map(item => {
            const active = item.to === '/' ? pathname === '/' : pathname.startsWith(item.to)
            return (
              <button
                key={item.to}
                type="button"
                className={'rail-link' + (active ? ' active' : '')}
                onClick={() => nav(item.to)}
              >
                <Icon name={item.icon} size={18} />
                <span>{t(item.label)}</span>
              </button>
            )
          })}
        </nav>

        <div className="rail-footer">
          {user ? (
            <button type="button" className="rail-link" onClick={() => nav('/settings')}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: syncColor, flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                @{user.name || user.username}
              </span>
            </button>
          ) : (
            <button type="button" className="btn btn-sm btn-block" onClick={() => nav('/login')}>
              {t('Sign in / Connect')}
            </button>
          )}
        </div>
      </aside>

      <div className={'main-wrap' + (inspector ? ' has-inspector' : '')}>
        <main className={'page-main' + (showTabs ? '' : ' no-tabs')}>
          {children}
        </main>

        {inspector && (
          <aside className="inspector-pane" aria-label={t('Inspector')}>
            <div className="row-between" style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 'var(--text-lg)', fontWeight: 700 }}>
                {inspectedEx ? exerciseNameFor(inspectedEx) : (inspector.title || t('Details'))}
              </h3>
              <button type="button" className="icon-btn" aria-label={t('Close')} onClick={() => setInspector(null)}>
                <Icon name="xmark" size={18} />
              </button>
            </div>
            {inspectedEx && <ExerciseVisual ex={inspectedEx} body={S.body} />}
          </aside>
        )}
      </div>

      {showTabs && (
        <nav className="tabbar" aria-label={t('Mobile navigation')}>
          {MOBILE_TABS.map(item => {
            const active = item.to === '/' ? pathname === '/' : pathname.startsWith(item.to)
            return (
              <button
                key={item.to}
                type="button"
                className={'tab-item' + (active ? ' active' : '')}
                onClick={() => nav(item.to)}
              >
                <Icon name={item.icon} size={20} />
                <span>{t(item.label)}</span>
                {item.to === '/' && trouble && <span className="tab-dot" aria-hidden="true" />}
              </button>
            )
          })}
        </nav>
      )}

      <RestTimer inWorkout={inWorkout} />
      <Toast />
      {sheetsNode}
    </div>
  )
}
