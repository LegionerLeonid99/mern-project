// Tests for the Reset password page: the token from the link (or typed in), the password rules,
// the successful reset (redirect to sign in with the email filled), errors and the password toggle.
// The auth API and preferences are mocked, so no server is needed.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ResetPassword from './ResetPassword';
import { getSession, resetPassword } from '../api/auth';

vi.mock('../api/auth', () => ({
  getSession: vi.fn(),
  resetPassword: vi.fn(),
}));
const updatePrefs = vi.fn();
vi.mock('../utils/preferences', () => ({
  usePreferences: () => [{ theme: 'light' }, updatePrefs],
  resolveEffectiveTheme: (theme) => theme,
  isDarkLikeTheme: (theme) => theme === 'dark',
}));

const passwordField = () => screen.getByLabelText('New password', { selector: 'input' });
const confirmField = () => screen.getByLabelText('Confirm new password', { selector: 'input' });
const submit = () => screen.getByRole('button', { name: /Set new password|Updating/ });

async function fill(password, confirm = password) {
  await userEvent.type(passwordField(), password);
  await userEvent.type(confirmField(), confirm);
}

describe('ResetPassword page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSession.mockReturnValue(null);
    window.location.hash = '#resetpassword?token=abc123';
  });

  test('with a token in the link it hides the token field and focuses the password', () => {
    render(<ResetPassword />);
    expect(screen.getByRole('heading', { name: 'Choose a new password' })).toBeInTheDocument();
    expect(screen.getByText(/picked up from the link/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Reset token')).not.toBeInTheDocument();
    expect(passwordField()).toHaveFocus();
  });

  test('opened directly, it asks for the token', () => {
    window.location.hash = '#resetpassword';
    render(<ResetPassword />);
    expect(screen.getByText(/opened directly/)).toBeInTheDocument();
    expect(screen.getByLabelText('Reset token')).toBeInTheDocument();
  });

  describe('validation', () => {
    test('a missing token is reported and focused', async () => {
      window.location.hash = '#resetpassword';
      render(<ResetPassword />);
      await fill('Password1!');
      await userEvent.click(submit());
      expect(screen.getByRole('alert')).toHaveTextContent('Enter the one-time reset token.');
      expect(screen.getByLabelText('Reset token')).toHaveFocus();
      expect(resetPassword).not.toHaveBeenCalled();
    });

    test.each([
      ['short', 'Your password must be at least 8 characters.'],
      ['alllowercase1!', 'Your password must include at least one capital letter (A-Z).'],
      ['NoSymbol123', 'Your password must include at least one symbol (such as ! ? or #).'],
    ])('password "%s" is refused', async (password, message) => {
      render(<ResetPassword />);
      await fill(password);
      await userEvent.click(submit());
      expect(screen.getByRole('alert')).toHaveTextContent(message);
      expect(passwordField()).toHaveAttribute('aria-invalid', 'true');
      expect(resetPassword).not.toHaveBeenCalled();
    });

    test('passwords that do not match are refused and the confirm field is focused', async () => {
      render(<ResetPassword />);
      await fill('Password1!', 'Different1!');
      await userEvent.click(submit());
      expect(screen.getByRole('alert')).toHaveTextContent('The two passwords do not match.');
      expect(confirmField()).toHaveFocus();
      expect(resetPassword).not.toHaveBeenCalled();
    });
  });

  describe('resetting', () => {
    test('sends the token and new password, then goes to sign in with the email filled', async () => {
      resetPassword.mockResolvedValue({ user: { email: 'ana@example.com' }, reset: true });
      render(<ResetPassword />);
      await fill('NewPassword2@');
      await userEvent.click(submit());
      await waitFor(() => expect(resetPassword).toHaveBeenCalledWith('abc123', 'NewPassword2@'));
      expect(window.location.hash).toBe('#login?email=ana%40example.com');
      expect(screen.getByRole('status')).toHaveTextContent('Password updated. Please sign in with your new password.');
    });

    test('without a user email in the answer it goes to plain sign in', async () => {
      resetPassword.mockResolvedValue({ reset: true });
      render(<ResetPassword />);
      await fill('NewPassword2@');
      await userEvent.click(submit());
      await waitFor(() => expect(window.location.hash).toBe('#login'));
    });

    test('a typed-in token is trimmed and used', async () => {
      window.location.hash = '#resetpassword';
      resetPassword.mockResolvedValue({ reset: true });
      render(<ResetPassword />);
      await userEvent.type(screen.getByLabelText('Reset token'), '  typed-token  ');
      await fill('NewPassword2@');
      await userEvent.click(submit());
      await waitFor(() => expect(resetPassword).toHaveBeenCalledWith('typed-token', 'NewPassword2@'));
    });

    test('shows "Updating…" while waiting', async () => {
      let finish;
      resetPassword.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
      render(<ResetPassword />);
      await fill('NewPassword2@');
      await userEvent.click(submit());
      expect(await screen.findByRole('button', { name: 'Updating…' })).toBeDisabled();
      finish({ reset: true });
      await waitFor(() => expect(window.location.hash).toBe('#login'));
    });

    test('an expired or used link shows the server message and lets you try again', async () => {
      resetPassword.mockRejectedValue(new Error('That reset link is not valid or has expired.'));
      render(<ResetPassword />);
      await fill('NewPassword2@');
      await userEvent.click(submit());
      expect(await screen.findByRole('alert')).toHaveTextContent('That reset link is not valid or has expired.');
      expect(submit()).toBeEnabled();
    });

    test('a failure with no message gets a default', async () => {
      resetPassword.mockRejectedValue(new Error(''));
      render(<ResetPassword />);
      await fill('NewPassword2@');
      await userEvent.click(submit());
      expect(await screen.findByRole('alert')).toHaveTextContent('The reset failed. Please try again.');
    });
  });

  test('a token that arrives in a later link change is picked up', async () => {
    window.location.hash = '#resetpassword';
    render(<ResetPassword />);
    window.location.hash = '#resetpassword?token=newer';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    // The token now comes from the link, so the typed-in field is no longer needed.
    await waitFor(() => expect(screen.queryByLabelText('Reset token')).not.toBeInTheDocument());
    resetPassword.mockResolvedValue({ reset: true });
    await fill('NewPassword2@');
    await userEvent.click(submit());
    await waitFor(() => expect(resetPassword).toHaveBeenCalledWith('newer', 'NewPassword2@'));
  });

  test('the show/hide button reveals the password fields', async () => {
    render(<ResetPassword />);
    await userEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(passwordField()).toHaveAttribute('type', 'text');
    expect(confirmField()).toHaveAttribute('type', 'text');
  });

  test('has a way back to sign in and a theme button', async () => {
    render(<ResetPassword />);
    expect(screen.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute('href', '#login');
    await userEvent.click(screen.getByRole('button', { name: 'Switch to dark theme' }));
    expect(updatePrefs).toHaveBeenCalledWith({ theme: 'dark' });
  });
});
