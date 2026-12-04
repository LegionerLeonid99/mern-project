// Tests for InvitationsBar: the pending count and that review and dismiss call their own handlers.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import InvitationsBar from './InvitationsBar';

describe('InvitationsBar', () => {
  test('shows the pending count', () => {
    render(<InvitationsBar invitationCount={3} />);
    expect(screen.getByRole('button', { name: 'Review your 3 pending invitations' })).toHaveTextContent('3 pending invitations');
  });

  test('review button calls onReviewClick', async () => {
    const onReviewClick = vi.fn();
    const onDismissClick = vi.fn();
    render(<InvitationsBar invitationCount={1} onReviewClick={onReviewClick} onDismissClick={onDismissClick} />);
    await userEvent.click(screen.getByRole('button', { name: /Review your/ }));
    expect(onReviewClick).toHaveBeenCalledTimes(1);
    expect(onDismissClick).not.toHaveBeenCalled();
  });

  test('dismiss button calls onDismissClick only', async () => {
    const onReviewClick = vi.fn();
    const onDismissClick = vi.fn();
    render(<InvitationsBar invitationCount={1} onReviewClick={onReviewClick} onDismissClick={onDismissClick} />);
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss invitations notice' }));
    expect(onDismissClick).toHaveBeenCalledTimes(1);
    expect(onReviewClick).not.toHaveBeenCalled();
  });
});
