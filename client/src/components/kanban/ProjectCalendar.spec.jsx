// Tests for ProjectCalendar's phone month grid: day buttons and their task counts, selecting a
// day to list its tasks, "Add task", month navigation, and the "no due date" dialog.
// The wide-screen table is also in the DOM (CSS hides one or the other), so queries are scoped
// to the phone region ("Monthly calendar").
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ProjectCalendar from './ProjectCalendar';

const NOW = new Date(2026, 11, 15); // Tue 15 Dec 2026 (December has 31 days, starts on a Tuesday)

const task = (over) => ({
  id: 't', title: 'Task', status: 'todo', type: 'feature', priority: 'medium',
  dueDate: '2026-12-15', assigneeUserId: 'u1', ...over,
});
const members = [{ userId: 'u1', name: 'Ana Smith', email: 'ana@example.com' }];

function setup(props = {}) {
  const onEdit = vi.fn();
  const onAddTask = vi.fn();
  render(<ProjectCalendar tasks={[]} members={members} now={NOW} onEdit={onEdit} onAddTask={onAddTask} {...props} />);
  const phone = screen.getByRole('region', { name: 'Monthly calendar' });
  return { onEdit, onAddTask, phone };
}
// The day buttons, in date order (index 0 = the 1st).
const dayButtons = (phone) => within(phone).getAllByRole('button', { name: /\d+ tasks?$/ });

