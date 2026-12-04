// Tests for the Login page: form validation, signing in (and remember me), error and
// "already signed in elsewhere" messages, the password toggle, recent logins on this browser
// (prefill, switch, remove), prefilled email / OAuth errors from the URL, and the GitHub button.
// The auth API, toasts and preferences are mocked, so no server is needed.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Login from './Login';
import {
  fetchOAuthProviders,
  getRecentLogins,
  getSavedAccounts,
  getSession,
  removeRecentLogin,
  removeSavedAccount,
  saveSession,
  signIn,
  verifyAndSwitchAccount,
} from '../api/auth';
import { showToast } from '../utils/toast';

vi.mock('../api/auth', () => ({
  fetchOAuthProviders: vi.fn(),
  getRecentLogins: vi.fn(),
  getSavedAccounts: vi.fn(),
  getSession: vi.fn(),
  oauthStartUrl: (provider, from) => `#oauth-${provider}-${from}`,
  removeRecentLogin: vi.fn(),
  removeSavedAccount: vi.fn(),
  saveSession: vi.fn(),
  signIn: vi.fn(),
  verifyAndSwitchAccount: vi.fn(),
}));
vi.mock('../utils/toast', () => ({ showToast: vi.fn() }));
const updatePrefs = vi.fn();
vi.mock('../utils/preferences', () => ({
  usePreferences: () => [{ theme: 'light' }, updatePrefs],
  resolveEffectiveTheme: (theme) => theme,
  isDarkLikeTheme: (theme) => theme === 'dark',
}));
vi.mock("../components/UserAvatar", () => ({ default: () => <span data-testid="avatar" /> }));

const ana = { name: 'Ana Smith', email: 'ana@example.com', lastLoginAt: new Date().toISOString() };
const ben = { name: 'Ben Jones', email: 'ben@example.com', lastLoginAt: '2020-01-01T00:00:00Z' };

const emailInput = () => screen.getByLabelText('Email or username');
const passwordInput = () => screen.getByLabelText('Password');
const submit = () => screen.getByRole('button', { name: /^Sign in$|Signing in/ });

async function fillAndSubmit(email = 'ana@example.com', password = 'Password1!') {
  await userEvent.type(emailInput(), email);
  await userEvent.type(passwordInput(), password);
  await userEvent.click(submit());
}

