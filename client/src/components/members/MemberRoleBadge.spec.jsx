// SPRINT 6 - Tests for project member role badges.
// Checks role labels, colours, formatting and default values.

import { render, screen } from '@testing-library/react';
import MemberRoleBadge from './MemberRoleBadge';

describe('MemberRoleBadge', () => {
  const roles = [
    ['owner', 'Owner', 'bg-purple-100'],
    ['project manager', 'Project Manager', 'bg-blue-100'],
    ['developer', 'Developer', 'bg-green-100'],
    ['senior developer', 'Senior Developer', 'bg-green-100'],
    ['junior developer', 'Junior Developer', 'bg-teal-100'],
    ['designer', 'Designer', 'bg-pink-100'],
    ['ui designer', 'UI Designer', 'bg-pink-100'],
    ['tester', 'Tester', 'bg-amber-100'],
    ['observer', 'Observer', 'bg-gray-100'],
    ['member', 'Member', 'bg-gray-100'],
  ];

  test.each(roles)(
    'displays the correct label and colour for %s',
    (role, label, colour) => {
      render(<MemberRoleBadge role={role} />);

      const badge = screen.getByText(label);

      expect(badge).toBeInTheDocument();
      expect(badge).toHaveClass(colour);
    }
  );

  test('handles uppercase role names', () => {
    render(<MemberRoleBadge role="PROJECT MANAGER" />);

    expect(screen.getByText('Project Manager')).toHaveClass(
      'bg-blue-100'
    );
  });

  test('handles mixed case role names', () => {
    render(<MemberRoleBadge role="Senior Developer" />);

    expect(screen.getByText('Senior Developer')).toHaveClass(
      'bg-green-100'
    );
  });

  test('removes spaces around the role name', () => {
    render(<MemberRoleBadge role="  owner  " />);

    expect(screen.getByText('Owner')).toHaveClass(
      'bg-purple-100'
    );
  });

  test('keeps UI capitalised in UI Designer', () => {
    render(<MemberRoleBadge role="UI DESIGNER" />);

    expect(screen.getByText('UI Designer')).toBeInTheDocument();
  });

  test.each([undefined, null, ''])(
    'uses Member when the role is %s',
    (role) => {
      render(<MemberRoleBadge role={role} />);

      expect(screen.getByText('Member')).toHaveClass(
        'bg-gray-100'
      );
    }
  );

  test('uses default colours for an unrecognised role', () => {
    render(<MemberRoleBadge role="consultant" />);

    expect(screen.getByText('Consultant')).toHaveClass(
      'bg-gray-100'
    );
  });

  test('updates the badge when the member role changes', () => {
    const { rerender } = render(
      <MemberRoleBadge role="observer" />
    );

    expect(screen.getByText('Observer')).toHaveClass(
      'bg-gray-100'
    );

    rerender(<MemberRoleBadge role="project manager" />);

    expect(screen.queryByText('Observer')).not.toBeInTheDocument();

    expect(screen.getByText('Project Manager')).toHaveClass(
      'bg-blue-100'
    );
  });
});