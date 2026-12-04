// Tests for the Sign up page: every validation rule (name, username, email, password strength,
// matching passwords), creating the account (remember me, success, errors), the "verify your
// email" step with resend, the password toggle and the GitHub button.
// The auth API, toasts and preferences are mocked, so no server is needed.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Signup from './Signup';
import { fetchOAuthProviders, getSession, resendVerification, saveSession, signUp } from '../api/auth';
import { notify } from '../utils/toasts';

vi.mock('../api/auth', () => ({
  fetchOAuthProviders: vi.fn(),
  getSession: vi.fn(),
  oauthStartUrl: (provider, from) => `#oauth-${provider}-${from}`,
  resendVerification: vi.fn(),
  saveSession: vi.fn(),
  signUp: vi.fn(),
}));
vi.mock('../utils/toasts', () => ({ notify: vi.fn() }));
const updatePrefs = vi.fn();
vi.mock('../utils/preferences', () => ({
  usePreferences: () => [{ theme: 'light' }, updatePrefs],
  resolveEffectiveTheme: (theme) => theme,
  isDarkLikeTheme: (theme) => theme === 'dark',
}));

const user = { name: 'Ana Smith', email: 'ana@example.com' };
const field = (label) => screen.getByLabelText(label, { selector: 'input' });
const createButton = () => screen.getByRole('button', { name: /Create account|Creating account/ });

async function fill({ name = 'Ana Smith', handle = 'ana_smith', email = 'ana@example.com', password = 'Password1!', confirm } = {}) {
  await userEvent.type(field('Full name'), name);
  await userEvent.type(field('Username'), handle);
  await userEvent.type(field('Email'), email);
  await userEvent.type(field('Password'), password);
  await userEvent.type(field('Confirm password'), confirm ?? password);
}