describe('Login page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.location.hash = '#login';
    fetchOAuthProviders.mockResolvedValue({ github: { label: 'GitHub', baseUrl: 'https://github.com' } });
    getRecentLogins.mockReturnValue([]);
    getSavedAccounts.mockReturnValue([]);
    getSession.mockReturnValue(null);
  });

  test('shows the welcome heading, the form fields and the remember box ticked', () => {
    render(<Login />);
    expect(screen.getByRole('heading', { level: 1, name: 'Welcome back' })).toBeInTheDocument();
    expect(emailInput()).toHaveAttribute('type', 'text');
    expect(passwordInput()).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Remember for 30 days')).toBeChecked();
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute('href', '#forgot');
  });

  describe('validation', () => {
    test('an empty form shows both errors and does not call the server', async () => {
      render(<Login />);
      await userEvent.click(submit());
      expect(screen.getByText('Enter your email or username.')).toBeInTheDocument();
      expect(screen.getByText('Enter your password.')).toBeInTheDocument();
      expect(emailInput()).toHaveAttribute('aria-invalid', 'true');
      expect(passwordInput()).toHaveAttribute('aria-invalid', 'true');
      expect(emailInput()).toHaveFocus();
      expect(signIn).not.toHaveBeenCalled();
    });

    test('with an email but no password, the password field is focused', async () => {
      render(<Login />);
      await userEvent.type(emailInput(), 'ana@example.com');
      await userEvent.click(submit());
      expect(screen.queryByText('Enter your email or username.')).not.toBeInTheDocument();
      expect(screen.getByText('Enter your password.')).toBeInTheDocument();
      expect(passwordInput()).toHaveFocus();
    });
  });

  describe('signing in', () => {
    test('sends the trimmed email, saves the session and opens home', async () => {
      signIn.mockResolvedValue({ user: ana, token: 'tok' });
      render(<Login />);
      await userEvent.type(emailInput(), '  ana@example.com  ');
      await userEvent.type(passwordInput(), 'Password1!');
      await userEvent.click(submit());
      await waitFor(() => expect(saveSession).toHaveBeenCalledWith({ user: ana, token: 'tok' }, true));
      expect(signIn).toHaveBeenCalledWith({ email: 'ana@example.com', password: 'Password1!', remember: true });
      expect(showToast).toHaveBeenCalledWith('Signed in as Ana Smith. Opening home…', 'success');
      expect(window.location.hash).toBe('#home');
    });

    test('unticking "remember" keeps the session for this tab only', async () => {
      signIn.mockResolvedValue({ user: ana, token: 'tok' });
      render(<Login />);
      await userEvent.click(screen.getByLabelText('Remember for 30 days'));
      await fillAndSubmit();
      await waitFor(() => expect(saveSession).toHaveBeenCalledWith(expect.anything(), false));
      expect(signIn).toHaveBeenCalledWith(expect.objectContaining({ remember: false }));
    });

    test('the button shows "Signing in…" and is disabled while waiting', async () => {
      let finish;
      signIn.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
      render(<Login />);
      await fillAndSubmit();
      const busy = await screen.findByRole('button', { name: 'Signing in…' });
      expect(busy).toBeDisabled();
      finish({ user: ana, token: 't' });
      await waitFor(() => expect(saveSession).toHaveBeenCalled());
    });

    test('a wrong password shows the message in an alert and a toast', async () => {
      signIn.mockRejectedValue(Object.assign(new Error('Email or password is not correct.'), { status: 401 }));
      render(<Login />);
      await fillAndSubmit();
      expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is not correct.');
      expect(showToast).toHaveBeenCalledWith('Email or password is not correct.', 'error');
      expect(emailInput()).toHaveAttribute('aria-invalid', 'true');
      expect(saveSession).not.toHaveBeenCalled();
    });

    test('typing again clears the error', async () => {
      signIn.mockRejectedValue(new Error('Email or password is not correct.'));
      render(<Login />);
      await fillAndSubmit();
      await screen.findByRole('alert');
      await userEvent.type(passwordInput(), 'x');
      expect(screen.queryByText('Email or password is not correct.')).not.toBeInTheDocument();
    });

    test('an account already signed in on another browser offers a different account', async () => {
      signIn.mockRejectedValue(Object.assign(new Error('This account is already signed in on another browser.'), { status: 409 }));
      render(<Login />);
      await fillAndSubmit();
      expect(await screen.findByRole('alert')).toHaveTextContent('already signed in on another browser');
      await userEvent.click(screen.getByRole('button', { name: 'Sign in with a different account' }));
      expect(emailInput()).toHaveValue('');
      expect(passwordInput()).toHaveValue('');
      expect(screen.queryByRole('button', { name: 'Sign in with a different account' })).not.toBeInTheDocument();
    });
  });

  test('the show/hide button reveals the password', async () => {
    render(<Login />);
    await userEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(passwordInput()).toHaveAttribute('type', 'text');
    await userEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(passwordInput()).toHaveAttribute('type', 'password');
  });

  test('"Create new account" goes to sign up', async () => {
    render(<Login />);
    await userEvent.click(screen.getByRole('button', { name: 'Create new account' }));
    expect(window.location.hash).toBe('#signup');
  });

  test('the theme button switches between light and dark', async () => {
    render(<Login />);
    await userEvent.click(screen.getByRole('button', { name: 'Switch to dark theme' }));
    expect(updatePrefs).toHaveBeenCalledWith({ theme: 'dark' });
  });

  describe('recent logins', () => {
    test('shows an explanation and an "Add account" link when there are none', () => {
      render(<Login />);
      expect(screen.getByText('Accounts you sign in with on this browser appear here.')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Add account/ })).toHaveAttribute('href', '#signup');
    });

    test('lists accounts used on this browser', () => {
      getRecentLogins.mockReturnValue([ana, ben]);
      render(<Login />);
      const list = screen.getByRole('list', { name: 'Recent logins on this browser' });
      expect(within(list).getByText('Ana Smith')).toBeInTheDocument();
      expect(within(list).getByText('Ben Jones')).toBeInTheDocument();
      expect(within(list).getByText('Active now')).toBeInTheDocument(); // Ana signed in a moment ago
    });

    test('choosing an account with no saved session fills in the email and asks for the password', async () => {
      getRecentLogins.mockReturnValue([ben]);
      render(<Login />);
      await userEvent.click(screen.getByTitle('Ben Jones (ben@example.com)'));
      expect(emailInput()).toHaveValue('ben@example.com');
      expect(passwordInput()).toHaveFocus();
      expect(showToast).toHaveBeenCalledWith('Selected Ben Jones. Enter your password to sign in.', 'info');
    });

    test('choosing an account that is still signed in switches to it', async () => {
      getRecentLogins.mockReturnValue([ana]);
      getSavedAccounts.mockReturnValue([{ user: ana, token: 't' }]);
      verifyAndSwitchAccount.mockResolvedValue({ ok: true, user: ana });
      render(<Login />);
      expect(screen.getByText('Signed in')).toBeInTheDocument();
      await userEvent.click(screen.getByTitle('Ana Smith (ana@example.com)'));
      await waitFor(() => expect(verifyAndSwitchAccount).toHaveBeenCalledWith('ana@example.com'));
      expect(showToast).toHaveBeenCalledWith('Switched to Ana Smith. Opening home…', 'success');
      expect(window.location.hash).toBe('#home');
    });

    test('an expired saved session falls back to asking for the password', async () => {
      getRecentLogins.mockReturnValue([ana]);
      getSavedAccounts.mockReturnValue([{ user: ana, token: 't' }]);
      verifyAndSwitchAccount.mockResolvedValue({ ok: false, expired: true });
      render(<Login />);
      await userEvent.click(screen.getByTitle('Ana Smith (ana@example.com)'));
      await waitFor(() => expect(emailInput()).toHaveValue('ana@example.com'));
      expect(showToast).toHaveBeenCalledWith('That session expired. Enter your password to sign in.', 'error');
    });

    test('a failed switch (server down) also falls back to the password', async () => {
      getRecentLogins.mockReturnValue([ana]);
      getSavedAccounts.mockReturnValue([{ user: ana, token: 't' }]);
      verifyAndSwitchAccount.mockRejectedValue(new Error('offline'));
      render(<Login />);
      await userEvent.click(screen.getByTitle('Ana Smith (ana@example.com)'));
      await waitFor(() => expect(emailInput()).toHaveValue('ana@example.com'));
    });

    test('the × button removes a recent login (and signs a saved session out)', async () => {
      getRecentLogins.mockReturnValue([ben, ana]);
      getSavedAccounts.mockReturnValue([{ user: ana, token: 't' }]);
      render(<Login />);
      await userEvent.click(screen.getByRole('button', { name: 'Remove Ben Jones from recent logins on this browser' }));
      expect(removeRecentLogin).toHaveBeenCalledWith('ben@example.com');
      await userEvent.click(screen.getByRole('button', { name: 'Remove Ana Smith from recent logins on this browser' }));
      expect(removeSavedAccount).toHaveBeenCalledWith('ana@example.com');
    });

    test('removing the selected account empties the email field', async () => {
      getRecentLogins.mockReturnValue([ben]);
      render(<Login />);
      await userEvent.click(screen.getByTitle('Ben Jones (ben@example.com)'));
      await userEvent.click(screen.getByRole('button', { name: 'Remove Ben Jones from recent logins on this browser' }));
      expect(emailInput()).toHaveValue('');
    });
  });

  describe('opening the page from a link', () => {
    test('an email in the link is prefilled and the password is focused', async () => {
      window.location.hash = '#login?email=ben%40example.com';
      render(<Login />);
      expect(emailInput()).toHaveValue('ben@example.com');
      await waitFor(() => expect(passwordInput()).toHaveFocus());
      expect(showToast).toHaveBeenCalledWith('Enter the password for ben@example.com to switch accounts.', 'info');
      expect(window.location.hash).toBe('#login'); // the query is cleaned from the address
    });

    test('?switch=1 starts with an empty, focused email field', async () => {
      getSession.mockReturnValue({ token: 't', user: ana });
      window.location.hash = '#login?switch=1';
      render(<Login />);
      expect(emailInput()).toHaveValue('');
      await waitFor(() => expect(emailInput()).toHaveFocus());
    });

    test('an existing session prefills its email', () => {
      getSession.mockReturnValue({ token: 't', user: ana });
      render(<Login />);
      expect(emailInput()).toHaveValue('ana@example.com');
    });

    test('an OAuth error in the link is shown as an error toast', () => {
      window.location.hash = '#login?oauthError=GitHub%20was%20cancelled';
      render(<Login />);
      expect(showToast).toHaveBeenCalledWith('GitHub was cancelled', 'error');
      expect(window.location.hash).toBe('#login');
    });
  });

  describe('GitHub sign in', () => {
    test('the button uses the provider name and starts the OAuth sign in', async () => {
      render(<Login />);
      const button = await screen.findByRole('button', { name: 'Continue with GitHub' });
      await userEvent.click(button);
      expect(window.location.hash).toBe('#oauth-github-login');
    });

    test('still shows a GitHub button when the provider list cannot be loaded', async () => {
      fetchOAuthProviders.mockRejectedValue(new Error('offline'));
      render(<Login />);
      expect(await screen.findByRole('button', { name: 'Continue with GitHub' })).toBeInTheDocument();
    });
  });

  test('keeps the recent-login cards in step when the session changes', async () => {
    render(<Login />);
    getRecentLogins.mockReturnValue([ana]);
    window.dispatchEvent(new Event('sessionchange'));
    expect(await screen.findByText('Ana Smith')).toBeInTheDocument();
  });
});
