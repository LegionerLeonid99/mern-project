/**
 * client/src/pages/Projects.jsx
 * Projects page: lists the logged-in user's projects, lets them create one, and has a "Manage Projects" mode (edit, reorder, archive, delete).
 *
 * Fits in the app:
 * - Hash route: #projects (Dashboard menu) or shown when a project is selected from the sidebar (project-scoped menu shows "← All Projects" back link to #projects).
 * - Renders the project list with search, filter (Show), sort dropdowns, and a create dialog.
 * - Clicking a project name (outside manage mode) opens its Kanban board via ProjectBoard.jsx, replacing the list in the same route.
 * - Clicking the "+" button on a project opens ProjectPopup.jsx (centred dialog) with overview, invites, and delete/archive actions.
 * - Uses api/projects.js for all server calls (GET /api/projects, POST /api/projects, PATCH /api/projects/:id, DELETE /api/projects/:id, PATCH /api/projects/reorder, POST /api/projects/:id/visit, POST /api/projects/:id/invite).
 * - Uses utils/projectView.js for client-side filtering/sorting (getVisibleProjects, SORT_OPTIONS, SHOW_OPTIONS, INACTIVE_AFTER_DAYS).
 * - Uses utils/recentProjects.js for localStorage visit tracking (PROJECT_VISITS_KEY, getProjectVisitMap).
 * - Uses utils/formatDate.js for date formatting (formatDate, formatDateTime).
 *
 * Authorship (from git history across all team branches):
 * Created by c24059454 on 2026-11-14 (origin branch BigD-Week1, commit "feat: initialise Kanban board SPA client and Express server with UI components and pages")
 * Contributors:
 *   - Gustas Jarusevicius (12 commits)
 *   - c24059454 (2 commits)
 *   - c24059454 (2 commits)
 * Total commits touching this file: 16
 */

import { useEffect, useState } from 'react';
import Breadcrumb from '../components/Breadcrumb';
import CreateProjectDialog from '../components/CreateProjectDialog';
import ConfirmNameDialog from '../components/ConfirmNameDialog';
import NewUserSetupCard from '../components/NewUserSetupCard';
import ProjectPopup from '../components/ProjectPopup';
import { api } from '../api/projects';
import { formatDate, formatDateTime } from '../utils/formatDate';
import { SORT_OPTIONS, SHOW_OPTIONS, INACTIVE_AFTER_DAYS, getVisibleProjects } from '../utils/projectView';
import { PROJECT_VISITS_KEY, getProjectVisitMap } from '../utils/recentProjects';
import ProjectBoard from './ProjectBoard';
import './Projects.css';

/**
 * Persists the active project id/name to localStorage and updates the visit timestamp map.
 * Dispatches custom events so other components (e.g., the sidebar) can react.
 * @param {string} id - Project ObjectId string.
 * @param {string} [name] - Optional project name to store alongside the id.
 */
// Small utility — added by Gustas Jarusevicius, 2026-11-19 (feat: open the project overview in a centred dialog)
function saveLocalProjectVisit(id, name) {
  try {
    localStorage.setItem('activeProjectId', String(id));
    if (name) {
      localStorage.setItem('activeProjectName', name);
    }
    const visitMap = getProjectVisitMap();
    visitMap[String(id)] = Date.now();
    localStorage.setItem(PROJECT_VISITS_KEY, JSON.stringify(visitMap));
  } catch {
    // ignore storage errors (private mode, quota exceeded, etc.)
  }
  window.dispatchEvent(new Event('activeprojectchange'));
  window.dispatchEvent(new Event('projectvisitschange'));
}

