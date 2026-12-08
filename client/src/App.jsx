import { useEffect, useState } from 'react'
import Menu from './components/Menu'
import Footer from './components/Footer'
import Header from './components/Header'
import UserSwitchOverlay from './components/UserSwitchOverlay'
import ToastHost from './components/ToastHost'
import ViceModeEffects from './components/ViceModeEffects'
import UiToastHost from './components/ui/ToastHost'
import KeyboardShortcutsModal from './components/KeyboardShortcutsModal'
import Activity from './pages/Activity'
import Home from './pages/Home'
import Invitations from './pages/Invitations'
import KanbanDemo from './pages/KanbanDemo'
import { PersonalCalendar } from './pages/KanbanPage'
import Login from './pages/Login'
import Members from './pages/Members'
import Preferences from './pages/Preferences'
import Projects from './pages/Projects'
import Prompts from './pages/Prompts'
import AllPrompts from './pages/AllPrompts'
import TaskArchive from './pages/TaskArchive'
import Archived from './pages/Archived'
import Setup from './pages/Setup'
import Signup from './pages/Signup'
import TasksDue from './pages/TasksDue'
import TasksItems from './pages/TasksItems'
import ForgotPassword from './pages/ForgotPassword'
import OAuthCallback from './pages/OAuthCallback'
import ResetPassword from './pages/ResetPassword'
import VerifyEmail from './pages/VerifyEmail'
import { getSession, verifySessionStillActive } from './api/auth'
import { showToast } from './utils/toast'
import { fetchCodeStatus, getCodeSessionId } from './api/codes'
import { DESKTOP_BREAKPOINT_QUERY } from './utils/platform'
import { getPreferences, savePreferences, usePreferences } from './utils/preferences'
import {
  KANBAN_NEW_TASK_EVENT,
  OPEN_SHORTCUTS_EVENT,
  SIDEBAR_TOGGLE_EVENT,
  canFireSingleKeyShortcut,
} from './utils/shortcuts'

// SPRINT 4 - Personal profile settings page.
import MyProfile from './pages/MyProfile'

const pages = {
  home: Home,
  login: Login,
  signup: Signup,
  oauth: OAuthCallback,
  forgot: ForgotPassword,
  resetpassword: ResetPassword,
  verifyemail: VerifyEmail,
  projects: Projects,
  archived: Archived,
  prompts: Prompts,
  allprompts: AllPrompts,
  taskarchive: TaskArchive,
  setup: Setup,
  kanban: KanbanDemo,
  personalcalendar: PersonalCalendar,
  members: Members,
  invitations: Invitations,
  activity: Activity,
  tasksitems: TasksItems,
  tasksdue: TasksDue,
  preferences: Preferences,

  // SPRINT 4 - Register the personal profile settings route.
  myprofile: MyProfile,
}
const chromePages = new Set(['login', 'signup', 'oauth', 'forgot', 'resetpassword', 'verifyemail'])
const selfPaddedPages = new Set(['home', 'projects', 'archived', 'prompts', 'allprompts', 'taskarchive', 'kanban', 'personalcalendar', 'members', 'invitations', 'activity'])

// Relative navigation order used to pick the direction of the page-enter
// transition (index.css kardex-page-in-*): moving to a later entry slides the
// new page in from the right, an earlier entry from the left. Pages not listed
// (auth flows) fall back to the neutral forward slide.
const PAGE_FLOW = ['home', 'projects', 'archived', 'prompts', 'allprompts', 'taskarchive', 'setup', 'kanban', 'personalcalendar', 'members', 'invitations', 'activity', 'tasksitems', 'tasksdue', 'preferences']

