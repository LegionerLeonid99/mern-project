// SPRINT 6 - Test account details, date formatting and missing information.

import { render, screen } from '@testing-library/react';
import AccountInformation from './AccountInformation';

const account = {
  name: 'Sarah Ahmed',
  email: 'sarah@example.com',
  createdAt: '2026-09-15T12:00:00Z',
  lastLoginAt: '2026-12-04T12:00:00Z',
};

function setup(overrides = {}) {
  return render(
    <AccountInformation
      account={{ ...account, ...overrides }}
    />
  );
}

describe('AccountInformation', () => {
  // Account details.

  test('displays the account information heading', () => {
    setup();

    expect(
      screen.getByRole('heading', {
        name: 'Account information',
      })
    ).toBeInTheDocument();
  });

  test('displays the account description', () => {
    setup();

    expect(
      screen.getByText(
        'View information about your Kardex account.'
      )
    ).toBeInTheDocument();
  });

  test('displays all account information labels', () => {
    setup();

    expect(screen.getByText('Account name')).toBeInTheDocument();
    expect(screen.getByText('Account email')).toBeInTheDocument();
    expect(screen.getByText('Member since')).toBeInTheDocument();
    expect(screen.getByText('Last sign-in')).toBeInTheDocument();
  });

  test('displays the account name', () => {
    setup();

    expect(
      screen.getByText('Sarah Ahmed')
    ).toBeInTheDocument();
  });

  test('displays the account email', () => {
    setup();

    expect(
      screen.getByText('sarah@example.com')
    ).toBeInTheDocument();
  });

  // Date formatting.

  test('formats the account creation date in UK format', () => {
    setup();

    expect(
      screen.getByText('15 September 2026')
    ).toBeInTheDocument();
  });

  test('formats the last sign-in date in UK format', () => {
    setup();

    expect(
      screen.getByText('4 December 2026')
    ).toBeInTheDocument();
  });

  // Missing and invalid information.

  test('handles a missing account name', () => {
    setup({ name: '' });

    expect(
      screen.getByText('Not available')
    ).toBeInTheDocument();
  });

  test('handles a missing account email', () => {
    setup({ email: '' });

    expect(
      screen.getByText('Not available')
    ).toBeInTheDocument();
  });

  test('handles a missing account creation date', () => {
    setup({ createdAt: null });

    expect(
      screen.getByText('Not available')
    ).toBeInTheDocument();
  });

  test('handles a missing last sign-in date', () => {
    setup({ lastLoginAt: undefined });

    expect(
      screen.getByText('Not available')
    ).toBeInTheDocument();
  });

  test('handles an invalid account creation date', () => {
    setup({ createdAt: 'invalid-date' });

    expect(
      screen.getByText('Not available')
    ).toBeInTheDocument();
  });

  test('handles an invalid last sign-in date', () => {
    setup({ lastLoginAt: 'invalid-date' });

    expect(
      screen.getByText('Not available')
    ).toBeInTheDocument();
  });

  test('handles an empty account object', () => {
    render(<AccountInformation account={{}} />);

    expect(
      screen.getAllByText('Not available')
    ).toHaveLength(4);
  });

  // Read-only information.

  test('does not provide editable account fields', () => {
    setup();

    expect(
      screen.queryByRole('textbox')
    ).not.toBeInTheDocument();

    expect(
      screen.queryByRole('button')
    ).not.toBeInTheDocument();
  });

  test('updates account details when the account changes', () => {
    const { rerender } = setup();

    rerender(
      <AccountInformation
        account={{
          ...account,
          name: 'Alex Smith',
          email: 'alex@example.com',
        }}
      />
    );

    expect(
      screen.getByText('Alex Smith')
    ).toBeInTheDocument();

    expect(
      screen.getByText('alex@example.com')
    ).toBeInTheDocument();

    expect(
      screen.queryByText('Sarah Ahmed')
    ).not.toBeInTheDocument();
  });
});