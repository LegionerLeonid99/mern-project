import { useEffect, useId, useState } from 'react';
import { fetchGithubRepos, importGithubRepo } from '../api/projects';
import { recordProjectVisit } from '../utils/recentProjects';
import useDialog from '../utils/useKanbanDialog';

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';
const fieldClass = `min-h-9 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 text-sm text-[var(--text-h)] ${focusRing}`;
const buttonClass = `min-h-9 rounded-md border border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--text-h)] hover:bg-[var(--social-bg)] hover:text-[var(--accent)] ${focusRing}`;

/**
 * Native dialog modal to import issues from a GitHub repository into a new,
 * separate Kardex Kanban board and tasks (without populating AI context fields).
 */
export default function ImportGithubModal({ onImported, onClose }) {
  const dialogRef = useDialog();
  const titleId = useId();
  const repoInputId = useId();
  const repoSearchId = useId();
  const boardNameId = useId();
  const descriptionId = useId();
  const stateSelectId = useId();
  const limitSelectId = useId();
  const tokenInputId = useId();
  const errorId = useId();

  const [repos, setRepos] = useState([]);
  const [githubInfo, setGithubInfo] = useState({ githubConnected: false, handle: '' });
  const [loadingRepos, setLoadingRepos] = useState(true);
  const [repoListError, setRepoListError] = useState('');
  const [repoFilter, setRepoFilter] = useState('');

  const [repo, setRepo] = useState('');
  const [boardName, setBoardName] = useState('');
  const [description, setDescription] = useState('');
  const [state, setState] = useState('all');
  const [limit, setLimit] = useState('50');
  const [githubToken, setGithubToken] = useState('');

  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    fetchGithubRepos({ signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setRepos(Array.isArray(data?.repos) ? data.repos : []);
        setGithubInfo({
          githubConnected: Boolean(data?.githubConnected),
          handle: data?.handle || '',
        });
      })
      .catch((err) => {
        if (err.name === 'AbortError' || controller.signal.aborted) return;
        setRepoListError(err.message || 'Could not load your GitHub repositories.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingRepos(false);
      });

    return () => controller.abort();
  }, []);

  const filteredRepos = repos.filter((item) => {
    const q = repoFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      item.fullName.toLowerCase().includes(q) ||
      (item.description || '').toLowerCase().includes(q)
    );
  });

  const handleSelectRepo = (selected) => {
    setRepo(selected.fullName);
    setBoardName(selected.name || '');
    setDescription((selected.description || '').slice(0, 280));
    setError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (importing) return;

    if (!repo.trim()) {
      setError('Enter or select a GitHub repository (e.g. owner/repo).');
      return;
    }

    setError('');
    setImporting(true);
    try {
      const result = await importGithubRepo({
        repo: repo.trim(),
        boardName: boardName.trim() || undefined,
        description: description.trim() || undefined,
        state,
        limit: Number(limit),
        ...(githubToken.trim() ? { githubToken: githubToken.trim() } : {}),
      });

      if (result?.project?.id) {
        recordProjectVisit(result.project.id, result.project.name);
      }
      window.dispatchEvent(new Event('projectschange'));
      window.dispatchEvent(new Event('taskschange'));
      onImported?.(result);
    } catch (err) {
      setError(err.message || 'Could not import GitHub issues.');
      setImporting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!importing) onClose();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--code-bg)] p-5 text-left text-sm text-[var(--text-h)] shadow-[var(--shadow)] backdrop:bg-black/50 sm:p-6"
    >
      <form onSubmit={handleSubmit} noValidate aria-busy={importing} className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
          <div>
            <h2 id={titleId} className="!m-0 !text-lg !font-semibold text-[var(--text-h)]">
              Import GitHub Issues
            </h2>
            <p className="mt-1 text-xs text-[var(--text)]">
              Creates a separate Kardex Kanban board and imports repository issues into To Do, In Progress, Review, and Done without populating AI context yet.
            </p>
          </div>
          <button
            type="button"
            disabled={importing}
            onClick={onClose}
            aria-label="Close GitHub import dialog"
            className={`flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-md text-lg leading-none text-[var(--text)] hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] disabled:opacity-50 ${focusRing}`}
          >
            ×
          </button>
        </div>

        {/* Repository picker (when signed in via GitHub or GitHub username is set) */}
        <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text-h)]">
              {githubInfo.handle ? `Repositories for @${githubInfo.handle}` : 'Your GitHub repositories'}
            </span>
            {githubInfo.githubConnected && (
              <span className="rounded border border-[var(--accent-border)] bg-[var(--accent-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]">
                GitHub connected
              </span>
            )}
          </div>

          {loadingRepos ? (
            <p role="status" className="mt-2 text-xs text-[var(--text)]">
              Loading repositories…
            </p>
          ) : repoListError ? (
            <p role="status" className="mt-2 text-xs text-[var(--text)]">
              {repoListError} You can still enter any repository below.
            </p>
          ) : repos.length > 0 ? (
            <div className="mt-2 space-y-2">
              <label htmlFor={repoSearchId} className="sr-only">
                Filter your GitHub repositories
              </label>
              <input
                id={repoSearchId}
                type="search"
                value={repoFilter}
                onChange={(event) => setRepoFilter(event.target.value)}
                placeholder="Filter repositories…"
                className={`min-h-8 w-full rounded-md border border-[var(--border)] bg-[var(--code-bg)] px-2.5 text-xs text-[var(--text-h)] ${focusRing}`}
              />
              <ul
                aria-label="GitHub repositories"
                className="m-0 max-h-36 list-none space-y-1 overflow-y-auto p-0"
              >
                {filteredRepos.map((item) => {
                  const selected = repo.trim().toLowerCase() === item.fullName.toLowerCase();
                  return (
                    <li key={item.id || item.fullName}>
                      <button
                        type="button"
                        onClick={() => handleSelectRepo(item)}
                        aria-pressed={selected}
                        className={`flex min-h-9 w-full items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors ${focusRing} ${
                          selected
                            ? 'border-[var(--accent)] bg-[var(--accent-bg)] text-[var(--text-h)]'
                            : 'border-[var(--border)] bg-[var(--code-bg)] text-[var(--text-h)] hover:border-[var(--border-strong)] hover:bg-[var(--social-bg)]'
                        }`}
                      >
                        <span className="min-w-0 truncate font-medium">{item.fullName}</span>
                        <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-[var(--text)]">
                          <span className="rounded border border-[var(--border)] px-1.5 py-0.5">
                            {item.private ? 'Private' : 'Public'}
                          </span>
                          <span className="tabular-nums">{item.openIssuesCount} open</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
                {filteredRepos.length === 0 && (
                  <li className="px-1 py-1.5 text-xs text-[var(--text)]">
                    No matching repositories. Enter any owner/repo manually below.
                  </li>
                )}
              </ul>
            </div>
          ) : (
            <p className="mt-2 text-xs text-[var(--text)]">
              Enter any public <code className="text-[11px]">owner/repo</code> or GitHub URL below, or sign in with GitHub to list your repositories automatically.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={repoInputId} className="text-xs font-semibold text-[var(--text-h)]">
            GitHub repository
          </label>
          <input
            id={repoInputId}
            type="text"
            value={repo}
            onChange={(event) => {
              setRepo(event.target.value);
              setError('');
            }}
            placeholder="owner/repo or https://github.com/owner/repo"
            autoFocus
            required
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            className={fieldClass}
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={boardNameId} className="text-xs font-semibold text-[var(--text-h)]">
            Kanban board name (optional)
          </label>
          <input
            id={boardNameId}
            type="text"
            value={boardName}
            onChange={(event) => {
              setBoardName(event.target.value);
              setError('');
            }}
            maxLength={60}
            placeholder="Defaults to repository name"
            className={fieldClass}
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={descriptionId} className="text-xs font-semibold text-[var(--text-h)]">
            Description (optional)
          </label>
          <textarea
            id={descriptionId}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={280}
            rows={2}
            placeholder="Defaults to repository description"
            className={`${fieldClass} resize-y py-1.5`}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <label htmlFor={stateSelectId} className="text-xs font-semibold text-[var(--text-h)]">
              Issues to import
            </label>
            <select
              id={stateSelectId}
              value={state}
              onChange={(event) => setState(event.target.value)}
              className={fieldClass}
            >
              <option value="all">Open &amp; closed issues</option>
              <option value="open">Open issues only</option>
              <option value="closed">Closed issues only</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor={limitSelectId} className="text-xs font-semibold text-[var(--text-h)]">
              Max issues
            </label>
            <select
              id={limitSelectId}
              value={limit}
              onChange={(event) => setLimit(event.target.value)}
              className={fieldClass}
            >
              <option value="25">Up to 25 issues</option>
              <option value="50">Up to 50 issues</option>
              <option value="100">Up to 100 issues</option>
            </select>
          </div>
        </div>

        <details className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs">
          <summary className={`cursor-pointer font-medium text-[var(--text-h)] ${focusRing}`}>
            Private repository or rate-limit token (optional)
          </summary>
          <div className="mt-2 flex flex-col gap-1">
            <label htmlFor={tokenInputId} className="text-[11px] text-[var(--text)]">
              Personal access token (used once for this import, never stored)
            </label>
            <input
              id={tokenInputId}
              type="password"
              value={githubToken}
              onChange={(event) => setGithubToken(event.target.value)}
              autoComplete="off"
              placeholder="ghp_… or github_pat_…"
              className={fieldClass}
            />
          </div>
        </details>

        {error && (
          <p id={errorId} role="alert" className="m-0 rounded-md border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3 py-2 text-xs text-[var(--danger)]">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-3 pt-1">
          <button type="button" disabled={importing} onClick={onClose} className={buttonClass}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={importing}
            className={`min-h-9 rounded-md bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--bg)] hover:opacity-90 disabled:opacity-60 ${focusRing}`}
          >
            {importing ? 'Importing…' : 'Import into Kanban Board'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