function pageFlowDirection(prevKey, nextKey) {
  if (prevKey === nextKey) return 'forward'
  const prevIdx = PAGE_FLOW.indexOf(prevKey)
  const nextIdx = PAGE_FLOW.indexOf(nextKey)
  if (prevIdx === -1 || nextIdx === -1) return 'forward'
  return nextIdx >= prevIdx ? 'forward' : 'back'
}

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
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [switchEpoch, setSwitchEpoch] = useState(0)

  // Derived state for the page transition: whenever the resolved route changes we
  // re-key the wrapper around <Page /> (forcing a fresh mount so the CSS enter
  // animation replays) and remember the slide direction. Updating state during
  // render from the previous value is the React-recommended "adjusting state"
  // pattern — it re-renders before commit, so no frame of the stale page shows.
  const [pageView, setPageView] = useState(() => ({ key: page, dir: 'forward' }))
  if (pageView.key !== page) {
    setPageView({ key: page, dir: pageFlowDirection(pageView.key, page) })
  }
  const pageTransitionClass = `kardex-page-in-${pageView.dir}`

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
        // A different account is now active: go to the dashboard and remount the page so
        // nothing from the previous account's page (board, tasks, members...) lingers.
        // Changing route already remounts the page; only force a remount when already on Home.
        if (window.location.hash !== '#home') window.location.hash = '#home'
        else setSwitchEpoch((n) => n + 1)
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
    let controller = null
    const syncCodeStatus = () => {
      if (controller) controller.abort()
      const current = getPreferences()
      if (!getSession()?.token) {
        if (current.viceUnlocked || current.viceReward || current.theme === 'vice') {
          savePreferences({
            viceUnlocked: false,
            viceReward: null,
            ...(current.theme === 'vice' ? { theme: 'system' } : {}),
          })
        }
        return
      }
      const activeController = new AbortController()
      controller = activeController
      fetchCodeStatus(getCodeSessionId(), { signal: activeController.signal }).then((res) => {
        if (activeController.signal.aborted || !res?.ok) return
        const latest = getPreferences()
        if (!res.viceModeUnlocked) {
          if (latest.viceUnlocked || latest.viceReward || latest.theme === 'vice') {
            savePreferences({
              viceUnlocked: false,
              viceReward: null,
              ...(latest.theme === 'vice' ? { theme: 'system' } : {}),
            })
          }
          return
        }
        const serverReward = Array.isArray(res.rewards) && res.rewards.length > 0 ? res.rewards[0] : null
        if (!latest.viceUnlocked) {
          savePreferences({
            viceUnlocked: true,
            viceReward: serverReward,
            ...(res.activeTheme === 'vice-mode' && latest.theme === 'system' ? { theme: 'vice' } : {}),
          })
        } else if (!latest.viceReward && serverReward) {
          savePreferences({ viceReward: serverReward })
        }
      })
    }
    syncCodeStatus()
    window.addEventListener('sessionchange', syncCodeStatus)
    return () => {
      if (controller) controller.abort()
      window.removeEventListener('sessionchange', syncCodeStatus)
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

  // Signing in again in the same browser (for example in a second tab) replaces this tab's
  // sign-in on the server. Check when the tab regains focus and once a minute, so an older tab
  // signs itself out and goes to the login page instead of showing errors.
  useEffect(() => {
    let cancelled = false
    const check = async () => {
      if (document.visibilityState === 'hidden' || !getSession()?.token) return
      try {
        const stillActive = await verifySessionStillActive()
        if (!stillActive && !cancelled) {
          showToast('You were signed out because this account was signed in again in this browser.', 'info')
        }
      } catch {
        // A cancelled or failed check never signs anyone out.
      }
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', onVisible)
    const timer = window.setInterval(check, 60000)
    return () => {
      cancelled = true
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', onVisible)
      window.clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    if (chromePages.has(page)) return undefined
    const onOpenShortcuts = () => setShortcutsOpen(true)
    window.addEventListener(OPEN_SHORTCUTS_EVENT, onOpenShortcuts)
    return () => window.removeEventListener(OPEN_SHORTCUTS_EVENT, onOpenShortcuts)
  }, [page])

  useEffect(() => {
    if (!prefs.allowShortcuts || chromePages.has(page)) return
    // Mobile layouts (< lg / 1024px) ignore keyboard shortcuts unless the
    // 'Keyboard shortcuts on mobile' accessibility preference is enabled.
    const desktopQuery = window.matchMedia(DESKTOP_BREAKPOINT_QUERY)
    const onKeyDown = (event) => {
      if (event.key === '?' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const otherDialogOpen = Boolean(
          document.querySelector('dialog[open]:not([data-shortcuts-modal="true"])')
        )
        if (
          !otherDialogOpen &&
          canFireSingleKeyShortcut(event, {
            allowShortcuts: prefs.allowShortcuts,
            mobileShortcuts: prefs.mobileShortcuts,
            isDesktop: desktopQuery.matches,
            allowShift: true,
            allowInsideDialog: shortcutsOpen,
          })
        ) {
          event.preventDefault()
          setShortcutsOpen((open) => !open)
          return
        }
      }

      if (
        !canFireSingleKeyShortcut(event, {
          allowShortcuts: prefs.allowShortcuts,
          mobileShortcuts: prefs.mobileShortcuts,
          isDesktop: desktopQuery.matches,
        })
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
      } else if (key === '4') {
        event.preventDefault()
        window.location.hash = '#tasksitems'
      } else if (key === 'p') {
        event.preventDefault()
        window.location.hash = '#preferences'
      } else if (key === '[') {
        event.preventDefault()
        window.dispatchEvent(new CustomEvent(SIDEBAR_TOGGLE_EVENT))
      } else if (key === 'n') {
        event.preventDefault()
        const evt = new CustomEvent(KANBAN_NEW_TASK_EVENT, { cancelable: true })
        const notCancelled = window.dispatchEvent(evt)
        if (notCancelled) {
          try {
            sessionStorage.setItem('kanban_pending_new_task', '1')
          } catch {
            // ignore storage errors
          }
          window.location.hash = '#kanban'
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [prefs.allowShortcuts, prefs.mobileShortcuts, page, shortcutsOpen])

  const Page = pages[page] || Home
  // Login, signup, forgot, resetpassword are standalone full-viewport pages: no sidebar, header, or footer.
  const chromeHidden = chromePages.has(page)
  const showShortcutsModal = shortcutsOpen && !chromeHidden
  const currentShortcutScope = !showShortcutsModal
    ? 'global'
    : page === 'kanban' ||
        (page === 'projects' &&
          typeof document !== 'undefined' &&
          Boolean(document.querySelector('.kanban-project-page')))
      ? 'kanban'
      : page === 'projects'
        ? 'projects'
        : 'global'

  if (chromeHidden) {
    return (
      <div className={`flex min-h-svh w-full flex-1 flex-col text-left ${switchState.phase === 'phase-in' ? 'kardex-switch-phase-in' : ''}`}>
        <main id="main-content" tabIndex={-1} className="flex min-w-0 w-full flex-1 flex-col items-stretch justify-center p-4 focus:outline-none sm:p-6 lg:p-8">
          {/* Keyed wrapper re-mounts on route change so the enter transition replays
              on the standalone auth screens too (transitions pref / reduced motion
              are honoured purely in CSS via the <html> data attributes). */}
          <div key={`${pageView.key}:${switchEpoch}`} className={`flex w-full flex-col items-stretch ${pageTransitionClass}`}>
            <Page />
          </div>
        </main>
        {switchState.phase === 'loading' && <UserSwitchOverlay targetName={switchState.name} />}
        <ToastHost />
        <UiToastHost />
        <ViceModeEffects />
      </div>
    )
  }

  return (
    <div className={`flex min-h-svh w-full flex-1 flex-col text-left ${switchState.phase === 'phase-in' ? 'kardex-switch-phase-in' : ''}`}>
      <a
        href="#main-content"
        onClick={(event) => {
          event.preventDefault()
          document.getElementById('main-content')?.focus()
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:rounded focus:bg-[var(--accent)] focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-[var(--bg)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--accent)]"
      >
        Skip to main content
      </a>
      <div className="flex min-h-0 w-full flex-1">
        <Menu />
        <div className="flex min-w-0 flex-1 flex-col">
          <Header page={page} />
          <main id="main-content" tabIndex={-1} className={`flex min-w-0 flex-1 flex-col items-stretch justify-start focus:outline-none ${selfPaddedPages.has(page) ? '' : 'gap-6 p-4 md:p-6'}`}>
            {/* Keyed wrapper: fresh mount per route change replays the CSS page-enter
                animation; layout classes keep pages stretching exactly as before. */}
            <div key={`${pageView.key}:${switchEpoch}`} className={`flex min-w-0 flex-1 flex-col items-stretch ${pageTransitionClass}`}>
              <Page />
            </div>
          </main>
        </div>
      </div>
      <Footer />
      {switchState.phase === 'loading' && <UserSwitchOverlay targetName={switchState.name} />}
      {showShortcutsModal && (
        <KeyboardShortcutsModal
          currentScope={currentShortcutScope}
          onClose={() => setShortcutsOpen(false)}
        />
      )}
      <ToastHost />
      <UiToastHost />
      <ViceModeEffects />
    </div>
  )
}

export default App