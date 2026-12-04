// SPRINT 6 - Tests for removing project members.
// Checks confirmation, permissions and cancellation.

import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RemoveMemberModal from './RemoveMemberModal';

function setup(overrides = {}) {
  const props = {
    memberToRemove: {
      name: 'Daniel Smith',
      email: 'daniel@example.com',
      role: 'Senior Developer',
    },
    setMemberToRemove: vi.fn(),
    confirmRemoveMember: vi.fn(),
    saving: false,
    canRemoveProjectMember: vi.fn(() => true),
    ...overrides,
  };

  const view = render(<RemoveMemberModal {...props} />);

  return { ...view, props };
}

const removeButton = () =>
  screen.getByRole('button', { name: 'Remove member' });

describe('RemoveMemberModal', () => {
  test('does not open when no member is selected', () => {
    setup({ memberToRemove: null });

    expect(
      screen.queryByRole('alertdialog')
    ).not.toBeInTheDocument();
  });

  test('opens the removal confirmation dialog', () => {
    setup();

    expect(
      screen.getByRole('alertdialog', { name: 'Remove member?' })
    ).toHaveAttribute('open');
  });

  test('displays the correct member details', () => {
    setup();

    expect(screen.getAllByText('Daniel Smith')).toHaveLength(2);

    expect(
      screen.getByText('daniel@example.com')
    ).toBeInTheDocument();

    expect(
      screen.getByText('Current role: Senior Developer')
    ).toBeInTheDocument();
  });

  test('warns that the member will lose project access', () => {
    setup();

    expect(
      screen.getByText(/this member will lose access/i)
    ).toBeInTheDocument();
  });

  test('allows removal when permission is granted', async () => {
    const { props } = setup();

    expect(removeButton()).toBeEnabled();

    await userEvent.click(removeButton());

    expect(props.confirmRemoveMember).toHaveBeenCalledTimes(1);
  });

  test('prevents removal when permission is missing', async () => {
    const { props } = setup({
      canRemoveProjectMember: vi.fn(() => false),
    });

    expect(removeButton()).toBeDisabled();

    await userEvent.click(removeButton());

    expect(props.confirmRemoveMember).not.toHaveBeenCalled();
  });

  test('cancels without removing the member', async () => {
    const { props } = setup();

    await userEvent.click(
      screen.getByRole('button', { name: 'Cancel' })
    );

    expect(props.setMemberToRemove).toHaveBeenCalledWith(null);
    expect(props.confirmRemoveMember).not.toHaveBeenCalled();
  });

  test('handles the native dialog cancel event', () => {
    const { props } = setup();

    fireEvent(
      screen.getByRole('alertdialog'),
      new Event('cancel', { cancelable: true })
    );

    expect(props.setMemberToRemove).toHaveBeenCalledWith(null);
    expect(props.confirmRemoveMember).not.toHaveBeenCalled();
  });

  test('closes when the backdrop is clicked', () => {
    const { props } = setup();

    fireEvent.click(screen.getByRole('alertdialog'));

    expect(props.setMemberToRemove).toHaveBeenCalledWith(null);
  });

  test('disables removal and cancellation while saving', async () => {
    const { props } = setup({ saving: true });

    const button = screen.getByRole('button', {
      name: 'Removing...',
    });

    expect(button).toBeDisabled();

    expect(
      screen.getByRole('button', { name: 'Cancel' })
    ).toBeDisabled();

    await userEvent.click(button);

    expect(props.confirmRemoveMember).not.toHaveBeenCalled();
  });

  test('prevents closing while removal is in progress', () => {
    const { props } = setup({ saving: true });
    const dialog = screen.getByRole('alertdialog');

    fireEvent.click(dialog);

    fireEvent(
      dialog,
      new Event('cancel', { cancelable: true })
    );

    expect(props.setMemberToRemove).not.toHaveBeenCalled();
  });
});