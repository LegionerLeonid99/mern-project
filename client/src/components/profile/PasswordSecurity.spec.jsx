// SPRINT 6 - Test password validation, visibility, submission and account security.

import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PasswordSecurity from './PasswordSecurity';
import { changePassword } from '../../api/profile';

vi.mock('../../api/profile', () => ({
  changePassword: vi.fn(),
}));

beforeEach(() => {
  vi.resetAllMocks();
});

function setup(overrides = {}) {
  const props = {
    onPasswordChanged: vi.fn(),
    ...overrides,
  };

  const user = userEvent.setup();

  const result = render(
    <PasswordSecurity {...props} />
  );

  return {
    ...result,
    user,
    props,
    currentPassword: screen.getByLabelText('Current password'),
    newPassword: screen.getByLabelText('New password'),
    confirmPassword: screen.getByLabelText('Confirm new password'),
    submitButton: screen.getByRole('button', {
      name: 'Change password',
    }),
  };
}

// Fill the form with valid passwords unless overridden.
function fillPasswords(fields, overrides = {}) {
  const values = {
    currentPassword: 'OldPassword123!',
    newPassword: 'NewPassword456!',
    confirmPassword: 'NewPassword456!',
    ...overrides,
  };

  fireEvent.change(fields.currentPassword, {
    target: { value: values.currentPassword },
  });

  fireEvent.change(fields.newPassword, {
    target: { value: values.newPassword },
  });

  fireEvent.change(fields.confirmPassword, {
    target: { value: values.confirmPassword },
  });
}

// Submit directly to test React validation independently.
function submitForm(fields) {
  fireEvent.submit(fields.submitButton.closest('form'));
}

