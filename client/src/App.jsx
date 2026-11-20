
import { useEffect, useState } from 'react'
import Menu from './components/Menu'
import Footer from './components/Footer'
import Header from './components/Header'
import Login from './pages/Login'
import Projects from './pages/Projects'
<<<<<<< HEAD
import Archived from './pages/Archived'
=======
import Members from './pages/Members'
>>>>>>> origin/development
import TasksDone from './pages/TasksDone'
import TasksDue from './pages/TasksDue'
import TasksItems from './pages/TasksItems'
import KanbanDemo from './pages/KanbanDemo'
import './App.css'

<<<<<<< HEAD
// Hash-routed placeholder pages (no router dependency): #login, #projects, #archived, #tasksitems, #tasksdone, #tasksdue
const pages = { login: Login, projects: Projects, archived: Archived, tasksitems: TasksItems, tasksdone: TasksDone, tasksdue: TasksDue }
=======
// Hash-routed placeholder pages (no router dependency): #login, #projects, #tasksitems, #tasksdone, #tasksdue
const pages = { login: Login, projects: Projects, tasksitems: TasksItems, tasksdone: TasksDone, tasksdue: TasksDue, kanban: KanbanDemo}
>>>>>>> origin/development

const testLinkClass =
  'min-h-9 inline-flex items-center text-[var(--accent)] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]'

function App() {
  const [count, setCount] = useState(0)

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

  // Keep the existing standalone Projects page
  if (page === 'projects') {
    return <Projects />
  }

  const Page = pages[page]

  // Login uses its own layout
  if (page === 'login') {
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

          <main
            className={`flex min-w-0 flex-1 flex-col items-center gap-6 p-6 md:p-8 ${
              Page ? 'justify-start' : 'justify-center'
            }`}
          >
          {Page ? (
            <Page />
          ) : (
            <>
              <p className="text-2xl text-[var(--text-h)]">Hello from React!</p>
              <button className="counter" onClick={() => setCount((c) => c + 1)}>
                Count is: {count}
              </button>
              <nav aria-label="Test pages" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm">
                <span className="text-[var(--text)]">Test pages:</span>
                <a className={testLinkClass} href="#login">Login</a>
                <a className={testLinkClass} href="#projects">Projects</a>
                <a className={testLinkClass} href="#archived">Archived</a>
                <a className={testLinkClass} href="#tasksitems">Tasks Items</a>
                <a className={testLinkClass} href="#tasksdone">Tasks Done</a>
                <a className={testLinkClass} href="#tasksdue">Tasks Due</a>
              </nav>
            </>
          )}
            {Page ? (
              <Page />
            ) : (
              <>
                <p className="text-2xl text-[var(--text-h)]">
                  Hello from React!
                </p>

                <button
                  className="counter"
                  onClick={() => setCount((c) => c + 1)}
                >
                  Count is: {count}
                </button>

                <nav
                  aria-label="Test pages"
                  className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm"
                >
                  <span className="text-[var(--text)]">
                    Test pages:
                  </span>

                  <a className={testLinkClass} href="#login">
                    Login
                  </a>

                  <a className={testLinkClass} href="#projects">
                    Projects
                  </a>

                  <a className={testLinkClass} href="#members">
                    Members
                  </a>

                  <a className={testLinkClass} href="#tasksitems">
                    Tasks Items
                  </a>

                  <a className={testLinkClass} href="#tasksdone">
                    Tasks Done
                  </a>

                  <a className={testLinkClass} href="#tasksdue">
                    Tasks Due
                  </a>
                </nav>
              </>
            )}
          </main>
        </div>
      </div>

      <Footer />
    </div>
  )
}

export default App

