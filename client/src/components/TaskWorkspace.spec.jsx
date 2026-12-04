// Tests for TaskWorkspace's search and sort bar (and the status tabs it feeds): typing filters
// the list, "key:value" adds a filter chip, chips can be removed or cleared, and the sort
// select and direction toggle reorder the rows. fetch is faked, so no server is needed.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TaskWorkspace from './TaskWorkspace';

vi.mock('../api/auth', () => ({ authHeaders: () => ({}) }));
vi.mock('../utils/preferences', () => ({ usePreferences: () => [{}] }));
vi.mock('../utils/toasts.js', () => ({ notify: vi.fn() }));
vi.mock('../utils/taskLinks', () => ({ openTaskOnBoard: vi.fn() }));

const task = (n, over) => ({
  id: `id000${n}`, title: `Task ${n}`, status: 'todo', type: 'feature', projectId: 'p1',
  projectName: 'Kardex', assigneeUserId: 'ana@example.com', dueDate: '', createdDate: `2026-12-0${n}`,
  updatedAt: `2026-12-0${n}T00:00:00Z`, context: '', ...over,
});

function mockApi(tasks, projects = [{ id: 'p1', name: 'Kardex' }]) {
  globalThis.fetch = vi.fn((url) =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve(String(url).includes('/api/tasks')
        ? { ok: true, data: { tasks } }
        : { ok: true, data: projects }),
    }),
  );
}
// The row checkboxes are named "Mark DB-XXXX <title> as ...", which gives the order on screen.
const rowTitles = () =>
  screen.queryAllByRole('checkbox').map((c) => c.getAttribute('aria-label').replace(/^Mark \S+ /, '').replace(/ as (open|closed)$/, ''));
const searchBox = () => screen.getByRole('textbox', { name: 'Search or filter work items' });

async function setup(tasks, props) {
  mockApi(tasks);
  render(<TaskWorkspace {...props} />);
  await waitFor(() => expect(rowTitles().length).toBeGreaterThan(0));
}

