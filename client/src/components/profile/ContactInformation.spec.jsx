// SPRINT 6 - Test contact information, email changes and password confirmation.

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ContactInformation from './ContactInformation';

function setup(overrides = {}) {
  const props = {
    email: 'sarah@example.com',
    newEmail: '',
    errors: {},
    onEmailChange: vi.fn(),
    currentPassword: '',
    onPasswordChange: vi.fn(),
    ...overrides,
  };

  const user = userEvent.setup();

  const result = render(
    <ContactInformation {...props} />
  );

  return { ...result, user, props };
}

describe('ContactInformation', () => {
  // Contact details.

  test('displays the contact information heading', () => {
    setup();

    expect(
      screen.getByRole('heading', {
        name: 'Contact information',
      })
    ).toBeInTheDocument();
  });

  test('displays the contact information description', () => {
    setup();

    expect(
      screen.getByText(
        'Manage the email address associated with your account.'
      )
    ).toBeInTheDocument();
  });

  test('displays the current email address', () => {
    setup();

    expect(
      screen.getByLabelText('Current email address')
    ).toHaveValue('sarah@example.com');
  });

  test('keeps the current email address read-only', () => {
    setup();

    expect(
      screen.getByLabelText('Current email address')
    ).toHaveAttribute('readonly');
  });

  test('handles a missing current email address', () => {
    setup({ email: undefined });

    expect(
      screen.getByLabelText('Current email address')
    ).toHaveValue('');
  });

  test('provides help text for the current email address', () => {
    setup();

    expect(
      screen.getByLabelText('Current email address')
    ).toHaveAccessibleDescription(
      'Your current account email address.'
    );
  });

  // New email address.

  test('displays an empty new email field initially', () => {
    setup();

    expect(
      screen.getByLabelText('New email address')
    ).toHaveValue('');
  });

  test('displays the supplied new email address', () => {
    setup({ newEmail: 'new@example.com' });

    expect(
      screen.getByLabelText('New email address')
    ).toHaveValue('new@example.com');
  });

  test('calls the email change handler when typing', async () => {
    const { user, props } = setup();

    await user.type(
      screen.getByLabelText('New email address'),
      'a'
    );

    expect(props.onEmailChange).toHaveBeenCalledWith('a');
  });

  test('limits the new email address to 254 characters', () => {
    setup();

    expect(
      screen.getByLabelText('New email address')
    ).toHaveAttribute('maxlength', '254');
  });

  test('provides email autocomplete', () => {
    setup();

    expect(
      screen.getByLabelText('New email address')
    ).toHaveAttribute('autocomplete', 'email');
  });

  test('provides help text for the new email address', () => {
    setup();

    expect(
      screen.getByLabelText('New email address')
    ).toHaveAccessibleDescription(
      'Leave empty if you do not wish to change your email.'
    );
  });

  // Email validation feedback.

  test('displays a new email validation error', () => {
    setup({
      errors: {
        newEmail: 'Enter a valid email address.',
      },
    });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a valid email address.'
    );
  });

  test('marks an invalid email field as invalid', () => {
    setup({
      errors: {
        newEmail: 'Enter a valid email address.',
      },
    });

    expect(
      screen.getByLabelText('New email address')
    ).toHaveAttribute('aria-invalid', 'true');
  });

  test('connects the email error to the input', () => {
    setup({
      errors: {
        newEmail: 'Enter a valid email address.',
      },
    });

    expect(
      screen.getByLabelText('New email address')
    ).toHaveAttribute(
      'aria-describedby',
      'myprofile-new-email-error myprofile-new-email-help'
    );
  });

  test('handles the default empty errors object', () => {
    setup({ errors: undefined });

    expect(
      screen.queryByRole('alert')
    ).not.toBeInTheDocument();

    expect(
      screen.getByLabelText('New email address')
    ).not.toHaveAttribute('aria-invalid');
  });

  // Password confirmation.

  test('hides the password field when no new email is entered', () => {
    setup();

    expect(
      screen.queryByLabelText('Current password')
    ).not.toBeInTheDocument();
  });

  test('hides the password field for whitespace-only email input', () => {
    setup({ newEmail: '   ' });

    expect(
      screen.queryByLabelText('Current password')
    ).not.toBeInTheDocument();
  });

  test('shows the password field when changing the email', () => {
    setup({ newEmail: 'new@example.com' });

    expect(
      screen.getByLabelText('Current password')
    ).toBeInTheDocument();
  });

  test('marks the password confirmation as required', () => {
    setup({ newEmail: 'new@example.com' });

    expect(
      screen.getByLabelText('Current password')
    ).toHaveAttribute('aria-required', 'true');
  });

  test('uses a password input to hide password characters', () => {
    setup({ newEmail: 'new@example.com' });

    expect(
      screen.getByLabelText('Current password')
    ).toHaveAttribute('type', 'password');
  });

  test('provides current password autocomplete', () => {
    setup({ newEmail: 'new@example.com' });

    expect(
      screen.getByLabelText('Current password')
    ).toHaveAttribute('autocomplete', 'current-password');
  });

  test('displays the supplied current password value', () => {
    setup({
      newEmail: 'new@example.com',
      currentPassword: 'TestPassword123!',
    });

    expect(
      screen.getByLabelText('Current password')
    ).toHaveValue('TestPassword123!');
  });

  test('calls the password change handler when typing', async () => {
    const { user, props } = setup({
      newEmail: 'new@example.com',
    });

    await user.type(
      screen.getByLabelText('Current password'),
      'a'
    );

    expect(props.onPasswordChange).toHaveBeenCalledWith('a');
  });

  test('provides password confirmation help text', () => {
    setup({ newEmail: 'new@example.com' });

    expect(
      screen.getByLabelText('Current password')
    ).toHaveAccessibleDescription(
      'Confirm your password to change your email address.'
    );
  });

  // Password validation feedback.

  test('displays a current password error', () => {
    setup({
      newEmail: 'new@example.com',
      errors: {
        currentPassword: 'Enter your current password.',
      },
    });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter your current password.'
    );
  });

  test('marks the password field as invalid when an error exists', () => {
    setup({
      newEmail: 'new@example.com',
      errors: {
        currentPassword: 'Incorrect password.',
      },
    });

    expect(
      screen.getByLabelText('Current password')
    ).toHaveAttribute('aria-invalid', 'true');
  });

  test('connects the password error to the input', () => {
    setup({
      newEmail: 'new@example.com',
      errors: {
        currentPassword: 'Incorrect password.',
      },
    });

    expect(
      screen.getByLabelText('Current password')
    ).toHaveAttribute(
      'aria-describedby',
      'myprofile-email-password-error myprofile-email-password-help'
    );
  });

  test('does not mark the password as invalid without an error', () => {
    setup({ newEmail: 'new@example.com' });

    expect(
      screen.getByLabelText('Current password')
    ).not.toHaveAttribute('aria-invalid');
  });

  test('hides the password field when the new email is cleared', () => {
    const { rerender, props } = setup({
      newEmail: 'new@example.com',
    });

    expect(
      screen.getByLabelText('Current password')
    ).toBeInTheDocument();

    rerender(
      <ContactInformation
        {...props}
        newEmail=""
      />
    );

    expect(
      screen.queryByLabelText('Current password')
    ).not.toBeInTheDocument();
  });

  // Security information.

  test('displays the email security notice', () => {
    setup();

    expect(
      screen.getByText('Email security')
    ).toBeInTheDocument();

    expect(
      screen.getByText(
        /Changing your email requires your current password/
      )
    ).toBeInTheDocument();
  });

  test('explains that the new email is used for future sign-ins', () => {
    setup();

    expect(
      screen.getByText(
        /You will use the new address the next time you sign in/
      )
    ).toBeInTheDocument();
  });
});