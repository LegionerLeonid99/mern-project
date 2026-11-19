// client/src/pages/Projects.jsx
// The Projects page: lists the logged-in user's projects, lets them create one,
// and has a "Manage Projects" mode (edit, reorder, archive, delete).

import { useEffect, useState } from 'react';
import Breadcrumb from '../components/Breadcrumb';
import ProjectPopup from '../components/ProjectPopup';
import ProjectBoard from './ProjectBoard';
import './Projects.css';

// Where the Express server runs. Set VITE_API_URL in client/.env to change it.
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001';

// Tailwind classes used in several places, kept here so the JSX stays readable.
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';
// Text buttons: heading colour, then the accent colour on hover (the finger pointer comes from Projects.css).
const textButton = `min-h-9 text-[var(--text-h)] hover:text-[var(--accent)] ${focusRing}`;

// Small helper for talking to the server. Returns the "data" part of our { ok, data } response.
async function api(path = '', options = {}) {
  let response;
  try {
    response = await fetch(`${API_URL}/api/projects${path}`, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
  } catch {
    throw new Error('Could not reach the server. Is it running?');
  }
  const json = await response.json();
  if (!json.ok) throw new Error(json.error);
  return json.data;
}

// Turns a saved date into something like "12 Nov 2026".
function formatDate(date) {
  return new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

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
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState(''); // read out by screen readers
  const [managing, setManaging] = useState(false); // true while "Manage Projects" is on
  const [selectedId, setSelectedId] = useState(null); // project shown in the popup
  const [boardId, setBoardId] = useState(null); // project whose Kanban board is open
  const [search, setSearch] = useState(''); // what is typed in the search box

  // Create form
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [createError, setCreateError] = useState('');

  // Drag and drop (manage mode): which project is being dragged and where it would land
  const [draggingId, setDraggingId] = useState(null);
  const [dropTarget, setDropTarget] = useState(null); // { id, position }: lands "before" or "after" that project
  const [movedId, setMovedId] = useState(null); // the project that was just moved, it gets a short highlight

  // Edit name and description (only one project at a time)
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editField, setEditField] = useState('name'); // which box gets the cursor first: 'name' or 'description'

  // Load the projects once when the page opens.
  useEffect(() => {
    api()
      .then(setProjects)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  // Runs a server action. If it fails the error message is shown at the top of the page.
  const run = async (action, successMessage) => {
    setError('');
    try {
      await action();
      setMessage(successMessage);
    } catch (err) {
      setError(err.message);
    }
  };

  // Remembers which project was picked so the other pages can use it, then opens its board.
  const enterProject = (id, goToBoard = true) => {
    localStorage.setItem('activeProjectId', id);
    if (goToBoard) {
      setSelectedId(null); // close the popup so it is not still open when we come back
      setBoardId(id);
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

  // Closes the popup. returnFocus is true when it was closed with the keyboard (Escape),
  // so the focus goes back to the "+" button the user came from.
  const closePopup = (returnFocus) => {
    const closingId = selectedId;
    setSelectedId(null);
    if (returnFocus) document.getElementById(`plus-${closingId}`)?.focus();
  };

  // Create form: sends the new project to the server, then adds it to the bottom of the list.
  const handleCreate = async (event) => {
    event.preventDefault();
    setCreateError('');
    try {
      const created = await api('', {
        method: 'POST',
        body: JSON.stringify({ name: newName, description: newDescription }),
      });
      setProjects([...projects, created]);
      setNewName('');
      setNewDescription('');
      setShowCreate(false);
      setMessage('Project created.');
    } catch (err) {
      setCreateError(err.message);
    }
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
      setProjects(projects.map((p) => (p.id === id ? updated : p)));
      setEditingId(null);
    }, 'Project updated.');
  };

  // Shows a new order straight away, then saves it. If the server refuses, the old order comes back.
  const saveOrder = (reordered, successMessage) => {
    const before = projects;
    setProjects(reordered);
    run(async () => {
      try {
        await api('/reorder', { method: 'PATCH', body: JSON.stringify({ ids: reordered.map((p) => p.id) }) });
      } catch (err) {
        setProjects(before);
        throw err;
      }
    }, successMessage);
  };

  // Highlights a project for one second after it was moved, so it is easy to see where it went.
  const showMoved = (id) => {
    setMovedId(id);
    setTimeout(() => setMovedId(null), 1000);
  };

  // Up / Down buttons: direction is -1 (up) or 1 (down). They swap two neighbours.
  // These are also the keyboard way to reorder, since dragging needs a mouse.
  const handleMove = (index, direction) => {
    const reordered = [...projects];
    [reordered[index], reordered[index + direction]] = [reordered[index + direction], reordered[index]];
    saveOrder(reordered, 'Project moved.');
    showMoved(reordered[index + direction].id);
  };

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

  // Archive: hides the project from this list but keeps it in the database.
  const handleArchive = (id) =>
    run(async () => {
      await api(`/${id}`, { method: 'PATCH', body: JSON.stringify({ archived: true }) });
      setProjects(projects.filter((p) => p.id !== id));
    }, 'Project archived.');

  // Delete: asks first, because this one cannot be undone.
  const handleDelete = (id) => {
    if (!window.confirm('Delete this project for good? This cannot be undone.')) return;
    run(async () => {
      await api(`/${id}`, { method: 'DELETE' });
      setProjects(projects.filter((p) => p.id !== id));
      setSelectedId(null);
    }, 'Project deleted.');
  };

  // Used by the popup. It throws on failure so the popup can show the message itself.
  const handleInvite = async (id, email) => {
    const updated = await api(`/${id}/invite`, { method: 'POST', body: JSON.stringify({ email }) });
    setProjects(projects.map((p) => (p.id === id ? updated : p)));
  };

  // The projects that match the search. While managing, the search is empty so this is every project.
  const visibleProjects = projects.filter((project) =>
    project.name.toLowerCase().includes(search.trim().toLowerCase())
  );

  // The white line that shows where the dragged project will land (above or below this row).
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
    <div className="projects-page mx-auto w-full max-w-6xl px-8 py-8">
      <Breadcrumb trail={[{ label: 'Projects' }]} />

      {/* Title on the left and the main "Create" button on the right, like the Members page */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1>Projects</h1>

        {/* The create button hides while managing, like the plus buttons */}
        {!managing && (
          /* The words and the + are one button, so the whole thing can be clicked.
             The icon is hidden from screen readers, so the words give the button its name. */
          <button
            type="button"
            onClick={() => setShowCreate(!showCreate)}
            aria-expanded={showCreate}
            className={`flex min-h-9 items-center gap-2 whitespace-nowrap rounded-md bg-[var(--accent)] px-4 text-[var(--bg)] hover:opacity-90 ${focusRing}`}
          >
            Create a New Project
            <PlusIcon />
          </button>
        )}
      </div>

      {/* Toolbar: the long search box (or a short hint while managing) and the Manage button */}
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        {managing ? (
          <div className="text-xs text-[var(--text)]">
            <p>Drag the dots or use Up / Down to reorder.</p>
            <p>Click a name or description to edit it.</p>
          </div>
        ) : (
          /* Search box (hidden while managing, because reordering needs the full list) */
          projects.length > 0 && (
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
          )
        )}

        {/* ml-auto keeps the button on the right even when the search box is missing. */}
        <button
          type="button"
          onClick={() => {
            setManaging(!managing);
            setEditingId(null);
            setSelectedId(null);
            setSearch(''); // manage mode always shows every project, so the search is cleared
          }}
          aria-pressed={managing}
          className={`ml-auto min-h-9 whitespace-nowrap rounded-md border px-4 hover:bg-[var(--accent-bg)] hover:text-[var(--accent)] ${
            managing
              ? 'border-[var(--accent)] bg-[var(--accent-bg)] text-[var(--accent)]' // lit up while manage mode is on
              : 'border-[var(--border-strong)] text-[var(--text-h)]'
          } ${focusRing}`}
        >
          {managing ? 'Done Managing' : 'Manage Projects'}
        </button>
      </div>

      {showCreate && !managing && (
        <form onSubmit={handleCreate} noValidate className="mt-4 flex w-full max-w-md flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="new-name">Project name</label>
            <input
              id="new-name"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              maxLength={60}
              aria-invalid={Boolean(createError)}
              aria-describedby={createError ? 'create-error' : undefined}
              className={`min-h-9 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-[var(--text-h)] ${focusRing}`}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="new-description">Description (optional)</label>
            <input
              id="new-description"
              value={newDescription}
              onChange={(event) => setNewDescription(event.target.value)}
              maxLength={280}
              className={`min-h-9 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-[var(--text-h)] ${focusRing}`}
            />
          </div>
          {createError && (
            <p id="create-error" role="alert" className="m-0 text-xs text-[var(--danger)]">
              {createError}
            </p>
          )}
          <div className="flex gap-4">
            <button type="submit" className={textButton}>Create</button>
            <button type="button" onClick={() => setShowCreate(false)} className={textButton}>Cancel</button>
          </div>
        </form>
      )}

      {/* role="status" and role="alert" make screen readers announce changes */}
      <p role="status" className="sr-only">{message}</p>
      {error && <p role="alert" className="page-note text-[var(--danger)]">{error}</p>}

      {loading && <p role="status" className="page-note">Loading your projects…</p>}
      {!loading && projects.length === 0 && !error && (
        <p className="page-note">You have no projects yet. Use "Create a New Project" to add one.</p>
      )}

      {!loading && projects.length > 0 && visibleProjects.length === 0 && (
        <p role="status" className="page-note">No projects match "{search}".</p>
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

              {/* The + button (hidden while managing). The popup opens right under it. */}
              {!managing && (
                <div className="relative">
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
                      onDelete={handleDelete}
                      onEnter={enterProject}
                    />
                  )}
                </div>
              )}
            </div>

            {/* You only see projects you are in, so you are always a member. Then the date and team size. */}
            <p className="project-meta">
              Member · Created <time dateTime={project.createdAt}>{formatDate(project.createdAt)}</time> ·{' '}
              {project.members.length} {project.members.length === 1 ? 'member' : 'members'}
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

            {/* Manage buttons sit under the project */}
            {managing && (
              <div className="mt-1 flex flex-wrap gap-4">
                <button type="button" disabled={index === 0} onClick={() => handleMove(index, -1)} aria-label={`Move ${project.name} up`} className={`${textButton} flex items-center gap-1 disabled:opacity-40`}>
                  Up <ArrowIcon direction="up" />
                </button>
                <button type="button" disabled={index === projects.length - 1} onClick={() => handleMove(index, 1)} aria-label={`Move ${project.name} down`} className={`${textButton} flex items-center gap-1 disabled:opacity-40`}>
                  Down <ArrowIcon direction="down" />
                </button>
                <button type="button" onClick={() => handleArchive(project.id)} aria-label={`Archive ${project.name}`} className={textButton}>Archive</button>
                <button
                  type="button"
                  disabled={!project.canDelete}
                  onClick={() => handleDelete(project.id)}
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