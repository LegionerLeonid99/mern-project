// SPRINT 6 - Tests for inviting project members.
// Checks email validation, permitted roles and invitation handling.

import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import InviteMemberModal from './InviteMemberModal';

function setup(overrides = {}) {
  const props = {
    onClose: vi.fn(),
    onInvite: vi.fn(),
    allowedRoles: ['Senior Developer', 'Observer'],
    saving: false,
    ...overrides,
  };

  const view = render(<InviteMemberModal {...props} />);

  return { ...view, props };
}

const emailInput = () => screen.getByLabelText('Email address');
const rolePicker = () => screen.getByLabelText('Role (required)');
const inviteButton = () =>
  screen.getByRole('button', { name: 'Invite member' });

describe('InviteMemberModal', () => {
  test('opens the invitation dialog', () => {
    setup();

    expect(
      screen.getByRole('dialog', { name: 'Invite member' })
    ).toHaveAttribute('open');

    expect(emailInput()).toBeInTheDocument();
    expect(rolePicker()).toBeInTheDocument();
  });

  test('explains how the recipient can accept the invitation', () => {
    setup();

    expect(
      screen.getByText(/accept the invitation from their/i)
    ).toBeInTheDocument();
  });

  test('only displays roles the current user can assign', () => {
    setup();

    expect(
      screen.getByRole('option', { name: 'Senior Developer' })
    ).toBeInTheDocument();

    expect(
      screen.getByRole('option', { name: 'Observer' })
    ).toBeInTheDocument();

    expect(
      screen.queryByRole('option', { name: 'Owner' })
    ).not.toBeInTheDocument();

    expect(
      screen.queryByRole('option', { name: 'Project Manager' })
    ).not.toBeInTheDocument();
  });

  test('selects an available role by default', () => {
    setup({ allowedRoles: ['Observer'] });

    expect(rolePicker()).toHaveValue('observer');
  });

  test('disables submission when the email is empty', () => {
    setup();

    expect(inviteButton()).toBeDisabled();
    expect(emailInput()).toBeRequired();
  });

  test('rejects an invalid email address', async () => {
    const { props } = setup();

    await userEvent.type(emailInput(), 'invalid-email');

    expect(emailInput()).toBeInvalid();

    await userEvent.click(inviteButton());

    expect(props.onInvite).not.toHaveBeenCalled();
  });

  test('enables submission when a valid email is entered', async () => {
    setup();

    await userEvent.type(emailInput(), 'sarah@example.com');

    expect(emailInput()).toBeValid();
    expect(inviteButton()).toBeEnabled();
  });

  test('submits the email and selected role', async () => {
    const { props } = setup();

    await userEvent.type(emailInput(), 'sarah@example.com');
    await userEvent.selectOptions(rolePicker(), 'observer');
    await userEvent.click(inviteButton());

    expect(props.onInvite).toHaveBeenCalledTimes(1);

    expect(props.onInvite).toHaveBeenCalledWith({
      email: 'sarah@example.com',
      role: 'Observer',
    });
  });

  test('normalises the email before submission', async () => {
    const { props } = setup();

    await userEvent.type(emailInput(), 'SARAH@EXAMPLE.COM');
    await userEvent.selectOptions(rolePicker(), 'observer');
    await userEvent.click(inviteButton());

    expect(props.onInvite).toHaveBeenCalledWith({
      email: 'sarah@example.com',
      role: 'Observer',
    });
  });

  test('accepts permitted roles with different capitalisation', () => {
    setup({ allowedRoles: ['  OBSERVER  '] });

    expect(rolePicker()).toHaveValue('observer');
  });

  test('updates the selection when a role is no longer permitted', async () => {
    const { rerender, props } = setup();

    await userEvent.selectOptions(rolePicker(), 'observer');

    rerender(
      <InviteMemberModal
        {...props}
        allowedRoles={['Senior Developer']}
      />
    );

    expect(rolePicker()).toHaveValue('senior developer');

    expect(
      screen.queryByRole('option', { name: 'Observer' })
    ).not.toBeInTheDocument();
  });

  test('shows a warning when no roles are permitted', async () => {
    const { props } = setup({ allowedRoles: [] });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'You do not have permission to assign a role.'
    );

    expect(rolePicker()).toBeDisabled();

    await userEvent.type(emailInput(), 'sarah@example.com');

    expect(inviteButton()).toBeDisabled();
    expect(props.onInvite).not.toHaveBeenCalled();
  });

  test('shows the invitation error returned by the server', () => {
    setup({ error: 'This person is already a project member.' });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'This person is already a project member.'
    );
  });

  test('closes when Cancel is clicked', async () => {
    const { props } = setup();

    await userEvent.click(
      screen.getByRole('button', { name: 'Cancel' })
    );

    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(props.onInvite).not.toHaveBeenCalled();
  });

  test('handles the native dialog cancel event', () => {
    const { props } = setup();

    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', { cancelable: true })
    );

    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  test('closes when the dialog backdrop is clicked', () => {
    const { props } = setup();

    fireEvent.click(screen.getByRole('dialog'));

    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  test('does not close when clicking inside the dialog', async () => {
    const { props } = setup();

    await userEvent.click(emailInput());

    expect(props.onClose).not.toHaveBeenCalled();
  });

  test('disables the form while an invitation is being created', () => {
    setup({ saving: true });

    expect(emailInput()).toBeDisabled();
    expect(rolePicker()).toBeDisabled();

    expect(
      screen.getByRole('button', { name: 'Cancel' })
    ).toBeDisabled();

    expect(
      screen.getByRole('button', {
        name: 'Creating invitation...',
      })
    ).toBeDisabled();
  });

  test('prevents closing while an invitation is being created', () => {
    const { props } = setup({ saving: true });
    const dialog = screen.getByRole('dialog');

    fireEvent.click(dialog);

    fireEvent(
      dialog,
      new Event('cancel', { cancelable: true })
    );

    expect(props.onClose).not.toHaveBeenCalled();
  });

  test('prevents submission while saving', async () => {
    const { props, rerender } = setup();

    await userEvent.type(emailInput(), 'sarah@example.com');

    rerender(<InviteMemberModal {...props} saving />);

    await userEvent.click(
      screen.getByRole('button', {
        name: 'Creating invitation...',
      })
    );

    expect(props.onInvite).not.toHaveBeenCalled();
  });
});