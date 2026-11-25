import { useEffect, useId, useState } from 'react';
import {
  deleteTaskPromptRecord,
  loadTaskPromptRecords,
  saveTaskPromptRecord,
} from '../../api/tasks.js';

const AI_TOOLS = ['Claude', 'ChatGPT', 'Cursor', 'Lovable', 'Replit', 'Other'];
const OUTCOMES = [
  { id: 'worked', label: 'Worked', colour: 'var(--kanban-green)' },
  { id: 'partly', label: 'Partly', colour: 'var(--kanban-yellow)' },
  { id: 'didnt_work', label: "Didn't work", colour: 'var(--kanban-red)' },
];
const EMPTY_DRAFT = { prompt: '', outcome: '', note: '' };
const fieldClass =
  'mt-1 min-h-11 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text-h)]';
const buttonClass =
  'inline-flex min-h-11 items-center justify-center rounded-md border border-[var(--border-strong)] px-4 py-2 text-sm font-medium text-[var(--text-h)] hover:bg-[var(--accent-bg)] disabled:cursor-not-allowed disabled:opacity-50';
const textActionClass =
  'min-h-6 text-sm font-medium text-[var(--text)] hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-50';

function readableDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function readableDay(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
}

function firstLine(value) {
  return value.split(/\r?\n/, 1)[0].trim();
}

function outcomeOption(value) {
  return OUTCOMES.find(({ id }) => id === value) || OUTCOMES[2];
}

function stopTaskSubmit(event) {
  if (event.key !== 'Enter') return;
  event.stopPropagation();
  if (event.target.tagName !== 'TEXTAREA') event.preventDefault();
}

