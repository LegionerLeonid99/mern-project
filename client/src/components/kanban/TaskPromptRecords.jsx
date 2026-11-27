import { useEffect, useId, useState } from 'react';
import { deleteTaskPromptRecord, loadTaskPromptRecords, saveTaskPromptRecord } from '../../api/tasks.js';
import { hasRealBriefing } from '../../utils/kanban.js';

const TOOLS = ['Claude', 'ChatGPT', 'Cursor', 'Lovable', 'Replit', 'Other'];
const MAX_TOOL_NAME_LENGTH = 80;
const OUTCOMES = [
  { id: 'worked', label: 'Worked', colour: 'var(--kanban-green)' },
  { id: 'partly', label: 'Partly', colour: 'var(--kanban-yellow)' },
  { id: 'didnt_work', label: "Didn't work", colour: 'var(--kanban-red)' },
];
const fieldClass = 'kanban-placeholder mt-1 min-h-11 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text-h)]';
const buttonClass = 'inline-flex min-h-11 items-center justify-center rounded-md border border-[var(--border-strong)] px-4 py-2 text-sm font-medium text-[var(--text-h)] hover:bg-[var(--accent-bg)] disabled:opacity-50';
const textActionClass = 'min-h-6 text-sm font-medium text-[var(--text)] hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-50';

function date(value) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 'Unknown date' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(parsed);
}

function recordBriefing(record) {
  return record?.briefing || record?.contextSnapshot || '';
}

function PromptToolField({ tool, onChange, canEdit = true }) {
  const id = useId();
  const [customName, setCustomName] = useState(null);
  const matchesCustomEntry = customName !== null && (customName || 'Other') === tool;
  const selectValue = matchesCustomEntry || (tool && !TOOLS.includes(tool)) ? 'Other' : tool;

  return (
    <div className="space-y-2">
      <label htmlFor={`${id}-tool`} className="block">
        AI Tool (optional)
        <select
          id={`${id}-tool`}
          value={selectValue}
          disabled={!canEdit}
          onChange={(event) => {
            const selected = event.target.value;
            setCustomName(selected === 'Other' ? '' : null);
            onChange(selected);
          }}
          className={fieldClass}
        >
          <option value="">None</option>
          {TOOLS.map((item) => <option key={item}>{item}</option>)}
        </select>
      </label>
      {selectValue === 'Other' && (
        <label htmlFor={`${id}-tool-name`} className="block">
          Tool name (optional)
          <input
            id={`${id}-tool-name`}
            type="text"
            maxLength={MAX_TOOL_NAME_LENGTH}
            placeholder="e.g. Gemini"
            value={matchesCustomEntry ? customName : tool === 'Other' ? '' : tool}
            readOnly={!canEdit}
            onChange={(event) => {
              const name = event.target.value;
              setCustomName(name);
              onChange(name || 'Other');
            }}
            className={fieldClass}
          />
        </label>
      )}
    </div>
  );
}