describe('TaskWorkspace search and sort', () => {
  test('lists only open work items by default', async () => {
    await setup([task(1), task(2, { status: 'done' })]);
    expect(rowTitles()).toEqual(['Task 1']);
  });

  test('status tabs switch between open, closed and all', async () => {
    await setup([task(1), task(2, { status: 'done' })]);
    await userEvent.click(screen.getByRole('tab', { name: /Closed/ }));
    expect(rowTitles()).toEqual(['Task 2']);
    await userEvent.click(screen.getByRole('tab', { name: /All/ }));
    expect(rowTitles()).toHaveLength(2);
  });

  test('typing in the search box filters the rows', async () => {
    await setup([task(1, { title: 'Fix login' }), task(2, { title: 'Write docs' })]);
    await userEvent.type(searchBox(), 'docs');
    expect(rowTitles()).toEqual(['Write docs']);
  });

  test('search is case-insensitive and also matches the project', async () => {
    await setup([task(1, { title: 'Alpha' }), task(2, { title: 'Beta', projectName: 'Other' })]);
    await userEvent.type(searchBox(), 'OTHER');
    expect(rowTitles()).toEqual(['Beta']);
  });

  test('a search with no match shows the empty state and a "Clear filters" button', async () => {
    await setup([task(1)]);
    await userEvent.type(searchBox(), 'zzzz');
    expect(screen.getByText('There are no open work items matching your filters')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(rowTitles()).toEqual(['Task 1']);
    expect(searchBox()).toHaveValue('');
  });

  test('the clear (⊗) button only appears once there is something to clear', async () => {
    await setup([task(1)]);
    expect(screen.queryByRole('button', { name: 'Clear search and filters' })).not.toBeInTheDocument();
    await userEvent.type(searchBox(), 'a');
    await userEvent.click(screen.getByRole('button', { name: 'Clear search and filters' }));
    expect(searchBox()).toHaveValue('');
  });

  test('"Priority:High" turns into a filter chip on submit', async () => {
    await setup([task(1, { type: 'bug' }), task(2, { type: 'feature' })]); // bug = High, feature = Medium
    await userEvent.type(searchBox(), 'priority:high{Enter}');
    expect(screen.getByRole('button', { name: 'Remove Priority filter: High' })).toBeInTheDocument();
    expect(rowTitles()).toEqual(['Task 1']);
    expect(searchBox()).toHaveValue('');
  });

  test('a filter chip can be removed', async () => {
    await setup([task(1, { type: 'bug' }), task(2)]);
    await userEvent.type(searchBox(), 'priority:high{Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'Remove Priority filter: High' }));
    expect(rowTitles()).toHaveLength(2);
  });

  test('starts with the filters it is given (e.g. "mine" from the dashboard)', async () => {
    await setup(
      [task(1, { assigneeUserId: 'ana@example.com' }), task(2, { assigneeUserId: 'ben@example.com' })],
      { defaultTokens: [{ id: 'a', key: 'Assignee', op: '=', value: 'ana@example.com', initials: null }] },
    );
    expect(rowTitles()).toEqual(['Task 1']);
  });

  test('the "AI context" filter matches tasks with a logged prompt', async () => {
    await setup(
      [task(1, { context: 'Used Claude to plan' }), task(2, { context: '' })],
      { defaultTokens: [{ id: 'c', key: 'AI context', op: '=', value: 'Logged', initials: null }] },
    );
    expect(rowTitles()).toEqual(['Task 1']);
  });

  describe('sorting', () => {
    const tasks = () => [
      task(1, { title: 'Bravo', dueDate: '2026-12-20', type: 'bug' }),
      task(2, { title: 'Alpha', dueDate: '2026-12-10' }),
      task(3, { title: 'Charlie', dueDate: '' }),
    ];

    test('newest created first by default', async () => {
      await setup(tasks());
      expect(rowTitles()).toEqual(['Charlie', 'Alpha', 'Bravo']);
    });

    test('the direction toggle flips the order and its label', async () => {
      await setup(tasks());
      await userEvent.click(screen.getByRole('button', { name: /Sort descending/ }));
      expect(rowTitles()).toEqual(['Bravo', 'Alpha', 'Charlie']);
      expect(screen.getByRole('button', { name: /Sort ascending/ })).toBeInTheDocument();
    });

    test('by title', async () => {
      await setup(tasks());
      await userEvent.selectOptions(screen.getByLabelText('Sort work items by'), 'title');
      expect(rowTitles()).toEqual(['Charlie', 'Bravo', 'Alpha']);
      await userEvent.click(screen.getByRole('button', { name: /Sort descending/ }));
      expect(rowTitles()).toEqual(['Alpha', 'Bravo', 'Charlie']);
    });

    test('by due date puts undated tasks last when ascending', async () => {
      await setup(tasks());
      await userEvent.selectOptions(screen.getByLabelText('Sort work items by'), 'due');
      await userEvent.click(screen.getByRole('button', { name: /Sort descending/ }));
      expect(rowTitles()).toEqual(['Alpha', 'Bravo', 'Charlie']);
    });

    test('by priority puts bugs (High) first when descending', async () => {
      await setup(tasks());
      await userEvent.selectOptions(screen.getByLabelText('Sort work items by'), 'priority');
      expect(rowTitles()[0]).toBe('Bravo');
    });

    test('the sort select offers all five options', async () => {
      await setup(tasks());
      const options = screen.getByLabelText('Sort work items by').querySelectorAll('option');
      expect([...options].map((o) => o.value)).toEqual(['created', 'due', 'updated', 'priority', 'title']);
    });

    test('honours a different default sort', async () => {
      await setup(tasks(), { defaultSort: 'title', defaultSortDir: 'asc' });
      expect(rowTitles()).toEqual(['Alpha', 'Bravo', 'Charlie']);
    });
  });

  test('shows the "no projects" message for an account with no projects or tasks', async () => {
    mockApi([], []);
    render(<TaskWorkspace />);
    expect(await screen.findByText('No projects yet')).toBeInTheDocument();
  });
});