export default function TaskPromptRecords({
  projectId,
  taskId,
  contextSnapshot,
  tool,
  contextUpdatedAt,
  canEditContext,
  onContextChange,
  contextClassName,
  canEditTool,
  onToolChange,
}) {
  const id = useId();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ status: 'loading', records: [], canCreate: false });
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [pendingAction, setPendingAction] = useState('');
  const [error, setError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    loadTaskPromptRecords(projectId, taskId, controller.signal).then(
      (data) => {
        if (!Array.isArray(data?.records) || typeof data.canCreate !== 'boolean') {
          throw new Error('The server returned invalid prompt records.');
        }
        setResult({ status: 'success', records: data.records, canCreate: data.canCreate });
      },
      (issue) => {
        if (issue.name !== 'AbortError') {
          setResult({ status: 'error', records: [], canCreate: false, message: issue.message });
        }
      },
    );
    return () => controller.abort();
  }, [projectId, taskId, attempt]);

  function updateDraft(event) {
    const { name, value } = event.target;
    setDraft((current) => ({ ...current, [name]: value }));
    setError('');
    setCopyStatus('');
  }

  function chooseOutcome(outcome) {
    setDraft((current) => ({ ...current, outcome }));
    setError('');
    setCopyStatus('');
  }

  async function copyDraft() {
    const outcome = OUTCOMES.find((item) => item.id === draft.outcome)?.label || 'Not selected';
    const markdown = [
      '## Context / AI Briefing',
      contextSnapshot || 'No context provided.',
      '',
      '## AI Tool',
      tool || 'None',
      '',
      '## Prompt',
      draft.prompt || 'No prompt provided.',
      '',
      '## Outcome',
      outcome,
      ...(draft.note ? ['', draft.note] : []),
    ].join('\n');
    setCopyStatus('copying');
    try {
      await navigator.clipboard.writeText(markdown);
      setCopyStatus('success');
    } catch {
      setCopyStatus('error');
    }
  }

  async function createRecord() {
    if (!draft.prompt.trim()) {
      setError('Enter a prompt.');
      document.getElementById(`${id}-prompt`)?.focus();
      return;
    }
    if (!draft.outcome) {
      setError('Choose an outcome.');
      document.getElementById(`${id}-outcome`)?.focus();
      return;
    }
    setPendingAction('create');
    setError('');
    try {
      const saved = await saveTaskPromptRecord(projectId, taskId, null, {
        contextSnapshot,
        tool: tool || null,
        prompt: draft.prompt,
        outcome: draft.outcome,
        note: draft.note,
      });
      setResult((current) => ({
        ...current,
        records: [saved, ...current.records],
      }));
      setDraft(EMPTY_DRAFT);
    } catch (issue) {
      setError(issue.message);
    } finally {
      setPendingAction('');
    }
  }

  function startEditing(record) {
    setEditingId(record.id);
    setEditDraft({
      tool: record.tool || '',
      prompt: record.prompt,
      outcome: record.outcome,
      note: record.note || '',
    });
    setDeletingId(null);
    setError('');
  }

  async function saveEdit(recordId) {
    if (!editDraft.prompt.trim()) {
      setError('Enter a prompt.');
      return;
    }
    if (!editDraft.outcome) {
      setError('Choose an outcome.');
      return;
    }
    setPendingAction(`edit-${recordId}`);
    setError('');
    try {
      const saved = await saveTaskPromptRecord(projectId, taskId, recordId, {
        ...editDraft,
        tool: editDraft.tool || null,
      });
      setResult((current) => ({
        ...current,
        records: current.records.map((record) => (record.id === saved.id ? saved : record)),
      }));
      setEditingId(null);
      setEditDraft(null);
    } catch (issue) {
      setError(issue.message);
    } finally {
      setPendingAction('');
    }
  }

  async function removeRecord(recordId) {
    setPendingAction(`delete-${recordId}`);
    setError('');
    try {
      await deleteTaskPromptRecord(projectId, taskId, recordId);
      setResult((current) => ({
        ...current,
        records: current.records.filter((record) => record.id !== recordId),
      }));
      setDeletingId(null);
      if (editingId === recordId) {
        setEditingId(null);
        setEditDraft(null);
      }
    } catch (issue) {
      setError(issue.message);
    } finally {
      setPendingAction('');
    }
  }

  return (
    <section
      aria-labelledby={`${id}-title`}
      onKeyDown={stopTaskSubmit}
      className="space-y-4 text-sm"
    >
      <div className="space-y-3">
        <h3 id={`${id}-title`} className="text-base font-semibold text-[var(--text-h)]">
          AI prompt record
        </h3>
        <label className="block" htmlFor={`${id}-context`}>
          Context / AI Briefing
          <span className="mt-1 block text-xs leading-relaxed text-[var(--text)]">
            The background for this prompt. It is saved with the prompt, and kept on the task for next time.
          </span>
          <textarea
            id={`${id}-context`}
            name="context"
            rows={4}
            value={contextSnapshot}
            onChange={onContextChange}
            readOnly={!canEditContext}
            placeholder="Add context or an AI briefing"
            className={contextClassName}
          />
        </label>
        {contextUpdatedAt && (
          <p className="text-xs text-[var(--text)]">
            Context last saved: <time dateTime={contextUpdatedAt}>{readableDate(contextUpdatedAt)}</time>
          </p>
        )}
        <label className="block" htmlFor={`${id}-tool`}>
          AI Tool (optional)
          <select
            id={`${id}-tool`}
            name="contextTool"
            value={tool}
            onChange={onToolChange}
            disabled={!canEditTool}
            className={fieldClass}
          >
            <option value="">None</option>
            {AI_TOOLS.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>

      {result.status === 'loading' && <p role="status">Loading saved prompts…</p>}
      {result.status === 'error' && (
        <div className="space-y-2">
          <p role="alert">{result.message}</p>
          <button type="button" className={buttonClass} onClick={() => {
            setResult({ status: 'loading', records: [], canCreate: false });
            setAttempt((current) => current + 1);
          }}>
            Retry
          </button>
        </div>
      )}

      {result.status === 'success' && result.canCreate && (
        <div className="space-y-3">
          <label className="block" htmlFor={`${id}-prompt`}>
            Prompt (required)
            <textarea
              id={`${id}-prompt`}
              name="prompt"
              rows={3}
              maxLength={20000}
              value={draft.prompt}
              onChange={updateDraft}
              placeholder="Write the AI prompt"
              className={fieldClass}
            />
          </label>
          <fieldset className="border-0 p-0">
            <legend>Outcome result (required)</legend>
            <div
              id={`${id}-outcome`}
              tabIndex={-1}
              className="mt-1 flex gap-2"
            >
              {OUTCOMES.map((outcome) => (
                <button
                  key={outcome.id}
                  type="button"
                  name="outcome"
                  aria-label={outcome.label}
                  aria-pressed={draft.outcome === outcome.id}
                  title={outcome.label}
                  onClick={() => chooseOutcome(outcome.id)}
                  className="inline-flex min-h-6 items-center rounded-md border bg-[var(--bg)] p-1 font-mono text-xs/4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                  style={draft.outcome === outcome.id ? {
                    color: outcome.colour,
                    borderColor: outcome.colour,
                    background: `color-mix(in srgb, ${outcome.colour} 12%, transparent)`,
                  } : undefined}
                >
                  {outcome.label}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="block" htmlFor={`${id}-note`}>
            <span className="sr-only">Outcome details</span>
            <textarea
              id={`${id}-note`}
              name="note"
              rows={2}
              maxLength={5000}
              placeholder="Describe the outcome"
              value={draft.note}
              onChange={updateDraft}
              className={fieldClass}
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={Boolean(pendingAction)}
              onClick={createRecord}
              className="kanban-primary kanban-filled-button inline-flex min-h-11 items-center justify-center rounded-md border px-4 py-2 text-sm font-semibold enabled:hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Save prompt
            </button>
            <button
              type="button"
              disabled={copyStatus === 'copying'}
              onClick={copyDraft}
              className={buttonClass}
            >
              Copy as Markdown
            </button>
            <p role="status" aria-live="polite" className="text-xs text-[var(--text)]">
              {pendingAction === 'create' ? 'Saving prompt…' : ''}
              {copyStatus === 'success' && 'Copied!'}
              {copyStatus === 'copying' && 'Copying…'}
              {copyStatus === 'error' && 'Could not copy. Check clipboard permissions.'}
            </p>
          </div>
        </div>
      )}

      {result.status === 'success' && !result.canCreate && (
        <p className="text-xs text-[var(--text)]">
          You can view saved prompts for this task. Your project role cannot add new records.
        </p>
      )}

      {error && <p role="alert">{error}</p>}
      </div>

      {result.status === 'success' && (
        result.records.length ? (
          <ul className="space-y-2">
            {result.records.map((record) => {
              const outcome = outcomeOption(record.outcome);
              const editing = editingId === record.id;
              const deleting = deletingId === record.id;
              return (
                <li key={record.id} className="rounded-md border border-[var(--border)] bg-[var(--bg)]">
                  <details>
                    <summary className="cursor-pointer rounded-md px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]">
                      <span className="ml-1 inline-flex max-w-[calc(100%-1.5rem)] min-w-0 items-baseline align-middle text-sm">
                        <span className="truncate text-[var(--text-h)]">
                          {firstLine(record.contextSnapshot || '') || 'No context saved'}
                        </span>
                        <span className="ml-2 shrink-0 text-[var(--text)]">
                          · {record.tool || 'No tool'}
                        </span>
                        <time dateTime={record.createdAt} className="ml-2 shrink-0 text-[var(--text)]">
                          · {readableDay(record.createdAt)}
                        </time>
                      </span>
                    </summary>
                    <div className="space-y-3 border-t border-[var(--border)] p-3">
                      <div>
                        <h4 className="font-semibold">Context snapshot</h4>
                        <p className="mt-1 whitespace-pre-wrap text-[var(--text)]">
                          {record.contextSnapshot || 'No context was saved.'}
                        </p>
                      </div>
                      <div>
                        <h4 className="font-semibold">Prompt</h4>
                        <p className="mt-1 whitespace-pre-wrap text-[var(--text)]">{record.prompt}</p>
                      </div>
                      <div>
                        <h4 className="font-semibold">Outcome</h4>
                        <p className="mt-1 text-[var(--text)]">{outcome.label}</p>
                        {record.note && (
                          <p className="mt-3 whitespace-pre-wrap text-[var(--text)]">{record.note}</p>
                        )}
                      </div>
                      <p className="text-xs text-[var(--text)]">
                        {readableDay(record.createdAt)} · Saved by {record.authorName}{record.editedAt ? ' · edited' : ''}
                      </p>

                      {editing && editDraft && (
                        <div className="space-y-3 rounded-md border border-[var(--border)] p-3">
                          <label className="block" htmlFor={`${id}-${record.id}-tool`}>
                            AI Tool (optional)
                            <select
                              id={`${id}-${record.id}-tool`}
                              value={editDraft.tool}
                              onChange={(event) => setEditDraft((current) => ({ ...current, tool: event.target.value }))}
                              className={fieldClass}
                            >
                              <option value="">None</option>
                              {AI_TOOLS.map((item) => <option key={item} value={item}>{item}</option>)}
                            </select>
                          </label>
                          <label className="block" htmlFor={`${id}-${record.id}-prompt`}>
                            Prompt (required)
                            <textarea
                              id={`${id}-${record.id}-prompt`}
                              rows={3}
                              maxLength={20000}
                              value={editDraft.prompt}
                              onChange={(event) => setEditDraft((current) => ({ ...current, prompt: event.target.value }))}
                              placeholder="Write the AI prompt"
                              className={fieldClass}
                            />
                          </label>
                          <fieldset className="border-0 p-0">
                            <legend>Outcome result (required)</legend>
                            <div className="mt-1 flex gap-2">
                              {OUTCOMES.map((item) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  aria-label={item.label}
                                  aria-pressed={editDraft.outcome === item.id}
                                  onClick={() => setEditDraft((current) => ({ ...current, outcome: item.id }))}
                                  className="inline-flex min-h-6 items-center rounded-md border bg-[var(--bg)] p-1 font-mono text-xs/4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                                  style={editDraft.outcome === item.id ? {
                                    color: item.colour,
                                    borderColor: item.colour,
                                    background: `color-mix(in srgb, ${item.colour} 12%, transparent)`,
                                  } : undefined}
                                >
                                  {item.label}
                                </button>
                              ))}
                            </div>
                          </fieldset>
                          <label className="block" htmlFor={`${id}-${record.id}-note`}>
                            <span className="sr-only">Outcome details</span>
                            <textarea
                              id={`${id}-${record.id}-note`}
                              rows={2}
                              maxLength={5000}
                              placeholder="Describe the outcome"
                              value={editDraft.note}
                              onChange={(event) => setEditDraft((current) => ({ ...current, note: event.target.value }))}
                              className={fieldClass}
                            />
                          </label>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={Boolean(pendingAction)}
                              onClick={() => saveEdit(record.id)}
                              className={buttonClass}
                            >
                              Save record
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(pendingAction)}
                              onClick={() => {
                                setEditingId(null);
                                setEditDraft(null);
                                setError('');
                              }}
                              className={buttonClass}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {deleting && (
                        <div className="space-y-2 rounded-md border border-[var(--kanban-red)] p-3">
                          <p>Delete this saved prompt permanently?</p>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={Boolean(pendingAction)}
                              onClick={() => removeRecord(record.id)}
                              className={buttonClass}
                            >
                              Delete record
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(pendingAction)}
                              onClick={() => setDeletingId(null)}
                              className={buttonClass}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {record.canEdit && !editing && !deleting && (
                        <div className="flex flex-wrap items-center gap-2 pt-2">
                          <button type="button" onClick={() => startEditing(record)} className={textActionClass}>
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeletingId(record.id);
                              setEditingId(null);
                              setEditDraft(null);
                              setError('');
                            }}
                            className={textActionClass}
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="rounded-md border border-dashed border-[var(--border)] p-3 text-xs text-[var(--text)]">
            No saved prompts yet.
          </p>
        )
      )}
    </section>
  );
}