describe('PasswordSecurity', () => {
  // Password form.

  test('displays the password security heading', () => {
    setup();

    expect(
      screen.getByRole('heading', {
        name: 'Password & Security',
      })
    ).toBeInTheDocument();
  });

  test('provides an accessible security section', () => {
    setup();

    expect(
      screen.getByRole('region', {
        name: 'Password & Security',
      })
    ).toBeInTheDocument();
  });

  test('displays three empty password fields', () => {
    const fields = setup();

    expect(fields.currentPassword).toHaveValue('');
    expect(fields.newPassword).toHaveValue('');
    expect(fields.confirmPassword).toHaveValue('');
  });

  test('marks all password fields as required', () => {
    const fields = setup();

    expect(fields.currentPassword).toBeRequired();
    expect(fields.newPassword).toBeRequired();
    expect(fields.confirmPassword).toBeRequired();
  });

  test('hides all password values by default', () => {
    const fields = setup();

    expect(fields.currentPassword).toHaveAttribute(
      'type', 'password'
    );

    expect(fields.newPassword).toHaveAttribute(
      'type', 'password'
    );

    expect(fields.confirmPassword).toHaveAttribute(
      'type', 'password'
    );
  });

  test('provides the correct password autocomplete attributes', () => {
    const fields = setup();

    expect(fields.currentPassword).toHaveAttribute(
      'autocomplete', 'current-password'
    );

    expect(fields.newPassword).toHaveAttribute(
      'autocomplete', 'new-password'
    );

    expect(fields.confirmPassword).toHaveAttribute(
      'autocomplete', 'new-password'
    );
  });

  test('displays the minimum password requirements', () => {
    const fields = setup();

    expect(fields.newPassword).toHaveAttribute(
      'minlength', '8'
    );

    expect(fields.newPassword).toHaveAccessibleDescription(
      'Your password must contain at least 8 characters.'
    );
  });

  test('displays the account security notice', () => {
    setup();

    expect(
      screen.getByText('Account security')
    ).toBeInTheDocument();

    expect(
      screen.getByText(
        /you must confirm your current password/
      )
    ).toBeInTheDocument();
  });

  // Password visibility.

  test('shows and hides the current password', async () => {
    const fields = setup();

    await fields.user.click(
      screen.getByRole('button', {
        name: 'Show current password',
      })
    );

    expect(fields.currentPassword).toHaveAttribute(
      'type', 'text'
    );

    await fields.user.click(
      screen.getByRole('button', {
        name: 'Hide current password',
      })
    );

    expect(fields.currentPassword).toHaveAttribute(
      'type', 'password'
    );
  });

  test('shows and hides the new password', async () => {
    const fields = setup();

    await fields.user.click(
      screen.getByRole('button', {
        name: 'Show new password',
      })
    );

    expect(fields.newPassword).toHaveAttribute(
      'type', 'text'
    );

    await fields.user.click(
      screen.getByRole('button', {
        name: 'Hide new password',
      })
    );

    expect(fields.newPassword).toHaveAttribute(
      'type', 'password'
    );
  });

  test('shows and hides the password confirmation', async () => {
    const fields = setup();

    await fields.user.click(
      screen.getByRole('button', {
        name: 'Show password confirmation',
      })
    );

    expect(fields.confirmPassword).toHaveAttribute(
      'type', 'text'
    );

    await fields.user.click(
      screen.getByRole('button', {
        name: 'Hide password confirmation',
      })
    );

    expect(fields.confirmPassword).toHaveAttribute(
      'type', 'password'
    );
  });

  test('controls password visibility independently', async () => {
    const fields = setup();

    await fields.user.click(
      screen.getByRole('button', {
        name: 'Show new password',
      })
    );

    expect(fields.newPassword).toHaveAttribute(
      'type', 'text'
    );

    expect(fields.currentPassword).toHaveAttribute(
      'type', 'password'
    );

    expect(fields.confirmPassword).toHaveAttribute(
      'type', 'password'
    );
  });

  test('preserves password values when visibility changes', async () => {
    const fields = setup();

    fillPasswords(fields);

    await fields.user.click(
      screen.getByRole('button', {
        name: 'Show current password',
      })
    );

    expect(fields.currentPassword).toHaveValue(
      'OldPassword123!'
    );

    await fields.user.click(
      screen.getByRole('button', {
        name: 'Hide current password',
      })
    );

    expect(fields.currentPassword).toHaveValue(
      'OldPassword123!'
    );
  });

  // Password validation.

  test('rejects an empty password form', () => {
    const fields = setup();

    submitForm(fields);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Please complete all password fields.'
    );

    expect(changePassword).not.toHaveBeenCalled();
  });

  test('rejects a missing current password', () => {
    const fields = setup();

    fillPasswords(fields, {
      currentPassword: '',
    });

    submitForm(fields);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Please complete all password fields.'
    );

    expect(changePassword).not.toHaveBeenCalled();
  });

  test('rejects a missing new password', () => {
    const fields = setup();

    fillPasswords(fields, {
      newPassword: '',
    });

    submitForm(fields);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Please complete all password fields.'
    );

    expect(changePassword).not.toHaveBeenCalled();
  });

  test('rejects a missing password confirmation', () => {
    const fields = setup();

    fillPasswords(fields, {
      confirmPassword: '',
    });

    submitForm(fields);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Please complete all password fields.'
    );

    expect(changePassword).not.toHaveBeenCalled();
  });

  test('rejects passwords shorter than eight characters', () => {
    const fields = setup();

    fillPasswords(fields, {
      newPassword: 'short12',
      confirmPassword: 'short12',
    });

    submitForm(fields);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Your new password must be at least 8 characters.'
    );

    expect(changePassword).not.toHaveBeenCalled();
  });

  test('rejects passwords longer than 72 bytes', () => {
    const fields = setup();
    const password = 'a'.repeat(73);

    fillPasswords(fields, {
      newPassword: password,
      confirmPassword: password,
    });

    submitForm(fields);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Your new password must not exceed 72 bytes.'
    );

    expect(changePassword).not.toHaveBeenCalled();
  });

  test('checks password length in bytes rather than characters', () => {
    const fields = setup();
    const password = 'é'.repeat(37);

    fillPasswords(fields, {
      newPassword: password,
      confirmPassword: password,
    });

    submitForm(fields);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Your new password must not exceed 72 bytes.'
    );

    expect(changePassword).not.toHaveBeenCalled();
  });

  test('prevents users from reusing their current password', () => {
    const fields = setup();

    fillPasswords(fields, {
      newPassword: 'OldPassword123!',
      confirmPassword: 'OldPassword123!',
    });

    submitForm(fields);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Your new password must be different from your current password.'
    );

    expect(changePassword).not.toHaveBeenCalled();
  });

  test('rejects passwords that do not match', () => {
    const fields = setup();

    fillPasswords(fields, {
      confirmPassword: 'DifferentPassword123!',
    });

    submitForm(fields);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Your new passwords do not match.'
    );

    expect(changePassword).not.toHaveBeenCalled();
  });

  test('accepts a password containing exactly eight characters', async () => {
    changePassword.mockResolvedValue({
      requiresSignIn: false,
    });

    const fields = setup();

    fillPasswords(fields, {
      newPassword: 'Password',
      confirmPassword: 'Password',
    });

    await fields.user.click(fields.submitButton);

    expect(changePassword).toHaveBeenCalledWith(
      'OldPassword123!',
      'Password',
      'Password'
    );

    expect(
      await screen.findByRole('status')
    ).toBeInTheDocument();
  });

  test('accepts a password containing exactly 72 bytes', async () => {
    changePassword.mockResolvedValue({
      requiresSignIn: false,
    });

    const fields = setup();
    const password = 'a'.repeat(72);

    fillPasswords(fields, {
      newPassword: password,
      confirmPassword: password,
    });

    await fields.user.click(fields.submitButton);

    expect(changePassword).toHaveBeenCalledWith(
      'OldPassword123!',
      password,
      password
    );

    expect(
      await screen.findByRole('status')
    ).toBeInTheDocument();
  });

  // Successful password changes.

  test('submits the correct passwords to the API', async () => {
    changePassword.mockResolvedValue({
      requiresSignIn: true,
    });

    const fields = setup();

    fillPasswords(fields);

    await fields.user.click(fields.submitButton);

    expect(changePassword).toHaveBeenCalledTimes(1);

    expect(changePassword).toHaveBeenCalledWith(
      'OldPassword123!',
      'NewPassword456!',
      'NewPassword456!'
    );

    expect(
      await screen.findByRole('status')
    ).toBeInTheDocument();
  });

  test('displays success feedback after changing the password', async () => {
    changePassword.mockResolvedValue({
      requiresSignIn: true,
    });

    const fields = setup();

    fillPasswords(fields);

    await fields.user.click(fields.submitButton);

    expect(
      await screen.findByRole('status')
    ).toHaveTextContent(
      'Your password has been changed successfully. Please sign in again using your new password.'
    );
  });

  test('clears sensitive password values after success', async () => {
    changePassword.mockResolvedValue({
      requiresSignIn: true,
    });

    const fields = setup();

    fillPasswords(fields);

    await fields.user.click(fields.submitButton);

    await screen.findByRole('status');

    expect(fields.currentPassword).toHaveValue('');
    expect(fields.newPassword).toHaveValue('');
    expect(fields.confirmPassword).toHaveValue('');
  });

  test('resets password visibility after success', async () => {
    changePassword.mockResolvedValue({
      requiresSignIn: true,
    });

    const fields = setup();

    fillPasswords(fields);

    await fields.user.click(
      screen.getByRole('button', {
        name: 'Show current password',
      })
    );

    await fields.user.click(
      screen.getByRole('button', {
        name: 'Show new password',
      })
    );

    await fields.user.click(
      screen.getByRole('button', {
        name: 'Show password confirmation',
      })
    );

    await fields.user.click(fields.submitButton);

    await screen.findByRole('status');

    expect(fields.currentPassword).toHaveAttribute(
      'type', 'password'
    );

    expect(fields.newPassword).toHaveAttribute(
      'type', 'password'
    );

    expect(fields.confirmPassword).toHaveAttribute(
      'type', 'password'
    );
  });

  test('notifies the parent when a new sign-in is required', async () => {
    changePassword.mockResolvedValue({
      requiresSignIn: true,
    });

    const fields = setup();

    fillPasswords(fields);

    await fields.user.click(fields.submitButton);

    await screen.findByRole('status');

    expect(
      fields.props.onPasswordChanged
    ).toHaveBeenCalledTimes(1);
  });

  test('does not notify the parent when sign-in is not required', async () => {
    changePassword.mockResolvedValue({
      requiresSignIn: false,
    });

    const fields = setup();

    fillPasswords(fields);

    await fields.user.click(fields.submitButton);

    await screen.findByRole('status');

    expect(
      fields.props.onPasswordChanged
    ).not.toHaveBeenCalled();
  });

  test('handles an undefined API result', async () => {
    changePassword.mockResolvedValue(undefined);

    const fields = setup();

    fillPasswords(fields);

    await fields.user.click(fields.submitButton);

    await screen.findByRole('status');

    expect(
      fields.props.onPasswordChanged
    ).not.toHaveBeenCalled();
  });

  test('handles a missing password changed callback', async () => {
    changePassword.mockResolvedValue({
      requiresSignIn: true,
    });

    const fields = setup({
      onPasswordChanged: undefined,
    });

    fillPasswords(fields);

    await fields.user.click(fields.submitButton);

    expect(
      await screen.findByRole('status')
    ).toBeInTheDocument();
  });

  test('disables password controls after success', async () => {
    changePassword.mockResolvedValue({
      requiresSignIn: true,
    });

    const fields = setup();

    fillPasswords(fields);

    await fields.user.click(fields.submitButton);

    await screen.findByRole('status');

    expect(fields.currentPassword).toBeDisabled();
    expect(fields.newPassword).toBeDisabled();
    expect(fields.confirmPassword).toBeDisabled();
    expect(fields.submitButton).toBeDisabled();

    expect(
      screen.getByRole('button', {
        name: 'Show current password',
      })
    ).toBeDisabled();

    expect(
      screen.getByRole('button', {
        name: 'Show new password',
      })
    ).toBeDisabled();

    expect(
      screen.getByRole('button', {
        name: 'Show password confirmation',
      })
    ).toBeDisabled();
  });

  test('prevents another submission after success', async () => {
    changePassword.mockResolvedValue({
      requiresSignIn: true,
    });

    const fields = setup();

    fillPasswords(fields);

    await fields.user.click(fields.submitButton);

    await screen.findByRole('status');

    submitForm(fields);

    expect(changePassword).toHaveBeenCalledTimes(1);
  });

  // Loading and duplicate submission protection.

  test('disables password controls while saving', async () => {
    let resolveRequest;

    changePassword.mockImplementation(
      () => new Promise(resolve => {
        resolveRequest = resolve;
      })
    );

    const fields = setup();

    fillPasswords(fields);

    await fields.user.click(fields.submitButton);

    expect(fields.currentPassword).toBeDisabled();
    expect(fields.newPassword).toBeDisabled();
    expect(fields.confirmPassword).toBeDisabled();
    expect(fields.submitButton).toBeDisabled();

    expect(fields.submitButton).toHaveTextContent(
      'Changing password...'
    );

    expect(
      fields.submitButton.closest('form')
    ).toHaveAttribute('aria-busy', 'true');

    expect(
      screen.getByRole('button', {
        name: 'Show current password',
      })
    ).toBeDisabled();

    await act(async () => {
      resolveRequest({ requiresSignIn: false });
    });

    expect(
      fields.submitButton.closest('form')
    ).toHaveAttribute('aria-busy', 'false');
  });

  test('prevents duplicate submissions while saving', async () => {
    let resolveRequest;

    changePassword.mockImplementation(
      () => new Promise(resolve => {
        resolveRequest = resolve;
      })
    );

    const fields = setup();

    fillPasswords(fields);

    await fields.user.click(fields.submitButton);

    submitForm(fields);

    expect(changePassword).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveRequest({ requiresSignIn: false });
    });

    expect(
      screen.getByRole('status')
    ).toBeInTheDocument();
  });

  // API errors and recovery.

  test('displays an incorrect current password error', async () => {
    changePassword.mockRejectedValue(
      new Error('Current password is incorrect.')
    );

    const fields = setup();

    fillPasswords(fields);

    await fields.user.click(fields.submitButton);

    expect(
      await screen.findByRole('alert')
    ).toHaveTextContent(
      'Current password is incorrect.'
    );
  });

  test('displays a fallback error when no message is provided', async () => {
    changePassword.mockRejectedValue(new Error());

    const fields = setup();

    fillPasswords(fields);

    await fields.user.click(fields.submitButton);

    expect(
      await screen.findByRole('alert')
    ).toHaveTextContent(
      'Unable to change your password. Please try again.'
    );
  });

  test('preserves entered passwords after a failed request', async () => {
    changePassword.mockRejectedValue(
      new Error('Request failed.')
    );

    const fields = setup();

    fillPasswords(fields);

    await fields.user.click(fields.submitButton);

    await screen.findByRole('alert');

    expect(fields.currentPassword).toHaveValue(
      'OldPassword123!'
    );

    expect(fields.newPassword).toHaveValue(
      'NewPassword456!'
    );

    expect(fields.confirmPassword).toHaveValue(
      'NewPassword456!'
    );
  });

  test('enables the form again after a failed request', async () => {
    changePassword.mockRejectedValue(
      new Error('Request failed.')
    );

    const fields = setup();

    fillPasswords(fields);

    await fields.user.click(fields.submitButton);

    await screen.findByRole('alert');

    expect(fields.currentPassword).toBeEnabled();
    expect(fields.newPassword).toBeEnabled();
    expect(fields.confirmPassword).toBeEnabled();
    expect(fields.submitButton).toBeEnabled();

    expect(fields.submitButton).toHaveTextContent(
      'Change password'
    );

    expect(
      fields.submitButton.closest('form')
    ).toHaveAttribute('aria-busy', 'false');
  });

  test('does not request a new sign-in after a failed change', async () => {
    changePassword.mockRejectedValue(
      new Error('Request failed.')
    );

    const fields = setup();

    fillPasswords(fields);

    await fields.user.click(fields.submitButton);

    await screen.findByRole('alert');

    expect(
      fields.props.onPasswordChanged
    ).not.toHaveBeenCalled();

    expect(
      screen.queryByRole('status')
    ).not.toBeInTheDocument();
  });

  test('allows a successful retry after an API error', async () => {
    changePassword
      .mockRejectedValueOnce(
        new Error('Current password is incorrect.')
      )
      .mockResolvedValueOnce({
        requiresSignIn: true,
      });

    const fields = setup();

    fillPasswords(fields);

    await fields.user.click(fields.submitButton);

    expect(
      await screen.findByRole('alert')
    ).toBeInTheDocument();

    fireEvent.change(fields.currentPassword, {
      target: { value: 'CorrectPassword123!' },
    });

    await fields.user.click(fields.submitButton);

    expect(
      await screen.findByRole('status')
    ).toBeInTheDocument();

    expect(
      screen.queryByRole('alert')
    ).not.toBeInTheDocument();

    expect(changePassword).toHaveBeenCalledTimes(2);

    expect(changePassword).toHaveBeenLastCalledWith(
      'CorrectPassword123!',
      'NewPassword456!',
      'NewPassword456!'
    );

    expect(
      fields.props.onPasswordChanged
    ).toHaveBeenCalledTimes(1);
  });

  test('clears validation errors after correcting the form', async () => {
    changePassword.mockResolvedValue({
      requiresSignIn: true,
    });

    const fields = setup();

    submitForm(fields);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Please complete all password fields.'
    );

    fillPasswords(fields);

    await fields.user.click(fields.submitButton);

    expect(
      await screen.findByRole('status')
    ).toBeInTheDocument();

    expect(
      screen.queryByRole('alert')
    ).not.toBeInTheDocument();
  });
});