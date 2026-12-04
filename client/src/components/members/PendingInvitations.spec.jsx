// SPRINT 6 - Test pending invitations, expiry status and active counts.

import { render, screen, within } from '@testing-library/react';
import PendingInvitations from './PendingInvitations';

const activeInvitation = {
  email: 'sarah@example.com',
  role: 'developer',
  expiresAt: '2027-01-15',
  active: true,
};

const expiredInvitation = {
  email: 'alex@example.com',
  role: 'designer',
  expiresAt: '2026-01-15',
  active: false,
};

const legacyInvitation = {
  email: 'sam@example.com',
  role: 'member',
  active: false,
};

function setup(props = {}) {
  const displayRole = vi.fn(role =>
    role.charAt(0).toUpperCase() + role.slice(1)
  );

  const formatDate = vi.fn(date => {
    const [year, month, day] = date.split('-');
    return `${day}/${month}/${year}`;
  });

  const isActiveInvitation = vi.fn(invitation => invitation.active);

  const result = render(
    <PendingInvitations
      invitations={[activeInvitation]}
      displayRole={displayRole}
      formatDate={formatDate}
      isActiveInvitation={isActiveInvitation}
      {...props}
    />
  );

  return {
    ...result,
    displayRole,
    formatDate,
    isActiveInvitation,
  };
}

describe('PendingInvitations', () => {
  test('hides the section when there are no invitations', () => {
    const { container } = setup({ invitations: [] });

    expect(container).toBeEmptyDOMElement();
  });

  test('handles an undefined invitations list', () => {
    const { container } = setup({ invitations: undefined });

    expect(container).toBeEmptyDOMElement();
  });

  test('displays the pending invitations heading', () => {
    setup();

    expect(
      screen.getByRole('heading', {
        name: 'Pending invitations',
      })
    ).toBeInTheDocument();
  });

  test('provides an accessible section name', () => {
    setup();

    expect(
      screen.getByRole('region', {
        name: 'Pending invitations',
      })
    ).toBeInTheDocument();
  });

  test('explains how expired invitations can be reissued', () => {
    setup();

    expect(
      screen.getByText(/Expired invitations can be reissued/)
    ).toBeInTheDocument();
  });

  test('displays the recipient email address', () => {
    setup();

    expect(
      screen.getByText('sarah@example.com')
    ).toBeInTheDocument();
  });

  test('displays the formatted project role', () => {
    const { displayRole } = setup();

    expect(displayRole).toHaveBeenCalledWith('developer');

    expect(
      screen.getByText(/Developer/)
    ).toBeInTheDocument();
  });

  test('displays the formatted expiry date', () => {
    const { formatDate } = setup();

    expect(formatDate).toHaveBeenCalledWith('2027-01-15');

    expect(
      screen.getByText(/Expires 15\/01\/2027/)
    ).toBeInTheDocument();
  });

  test('displays a pending badge for an active invitation', () => {
    setup();

    expect(screen.getByText('Pending')).toHaveClass(
      'invitation-status-pending'
    );
  });

  test('displays an expired badge for an inactive invitation', () => {
    setup({ invitations: [expiredInvitation] });

    expect(screen.getByText('Expired')).toHaveClass(
      'invitation-status-expired'
    );
  });

  test('counts only active invitations', () => {
    setup({
      invitations: [
        activeInvitation,
        expiredInvitation,
        legacyInvitation,
      ],
    });

    expect(screen.getByText('1 active')).toBeInTheDocument();
  });

  test('shows zero active invitations when all have expired', () => {
    setup({
      invitations: [expiredInvitation, legacyInvitation],
    });

    expect(screen.getByText('0 active')).toBeInTheDocument();
  });

  test('counts multiple active invitations', () => {
    setup({
      invitations: [
        activeInvitation,
        {
          ...activeInvitation,
          email: 'new@example.com',
        },
      ],
    });

    expect(screen.getByText('2 active')).toBeInTheDocument();
  });

  test('labels invitations without an expiry date as legacy', () => {
    const { formatDate } = setup({
      invitations: [legacyInvitation],
    });

    expect(
      screen.getByText(/Legacy invitation/)
    ).toBeInTheDocument();

    expect(formatDate).not.toHaveBeenCalled();
  });

  test('displays every outstanding invitation', () => {
    setup({
      invitations: [
        activeInvitation,
        expiredInvitation,
        legacyInvitation,
      ],
    });

    expect(screen.getAllByRole('listitem')).toHaveLength(3);

    expect(
      screen.getByText('sarah@example.com')
    ).toBeInTheDocument();

    expect(
      screen.getByText('alex@example.com')
    ).toBeInTheDocument();

    expect(
      screen.getByText('sam@example.com')
    ).toBeInTheDocument();
  });

  test('displays the correct status for each invitation', () => {
    setup({
      invitations: [activeInvitation, expiredInvitation],
    });

    const rows = screen.getAllByRole('listitem');

    expect(
      within(rows[0]).getByText('sarah@example.com')
    ).toBeInTheDocument();

    expect(
      within(rows[0]).getByText('Pending')
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText('alex@example.com')
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText('Expired')
    ).toBeInTheDocument();
  });
});