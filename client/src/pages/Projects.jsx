// client/src/pages/Projects.jsx
// The Projects page: lists the logged-in user's projects, lets them create one,
// and has a "Manage Projects" mode (edit, reorder, archive, delete).

import { useEffect, useRef, useState } from 'react';
import Breadcrumb from '../components/Breadcrumb';
import CreateProjectDialog from '../components/CreateProjectDialog';
import ImportGithubModal from '../components/ImportGithubModal';
import ConfirmNameDialog from '../components/ConfirmNameDialog';
import ProjectPopup from '../components/ProjectPopup';
import FavouriteButton from '../components/FavouriteButton';
import { api } from '../api/projects';
import { notify } from '../utils/toasts.js';
import { formatDate, formatDateTime } from '../utils/formatDate';
import { SORT_OPTIONS, SHOW_OPTIONS, INACTIVE_AFTER_DAYS, getVisibleProjects } from '../utils/projectView';
import { recordProjectVisit } from '../utils/recentProjects';
import { usePreferences } from '../utils/preferences';
import {
  canFireSingleKeyShortcut,
  maybeShowShortcutsHint,
  openShortcutsModal,
} from '../utils/shortcuts';
import ProjectBoard from './ProjectBoard';
import './Projects.css';

// Tailwind classes used in several places, kept here so the JSX stays readable.
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';
// Text buttons: heading colour, then the accent colour on hover (the finger pointer comes from Projects.css).
const textButton = `min-h-9 text-[var(--text-h)] hover:text-[var(--accent)] ${focusRing}`;
// The Show and Sort by dropdowns.
const selectClass = `min-h-9 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-[var(--text-h)] ${focusRing}`;

// localStorage can throw (private window, storage turned off), so every use is wrapped in try / catch.
function readActiveProjectId() {
  try {
    return localStorage.getItem('activeProjectId');
  } catch {
    return null;
  }
}

// Saves which project the other pages (Members, Kanban...) should use.
function rememberActiveProject(project) {
  try {
    localStorage.setItem('activeProjectId', project.id);
    localStorage.setItem('activeProjectName', project.name);
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new Event('activeprojectchange'));
}

const goHome = () => {
  window.location.hash = '#home';
};

