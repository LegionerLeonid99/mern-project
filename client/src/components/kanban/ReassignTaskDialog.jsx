import { useId } from 'react';
import useDialog from '../../utils/useKanbanDialog.js';

const actionClass = 'kanban-button kanban-button-bordered justify-center px-2.5';

export default function ReassignTaskDialog({ assigneeName, onDecision }) {
  const dialogRef = useDialog();
  const id = useId();

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-details`}
      onCancel={(event) => {
        event.preventDefault();
        onDecision(false);
      }}
      className="prototype-dialog m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl bg-[var(--code-bg)] p-5 text-[var(--text-h)] shadow-xl backdrop:bg-black/50"
    >
      <div className="space-y-4 [overflow-wrap:anywhere]">
        <h2 id={`${id}-title`}>{assigneeName ? `Reassign this task to ${assigneeName}?` : 'Unassign this task?'}</h2>
        <p id={`${id}-details`} className="text-sm">
          {assigneeName
            ? 'You will no longer be able to edit, move or reassign this task.'
            : 'You will no longer be able to edit or move this task. You can still assign it while it is unassigned.'}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button autoFocus type="button" onClick={() => onDecision(false)} className={actionClass}>Cancel</button>
          <button type="button" onClick={() => onDecision(true)} className={`${actionClass} kanban-primary kanban-filled-button`}>
            {assigneeName ? 'Reassign' : 'Unassign'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
