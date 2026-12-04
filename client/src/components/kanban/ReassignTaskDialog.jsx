// Confirms assignment changes that can take away a contributor's editing access.
import { useId } from 'react';
import KanbanDialog, { KanbanDialogActions, KanbanDialogLayout } from './KanbanDialog.jsx';

const actionClass = 'kanban-button kanban-button-bordered justify-center px-2.5';

export default function ReassignTaskDialog({ assigneeName, onDecision }) {
  const id = useId();

  return (
    <KanbanDialog
      titleId={`${id}-title`}
      descriptionId={`${id}-details`}
      onEscape={() => onDecision(false)}
      className="[overflow-wrap:anywhere]"
    >
      <KanbanDialogLayout>
        <header>
          <h2 id={`${id}-title`}>
            {assigneeName ? `Reassign this task to ${assigneeName}?` : 'Unassign this task?'}
          </h2>
        </header>
        <p id={`${id}-details`} className="text-sm">
          {assigneeName
            ? 'You will no longer be able to edit, move or reassign this task.'
            : 'You will no longer be able to edit or move this task. You can still assign it while it is unassigned.'}
        </p>
        <KanbanDialogActions>
          <button autoFocus type="button" onClick={() => onDecision(false)} className={actionClass}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onDecision(true)}
            className={`${actionClass} kanban-primary kanban-filled-button`}
          >
            {assigneeName ? 'Reassign' : 'Unassign'}
          </button>
        </KanbanDialogActions>
      </KanbanDialogLayout>
    </KanbanDialog>
  );
}
