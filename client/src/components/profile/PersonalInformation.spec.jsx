// SPRINT 6 - Test personal information fields, validation and character limits.

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PersonalInformation from './PersonalInformation';

const profile = {
  name: 'Sarah Ahmed',
  handle: 'sarahdev',
  bio: 'Software developer',
};

function setup(overrides = {}) {
  const props = {
    profile: { ...profile },
    errors: {},
    onChange: vi.fn(),
    ...overrides,
  };

  const user = userEvent.setup();

  const result = render(
    <PersonalInformation {...props} />
  );

  return { ...result, user, props };
}

describe('PersonalInformation', () => {
  // Personal information fields.

  test('displays the personal information heading', () => {
    setup();

    expect(
      screen.getByRole('heading', {
        name: 'Personal information',
      })
    ).toBeInTheDocument();
  });

  test('displays the personal information description', () => {
    setup();

    expect(
      screen.getByText(
        'Manage how your profile appears within Kardex.'
      )
    ).toBeInTheDocument();
  });

  test('displays the current full name', () => {
    setup();

    expect(
      screen.getByLabelText('Full name')
    ).toHaveValue('Sarah Ahmed');
  });

  test('displays the current username', () => {
    setup();

    expect(
      screen.getByLabelText('Username')
    ).toHaveValue('sarahdev');
  });

  test('displays the current biography', () => {
    setup();

    expect(
      screen.getByLabelText('Biography')
    ).toHaveValue('Software developer');
  });

  test('handles empty personal information fields', () => {
    setup({
      profile: {
        name: '',
        handle: '',
        bio: '',
      },
    });

    expect(screen.getByLabelText('Full name')).toHaveValue('');
    expect(screen.getByLabelText('Username')).toHaveValue('');
    expect(screen.getByLabelText('Biography')).toHaveValue('');
  });

  // Field changes.

  test('calls the change handler when editing the full name', async () => {
    const { user, props } = setup({
      profile: { ...profile, name: '' },
    });

    await user.type(
      screen.getByLabelText('Full name'),
      'A'
    );

    expect(props.onChange).toHaveBeenCalledWith('name', 'A');
  });

  test('calls the change handler when editing the username', async () => {
    const { user, props } = setup({
      profile: { ...profile, handle: '' },
    });

    await user.type(
      screen.getByLabelText('Username'),
      'a'
    );

    expect(props.onChange).toHaveBeenCalledWith('handle', 'a');
  });

  test('calls the change handler when editing the biography', async () => {
    const { user, props } = setup({
      profile: { ...profile, bio: '' },
    });

    await user.type(
      screen.getByLabelText('Biography'),
      'A'
    );

    expect(props.onChange).toHaveBeenCalledWith('bio', 'A');
  });

  // Field requirements and character limits.

  test('marks the full name as required', () => {
    setup();

    expect(
      screen.getByLabelText('Full name')
    ).toBeRequired();
  });

  test('sets the full name input limit to 100 characters', () => {
    setup();

    expect(
      screen.getByLabelText('Full name')
    ).toHaveAttribute('maxlength', '100');
  });

  test('sets the username input limit to 20 characters', () => {
    setup();

    expect(
      screen.getByLabelText('Username')
    ).toHaveAttribute('maxlength', '20');
  });

  test('sets the biography input limit to 250 characters', () => {
    setup();

    expect(
      screen.getByLabelText('Biography')
    ).toHaveAttribute('maxlength', '250');
  });

  test('provides autocomplete for the full name', () => {
    setup();

    expect(
      screen.getByLabelText('Full name')
    ).toHaveAttribute('autocomplete', 'name');
  });

  test('provides autocomplete for the username', () => {
    setup();

    expect(
      screen.getByLabelText('Username')
    ).toHaveAttribute('autocomplete', 'username');
  });

  // Biography character counter.

  test('displays the current biography character count', () => {
    setup();

    expect(
      screen.getByText(`${profile.bio.length}/250`)
    ).toBeInTheDocument();
  });

  test('displays zero characters for an empty biography', () => {
    setup({
      profile: { ...profile, bio: '' },
    });

    expect(screen.getByText('0/250')).toBeInTheDocument();
  });

  test('displays the maximum biography character count', () => {
    setup({
      profile: {
        ...profile,
        bio: 'a'.repeat(250),
      },
    });

    expect(screen.getByText('250/250')).toBeInTheDocument();
  });

  test('updates the character count when the biography changes', () => {
    const { rerender, props } = setup();

    rerender(
      <PersonalInformation
        {...props}
        profile={{
          ...profile,
          bio: 'Hello',
        }}
      />
    );

    expect(screen.getByText('5/250')).toBeInTheDocument();

    expect(
      screen.queryByText(`${profile.bio.length}/250`)
    ).not.toBeInTheDocument();
  });

  // Full name validation feedback.

  test('displays a full name validation error', () => {
    setup({
      errors: {
        name: 'Enter a valid full name.',
      },
    });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a valid full name.'
    );
  });

  test('marks the full name field as invalid', () => {
    setup({
      errors: {
        name: 'Enter a valid full name.',
      },
    });

    expect(
      screen.getByLabelText('Full name')
    ).toHaveAttribute('aria-invalid', 'true');
  });

  test('connects the full name error to the input', () => {
    setup({
      errors: {
        name: 'Enter a valid full name.',
      },
    });

    expect(
      screen.getByLabelText('Full name')
    ).toHaveAttribute(
      'aria-describedby',
      'myprofile-name-error myprofile-name-help'
    );
  });

  // Username validation feedback.

  test('displays a username validation error', () => {
    setup({
      errors: {
        handle: 'Enter a valid username.',
      },
    });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a valid username.'
    );
  });

  test('marks the username field as invalid', () => {
    setup({
      errors: {
        handle: 'Enter a valid username.',
      },
    });

    expect(
      screen.getByLabelText('Username')
    ).toHaveAttribute('aria-invalid', 'true');
  });

  test('connects the username error to the input', () => {
    setup({
      errors: {
        handle: 'Enter a valid username.',
      },
    });

    expect(
      screen.getByLabelText('Username')
    ).toHaveAttribute(
      'aria-describedby',
      'myprofile-handle-error myprofile-handle-help'
    );
  });

  // Biography validation feedback.

  test('displays a biography validation error', () => {
    setup({
      errors: {
        bio: 'Biography must not exceed 250 characters.',
      },
    });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Biography must not exceed 250 characters.'
    );
  });

  test('marks the biography field as invalid', () => {
    setup({
      errors: {
        bio: 'Biography is too long.',
      },
    });

    expect(
      screen.getByLabelText('Biography')
    ).toHaveAttribute('aria-invalid', 'true');
  });

  test('connects the biography error to the input', () => {
    setup({
      errors: {
        bio: 'Biography is too long.',
      },
    });

    expect(
      screen.getByLabelText('Biography')
    ).toHaveAttribute(
      'aria-describedby',
      'myprofile-bio-error myprofile-bio-help'
    );
  });

  test('displays multiple validation errors together', () => {
    setup({
      errors: {
        name: 'Invalid name.',
        handle: 'Invalid username.',
        bio: 'Invalid biography.',
      },
    });

    expect(screen.getAllByRole('alert')).toHaveLength(3);
  });

  test('handles the default empty errors object', () => {
    setup({ errors: undefined });

    expect(
      screen.queryByRole('alert')
    ).not.toBeInTheDocument();

    expect(
      screen.getByLabelText('Full name')
    ).not.toHaveAttribute('aria-invalid');

    expect(
      screen.getByLabelText('Username')
    ).not.toHaveAttribute('aria-invalid');

    expect(
      screen.getByLabelText('Biography')
    ).not.toHaveAttribute('aria-invalid');
  });

  // Accessible field descriptions.

  test('provides help text for the full name', () => {
    setup();

    expect(
      screen.getByLabelText('Full name')
    ).toHaveAccessibleDescription(
      'Your display name within the workspace.'
    );
  });

  test('provides username requirements', () => {
    setup();

    expect(
      screen.getByLabelText('Username')
    ).toHaveAccessibleDescription(
      '3 to 20 characters using letters, numbers, dots, underscores, or hyphens.'
    );
  });

  test('provides help text for the biography', () => {
    setup();

    expect(
      screen.getByLabelText('Biography')
    ).toHaveAccessibleDescription(
      'A short introduction about yourself.'
    );
  });

  test('removes validation feedback when errors are cleared', () => {
    const { rerender, props } = setup({
      errors: {
        name: 'Invalid name.',
      },
    });

    expect(screen.getByRole('alert')).toBeInTheDocument();

    rerender(
      <PersonalInformation
        {...props}
        errors={{}}
      />
    );

    expect(
      screen.queryByRole('alert')
    ).not.toBeInTheDocument();

    expect(
      screen.getByLabelText('Full name')
    ).not.toHaveAttribute('aria-invalid');
  });
});