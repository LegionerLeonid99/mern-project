// SPRINT 6 - Tests for the project members table.
// Checks member details, activity, permissions and keyboard navigation.

import { render, screen, within, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MembersTable from './MembersTable';

const sarah = {
  id: 'member-1',
  name: 'Sarah Ahmed',
  email: 'sarah@example.com',
  role: 'Senior Developer',
  joined: '15 November 2026',
};

const daniel = {
  id: 'member-2',
  name: 'Daniel Smith',
  email: 'daniel@example.com',
  role: 'Observer',
  joined: '20 November 2026',
};

function setup(overrides = {}) {
  const props = {
    members: [sarah, daniel],
    canChangeRole: true,
    canRemoveMember: true,
    onViewProfile: vi.fn(),
    onChangeRole: vi.fn(),
    onRemoveMember: vi.fn(),
    ...overrides,
  };

  const view = render(<MembersTable {...props} />);

  return { ...view, props };
}

const actionsButton = (name = 'Sarah Ahmed') =>
  screen.getByRole('button', { name: `Actions for ${name}` });

const menuItem = (name) =>
  screen.getByRole('menuitem', { name });

async function openMenu(name = 'Sarah Ahmed') {
  await userEvent.click(actionsButton(name));
}

describe('MembersTable', () => {
  test('displays the project members table and headings', () => {
    setup();

    const table = screen.getByRole('table', {
      name: 'Project members',
    });

    expect(table).toBeInTheDocument();

    for (const heading of [
      'Member',
      'Role',
      'Joined',
      'Last active',
      'Actions',
    ]) {
      expect(
        within(table).getByRole('columnheader', { name: heading })
      ).toBeInTheDocument();
    }
  });

  test('displays the details of each member', () => {
    setup();

    expect(
      screen.getByRole('button', { name: 'Sarah Ahmed' })
    ).toBeInTheDocument();

    expect(
      screen.getByRole('button', { name: 'Daniel Smith' })
    ).toBeInTheDocument();

    expect(screen.getByText(sarah.email)).toBeInTheDocument();
    expect(screen.getByText(daniel.email)).toBeInTheDocument();
    expect(screen.getByText('Senior Developer')).toBeInTheDocument();
    expect(screen.getByText('Observer')).toBeInTheDocument();
    expect(screen.getByText(sarah.joined)).toBeInTheDocument();
    expect(screen.getByText(daniel.joined)).toBeInTheDocument();
  });

  test('shows an empty state when no members are found', () => {
    setup({ members: [] });

    expect(screen.getByText('No members found')).toBeInTheDocument();

    expect(
      screen.getByText(/try searching for a different name/i)
    ).toBeInTheDocument();

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  test('handles missing member details', () => {
    setup({
      members: [
        {
          email: 'unknown@example.com',
        },
      ],
    });

    expect(
      screen.getByRole('button', { name: 'Unknown member' })
    ).toBeInTheDocument();

    const memberRow = screen.getByRole('row', { name: /Unknown member/ });
    expect(within(memberRow).getByText('Member')).toBeInTheDocument();
    expect(screen.getAllByText('Not available')).toHaveLength(2);
  });

  test('opens the correct profile when a member name is clicked', async () => {
    const { props } = setup();

    await userEvent.click(
      screen.getByRole('button', { name: 'Sarah Ahmed' })
    );

    expect(props.onViewProfile).toHaveBeenCalledTimes(1);
    expect(props.onViewProfile).toHaveBeenCalledWith(sarah);
  });

  test('opens and closes the member actions menu', async () => {
    setup();

    expect(actionsButton()).toHaveAttribute(
      'aria-expanded',
      'false'
    );

    await openMenu();

    expect(
      screen.getByRole('menu', { name: 'Actions for Sarah Ahmed' })
    ).toBeInTheDocument();

    expect(actionsButton()).toHaveAttribute(
      'aria-expanded',
      'true'
    );

    await userEvent.click(actionsButton());

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    expect(actionsButton()).toHaveAttribute(
      'aria-expanded',
      'false'
    );
  });

  test('shows all actions when permission is granted', async () => {
    setup();

    await openMenu();

    expect(menuItem('View profile')).toBeInTheDocument();
    expect(menuItem('Change role')).toBeInTheDocument();
    expect(menuItem('Remove member')).toBeInTheDocument();
  });

  test('hides management actions when permission is missing', async () => {
    setup({
      canChangeRole: false,
      canRemoveMember: false,
    });

    await openMenu();

    expect(menuItem('View profile')).toBeInTheDocument();

    expect(
      screen.queryByRole('menuitem', { name: 'Change role' })
    ).not.toBeInTheDocument();

    expect(
      screen.queryByRole('menuitem', { name: 'Remove member' })
    ).not.toBeInTheDocument();
  });

  test('checks permissions separately for each member', async () => {
    setup({
      canChangeRole: (member) => member.id === sarah.id,
      canRemoveMember: (member) => member.id === daniel.id,
    });

    await openMenu('Sarah Ahmed');

    expect(menuItem('Change role')).toBeInTheDocument();

    expect(
      screen.queryByRole('menuitem', { name: 'Remove member' })
    ).not.toBeInTheDocument();

    await openMenu('Daniel Smith');

    expect(menuItem('Remove member')).toBeInTheDocument();

    expect(
      screen.queryByRole('menuitem', { name: 'Change role' })
    ).not.toBeInTheDocument();
  });

  test('only opens one member menu at a time', async () => {
    setup();

    await openMenu('Sarah Ahmed');
    await openMenu('Daniel Smith');

    expect(screen.getAllByRole('menu')).toHaveLength(1);

    expect(
      screen.getByRole('menu', { name: 'Actions for Daniel Smith' })
    ).toBeInTheDocument();

    expect(actionsButton('Sarah Ahmed')).toHaveAttribute(
      'aria-expanded',
      'false'
    );
  });

  test.each([
    ['View profile', 'onViewProfile'],
    ['Change role', 'onChangeRole'],
    ['Remove member', 'onRemoveMember'],
  ])('handles the %s action for the correct member', async (action, callback) => {
    const { props } = setup();

    await openMenu('Daniel Smith');
    await userEvent.click(menuItem(action));

    expect(props[callback]).toHaveBeenCalledTimes(1);
    expect(props[callback]).toHaveBeenCalledWith(daniel);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  test('focuses the first action when the menu opens', async () => {
    setup();

    await openMenu();

    expect(menuItem('View profile')).toHaveFocus();
  });

  test('supports arrow key navigation between actions', async () => {
    setup();

    await openMenu();

    await userEvent.keyboard('{ArrowDown}');
    expect(menuItem('Change role')).toHaveFocus();

    await userEvent.keyboard('{ArrowDown}');
    expect(menuItem('Remove member')).toHaveFocus();

    await userEvent.keyboard('{ArrowDown}');
    expect(menuItem('View profile')).toHaveFocus();

    await userEvent.keyboard('{ArrowUp}');
    expect(menuItem('Remove member')).toHaveFocus();
  });

  test('supports Home and End keys', async () => {
    setup();

    await openMenu();

    await userEvent.keyboard('{End}');
    expect(menuItem('Remove member')).toHaveFocus();

    await userEvent.keyboard('{Home}');
    expect(menuItem('View profile')).toHaveFocus();
  });

  test.each(['Escape', 'Tab'])(
    'closes the menu and restores focus with %s',
    async (key) => {
      setup();

      await openMenu();
      await userEvent.keyboard(`{${key}}`);

      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      expect(actionsButton()).toHaveFocus();
    }
  );

  test('closes the menu when clicking outside', async () => {
    setup();

    await openMenu();

    fireEvent.pointerDown(document.body);

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  test('closes the menu when the window is resized', async () => {
    setup();

    await openMenu();

    fireEvent(window, new Event('resize'));

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  test('closes the menu when the page scrolls', async () => {
    setup();

    await openMenu();

    fireEvent.scroll(window);

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  test('keeps the menu open when scrolling inside it', async () => {
    setup();

    await openMenu();

    fireEvent.scroll(screen.getByRole('menu'));

    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  describe('member activity', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 11, 4, 15, 0, 0));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    test.each([
      [null, 'Not available'],
      ['invalid-date', 'Not available'],
      [new Date(2026, 11, 4, 14, 59, 30), 'Just now'],
      [new Date(2026, 11, 4, 14, 59), '1 minute ago'],
      [new Date(2026, 11, 4, 14, 45), '15 minutes ago'],
      [new Date(2026, 11, 4, 14, 0), '1 hour ago'],
      [new Date(2026, 11, 4, 12, 0), '3 hours ago'],
      [new Date(2026, 11, 3, 12, 0), 'Yesterday'],
      [new Date(2026, 11, 4, 16, 0), 'Just now'],
    ])('formats activity timestamp %s', (timestamp, expected) => {
      setup({
        members: [
          {
            ...sarah,
            lastActivityAt: timestamp,
          },
        ],
      });

      expect(screen.getByText(expected)).toBeInTheDocument();
    });

    test('provides a tooltip when no activity is recorded', () => {
      setup({ members: [sarah] });

      expect(
        screen.getByTitle('No activity recorded yet')
      ).toBeInTheDocument();
    });

    test('provides the exact activity date and time', () => {
      const activity = new Date(2026, 11, 4, 14, 45);

      setup({
        members: [
          {
            ...sarah,
            lastActivityAt: activity,
          },
        ],
      });

      expect(screen.getByText('15 minutes ago')).toHaveAttribute(
        'title',
        expect.stringContaining('4 December 2026')
      );
    });

    test('refreshes activity labels after 30 seconds', () => {
      setup({
        members: [
          {
            ...sarah,
            lastActivityAt: new Date(2026, 11, 4, 14, 59, 30),
          },
        ],
      });

      expect(screen.getByText('Just now')).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(30000);
      });

      expect(screen.getByText('1 minute ago')).toBeInTheDocument();
    });
  });
});