describe('Signup page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.location.hash = '#signup';
    fetchOAuthProviders.mockResolvedValue({ github: { label: 'GitHub' } });
    getSession.mockReturnValue(null);
  });

  test('shows the heading, all five fields and a link back to sign in', () => {
    render(<Signup />);
    expect(screen.getByRole('heading', { level: 1, name: 'Create your account' })).toBeInTheDocument();
    for (const label of ['Full name', 'Username', 'Email', 'Password', 'Confirm password']) {
      expect(field(label)).toBeInTheDocument();
    }
    expect(screen.getByLabelText('Stay signed in for 30 days')).toBeChecked();
    expect(screen.getByRole('link', { name: /I already have an account/ })).toHaveAttribute('href', '#login');
  });

  describe('validation', () => {
    test('an empty form lists every problem and does not call the server', async () => {
      render(<Signup />);
      await userEvent.click(createButton());
      expect(screen.getByRole('alert')).toHaveTextContent('Please fix the highlighted fields.');
      expect(screen.getByText('Enter your full name (2 characters or more).')).toBeInTheDocument();
      expect(screen.getByText(/Choose a username of 3 to 20 characters/)).toBeInTheDocument();
      expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
      expect(screen.getByText('Use at least 8 characters.')).toBeInTheDocument();
      expect(field('Full name')).toHaveAttribute('aria-invalid', 'true');
      expect(field('Email')).toHaveAttribute('aria-describedby', 'signup-email-error');
      expect(signUp).not.toHaveBeenCalled();
    });

    test.each([
      ['short', 'Use at least 8 characters.'],
      ['alllowercase1!', 'Include at least one capital letter (A-Z).'],
      ['NoSymbol123', 'Include at least one symbol (such as ! ? or #).'],
    ])('password "%s" is refused: %s', async (password, message) => {
      render(<Signup />);
      await fill({ password });
      await userEvent.click(createButton());
      expect(screen.getByText(message)).toBeInTheDocument();
      expect(signUp).not.toHaveBeenCalled();
    });

    test('passwords that do not match are refused', async () => {
      render(<Signup />);
      await fill({ confirm: 'Different1!' });
      await userEvent.click(createButton());
      expect(screen.getByText('The two passwords do not match.')).toBeInTheDocument();
      expect(signUp).not.toHaveBeenCalled();
    });

    test.each(['ab', 'has spaces', 'bad!char'])('username "%s" is refused', async (handle) => {
      render(<Signup />);
      await fill({ handle });
      await userEvent.click(createButton());
      expect(screen.getByText(/Choose a username of 3 to 20 characters/)).toBeInTheDocument();
      expect(signUp).not.toHaveBeenCalled();
    });

    test('the username box stops at 20 characters', () => {
      render(<Signup />);
      expect(field('Username')).toHaveAttribute('maxlength', '20');
    });

    test('a leading @ on the username is accepted for the check', async () => {
      signUp.mockResolvedValue({ user, token: 't' });
      render(<Signup />);
      await fill({ handle: '@ana_smith' });
      await userEvent.click(createButton());
      await waitFor(() => expect(signUp).toHaveBeenCalled());
    });

    test('a badly formed email is refused', async () => {
      render(<Signup />);
      await fill({ email: 'not-an-email' });
      await userEvent.click(createButton());
      expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    });
  });

  describe('creating the account', () => {
    test('sends the details, saves the session and opens setup', async () => {
      signUp.mockResolvedValue({ user, token: 'tok' });
      render(<Signup />);
      await fill({ name: '  Ana Smith ', email: ' ana@example.com ' });
      await userEvent.click(createButton());
      await waitFor(() => expect(saveSession).toHaveBeenCalledWith({ user, token: 'tok' }, true));
      expect(signUp).toHaveBeenCalledWith({
        name: 'Ana Smith',
        handle: 'ana_smith',
        email: 'ana@example.com',
        password: 'Password1!',
        remember: true,
      });
      expect(notify).toHaveBeenCalledWith('Account created! Check your email to verify your address.', 'info');
      expect(window.location.hash).toBe('#setup');
    });

    test('unticking "remember" keeps the session for this tab only', async () => {
      signUp.mockResolvedValue({ user, token: 'tok' });
      render(<Signup />);
      await userEvent.click(screen.getByLabelText('Stay signed in for 30 days'));
      await fill();
      await userEvent.click(createButton());
      await waitFor(() => expect(saveSession).toHaveBeenCalledWith(expect.anything(), false));
    });

    test('the button shows "Creating account…" while waiting', async () => {
      let finish;
      signUp.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
      render(<Signup />);
      await fill();
      await userEvent.click(createButton());
      expect(await screen.findByRole('button', { name: 'Creating account…' })).toBeDisabled();
      finish({ user, token: 't' });
      await waitFor(() => expect(saveSession).toHaveBeenCalled());
    });

    test('a server error (such as a taken email) is shown in an alert', async () => {
      signUp.mockRejectedValue(new Error('An account with that email already exists.'));
      render(<Signup />);
      await fill();
      await userEvent.click(createButton());
      expect(await screen.findByRole('alert')).toHaveTextContent('An account with that email already exists.');
      expect(saveSession).not.toHaveBeenCalled();
    });
  });

  describe('verifying the email', () => {
    test('when verification is required it shows the check-your-inbox step instead of signing in', async () => {
      signUp.mockResolvedValue({ user, verificationRequired: true });
      render(<Signup />);
      await fill();
      await userEvent.click(createButton());
      expect(await screen.findByRole('heading', { name: 'Verify your email' })).toBeInTheDocument();
      expect(screen.getByText('ana@example.com')).toBeInTheDocument();
      expect(saveSession).not.toHaveBeenCalled();
      expect(screen.getByRole('link', { name: 'Go to sign in' })).toHaveAttribute('href', '#login');
    });

    test('"Resend verification email" sends it again and confirms', async () => {
      signUp.mockResolvedValue({ user, verificationRequired: true });
      resendVerification.mockResolvedValue({});
      render(<Signup />);
      await fill();
      await userEvent.click(createButton());
      await userEvent.click(await screen.findByRole('button', { name: 'Resend verification email' }));
      expect(resendVerification).toHaveBeenCalledWith('ana@example.com');
      expect(await screen.findByText('Verification email resent. Please check your inbox.')).toBeInTheDocument();
    });

    test('a failed resend explains why', async () => {
      signUp.mockResolvedValue({ user, verificationRequired: true });
      resendVerification.mockRejectedValue(new Error('Please wait 7 seconds before requesting another verification email.'));
      render(<Signup />);
      await fill();
      await userEvent.click(createButton());
      await userEvent.click(await screen.findByRole('button', { name: 'Resend verification email' }));
      expect(await screen.findByText(/Please wait 7 seconds/)).toBeInTheDocument();
    });
  });

  test('the show/hide button reveals both password fields', async () => {
    render(<Signup />);
    await userEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(field('Password')).toHaveAttribute('type', 'text');
    expect(field('Confirm password')).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('an OAuth error in the link is shown and the link is cleaned', () => {
    window.location.hash = '#signup?oauthError=GitHub%20was%20cancelled';
    render(<Signup />);
    expect(screen.getByRole('alert')).toHaveTextContent('GitHub was cancelled');
    expect(window.location.hash).toBe('#signup');
  });

  test('the GitHub button starts OAuth for sign up', async () => {
    render(<Signup />);
    await userEvent.click(await screen.findByRole('button', { name: 'Continue with GitHub' }));
    expect(window.location.hash).toBe('#oauth-github-signup');
  });

  test('the logo goes to the sign-in page when signed out', async () => {
    window.location.hash = '#signup';
    render(<Signup />);
    await userEvent.click(screen.getByRole('link', { name: /KARDEX/ }));
    expect(window.location.hash).toBe('#login');
  });

  test('the theme button switches the theme', async () => {
    render(<Signup />);
    await userEvent.click(screen.getByRole('button', { name: 'Switch to dark theme' }));
    expect(updatePrefs).toHaveBeenCalledWith({ theme: 'dark' });
  });
});