export default function TaskPromptRecords({ projectId, taskId, briefing, tool, outcome, note, canEdit,
  onBriefingChange, onToolChange, onOutcomeChange, onNoteChange, onLatestRecord, onRequestTaskSave, contextClassName }) {
  const id = useId();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ status: taskId ? 'loading' : 'success', records: [] });
  const [editingId, setEditingId] = useState(null);
  const [edit, setEdit] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!taskId) return undefined;
    const controller = new AbortController();
    loadTaskPromptRecords(projectId, taskId, controller.signal).then((data) => {
      if (!Array.isArray(data?.records)) throw new Error('The server returned invalid prompt records.');
      setResult({ status: 'success', records: data.records });
      onLatestRecord(data.records[0] || null, true);
    }, (issue) => {
      if (issue.name !== 'AbortError') setResult({ status: 'error', records: [], message: issue.message });
    });
    return () => controller.abort();
  }, [projectId, taskId, attempt, onLatestRecord]);

  async function create() {
    if (!hasRealBriefing(briefing)) {
      setError('Enter briefing content, not only the template headings.');
      document.getElementById(`${id}-briefing`)?.focus();
      return;
    }
    if (!taskId) return onRequestTaskSave();
    setPending('create'); setError('');
    try {
      const saved = await saveTaskPromptRecord(projectId, taskId, null, { briefing, tool: tool || null, outcome: outcome || null, note });
      setResult((current) => ({ ...current, records: [saved, ...current.records.filter(({ id: recordId }) => recordId !== saved.id)] }));
      onLatestRecord(saved, false);
      window.dispatchEvent(new Event('taskschange'));
    } catch (issue) { setError(issue.message); } finally { setPending(''); }
  }

  function startEdit(record) {
    setEditingId(record.id);
    setEdit({ briefing: recordBriefing(record), tool: record.tool || '', outcome: record.outcome || '', note: record.note || '' });
    setDeletingId(null); setError('');
  }

  async function saveEdit(recordId) {
    if (!hasRealBriefing(edit.briefing)) return setError('Enter briefing content, not only the template headings.');
    setPending(`edit-${recordId}`); setError('');
    try {
      const saved = await saveTaskPromptRecord(projectId, taskId, recordId, { ...edit, tool: edit.tool || null, outcome: edit.outcome || null });
      setResult((current) => {
        const records = current.records.map((record) => record.id === saved.id ? saved : record);
        onLatestRecord(records[0] || null, records[0]?.id === saved.id);
        return { ...current, records };
      });
      setEditingId(null); setEdit(null);
      window.dispatchEvent(new Event('taskschange'));
    } catch (issue) { setError(issue.message); } finally { setPending(''); }
  }

  async function remove(recordId) {
    setPending(`delete-${recordId}`); setError('');
    try {
      await deleteTaskPromptRecord(projectId, taskId, recordId);
      setResult((current) => {
        const records = current.records.filter(({ id }) => id !== recordId);
        onLatestRecord(records[0] || null, current.records[0]?.id === recordId);
        return { ...current, records };
      });
      setDeletingId(null);
      window.dispatchEvent(new Event('taskschange'));
    } catch (issue) { setError(issue.message); } finally { setPending(''); }
  }

  return <section aria-labelledby={`${id}-title`} onKeyDown={(event) => {
    if (event.key === 'Enter') { event.stopPropagation(); if (event.target.tagName !== 'TEXTAREA') event.preventDefault(); }
  }} className="space-y-4 text-sm">
    <h3 id={`${id}-title`} className="text-base font-semibold text-[var(--text-h)]">AI Context / Briefing</h3>
    <label className="block" htmlFor={`${id}-briefing`}>Briefing {canEdit && '(required to save a record)'}
      <textarea id={`${id}-briefing`} rows={8} value={briefing} onChange={onBriefingChange} readOnly={!canEdit} placeholder="Describe the background, constraints, prompt used, attempts, and next steps" className={contextClassName} />
    </label>
    <PromptToolField tool={tool} onChange={onToolChange} canEdit={canEdit} />
    <fieldset disabled={!canEdit} aria-labelledby={`${id}-outcome-label`} className="border-0 p-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span id={`${id}-outcome-label`}>Outcome (optional)</span>
      <div id={`${id}-outcome`} tabIndex={-1} className="flex gap-2">
        {OUTCOMES.map((item) => (
          <button
            key={item.id}
            type="button"
            name="outcome"
            aria-label={item.label}
            aria-pressed={outcome === item.id}
            title={item.label}
            onClick={() => onOutcomeChange(outcome === item.id ? '' : item.id)}
            className="inline-flex shrink-0 items-center rounded-md border bg-[var(--bg)] p-1 font-mono text-xs/4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            style={outcome === item.id ? {
              color: item.colour,
              borderColor: item.colour,
              background: `color-mix(in srgb, ${item.colour} 12%, transparent)`,
            } : undefined}
          >
            {item.label}
          </button>
        ))}
      </div>
      </div>
    </fieldset>
    <label className="block" htmlFor={`${id}-note`}>
      <span className="sr-only">Outcome details</span>
      <textarea id={`${id}-note`} rows={2} maxLength={5000} placeholder="Describe the outcome" value={note} onChange={onNoteChange} readOnly={!canEdit} className={fieldClass} />
    </label>
    {error && <p role="alert" className="text-[var(--kanban-bug)]">{error}</p>}
    {canEdit && <button type="button" onClick={create} disabled={pending === 'create'} className={`${buttonClass} kanban-primary`}>Save to Prompt Library</button>}
    {result.status === 'loading' && <p role="status">Loading briefing history…</p>}
    {result.status === 'error' && <p role="alert">{result.message} <button type="button" className={textActionClass} onClick={() => setAttempt((value) => value + 1)}>Retry</button></p>}
    {result.status === 'success' && result.records.length > 0 && <div className="space-y-3"><h4 className="font-normal text-[var(--text-h)]">History</h4>
      {result.records.map((record) => <article key={record.id} className="rounded-md border border-[var(--border)] p-3">
        {editingId === record.id ? <div className="space-y-3">
          <label className="block">Briefing<textarea rows={7} value={edit.briefing} onChange={(event) => setEdit((current) => ({ ...current, briefing: event.target.value }))} className={fieldClass} /></label>
          <PromptToolField tool={edit.tool} onChange={(value) => setEdit((current) => ({ ...current, tool: value }))} />
          <fieldset aria-labelledby={`${id}-${record.id}-outcome-label`} className="border-0 p-0"><div className="flex flex-wrap items-center gap-x-3 gap-y-2"><span id={`${id}-${record.id}-outcome-label`}>Outcome (optional)</span><div className="flex gap-2">{OUTCOMES.map((item) => <button key={item.id} type="button" aria-label={item.label} aria-pressed={edit.outcome === item.id} onClick={() => setEdit((current) => ({ ...current, outcome: current.outcome === item.id ? '' : item.id }))} className="inline-flex shrink-0 items-center rounded-md border bg-[var(--bg)] p-1 font-mono text-xs/4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]" style={edit.outcome === item.id ? { color: item.colour, borderColor: item.colour, background: `color-mix(in srgb, ${item.colour} 12%, transparent)` } : undefined}>{item.label}</button>)}</div></div></fieldset>
          <label className="block"><span className="sr-only">Outcome details</span><textarea rows={2} maxLength={5000} placeholder="Describe the outcome" value={edit.note} onChange={(event) => setEdit((current) => ({ ...current, note: event.target.value }))} className={fieldClass} /></label>
          <div className="flex gap-3"><button type="button" className={textActionClass} onClick={() => saveEdit(record.id)} disabled={pending === `edit-${record.id}`}>Save</button><button type="button" className={textActionClass} onClick={() => { setEditingId(null); setEdit(null); }}>Cancel</button></div>
        </div> : (
          <details>
            <summary className="cursor-pointer text-[var(--text-h)]">
              <span className="font-medium">{recordBriefing(record).split(/\r?\n/).find((line) => !line.trim().startsWith('#') && line.trim()) || 'AI briefing'}</span>
              {' · '}{record.tool || 'No tool'}{' · '}{date(record.createdAt)}
            </summary>
            <div className="mt-3 space-y-2 whitespace-pre-wrap text-[var(--text)]">
              <p><strong>Briefing</strong><br />{recordBriefing(record) || 'No briefing was saved.'}</p>
              <p><strong>Outcome</strong><br />{OUTCOMES.find((item) => item.id === record.outcome)?.label || 'Not recorded'}</p>
              {record.note && <p>{record.note}</p>}
              <p>{record.authorName} · {date(record.createdAt)}</p>
            </div>
          </details>
        )}
        {record.canEdit && editingId !== record.id && <div className="mt-3 flex gap-3"><button type="button" className={textActionClass} onClick={() => startEdit(record)}>Edit</button><button type="button" className={textActionClass} onClick={() => setDeletingId(record.id)}>Delete</button></div>}
        {deletingId === record.id && <div className="mt-3 flex items-center gap-3"><span>Delete this record?</span><button type="button" className={textActionClass} onClick={() => remove(record.id)} disabled={pending === `delete-${record.id}`}>Delete</button><button type="button" className={textActionClass} onClick={() => setDeletingId(null)}>Cancel</button></div>}
      </article>)}
    </div>}
  </section>;
}
