import { useEffect, useState } from 'react'
import Menu from './components/Menu'
import './App.css'
import Footer from './components/Footer'
import Header from './components/Header'
import UserSwitchOverlay from './components/UserSwitchOverlay'
import Activity from './pages/Activity'
import Home from './pages/Home'
import Invitations from './pages/Invitations'
import KanbanDemo from './pages/KanbanDemo'
import Login from './pages/Login'
import Members from './pages/Members'
import Preferences from './pages/Preferences'
import Projects from './pages/Projects'
import Archived from './pages/Archived'
import Setup from './pages/Setup'
import Signup from './pages/Signup'
import TasksDone from './pages/TasksDone'
import TasksDue from './pages/TasksDue'
import TasksItems from './pages/TasksItems'
import ForgotPassword from './pages/ForgotPassword'
import OAuthCallback from './pages/OAuthCallback'
import ResetPassword from './pages/ResetPassword'
import { getSession } from './api/auth'
import { usePreferences } from './utils/preferences'

const pages = {
  home: Home,
  login: Login,
  signup: Signup,
  oauth: OAuthCallback,
  forgot: ForgotPassword,
  resetpassword: ResetPassword,
  projects: Projects,
  archived: Archived,
  setup: Setup,
  kanban: KanbanDemo,
  members: Members,
  invitations: Invitations,
  activity: Activity,
  tasksitems: TasksItems,
  tasksdone: TasksDone,
  tasksdue: TasksDue,
  preferences: Preferences,
}

const chromePages = new Set(['login', 'signup', 'oauth', 'forgot', 'resetpassword'])
const selfPaddedPages = new Set(['home', 'projects', 'archived', 'kanban', 'members', 'invitations', 'activity'])

function isAuthenticated() {
  return Boolean(getSession()?.token)
}

function getHashKey() {
  return window.location.hash.slice(1).split('?')[0].toLowerCase()
}

// Keep protected URL hashes normalized to #login when unauthenticated without
// altering public auth/callback routes that carry tokens or OAuth errors.
function ensureAuthenticatedHash() {
  const key = getHashKey()
  if (!isAuthenticated() && !chromePages.has(key)) {
    window.history.replaceState(null, '', '#login')
  }
}

function resolvePageKey(fallback = 'home') {
  const key = getHashKey()
  const resolved = !key ? (fallback in pages ? fallback : 'home') : (key in pages ? key : 'home')
  if (!chromePages.has(resolved) && !isAuthenticated()) {
    return 'login'
  }
  return resolved
}

function App() {
  const [prefs] = usePreferences()
  const [page, setPage] = useState(() => resolvePageKey(prefs.defaultLandingPage))
  const [switchState, setSwitchState] = useState({ phase: 'idle', name: '' })

  useEffect(() => {
    let phaseInTimer = null
    const onUserSwitch = (event) => {
      const detail = event?.detail || {}
      const nextPhase = detail.phase || 'idle'
      if (phaseInTimer) {
        window.clearTimeout(phaseInTimer)
        phaseInTimer = null
      }
      setSwitchState({ phase: nextPhase, name: detail.name || '' })
      if (nextPhase === 'phase-in') {
        phaseInTimer = window.setTimeout(() => {
          setSwitchState({ phase: 'idle', name: '' })
        }, 400)
      }
    }
    window.addEventListener('userswitch', onUserSwitch)
    return () => {
      if (phaseInTimer) window.clearTimeout(phaseInTimer)
      window.removeEventListener('userswitch', onUserSwitch)
    }
  }, [])

  useEffect(() => {
    ensureAuthenticatedHash()
    const syncPage = () => {
      ensureAuthenticatedHash()
      setPage(resolvePageKey(prefs.defaultLandingPage))
    }
    const onStorage = (event) => {
      if (!event.key || event.key === 'g10.session') {
        syncPage()
      }
    }
    window.addEventListener('hashchange', syncPage)
    window.addEventListener('sessionchange', syncPage)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('hashchange', syncPage)
      window.removeEventListener('sessionchange', syncPage)
      window.removeEventListener('storage', onStorage)
    }
  }, [prefs.defaultLandingPage])

  useEffect(() => {
    if (!prefs.allowShortcuts || chromePages.has(page)) return
    // Mobile layouts (< lg / 1024px) ignore keyboard shortcuts unless the
    // 'Keyboard shortcuts on mobile' accessibility preference is enabled.
    const mobileQuery = window.matchMedia('(max-width: 1023.98px)')
    const shortcutsAllowed = () => !mobileQuery.matches || prefs.mobileShortcuts
    const onKeyDown = (event) => {
      if (!shortcutsAllowed()) return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      const key = event.key.toLowerCase()
      if (key === '1') {
        event.preventDefault()
        window.location.hash = '#home'
      } else if (key === '2') {
        event.preventDefault()
        window.location.hash = '#projects'
      } else if (key === '3') {
        event.preventDefault()
        window.location.hash = '#kanban'
      } else if (key === 'p') {
        event.preventDefault()
        window.location.hash = '#preferences'
      } else if (key === 'n') {
        event.preventDefault()
        if (window.location.hash.slice(1).toLowerCase() !== 'kanban') {
          try {
            sessionStorage.setItem('kanban_pending_new_task', '1')
          } catch {
            // ignore storage errors
          }
          window.location.hash = '#kanban'
        } else {
          window.dispatchEvent(new CustomEvent('kanban:new-task'))
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [prefs.allowShortcuts, prefs.mobileShortcuts, page])

  const Page = pages[page] || Home
  // Login, signup, forgot, resetpassword are standalone full-viewport pages: no sidebar, header, or footer.
  const chromeHidden = chromePages.has(page)

  if (chromeHidden) {
    return (
      <div className={`flex min-h-svh w-full flex-1 flex-col text-left ${switchState.phase === 'phase-in' ? 'kardex-switch-phase-in' : ''}`}>
        <main className="flex min-w-0 w-full flex-1 flex-col items-stretch justify-center p-4 sm:p-6 lg:p-8">
          <Page />
        </main>
        {switchState.phase === 'loading' && <UserSwitchOverlay targetName={switchState.name} />}
      </div>
    )
  }

  return (
    <div className={`flex min-h-svh w-full flex-1 flex-col text-left ${switchState.phase === 'phase-in' ? 'kardex-switch-phase-in' : ''}`}>
      <div className="flex min-h-0 w-full flex-1">
        <Menu />
        <div className="flex min-w-0 flex-1 flex-col">
          <Header page={page} />
          <main className={`flex min-w-0 flex-1 flex-col items-stretch justify-start ${selfPaddedPages.has(page) ? '' : 'gap-6 p-4 md:p-6'}`}>
            <Page />
          </main>
        </div>
      </div>
      <Footer />
      {switchState.phase === 'loading' && <UserSwitchOverlay targetName={switchState.name} />}
    </div>
  )
}

export default App
