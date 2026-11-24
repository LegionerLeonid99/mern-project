import { useEffect, useState } from 'react'
import Menu from './components/Menu'
import './App.css'
import Footer from './components/Footer'
import Header from './components/Header'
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
import Signup from './pages/Signup'
import TasksDone from './pages/TasksDone'
import TasksDue from './pages/TasksDue'
import TasksItems from './pages/TasksItems'
import ForgotPassword from './pages/ForgotPassword'
import OAuthCallback from './pages/OAuthCallback'
import ResetPassword from './pages/ResetPassword'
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
  prompts: Prompts,
  allprompts: AllPrompts,
  taskarchive: TaskArchive,
  kanban: KanbanDemo,
  personalcalendar: PersonalCalendar,
  members: Members,
  invitations: Invitations,
  activity: Activity,
  tasksitems: TasksItems,
  tasksdone: TasksDone,
  tasksdue: TasksDue,
  preferences: Preferences,
}

const chromePages = new Set(['login', 'signup', 'oauth', 'forgot', 'resetpassword'])
const selfPaddedPages = new Set(['home', 'projects', 'archived', 'prompts', 'allprompts', 'taskarchive', 'kanban', 'members', 'invitations', 'activity'])
const selfPaddedPages = new Set(['home', 'projects', 'archived', 'kanban', 'personalcalendar', 'members', 'invitations', 'activity'])

function resolvePageKey(fallback = 'home') {
  const raw = window.location.hash.slice(1)
  const key = raw.split('?')[0].toLowerCase()
  if (!key) return fallback in pages ? fallback : 'home'
  return key in pages ? key : 'home'
}

function App() {
  const [prefs] = usePreferences()
  const [page, setPage] = useState(() => resolvePageKey(prefs.defaultLandingPage))

  useEffect(() => {
    const onHashChange = () => setPage(resolvePageKey(prefs.defaultLandingPage))
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [prefs.defaultLandingPage])

  useEffect(() => {
    if (!prefs.allowShortcuts || chromePages.has(page)) return
    const onKeyDown = (event) => {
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
        if (resolvePageKey() !== 'kanban') {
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
  }, [prefs.allowShortcuts, page])

  const Page = pages[page] || Home
  // Login, signup, forgot, resetpassword are standalone full-viewport pages: no sidebar, header, or footer.
  const chromeHidden = chromePages.has(page)

  if (chromeHidden) {
    return (
      <div className="flex min-h-svh w-full flex-1 flex-col text-left">
        <main className="flex min-w-0 w-full flex-1 flex-col items-stretch justify-center p-4 sm:p-6 lg:p-8">
          <Page />
        </main>
      </div>
    )
  }

  return (
    <div className="flex min-h-svh w-full flex-1 flex-col text-left">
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
    </div>
  )
}

export default App