// Small line icons (inline SVG, so no extra package). They are decoration only, so
// aria-hidden hides them from screen readers. The buttons carry the readable names.
function PlusIcon() {
  return (
    <svg aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

// Six dots in two columns: the handle people grab to drag a project.
function GripIcon() {
  return (
    <svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
      <circle cx="9" cy="6" r="1.8" />
      <circle cx="15" cy="6" r="1.8" />
      <circle cx="9" cy="12" r="1.8" />
      <circle cx="15" cy="12" r="1.8" />
      <circle cx="9" cy="18" r="1.8" />
      <circle cx="15" cy="18" r="1.8" />
    </svg>
  );
}

// A small arrow for the Up and Down buttons. direction is "up" or "down".
function ArrowIcon({ direction }) {
  return (
    <svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      {direction === 'up' ? <path d="M12 19V5M5 12l7-7 7 7" /> : <path d="M12 5v14M19 12l-7 7-7-7" />}
    </svg>
  );
}

export default function Projects() {
  const [prefs] = usePreferences();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false); // true while a save is running, so the buttons cannot be pressed twice
  const [error, setError] = useState('');
  const [message, setMessage] = useState(''); // read out by screen readers
  const [managing, setManaging] = useState(false); // true while "Manage Projects" is on
  const [selectedId, setSelectedId] = useState(null); // project shown in the popup
  const [boardId, setBoardId] = useState(null); // project whose Kanban board is open
  const [search, setSearch] = useState(''); // what is typed in the search box
  const [sort, setSort] = useState('order'); // 'Sort by' choice (only changes how the list is shown)
  const [show, setShow] = useState('all'); // 'Show' choice: all, active or inactive
  const searchInputRef = useRef(null);

  const [showCreate, setShowCreate] = useState(false); // true while the create dialog is open
  const [showGithubImport, setShowGithubImport] = useState(false); // true while the GitHub import dialog is open
  const [confirming, setConfirming] = useState(null); // { action: 'archive' or 'delete', project } while its dialog is open

  // Drag and drop (manage mode): which project is being dragged and where it would land
  const [draggingId, setDraggingId] = useState(null);
  const [dropTarget, setDropTarget] = useState(null); // { id, position }: lands "before" or "after" that project
  const [movedId, setMovedId] = useState(null); // the project that was just moved, it gets a short highlight
  const movedTimer = useRef(null); // the timer that removes the highlight again

  // Edit name and description (only one project at a time)
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editField, setEditField] = useState('name'); // which box gets the cursor first: 'name' or 'description'

  // Load the projects once when the page opens.
  useEffect(() => {
    let cancelled = false; // becomes true if the page is closed before the server answers
    api()
      .then((list) => {
        if (cancelled) return;
        setProjects(list);
        // If the remembered project is gone (or none is saved), fall back to the first one.
        if (list.length > 0 && !list.some((p) => p.id === readActiveProjectId())) {
          rememberActiveProject(list[0]);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Stops the highlight timer if the page is closed while it is running.
  useEffect(() => () => clearTimeout(movedTimer.current), []);

  useEffect(() => {
    if (boardId) return;
    maybeShowShortcutsHint({
      allowShortcuts: prefs.allowShortcuts,
      mobileShortcuts: prefs.mobileShortcuts,
      notifyFn: notify,
    });
  }, [boardId, prefs.allowShortcuts, prefs.mobileShortcuts]);

  const toggleManaging = () => {
    setManaging((prev) => !prev);
    setEditingId(null);
    setSelectedId(null);
    setSearch(''); // manage mode always shows every project, so the search and filter are cleared
    setShow('all');
    setSort('order');
  };

  useEffect(() => {
    if (boardId) return undefined;
    const onKeyDown = (event) => {
      if (
        event.key === 'Escape' &&
        managing &&
        !editingId &&
        !confirming &&
        !selectedId &&
        !showCreate &&
        !showGithubImport &&
        canFireSingleKeyShortcut(event, {
          allowShortcuts: prefs.allowShortcuts,
          mobileShortcuts: prefs.mobileShortcuts,
        })
      ) {
        event.preventDefault();
        setManaging(false);
        setMessage('Exited manage projects mode.');
        return;
      }

      if (
        !canFireSingleKeyShortcut(event, {
          allowShortcuts: prefs.allowShortcuts,
          mobileShortcuts: prefs.mobileShortcuts,
        })
      ) {
        return;
      }

      const key = event.key.toLowerCase();
      if (key === 'c' && !managing) {
        event.preventDefault();
        setShowCreate(true);
      } else if (key === '/' && !managing && projects.length > 0) {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select?.();
      } else if (key === 'm') {
        event.preventDefault();
        setManaging((prev) => !prev);
        setEditingId(null);
        setSelectedId(null);
        setSearch('');
        setShow('all');
        setSort('order');
      } else if (key === 'g' && !managing) {
        event.preventDefault();
        setShowGithubImport(true);
      } else if (key === 'a') {
        event.preventDefault();
        window.location.hash = '#archived';
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    boardId,
    managing,
    editingId,
    confirming,
    selectedId,
    showCreate,
    showGithubImport,
    projects.length,
    prefs.allowShortcuts,
    prefs.mobileShortcuts,
  ]);

  // Runs a server action. The action returns the success message (so it can use the project's name).
  // If it fails the error message is shown at the top of the page. busy blocks double clicks.
  const run = async (action) => {
    setError('');
    setBusy(true);
    try {
      const successMessage = await action();
      setMessage(successMessage);
      if (successMessage) notify(successMessage);
    } catch (err) {
      setError(err.message);
      notify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  // Remembers which project was picked so the other pages can use it, then opens its board.
  // recordProjectVisit is the team's helper: it saves the active project, updates the sidebar
  // and tells the server about the visit (used for "last visited" and sorting).
  const enterProject = (id, goToBoard = true) => {
    const picked = projects.find((p) => p.id === id);
    recordProjectVisit(id, picked?.name);
    // Show the new "last visited" straight away instead of waiting for the server.
    setProjects((current) => current.map((p) => (p.id === id ? { ...p, lastVisitedAt: new Date().toISOString() } : p)));
        if (goToBoard) {
      setSelectedId(null); // close the popup so it is not still open when we come back
      // Go to the Kanban route so the header and sidebar say Kanban Board.
      // recordProjectVisit above already saved the project as the active one.
            window.location.assign('#kanban');
    }
  };

  // Goes back from the board to the list. The projects are loaded again because
  // tasks may have been added, finished or become overdue while the board was open.
  const closeBoard = () => {
    setBoardId(null);
    api()
      .then(setProjects)
      .catch((err) => setError(err.message));
  };

  // Closes the popup. The popup's dialog hook gives the focus back to the "+" button by itself.
  const closePopup = () => setSelectedId(null);

  // Used by the create dialog: sends the new project (with its invites) to the server and adds
  // it to the bottom of the list. It throws on failure so the dialog can show the message itself.
  const handleCreate = async (fields) => {
    const created = await api('', { method: 'POST', body: JSON.stringify(fields) });
    setProjects((current) => [...current, created]);
    setShowCreate(false);
    setMessage(`${created.name} created.`);
    notify(`${created.name} created.`);
    window.dispatchEvent(new Event('projectschange'));
  };

  const handleGithubImported = ({ project, importedCount, repoFullName }) => {
    setProjects((current) => [...current, project]);
    setShowGithubImport(false);
    setMessage(`Imported ${importedCount} ${importedCount === 1 ? 'issue' : 'issues'} from ${repoFullName} into ${project.name}.`);
    notify(`Imported ${importedCount} ${importedCount === 1 ? 'issue' : 'issues'} from ${repoFullName} into ${project.name}.`);
    recordProjectVisit(project.id, project.name);
    setSelectedId(null);
    setBoardId(project.id);
  };

  // Opens the edit boxes for a project. field says which box gets the cursor first.
  const startEditing = (project, field) => {
    setEditingId(project.id);
    setEditName(project.name);
    setEditDescription(project.description);
    setEditField(field);
  };

  // Edit (manage mode): saves the new name and description that were typed in the boxes.
  const handleEdit = (event, id) => {
    event.preventDefault();
    run(async () => {
      const updated = await api(`/${id}`, { method: 'PATCH', body: JSON.stringify({ name: editName, description: editDescription }) });
      setProjects((current) => current.map((p) => (p.id === id ? updated : p)));
      setEditingId(null);
      window.dispatchEvent(new Event('projectschange'));
      return `${updated.name} updated.`;
    });
  };

  // Shows a new order straight away, then saves it. If the server refuses, the old order comes back.
  const saveOrder = (reordered, successMessage) => {
    const before = projects;
    setProjects(reordered);
    run(async () => {
      try {
        await api('/reorder', { method: 'PATCH', body: JSON.stringify({ ids: reordered.map((p) => p.id) }) });
        window.dispatchEvent(new Event('projectschange'));
        return successMessage;
      } catch (err) {
        setProjects(before);
        throw err;
      }
    });
  };

  // Highlights a project for one second after it was moved, so it is easy to see where it went.
  const showMoved = (id) => {
    setMovedId(id);
    clearTimeout(movedTimer.current); // a second move before the first highlight ended restarts it
    movedTimer.current = setTimeout(() => setMovedId(null), 1000);
  };

  // Up / Down buttons: direction is -1 (up) or 1 (down). They swap two neighbours.
  // These are also the keyboard way to reorder, since dragging needs a mouse.
  const handleMove = (index, direction) => {
    const moved = projects[index];
    const reordered = [...projects];
    [reordered[index], reordered[index + direction]] = [reordered[index + direction], reordered[index]];
    saveOrder(reordered, `${moved.name} moved ${direction === -1 ? 'up' : 'down'}.`);
    showMoved(moved.id);
  };

  // Drag and drop: the dragged project is taken out and put just before or after the target project.
  // Which one depends on the half of the target the mouse was over (the line shows the same place).
  const handleDrop = (event, targetId) => {
    event.preventDefault(); // without this the browser does not allow the drop
    const draggedId = draggingId;
    const position = dropTarget ? dropTarget.position : 'before';
    setDraggingId(null);
    setDropTarget(null);
    if (!draggedId || draggedId === targetId || busy) return;

    const without = projects.filter((p) => p.id !== draggedId);
    const targetIndex = without.findIndex((p) => p.id === targetId);
    const dragged = projects.find((p) => p.id === draggedId);
    without.splice(position === 'before' ? targetIndex : targetIndex + 1, 0, dragged);

    // Nothing to save if the project was dropped back where it already was.
    if (without.every((p, i) => p.id === projects[i].id)) return;
    saveOrder(without, `${dragged.name} moved.`);
    showMoved(draggedId);
  };

  // Archive: hides the project from this list but keeps it in the database (see the Archived page).
  // Both this and delete throw on failure, so the confirm dialog can show the message itself.
  const archiveProject = async (project) => {
    await api(`/${project.id}`, { method: 'PATCH', body: JSON.stringify({ archived: true }) });
    setProjects((current) => current.filter((p) => p.id !== project.id));
    setMessage(`${project.name} archived.`);
    notify(`${project.name} archived.`);
    window.dispatchEvent(new Event('projectschange'));
  };

  // Delete: cannot be undone.
  const deleteProject = async (project) => {
    await api(`/${project.id}`, { method: 'DELETE' });
    setProjects((current) => current.filter((p) => p.id !== project.id));
    setSelectedId(null);
    setMessage(`${project.name} deleted.`);
    notify(`${project.name} deleted.`);
    window.dispatchEvent(new Event('projectschange'));
  };

  // Archive and Delete first ask the user to type a phrase. This opens that dialog (the popup closes first).
  const askToConfirm = (action, project) => {
    setSelectedId(null);
    setConfirming({ action, project });
  };

  // Used by the popup. It throws on failure so the popup can show the message itself.
  const handleInvite = async (id, email, role) => {
    const updated = await api(`/${id}/invite`, { method: 'POST', body: JSON.stringify({ email, role }) });
    setProjects((current) => current.map((p) => (p.id === id ? updated : p)));
    notify(`${email} invited to the project.`);
    window.dispatchEvent(new Event('projectschange'));
  };

  // Star or unstar a project. The star changes straight away, then it is saved. If the server refuses, it goes back.
  const handleFavourite = async (project) => {
    const favourite = !project.favourite;
    setError('');
    setProjects((current) => current.map((p) => (p.id === project.id ? { ...p, favourite } : p)));
    try {
      await api(`/${project.id}/favourite`, { method: 'PATCH', body: JSON.stringify({ favourite }) });
      setMessage(favourite ? `${project.name} added to favourites.` : `${project.name} removed from favourites.`);
      window.dispatchEvent(new Event('projectschange'));
    } catch (err) {
      setProjects((current) => current.map((p) => (p.id === project.id ? { ...p, favourite: !favourite } : p)));
      setError(err.message);
    }
  };

  // The projects to show. While managing, every project is shown in the saved order, because
  // reordering needs the full list (the search, Show and Sort by are hidden then).
  const visibleProjects = managing ? projects : getVisibleProjects(projects, { search, show, sort });

  // The line that shows where the dragged project will land (above or below this row).
  const dropLine = (id) => {
    if (!draggingId || draggingId === id || !dropTarget || dropTarget.id !== id) return '';
    return dropTarget.position === 'before'
      ? '[box-shadow:0_-3px_0_0_var(--accent)]'
      : '[box-shadow:0_3px_0_0_var(--accent)]';
  };

  // When a project has been entered, show its board instead of the list.
  const boardProject = projects.find((project) => project.id === boardId);
  if (boardProject) {
    return <ProjectBoard project={boardProject} onBack={closeBoard} />;
  }

  return (
    <div className="projects-page mx-auto w-full max-w-6xl px-4 py-8 sm:px-8">
      <Breadcrumb trail={[{ label: 'Home', onClick: goHome }, { label: 'Projects' }]} />

      {/* Title on the left, the buttons on the right (like the Members page) */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1>Projects</h1>

        {/* Right side of the title row: Archived, Manage Projects and the main Create button.
            On a phone the group takes the whole width: Create on top, the two smaller buttons side by side under it. */}
        <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
          {/* A link, because it goes to another page. It looks like the button next to it. */}
          <a
            href="#archived"
            aria-keyshortcuts={prefs.allowShortcuts ? 'a' : undefined}
            title={prefs.allowShortcuts ? 'Archived Projects (A)' : undefined}
            className={`flex min-h-9 flex-1 items-center justify-center whitespace-nowrap rounded-md border border-[var(--border-strong)] px-4 text-[var(--text-h)] hover:bg-[var(--accent-bg)] hover:text-[var(--accent)] sm:flex-none ${focusRing}`}
          >
            Archived
          </a>
          <button
            type="button"
            onClick={toggleManaging}
            aria-pressed={managing}
            aria-keyshortcuts={prefs.allowShortcuts ? 'm' : undefined}
            title={prefs.allowShortcuts ? 'Manage Projects (M)' : undefined}
            className={`min-h-9 flex-1 whitespace-nowrap rounded-md border px-4 hover:bg-[var(--accent-bg)] hover:text-[var(--accent)] sm:flex-none ${
              managing
                ? 'border-[var(--accent)] bg-[var(--accent-bg)] text-[var(--accent)]' // lit up while manage mode is on
                : 'border-[var(--border-strong)] text-[var(--text-h)]'
            } ${focusRing}`}
          >
            {managing ? 'Done Managing' : 'Manage Projects'}
            {prefs.allowShortcuts && (
              <kbd
                aria-hidden="true"
                className="ml-1.5 hidden rounded border border-[var(--border-strong)] bg-[var(--code-bg)] px-1 py-0.5 font-mono text-[10px] leading-none text-[var(--text)] lg:inline-block"
              >
                M
              </kbd>
            )}
          </button>

          {/* The create & GitHub import buttons hide while managing */}
          {!managing && (
            <>
              <button
                type="button"
                onClick={() => setShowGithubImport(true)}
                aria-haspopup="dialog"
                aria-keyshortcuts={prefs.allowShortcuts ? 'g' : undefined}
                title={prefs.allowShortcuts ? 'Import GitHub Issues (G)' : undefined}
                className={`flex min-h-9 flex-1 items-center justify-center whitespace-nowrap rounded-md border border-[var(--border-strong)] px-4 text-[var(--text-h)] hover:bg-[var(--accent-bg)] hover:text-[var(--accent)] sm:flex-none ${focusRing}`}
              >
                Import GitHub Issues
              </button>
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                aria-haspopup="dialog"
                aria-keyshortcuts={prefs.allowShortcuts ? 'c' : undefined}
                title={prefs.allowShortcuts ? 'Create a New Project (C)' : undefined}
                className={`order-first flex min-h-9 w-full items-center justify-center gap-2 whitespace-nowrap rounded-md bg-[var(--accent)] px-4 text-[var(--bg)] hover:opacity-90 sm:order-none sm:w-auto ${focusRing}`}
              >
                Create a New Project
                {prefs.allowShortcuts && (
                  <kbd
                    aria-hidden="true"
                    className="hidden rounded border border-current/40 px-1 py-0.5 font-mono text-[10px] leading-none lg:inline-block"
                  >
                    C
                  </kbd>
                )}
                <PlusIcon />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Toolbar: the long search box with Show and Sort by (or a short hint while managing).
          On a phone: the search on its own line, then Show and Sort by side by side with their labels on top. */}
      <div className="mt-5 grid gap-3 sm:flex sm:flex-wrap sm:items-center sm:gap-x-4 sm:gap-y-2">
        {managing ? (
          <div className="text-xs text-[var(--text)]">
            <p>Drag the dots or use Up / Down to reorder.</p>
            <p>Click a name or description to edit it. {prefs.allowShortcuts && 'Press Esc when done.'}</p>
            <p>Favourites always show first outside manage mode.</p>
          </div>
        ) : (
          /* Search, Show and Sort by (hidden while managing, because reordering needs the full list) */
          projects.length > 0 && (
            <>
              <div className="relative sm:min-w-48 sm:flex-1">
                <label htmlFor="project-search" className="sr-only">Search projects by name</label>
                <input
                  ref={searchInputRef}
                  id="project-search"
                  type="search"
                  aria-keyshortcuts={prefs.allowShortcuts ? '/' : undefined}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search projects"
                  className={`min-h-9 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-[var(--text-h)] ${!search && prefs.allowShortcuts ? 'lg:pr-8' : ''} ${focusRing}`}
                />
                {!search && prefs.allowShortcuts && (
                  <kbd
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 rounded border border-[var(--border)] bg-[var(--code-bg)] px-1.5 py-0.5 font-mono text-[10px] leading-none text-[var(--text)] lg:inline-block"
                  >
                    /
                  </kbd>
                )}
              </div>
              {/* sm:contents makes this wrapper disappear on bigger screens, so the two dropdowns sit in the row as before */}
              <div className="grid grid-cols-2 gap-3 sm:contents">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
                  <label htmlFor="project-show">Show</label>
                  <select id="project-show" value={show} onChange={(event) => setShow(event.target.value)} className={`${selectClass} w-full sm:w-auto`}>
                    {SHOW_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
                  <label htmlFor="project-sort">Sort by</label>
                  <select id="project-sort" value={sort} onChange={(event) => setSort(event.target.value)} className={`${selectClass} w-full sm:w-auto`}>
                    {SORT_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </div>
              </div>
            </>
          )
        )}
        <button
          type="button"
          onClick={openShortcutsModal}
          aria-haspopup="dialog"
          aria-keyshortcuts={prefs.allowShortcuts ? '?' : undefined}
          title={prefs.allowShortcuts ? 'Keyboard shortcuts (?)' : 'Keyboard shortcuts'}
          className={`hidden min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 text-xs font-medium text-[var(--text-h)] hover:bg-[var(--accent-bg)] hover:text-[var(--accent)] sm:ml-auto sm:inline-flex ${focusRing}`}
        >
          <span>Shortcuts</span>
          <kbd
            aria-hidden="true"
            className="rounded border border-[var(--border)] bg-[var(--code-bg)] px-1 py-0.5 font-mono text-[10px] leading-none text-[var(--text)]"
          >
            ?
          </kbd>
        </button>
      </div>

      {/* Explains the word "inactive" so the filter is not a mystery */}
      {!managing && (show === 'active' || show === 'inactive') && (
        <p className="page-note">
          {show === 'active' ? 'Active' : 'Inactive'} means {show === 'active' ? 'visited' : 'not visited'} in the last {INACTIVE_AFTER_DAYS} days.
          A new project counts from the day it was created.
        </p>
      )}

      {showCreate && <CreateProjectDialog onCreate={handleCreate} onClose={() => setShowCreate(false)} />}
      {showGithubImport && (
        <ImportGithubModal
          onImported={handleGithubImported}
          onClose={() => setShowGithubImport(false)}
        />
      )}

      {/* Archive and Delete: the user has to type the phrase before the button works. */}
      {confirming && (
        <ConfirmNameDialog
          title={confirming.action === 'archive' ? 'Archive project' : 'Delete project'}
          message={
            confirming.action === 'archive'
              ? `${confirming.project.name} moves to the Archived page. You can restore it from there.`
              : `You are deleting ${confirming.project.name}. This cannot be undone.`
          }
          phrase={`${confirming.action} ${confirming.project.name}`}
          confirmLabel={confirming.action === 'archive' ? 'Archive project' : 'Delete project permanently'}
          danger={confirming.action === 'delete'}
          onConfirm={async () => {
            if (confirming.action === 'archive') await archiveProject(confirming.project);
            else await deleteProject(confirming.project);
            setConfirming(null);
          }}
          onClose={() => setConfirming(null)}
        />
      )}

      {/* role="status" and role="alert" make screen readers announce changes */}
      <p role="status" className="sr-only">{message}</p>
      {error && <p role="alert" className="page-note text-[var(--danger)]">{error}</p>}

      {loading && <p role="status" className="page-note">Loading your projects…</p>}
      {!loading && projects.length === 0 && !error && (
        <p className="page-note">You have no projects yet. Use "Create a New Project" to add one.</p>
      )}

      {!loading && projects.length > 0 && visibleProjects.length === 0 && (
        <p role="status" className="page-note">
          {search.trim() ? `No projects match "${search}".` : 'No projects to show with this filter.'}
        </p>
      )}

      <ul aria-label="Your projects" className="m-0 mt-6 list-none p-0">
        {visibleProjects.map((project, index) => (
          <li
            key={project.id}
            onDragOver={(event) => {
              if (managing && draggingId) {
                event.preventDefault(); // marks this row as a place where a drop is allowed
                // Top half of the row means "before it", bottom half means "after it".
                const box = event.currentTarget.getBoundingClientRect();
                const position = event.clientY < box.top + box.height / 2 ? 'before' : 'after';
                if (!dropTarget || dropTarget.id !== project.id || dropTarget.position !== position) {
                  setDropTarget({ id: project.id, position });
                }
              }
            }}
            onDrop={(event) => managing && handleDrop(event, project.id)}
            className={`border-b border-[var(--border)] py-5 first:pt-0 last:border-b-0 last:pb-0 ${draggingId === project.id ? 'opacity-40' : ''} ${
              movedId === project.id ? 'moved-flash' : ''
            } ${dropLine(project.id)}`}
          >
            {/* Name on the left, + on the right, and a line underneath */}
            <div className="flex items-center justify-between gap-4 border-b border-[var(--border-strong)] pb-1">
              <div className="flex items-start gap-3">
                {/* The dots handle: hold it and drag the project to a new place (manage mode only) */}
                {managing && (
                  <span
                    draggable={!busy}
                    title="Drag to reorder"
                    onDragStart={(event) => {
                      setDraggingId(project.id);
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('text/plain', project.id); // Firefox needs some data
                      event.dataTransfer.setDragImage(event.currentTarget.closest('li'), 0, 0); // drag the whole row
                    }}
                    onDragEnd={() => {
                      setDraggingId(null);
                      setDropTarget(null);
                    }}
                    className="drag-handle flex min-h-9 min-w-6 items-center justify-center text-[var(--text)]"
                  >
                    <GripIcon />
                  </span>
                )}
                {managing && editingId === project.id ? (
                  <form onSubmit={(event) => handleEdit(event, project.id)} className="flex w-full max-w-2xl flex-wrap items-center gap-3">
                    <label htmlFor={`rename-${project.id}`} className="sr-only">New name for {project.name}</label>
                    <input
                      id={`rename-${project.id}`}
                      value={editName}
                      onChange={(event) => setEditName(event.target.value)}
                      onKeyDown={(event) => event.key === 'Escape' && setEditingId(null)}
                      maxLength={60}
                      autoFocus={editField === 'name'}
                      className={`min-h-9 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-[var(--text-h)] sm:w-auto ${focusRing}`}
                    />
                    {/* w-full makes the description box take its own line under the name */}
                    <label htmlFor={`edit-description-${project.id}`} className="sr-only">New description for {project.name}</label>
                    <input
                      id={`edit-description-${project.id}`}
                      value={editDescription}
                      onChange={(event) => setEditDescription(event.target.value)}
                      onKeyDown={(event) => event.key === 'Escape' && setEditingId(null)}
                      maxLength={280}
                      placeholder="Description (optional)"
                      autoFocus={editField === 'description'}
                      className={`min-h-9 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-[var(--text-h)] ${focusRing}`}
                    />
                    <button type="submit" disabled={busy} className={`${textButton} disabled:opacity-60`}>
                      {busy ? 'Saving…' : 'Save'}
                    </button>
                    <button type="button" onClick={() => setEditingId(null)} className={textButton}>Cancel</button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (managing) {
                        startEditing(project, 'name'); // while managing, clicking the name opens the edit boxes
                      } else {
                        enterProject(project.id); // otherwise it opens the project's board
                      }
                    }}
                    aria-label={managing ? `Edit ${project.name}` : `Open ${project.name}`}
                    className={`${textButton} text-left text-base`}
                  >
                    {project.name}
                  </button>
                )}
              </div>

              {/* The star, then the + button (hidden while managing). The + opens the popup in the middle of the page. */}
              <div className="flex items-center">
                <FavouriteButton favourite={Boolean(project.favourite)} name={project.name} onToggle={() => handleFavourite(project)} />
                {!managing && (
                  <div>
                    <button
                      type="button"
                      id={`plus-${project.id}`}
                      onClick={() => setSelectedId(selectedId === project.id ? null : project.id)}
                      aria-label={`Overview of ${project.name}`}
                      aria-haspopup="dialog"
                      aria-expanded={selectedId === project.id}
                      className={`flex min-h-9 min-w-9 items-center justify-center rounded-md text-[var(--text-h)] hover:text-[var(--accent)] ${focusRing}`}
                    >
                      <PlusIcon />
                    </button>

                    {selectedId === project.id && (
                      <ProjectPopup
                        project={project}
                        onClose={closePopup}
                        onInvite={handleInvite}
                        onDelete={() => askToConfirm('delete', project)}
                        onEnter={enterProject}
                        onFavourite={() => handleFavourite(project)}
                      />
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* The date, team size and when someone last opened it */}
            <p className="project-meta">
              Created <time dateTime={project.createdAt}>{formatDate(project.createdAt)}</time> ·{' '}
              {project.members.length} {project.members.length === 1 ? 'member' : 'members'} ·{' '}
              {project.lastVisitedAt ? (
                <>
                  Last visited <time dateTime={project.lastVisitedAt}>{formatDateTime(project.lastVisitedAt)}</time>
                </>
              ) : (
                'Not visited yet'
              )}
              {project.githubRepo?.fullName && (
                <>
                  {' · '}
                  <a
                    href={project.githubRepo.htmlUrl || `https://github.com/${project.githubRepo.fullName}`}
                    target="_blank"
                    rel="noreferrer"
                    className={`rounded-sm font-medium text-[var(--accent)] hover:underline ${focusRing}`}
                  >
                    GitHub: {project.githubRepo.fullName}
                  </a>
                </>
              )}
            </p>
            {/* While managing, the description is a button that opens the same edit boxes.
                While this project is being edited, the description box above replaces it. */}
            {managing && editingId !== project.id && (
              <button
                type="button"
                onClick={() => startEditing(project, 'description')}
                aria-label={`Edit description of ${project.name}`}
                className={`project-description block min-h-6 max-w-full text-left hover:text-[var(--accent)] ${focusRing}`}
              >
                {project.description || 'No description yet.'}
              </button>
            )}
            {!managing && <p className="project-description">{project.description || 'No description yet.'}</p>}

            {/* Manage buttons sit under the project. They are disabled while a save is running. */}
            {managing && (
              <div className="mt-1 flex flex-wrap gap-4">
                <button type="button" disabled={busy || index === 0} onClick={() => handleMove(index, -1)} aria-label={`Move ${project.name} up`} className={`${textButton} flex items-center gap-1 disabled:opacity-40`}>
                  Up <ArrowIcon direction="up" />
                </button>
                <button type="button" disabled={busy || index === projects.length - 1} onClick={() => handleMove(index, 1)} aria-label={`Move ${project.name} down`} className={`${textButton} flex items-center gap-1 disabled:opacity-40`}>
                  Down <ArrowIcon direction="down" />
                </button>
                <button type="button" disabled={busy} onClick={() => askToConfirm('archive', project)} aria-label={`Archive ${project.name}`} className={`${textButton} disabled:opacity-40`}>Archive</button>
                <button
                  type="button"
                  disabled={busy || !project.canDelete}
                  onClick={() => askToConfirm('delete', project)}
                  aria-label={`Delete ${project.name}`}
                  className={`min-h-9 text-[var(--danger)] disabled:opacity-60 ${focusRing}`}
                >
                  Delete
                </button>
                {!project.canDelete && (
                  <span className="self-center text-xs">Cannot delete yet: unfinished tasks and other members.</span>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>

    </div>
  );
}