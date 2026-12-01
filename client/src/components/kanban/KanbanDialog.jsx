// Shared shell and close control for Kanban task, milestone, and calendar dialogs.
import { useImperativeHandle } from 'react';
import useDialog from '../../utils/useKanbanDialog.js';

const dialogClass =
  'prototype-dialog m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl bg-[var(--code-bg)] p-5 text-[var(--text-h)] shadow-xl backdrop:bg-black/50';

export default function KanbanDialog({
  ref,
  titleId,
  descriptionId,
  onEscape,
  stopEscapePropagation = false,
  className = '',
  children,
}) {
  const dialogRef = useDialog();
  useImperativeHandle(ref, () => dialogRef.current, [dialogRef]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        if (stopEscapePropagation) event.stopPropagation();
        onEscape();
      }}
      className={`${dialogClass} ${className}`}
    >
      {children}
    </dialog>
  );
}

export function KanbanDialogLayout({ children }) {
  return <div className="grid min-w-0 grid-cols-1 gap-4">{children}</div>;
}

export function KanbanDialogActions({ children, alignStart = false, divider = false }) {
  return (
    <footer
      className={`flex flex-wrap items-center gap-2 ${alignStart ? '' : 'justify-end'} ${divider ? 'kanban-dialog-actions-divider' : ''}`}
    >
      {children}
    </footer>
  );
}

export function KanbanDialogClose({ label, onClick, disabled }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="kanban-button kanban-button-square text-2xl leading-none text-[var(--text)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
    >
      <span aria-hidden="true">×</span>
    </button>
  );
}