/* ---- Shared Tailwind class strings (kept here so JSX stays readable) ---- */
// Reusable focus ring using the team's accent token — added by Gustas Jarusevicius, 2026-11-19 (style: follow the team's light and dark theme)
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';
// Text-only buttons: heading colour, then accent on hover — added by Gustas Jarusevicius, 2026-11-19 (style: follow the team's light and dark theme)
const textButton = `min-h-9 text-[var(--text-h)] hover:text-[var(--accent)] ${focusRing}`;
// Select dropdowns (Show / Sort by) — added by Gustas Jarusevicius, 2026-11-20 (feat: show last visited, confirm archive and delete, add sort and show dropdowns)
const selectClass = `min-h-9 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-[var(--text-h)] ${focusRing}`;

/* ---- Inline SVG icons (decoration only, aria-hidden) ---- */
// Plus icon for "Create a New Project" and per-row "+" buttons — added by Gustas Jarusevicius, 2026-11-15 (Add Projects page with create, manage mode and drag reorder)
function PlusIcon() {
  return (
    <svg aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

// Grip handle (six dots) for drag-to-reorder in manage mode — added by Gustas Jarusevicius, 2026-11-15 (Add Projects page with create, manage mode and drag reorder)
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

// Up / Down arrow for keyboard-accessible reorder buttons — added by Gustas Jarusevicius, 2026-11-17 (Edit projects in Manage mode by clicking the name or description, add arrows to Up and Down)
function ArrowIcon({ direction }) {
  return (
    <svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      {direction === 'up' ? <path d="M12 19V5M5 12l7-7 7 7" /> : <path d="M12 5v14M19 12l-7 7-7-7" />}
    </svg>
  );
}

/* ---- Main page component ---- */
export default function Projects() {
  /* ---- State: data & loading ---- */
  // Full list of projects from the server (archived projects are not included here; they live on #archived)
  const [projects, setProjects] = useState([]);
  // Loading flag while the initial GET /api/projects is in flight
  const [loading, setLoading] = useState(true);
  // Server error message (shown in a red banner)
  const [error, setError] = useState('');
  // Success toast message (announced to screen readers via role="status")
  const [message, setMessage] = useState('');

  /* ---- State: UI modes ---- */
  // true while "Manage Projects" is on (shows drag handles, edit boxes, Up/Down, Archive, Delete)
  const [managing, setManaging] = useState(false);
  // Project whose overview popup (ProjectPopup) is currently open
  const [selectedId, setSelectedId] = useState(null);
  // Project whose Kanban board (ProjectBoard) is currently shown instead of the list
  const [boardId, setBoardId] = useState(null);

  /* ---- State: search / filter / sort (hidden while managing) ---- */
  // Text typed in the search box
  const [search, setSearch] = useState('');
  // 'Sort by' choice (only changes how the list is shown, not the saved server order)
  const [sort, setSort] = useState('order');
  // 'Show' choice: 'all', 'active', or 'inactive' (based on lastVisitedAt vs INACTIVE_AFTER_DAYS)
  const [show, setShow] = useState('all');

  /* ---- State: dialogs ---- */
  // true while the CreateProjectDialog is open
  const [showCreate, setShowCreate] = useState(false);
  // { action: 'archive' | 'delete', project } while the ConfirmNameDialog is open
  const [confirming, setConfirming] = useState(null);

  /* ---- State: drag and drop (manage mode only) ---- */
  // Project id currently being dragged
  const [draggingId, setDraggingId] = useState(null);
  // { id, position: 'before' | 'after' } — the row the mouse is over and which half
  const [dropTarget, setDropTarget] = useState(null);
  // Project id that was just moved; gets a 1-second highlight flash
  const [movedId, setMovedId] = useState(null);

  /* ---- State: inline edit (manage mode only, one project at a time) ---- */
  // Project id currently being edited (name + description fields)
  const [editingId, setEditingId] = useState(null);
  // Controlled value for the name input
  const [editName, setEditName] = useState('');
  // Controlled value for the description input
  const [editDescription, setEditDescription] = useState('');
  // Which field gets autoFocus when the edit form opens: 'name' or 'description'
  const [editField, setEditField] = useState('name');

  /* ---- Effect: initial data load ---- */
  // Load the projects once when the page opens.
  // Also restores the active project from localStorage if it still exists in the list.
  useEffect(() => {
    api()
      .then((list) => {
        setProjects(list);
        if (list.length > 0) {
          const currentId = localStorage.getItem('activeProjectId');
          const matched = list.find((p) => p.id === currentId);
          if (!matched) {
            localStorage.setItem('activeProjectId', list[0].id);
            localStorage.setItem('activeProjectName', list[0].name);
            window.dispatchEvent(new Event('activeprojectchange'));
          }
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  /* ---- Helper: run a server action with error/success handling ---- */
  // Runs a server action. If it fails the error message is shown at the top of the page.
  // On success, sets the success message (read by screen readers via role="status").
  const run = async (action, successMessage) => {
    setError('');
    try {
      await action();
      setMessage(successMessage);
    } catch (err) {
      setError(err.message);
    }
  };

  /* ---- Navigation: enter a project (open its board) ---- */
  // Remembers which project was picked so the other pages can use it, then opens its board.
  // It also tells the server the project was visited (used for "last visited" and sorting later).
  const enterProject = (id, goToBoard = true) => {
    const picked = projects.find((p) => p.id === id);
    saveLocalProjectVisit(id, picked?.name);
    api(`/${id}/visit`, { method: 'POST' })
      .then((visit) => {
        setProjects((current) => current.map((p) => (p.id === id ? { ...p, lastVisitedAt: visit.lastVisitedAt } : p)));
        window.dispatchEvent(new Event('projectschange'));
      })
      .catch((err) => console.error('Could not save the visit:', err.message)); // a failed save must not stop the user from opening the project
    if (goToBoard) {
      setSelectedId(null); // close the popup so it is not still open when we come back
      setBoardId(id);
    }
  };

  /* ---- Navigation: close board, return to list ---- */
  // Goes back from the board to the list. The projects are loaded again because
  // tasks may have been added, finished or become overdue while the board was open.
  const closeBoard = () => {
    setBoardId(null);
    api()
      .then(setProjects)
      .catch((err) => setError(err.message));
  };

  /* ---- Popup: close ---- */
  // Closes the popup. The popup's dialog hook gives the focus back to the "+" button by itself.
  const closePopup = () => setSelectedId(null);

  /* ---- Create: handle dialog submit ---- */
  // Used by the create dialog: sends the new project (with its invites) to the server and adds
  // it to the bottom of the list. It throws on failure so the dialog can show the message itself.
  const handleCreate = async (fields) => {
    const created = await api('', { method: 'POST', body: JSON.stringify(fields) });
    setProjects([...projects, created]);
    setShowCreate(false);
    setMessage('Project created.');
    window.dispatchEvent(new Event('projectschange'));
  };

  /* ---- Edit: start editing a project ---- */
  // Opens the edit boxes for a project. field says which box gets the cursor first.
  const startEditing = (project, field) => {
    setEditingId(project.id);
    setEditName(project.name);
    setEditDescription(project.description);
    setEditField(field);
  };

  /* ---- Edit: save changes ---- */
  // Edit (manage mode): saves the new name and description that were typed in the boxes.
  const handleEdit = (event, id) => {
    event.preventDefault();
    run(async () => {
      const updated = await api(`/${id}`, { method: 'PATCH', body: JSON.stringify({ name: editName, description: editDescription }) });
      setProjects(projects.map((p) => (p.id === id ? updated : p)));
      setEditingId(null);
      window.dispatchEvent(new Event('projectschange'));
    }, 'Project updated.');
  };

  /* ---- Reorder: save new order to server ---- */
  // Shows a new order straight away, then saves it. If the server refuses, the old order comes back.
  const saveOrder = (reordered, successMessage) => {
    const before = projects;
    setProjects(reordered);
    run(async () => {
      try {
        await api('/reorder', { method: 'PATCH', body: JSON.stringify({ ids: reordered.map((p) => p.id) }) });
        window.dispatchEvent(new Event('projectschange'));
      } catch (err) {
        setProjects(before);
        throw err;
      }
    }, successMessage);
  };

  /* ---- Reorder: highlight moved row ---- */
  // Highlights a project for one second after it was moved, so it is easy to see where it went.
  const showMoved = (id) => {
    setMovedId(id);
    setTimeout(() => setMovedId(null), 1000);
  };

  /* ---- Reorder: Up / Down buttons ---- */
  // Up / Down buttons: direction is -1 (up) or 1 (down). They swap two neighbours.
  // These are also the keyboard way to reorder, since dragging needs a mouse.
  const handleMove = (index, direction) => {
    const reordered = [...projects];
    [reordered[index], reordered[index + direction]] = [reordered[index + direction], reordered[index]];
    saveOrder(reordered, 'Project moved.');
    showMoved(reordered[index + direction].id);
  };

  /* ---- Reorder: drag and drop ---- */
  // Drag and drop: the dragged project is taken out and put just before or after the target project.
  // Which one depends on the half of the target the mouse was over (the white line shows the same place).
  const handleDrop = (event, targetId) => {
    event.preventDefault(); // without this the browser does not allow the drop
    const draggedId = draggingId;
    const position = dropTarget ? dropTarget.position : 'before';
    setDraggingId(null);
    setDropTarget(null);
    if (!draggedId || draggedId === targetId) return;

    const without = projects.filter((p) => p.id !== draggedId);
    const targetIndex = without.findIndex((p) => p.id === targetId);
    const dragged = projects.find((p) => p.id === draggedId);
    without.splice(position === 'before' ? targetIndex : targetIndex + 1, 0, dragged);

    // Nothing to save if the project was dropped back where it already was.
    if (without.every((p, i) => p.id === projects[i].id)) return;
    saveOrder(without, 'Project moved.');
    showMoved(draggedId);
  };

  /* ---- Archive ---- */
  // Archive: hides the project from this list but keeps it in the database (see the Archived page).
  // Both this and delete throw on failure, so the confirm dialog can show the message itself.
  const archiveProject = async (id) => {
    await api(`/${id}`, { method: 'PATCH', body: JSON.stringify({ archived: true }) });
    setProjects(projects.filter((p) => p.id !== id));
    setMessage('Project archived.');
    window.dispatchEvent(new Event('projectschange'));
  };

  /* ---- Delete ---- */
  // Delete: cannot be undone.
  const deleteProject = async (id) => {
    await api(`/${id}`, { method: 'DELETE' });
    setProjects(projects.filter((p) => p.id !== id));
    setSelectedId(null);
    setMessage('Project deleted.');
    window.dispatchEvent(new Event('projectschange'));
  };

  /* ---- Confirm dialog opener ---- */
  // Archive and Delete first ask the user to type a phrase. This opens that dialog (the popup closes first).
  const askToConfirm = (action, project) => {
    setSelectedId(null);
    setConfirming({ action, project });
  };

  /* ---- Invite (called from ProjectPopup) ---- */
  // Used by the popup. It throws on failure so the popup can show the message itself.
  const handleInvite = async (id, email) => {
    const updated = await api(`/${id}/invite`, { method: 'POST', body: JSON.stringify({ email }) });
    setProjects(projects.map((p) => (p.id === id ? updated : p)));
    window.dispatchEvent(new Event('projectschange'));
  };

  /* ---- Derived: visible projects (filter/sort/search) ---- */
  // The projects to show. While managing, every project is shown in the saved order, because
  // reordering needs the full list (the search, Show and Sort by are hidden then).
  const visibleProjects = managing ? projects : getVisibleProjects(projects, { search, show, sort });

  /* ---- Derived: drop line style for drag hover ---- */
  // The white line that shows where the dragged project will land (above or below this row).
  const dropLine = (id) => {
    if (!draggingId || draggingId === id || !dropTarget || dropTarget.id !== id) return '';
    return dropTarget.position === 'before'
      ? '[box-shadow:0_-3px_0_0_var(--accent)]'
      : '[box-shadow:0_3px_0_0_var(--accent)]';
  };

  /* ---- Render: if a board is open, show it instead of the list ---- */
  // When a project has been entered, show its board instead of the list.
  const boardProject = projects.find((project) => project.id === boardId);
  if (boardProject) {
    return <ProjectBoard project={boardProject} onBack={closeBoard} />;
  }

  /* ---- Main render: the Projects page list view ---- */
  return (
    <div className="projects-page mx-auto w-full max-w-6xl px-8 py-8">
      {/* Breadcrumb: only "Projects" here (Dashboard shows Home > Projects) */}
      <Breadcrumb trail={[{ label: 'Projects' }]} />

      {/* Title row: h1 on the left, action buttons on the right */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1>Projects</h1>

        {/* Right side: Archived link, Manage Projects toggle, Create button */}
        <div className="flex flex-wrap items-center gap-3">
          {/* A link, because it goes to another page (#archived). It looks like the button next to it. */}
          <a
            href="#archived"
            className={`flex min-h-9 items-center whitespace-nowrap rounded-md border border-[var(--border-strong)] px-4 text-[var(--text-h)] hover:bg-[var(--accent-bg)] hover:text-[var(--accent)] ${focusRing}`}
          >
            Archived
          </a>

          {/* Manage Projects toggle: aria-pressed tells screen readers it's a toggle */}
          <button
            type="button"
            onClick={() => {
              setManaging(!managing);
              setEditingId(null);
              setSelectedId(null);
              setSearch(''); // manage mode always shows every project, so the search and filter are cleared
              setShow('all');
              setSort('order');
            }}
            aria-pressed={managing}
            className={`min-h-9 whitespace-nowrap rounded-md border px-4 hover:bg-[var(--accent-bg)] hover:text-[var(--accent)] ${
              managing
                ? 'border-[var(--accent)] bg-[var(--accent-bg)] text-[var(--accent)]' // lit up while manage mode is on
                : 'border-[var(--border-strong)] text-[var(--text-h)]'
            } ${focusRing}`}
          >
            {managing ? 'Done Managing' : 'Manage Projects'}
          </button>

          {/* The create button hides while managing, like the plus buttons */}
        {!managing && (
          /* The words and the + are one button, so the whole thing can be clicked.
             The icon is hidden from screen readers, so the words give the button its name. */
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            aria-haspopup="dialog"
            className={`flex min-h-9 items-center gap-2 whitespace-nowrap rounded-md bg-[var(--accent)] px-4 text-[var(--bg)] hover:opacity-90 ${focusRing}`}
          >
            Create a New Project
            <PlusIcon />
          </button>
        )}
        </div>
      </div>

      {/* Toolbar: search box + Show / Sort by dropdowns (or a hint while managing) */}
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        {managing ? (
          <div className="text-xs text-[var(--text)]">
            <p>Drag the dots or use Up / Down to reorder.</p>
            <p>Click a name or description to edit it.</p>
          </div>
        ) : (
          /* Search, Show and Sort by (hidden while managing, because reordering needs the full list) */
          projects.length > 0 && (
            <>
              <div className="min-w-48 flex-1">
                <label htmlFor="project-search" className="sr-only">Search projects by name</label>
                <input
                  id="project-search"
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search projects"
                  className={`min-h-9 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-[var(--text-h)] ${focusRing}`}
                />
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="project-show">Show</label>
                <select id="project-show" value={show} onChange={(event) => setShow(event.target.value)} className={selectClass}>
                  {SHOW_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="project-sort">Sort by</label>
                <select id="project-sort" value={sort} onChange={(event) => setSort(event.target.value)} className={selectClass}>
                  {SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>
            </>
          )
        )}
      </div>

      {/* Explains the word "inactive" so the filter is not a mystery */}
      {!managing && show !== 'all' && (
        <p className="page-note">
          {show === 'active' ? 'Active' : 'Inactive'} means {show === 'active' ? 'visited' : 'not visited'} in the last {INACTIVE_AFTER_DAYS} days.
          A new project counts from the day it was created.
        </p>
      )}

      {/* Create Project Dialog */}
      {showCreate && <CreateProjectDialog onCreate={handleCreate} onClose={() => setShowCreate(false)} />}

      {/* Archive / Delete Confirm Dialog */}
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
            if (confirming.action === 'archive') await archiveProject(confirming.project.id);
            else await deleteProject(confirming.project.id);
            setConfirming(null);
          }}
          onClose={() => setConfirming(null)}
        />
      )}

      {/* Live region for success messages (polite), error banner (assertive) */}
      <p role="status" className="sr-only">{message}</p>
      {error && <p role="alert" className="page-note text-[var(--danger)]">{error}</p>}

      {/* Loading / empty states */}
      {loading && <p role="status" className="page-note">Loading your projects…</p>}
      {!loading && projects.length === 0 && !error && (
        <div className="mt-6">
          <NewUserSetupCard
            compact
            onCreated={(created) => {
              setProjects([created]);
              setMessage('Project created.');
            }}
          />
        </div>
      )}
      {!loading && projects.length > 0 && visibleProjects.length === 0 && (
        <p role="status" className="page-note">
          {search.trim() ? `No projects match "${search}".` : 'No projects to show with this filter.'}
        </p>
      )}

      {/* Project list */}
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
            {/* Row header: drag handle (manage), name/edit, plus button (view mode) */}
            <div className="flex items-center justify-between gap-4 border-b border-[var(--border-strong)] pb-1">
              <div className="flex items-start gap-3">
                {/* Drag handle (manage mode only): hold and drag to reorder */}
                {managing && (
                  <span
                    draggable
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

                {/* Name: either an edit form (manage mode, this project) or a button */}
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
                      className={`min-h-9 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-[var(--text-h)] ${focusRing}`}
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
                    <button type="submit" className={textButton}>Save</button>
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

              {/* Plus button (view mode only): opens the centred ProjectPopup */}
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
                    />
                  )}
                </div>
              )}
            </div>

            {/* Meta line: role, created date, member count, last visited */}
            <p className="project-meta">
              Member · Created <time dateTime={project.createdAt}>{formatDate(project.createdAt)}</time> ·{' '}
              {project.members.length} {project.members.length === 1 ? 'member' : 'members'} ·{' '}
              {project.lastVisitedAt ? (
                <>
                  Last visited <time dateTime={project.lastVisitedAt}>{formatDateTime(project.lastVisitedAt)}</time>
                </>
              ) : (
                'Not visited yet'
              )}
            </p>

            {/* Description: editable button (manage) or plain text (view) */}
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

            {/* Manage mode action buttons: Up, Down, Archive, Delete */}
            {managing && (
              <div className="mt-1 flex flex-wrap gap-4">
                <button type="button" disabled={index === 0} onClick={() => handleMove(index, -1)} aria-label={`Move ${project.name} up`} className={`${textButton} flex items-center gap-1 disabled:opacity-40`}>
                  Up <ArrowIcon direction="up" />
                </button>
                <button type="button" disabled={index === projects.length - 1} onClick={() => handleMove(index, 1)} aria-label={`Move ${project.name} down`} className={`${textButton} flex items-center gap-1 disabled:opacity-40`}>
                  Down <ArrowIcon direction="down" />
                </button>
                <button type="button" onClick={() => askToConfirm('archive', project)} aria-label={`Archive ${project.name}`} className={textButton}>Archive</button>
                <button
                  type="button"
                  disabled={!project.canDelete}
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