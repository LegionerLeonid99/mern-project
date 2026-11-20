import { useEffect, useState } from 'react'
import Menu from './components/Menu'
import './App.css'
import Footer from './components/Footer'
import Header from './components/Header'
import Activity from './pages/Activity'
import Home from './pages/Home'
import Invitations from './pages/Invitations'
import Login from './pages/Login'
import Projects from './pages/Projects'
import TasksDone from './pages/TasksDone'
import TasksDue from './pages/TasksDue'
import TasksItems from './pages/TasksItems'

// Hash-routed placeholder pages (no router dependency): #home, #login, #projects, #tasksitems, #tasksdone, #tasksdue, #invitations, #activity
const pages = { home: Home, login: Login, projects: Projects, tasksitems: TasksItems, tasksdone: TasksDone, tasksdue: TasksDue, invitations: Invitations, activity: Activity }

function App() {
  const hashKey = () => {
    const key = window.location.hash.slice(1).toLowerCase()
    return key in pages ? key : 'home'
  }
  const [page, setPage] = useState(hashKey)

  useEffect(() => {
    const onHashChange = () => setPage(hashKey())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const Page = pages[page]
  // The login screen is a standalone full-viewport page: no sidebar, header, or footer.
  const chromeHidden = page === 'login'

  if (chromeHidden) {
    return (
      <div className="flex min-h-svh w-full flex-1 flex-col text-left">
        <main className="flex min-w-0 flex-1 flex-col items-center justify-center p-4 sm:p-8">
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
          <main className="flex min-w-0 flex-1 flex-col items-center">
            <Page />
          </main>
        </div>
      </div>
      <Footer />
    </div>
  )
}

export default App