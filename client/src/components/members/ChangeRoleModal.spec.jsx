// SPRINT 6 - Tests for changing project member roles.
// Checks permissions, role selection, saving and cancellation.

import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ChangeRoleModal from './ChangeRoleModal';

function setup(overrides = {}) {
  const props = {
    memberToEdit: {
      name: 'Sarah Ahmed',
      email: 'sarah@example.com',
      role: 'Observer',
    },
    newRole: 'Observer',
    setNewRole: vi.fn(),
    setMemberToEdit: vi.fn(),
    saveRoleChange: vi.fn(),
    saving: false,
    canChangeMemberRole: vi.fn(() => true),
    assignableRoles: ['Observer', 'Senior Developer', 'Designer'],
    ...overrides,
  };

  const view = render(<ChangeRoleModal {...props} />);

  return { ...view, props };
}

const rolePicker = () => screen.getByLabelText('Role (required)');
const saveButton = () =>
  screen.getByRole('button', { name: 'Save changes' });

describe('ChangeRoleModal', () => {
  test('does not open when no member is selected', () => {
    setup({ memberToEdit: null });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('shows the selected member and their current role', () => {
    setup();

    expect(
      screen.getByRole('dialog', { name: 'Change member role' })
    ).toHaveAttribute('open');

    expect(screen.getByText('Sarah Ahmed')).toBeInTheDocument();
    expect(screen.getByText('Current role')).toBeInTheDocument();
    expect(rolePicker()).toHaveValue('observer');
  });

  test('only displays permitted roles', () => {
    setup();

    expect(
      screen.getByRole('option', { name: 'Senior Developer' })
    ).toBeInTheDocument();

    expect(
      screen.getByRole('option', { name: 'Designer' })
    ).toBeInTheDocument();

    expect(
      screen.queryByRole('option', { name: 'Owner' })
    ).not.toBeInTheDocument();

    expect(
      screen.queryByRole('option', { name: 'Project Manager' })
    ).not.toBeInTheDocument();
  });

  test('disables saving when the role has not changed', () => {
    setup();

    expect(saveButton()).toBeDisabled();
  });

  test('passes the selected role back to the parent', async () => {
    const { props } = setup();

    await userEvent.selectOptions(rolePicker(), 'senior developer');

    expect(props.setNewRole).toHaveBeenCalledWith(
      'Senior Developer'
    );
  });

  test('enables saving after a different role is selected', () => {
    const { rerender, props } = setup();

    expect(saveButton()).toBeDisabled();

    rerender(
      <ChangeRoleModal {...props} newRole="Designer" />
    );

    expect(saveButton()).toBeEnabled();
  });

  test('submits a permitted role change', async () => {
    const { props } = setup({ newRole: 'Senior Developer' });

    await userEvent.click(saveButton());

    expect(props.saveRoleChange).toHaveBeenCalledTimes(1);
  });

  test('prevents saving when permission is missing', async () => {
    const { props } = setup({
      newRole: 'Designer',
      canChangeMemberRole: vi.fn(() => false),
    });

    expect(saveButton()).toBeDisabled();

    await userEvent.click(saveButton());

    expect(props.saveRoleChange).not.toHaveBeenCalled();
  });

  test('prevents saving an unpermitted role', () => {
    setup({ newRole: 'Owner' });

    expect(rolePicker()).toHaveValue('');
    expect(saveButton()).toBeDisabled();
  });

  test('shows a warning when no roles can be assigned', () => {
    setup({ assignableRoles: [] });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'You do not have permission to assign a role.'
    );

    expect(rolePicker()).toBeDisabled();
    expect(saveButton()).toBeDisabled();
  });

  test('displays an error when a role change fails', () => {
    setup({ error: 'Unable to change member role.' });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Unable to change member role.'
    );
  });

  test('closes the dialog when Cancel is clicked', async () => {
    const { props } = setup();

    await userEvent.click(
      screen.getByRole('button', { name: 'Cancel' })
    );

    expect(props.setMemberToEdit).toHaveBeenCalledWith(null);
    expect(props.saveRoleChange).not.toHaveBeenCalled();
  });

  test('disables the controls while saving', () => {
    setup({ saving: true });

    expect(rolePicker()).toBeDisabled();

    expect(
      screen.getByRole('button', { name: 'Saving...' })
    ).toBeDisabled();

    expect(
      screen.getByRole('button', { name: 'Cancel' })
    ).toBeDisabled();
  });

  test('handles the native dialog cancel event', () => {
    const { props } = setup();

    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', { cancelable: true })
    );

    expect(props.setMemberToEdit).toHaveBeenCalledWith(null);
  });

  test('prevents closing the dialog while saving', () => {
    const { props } = setup({ saving: true });
    const dialog = screen.getByRole('dialog');

    fireEvent.click(dialog);

    fireEvent(
      dialog,
      new Event('cancel', { cancelable: true })
    );

    expect(props.setMemberToEdit).not.toHaveBeenCalled();
  });
});