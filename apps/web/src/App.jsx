import { lazy, Suspense, useEffect, useState } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useStore } from './store/useStore.js'
import { applyThemeAndAccent } from './lib/themes.js'
import { subscribeLang, t } from './lib/i18n.js'
import { MOBILE } from './lib/mobile.js'
import Shell from './components/Shell.jsx'
import SheetHost from './components/SheetHost.jsx'
import Home from './views/Home.jsx'
import Login from './views/Login.jsx'

const Plan = lazy(() => import('./views/Plan.jsx'))
const Workout = lazy(() => import('./views/Workout.jsx'))
const Stats = lazy(() => import('./views/Stats.jsx'))
const History = lazy(() => import('./views/History.jsx'))
const Library = lazy(() => import('./views/Library.jsx'))
const Friends = lazy(() => import('./views/Friends.jsx'))
const Coach = lazy(() => import('./views/Coach.jsx'))
const Settings = lazy(() => import('./views/Settings.jsx'))

function LoadingPane() {
  return (
    <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--ink-3)' }}>
      {t('Loading…')}
    </div>
  )
}

export default function App() {
  const ready = useStore(s => s.ready)
  const user = useStore(s => s.user)
  const guest = useStore(s => s.guest)
  const S = useStore(s => s.S)
  const boot = useStore(s => s.boot)
  const [, setLangTick] = useState(0)

  useEffect(() => {
    boot()
    const unsubLang = subscribeLang(() => setLangTick(n => n + 1))
    if (!MOBILE && typeof navigator !== 'undefined' && 'serviceWorker' in navigator && import.meta.env.PROD) {
      navigator.serviceWorker.register('./sw.js').catch(() => {})
    }
    return unsubLang
  }, [boot])

  useEffect(() => {
    applyThemeAndAccent(S)
    if (S.theme !== 'system' || typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-color-scheme: light)')
    const onChange = () => applyThemeAndAccent(S)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [S])

  if (!ready) {
    return <LoadingPane />
  }

  const hasAccess = !!user || !!guest || !!(S.workouts || []).length || !!(S.routines || []).length

  return (
    <HashRouter>
      <Shell sheetsNode={<SheetHost />}>
        <Suspense fallback={<LoadingPane />}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/" element={hasAccess ? <Home /> : <Navigate to="/login" replace />} />
            <Route path="/plan" element={<Plan />} />
            <Route path="/workout" element={<Workout />} />
            <Route path="/stats" element={<Stats />} />
            <Route path="/history" element={<History />} />
            <Route path="/library" element={<Library />} />
            <Route path="/friends" element={<Friends />} />
            <Route path="/coach" element={<Coach />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<Navigate to={hasAccess ? '/' : '/login'} replace />} />
          </Routes>
        </Suspense>
      </Shell>
    </HashRouter>
  )
}