describe('ProjectCalendar (phone month grid)', () => {
  test('shows the month name and one button per day', () => {
    const { phone } = setup();
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('December 2026');
    expect(dayButtons(phone)).toHaveLength(31);
  });

  test('today is marked as the current date and selected by default', () => {
    const { phone } = setup();
    const today = dayButtons(phone)[14];
    expect(today).toHaveAttribute('aria-current', 'date');
    expect(today).toHaveAttribute('aria-pressed', 'true');
    expect(dayButtons(phone)[0]).toHaveAttribute('aria-pressed', 'false');
  });

  test('each day button names its task count', () => {
    const { phone } = setup({
      tasks: [task({ id: 'a' }), task({ id: 'b' }), task({ id: 'c', dueDate: '2026-12-20' })],
    });
    expect(dayButtons(phone)[14]).toHaveAccessibleName(/2 tasks$/);
    expect(dayButtons(phone)[19]).toHaveAccessibleName(/1 task$/);
    expect(dayButtons(phone)[0]).toHaveAccessibleName(/0 tasks$/);
  });

  test('draws at most three dots for a busy day', () => {
    const tasks = [1, 2, 3, 4, 5].map((n) => task({ id: `t${n}` }));
    const { phone } = setup({ tasks });
    const dots = dayButtons(phone)[14].querySelectorAll('[aria-hidden="true"] > span');
    expect(dots).toHaveLength(3);
  });

  test('lists the selected day\'s tasks underneath', () => {
    const { phone } = setup({ tasks: [task({ id: 'a', title: 'Ship it' }), task({ id: 'b', title: 'Later', dueDate: '2026-12-20' })] });
    expect(within(phone).getByText('Ship it')).toBeInTheDocument();
    expect(within(phone).queryByText('Later')).not.toBeInTheDocument();
  });

  test('tapping another day switches the list', async () => {
    const { phone } = setup({ tasks: [task({ id: 'a', title: 'Ship it' }), task({ id: 'b', title: 'Later', dueDate: '2026-12-20' })] });
    await userEvent.click(dayButtons(phone)[19]);
    expect(dayButtons(phone)[19]).toHaveAttribute('aria-pressed', 'true');
    expect(dayButtons(phone)[14]).toHaveAttribute('aria-pressed', 'false');
    expect(within(phone).getByText('Later')).toBeInTheDocument();
    expect(within(phone).queryByText('Ship it')).not.toBeInTheDocument();
  });

  test('a day with no tasks says so', async () => {
    const { phone } = setup();
    await userEvent.click(dayButtons(phone)[2]);
    expect(within(phone).getByRole('status')).toHaveTextContent('No tasks due this day.');
  });

  test('"Add task" passes the selected date', async () => {
    const { phone, onAddTask } = setup();
    await userEvent.click(dayButtons(phone)[19]);
    await userEvent.click(within(phone).getByRole('button', { name: 'Add task' }));
    expect(onAddTask).toHaveBeenCalledWith('2026-12-20');
  });

  test('there is no "Add task" button when adding is not allowed', () => {
    const { phone } = setup({ onAddTask: undefined });
    expect(within(phone).queryByRole('button', { name: 'Add task' })).not.toBeInTheDocument();
  });

  test('"Add task" is disabled while busy', () => {
    const { phone } = setup({ busy: true });
    expect(within(phone).getByRole('button', { name: 'Add task' })).toBeDisabled();
  });

  test('clicking a task card opens it', async () => {
    const { phone, onEdit } = setup({ tasks: [task({ id: 'a', title: 'Ship it' })] });
    await userEvent.click(within(phone).getByRole('button', { name: /Ship it/ }));
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
  });

  test('onOpenTask overrides onEdit when given', async () => {
    const onOpenTask = vi.fn();
    const { phone, onEdit } = setup({ tasks: [task({ title: 'Ship it' })], onOpenTask });
    await userEvent.click(within(phone).getByRole('button', { name: /Ship it/ }));
    expect(onOpenTask).toHaveBeenCalledTimes(1);
    expect(onEdit).not.toHaveBeenCalled();
  });

  test('a task card shows its project name when projectNames is given', () => {
    const { phone } = setup({ tasks: [task({ title: 'Ship it', projectId: 'p1' })], projectNames: new Map([['p1', 'Kardex']]) });
    expect(within(phone).getByText('Kardex')).toBeInTheDocument();
  });

  describe('month navigation', () => {
    test('next and previous change the month', async () => {
      const { phone } = setup();
      await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
      expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('January 2027');
      expect(dayButtons(phone)).toHaveLength(31);
      await userEvent.click(screen.getByRole('button', { name: 'Previous month' }));
      await userEvent.click(screen.getByRole('button', { name: 'Previous month' }));
      expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('November 2026');
      expect(dayButtons(phone)).toHaveLength(30);
    });

    test('"Current month" returns to today\'s month', async () => {
      setup();
      await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
      await userEvent.click(screen.getByRole('button', { name: 'Current month' }));
      expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('December 2026');
    });

    test('in another month the 1st is selected (today is not in it)', async () => {
      const { phone } = setup();
      await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
      expect(dayButtons(phone)[0]).toHaveAttribute('aria-pressed', 'true');
    });

    test('a task is shown only in its own month', async () => {
      const { phone } = setup({ tasks: [task({ title: 'Ship it' })] });
      await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
      expect(within(phone).queryByText('Ship it')).not.toBeInTheDocument();
    });

    test('a selected day does not carry over into another month', async () => {
      const { phone } = setup();
      await userEvent.click(dayButtons(phone)[19]);
      await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
      expect(dayButtons(phone).filter((b) => b.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
      expect(dayButtons(phone)[0]).toHaveAttribute('aria-pressed', 'true');
    });
  });

  describe('tasks without a due date', () => {
    test('the summary counts incomplete undated tasks (done ones are ignored)', () => {
      setup({
        tasks: [
          task({ id: 'a', dueDate: '' }),
          task({ id: 'b', dueDate: '', status: 'done' }),
          task({ id: 'c', dueDate: '', title: 'Another' }),
        ],
      });
      expect(screen.getByRole('button', { name: /2 matching incomplete tasks have no due date/ })).toBeInTheDocument();
    });

    test('uses the singular for one task', () => {
      setup({ tasks: [task({ dueDate: '' })] });
      expect(screen.getByRole('button', { name: /1 matching incomplete task has no due date/ })).toBeInTheDocument();
    });

    test('opens a dialog listing them with an action button', async () => {
      const { onEdit } = setup({ tasks: [task({ id: 'a', title: 'Undated one', dueDate: '', description: 'Needs a plan' })] });
      await userEvent.click(screen.getByRole('button', { name: /no due date/ }));
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByRole('heading', { name: 'Tasks without a due date' })).toBeInTheDocument();
      expect(within(dialog).getByText(/Needs a plan/)).toBeInTheDocument();
      await userEvent.click(within(dialog).getByRole('button', { name: 'Edit: Undated one' }));
      expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
    });

    test('uses a custom action label', async () => {
      setup({ tasks: [task({ title: 'Undated one', dueDate: '' })], undatedActionLabel: 'Go to Project' });
      await userEvent.click(screen.getByRole('button', { name: /no due date/ }));
      expect(await screen.findByRole('button', { name: 'Go to Project: Undated one' })).toBeInTheDocument();
    });

    test('says so when there are none, and can be closed', async () => {
      setup();
      await userEvent.click(screen.getByRole('button', { name: /0 matching incomplete tasks have no due date/ }));
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText('No matching incomplete tasks without a due date.')).toBeInTheDocument();
      await userEvent.click(within(dialog).getByRole('button', { name: 'Close tasks without a due date' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});
