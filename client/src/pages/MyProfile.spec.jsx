// SPRINT 6 - Tests for profile settings and account management.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MyProfile from './MyProfile';
import { getProfile, saveProfile, changeEmail, importGithubProfile } from '../api/profile';
import { getSession, fetchMe, clearSession } from '../api/auth';
import { getSessionIdentity, saveUserProfile } from '../utils/preferences';

vi.mock('../api/profile', () => ({ getProfile: vi.fn(), saveProfile: vi.fn(), changeEmail: vi.fn(), importGithubProfile: vi.fn() }));
vi.mock('../api/auth', () => ({ getSession: vi.fn(), fetchMe: vi.fn(), clearSession: vi.fn() }));
vi.mock('../utils/preferences', () => ({ getSessionIdentity: vi.fn(), saveUserProfile: vi.fn() }));

// Isolate the page logic from the individual settings components.
vi.mock('../components/profile/PersonalInformation', () => ({ default: ({ profile, onChange }) => (
  <div>{['name', 'handle', 'bio'].map(field => <label key={field}>{field}<input id={`myprofile-${field}`} value={profile[field]} onChange={e => onChange(field, e.target.value)} /></label>)}</div>
)}));
vi.mock('../components/profile/ProfilePicture', () => ({ default: ({ picture, onChange, canImportGithub, onImportGithub, importingGithub }) => (
  <div><span>{picture || 'No picture'}</span><button type="button" onClick={() => onChange('data:image/png;base64,AAAA')}>Select picture</button><button type="button" onClick={() => onChange('')}>Remove picture</button>{canImportGithub && <button type="button" disabled={importingGithub} onClick={onImportGithub}>Import GitHub</button>}</div>
)}));
vi.mock('../components/profile/ContactInformation', () => ({ default: ({ email, newEmail, currentPassword, onEmailChange, onPasswordChange }) => (
  <div><span>{email}</span><label>New email<input id="myprofile-new-email" value={newEmail} onChange={e => onEmailChange(e.target.value)} /></label><label>Current password<input id="myprofile-email-password" type="password" value={currentPassword} onChange={e => onPasswordChange(e.target.value)} /></label></div>
)}));
vi.mock('../components/profile/AccountInformation', () => ({ default: () => <div>Account details</div> }));
vi.mock('../components/profile/PasswordSecurity', () => ({ default: ({ onPasswordChanged }) => <button type="button" onClick={onPasswordChanged}>Password changed</button> }));

const profile = { id: 'user-1', name: 'Sarah Ahmed', handle: 'sarah', bio: 'Developer', picture: '', email: 'sarah@example.com' };
const button = name => screen.getByRole('button', { name });
const edit = (field, value) => fireEvent.change(screen.getByLabelText(field), { target: { value } });
const save = () => userEvent.click(button('Save changes'));
const tab = name => userEvent.click(button(name));
async function setup() {
  render(<MyProfile />);
  await screen.findByRole('button', { name: 'Profile' });
}

beforeEach(() => {
  vi.resetAllMocks();
  getProfile.mockResolvedValue(profile);
  getSession.mockReturnValue({ user: { githubConnected: false } });
  getSessionIdentity.mockReturnValue({ id: profile.id });
  saveProfile.mockImplementation(async updates => ({ ...profile, ...updates }));
  changeEmail.mockImplementation(async ({ newEmail }) => ({ ...profile, email: newEmail }));
  fetchMe.mockResolvedValue({});
});
afterEach(() => { vi.restoreAllMocks(); window.location.hash = ''; });

describe('MyProfile', () => {
  test('shows loading while retrieving the profile', () => {
    getProfile.mockReturnValue(new Promise(() => {}));
    render(<MyProfile />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading your profile');
  });
  test('shows a profile loading error', async () => {
    getProfile.mockRejectedValue(new Error('Network unavailable'));
    render(<MyProfile />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Network unavailable');
    expect(button('Try again')).toBeInTheDocument();
  });
  test('loads saved fields and synchronises the shared profile', async () => {
    await setup();
    expect(screen.getByLabelText('name')).toHaveValue(profile.name);
    expect(screen.getByLabelText('handle')).toHaveValue(profile.handle);
    expect(screen.getByLabelText('bio')).toHaveValue(profile.bio);
    expect(saveUserProfile).toHaveBeenCalledWith({ name: profile.name, handle: profile.handle, bio: profile.bio, picture: '' });
  });
  test('does not synchronise a different account', async () => {
    getSessionIdentity.mockReturnValue({ id: 'other-user' });
    await setup();
    expect(saveUserProfile).not.toHaveBeenCalled();
  });
  test('disables save and cancel without changes', async () => {
    await setup();
    expect(button('Save changes')).toBeDisabled();
    expect(button('Cancel')).toBeDisabled();
  });
  test('switches between settings sections', async () => {
    await setup();
    expect(button('Profile')).toHaveAttribute('aria-pressed', 'true');
    await tab('Account');
    expect(button('Account')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(profile.email)).toBeVisible();
    await tab('Security');
    expect(button('Password changed')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
  });
  test('preserves drafts when switching sections', async () => {
    await setup();
    edit('name', 'Sarah Jones');
    await tab('Security');
    expect(screen.getByText(/unsaved profile or account changes/)).toBeVisible();
    await tab('Profile');
    expect(screen.getByLabelText('name')).toHaveValue('Sarah Jones');
  });
  test('cancels unsaved edits', async () => {
    await setup();
    edit('name', 'Sarah Jones');
    await userEvent.click(button('Cancel'));
    expect(screen.getByLabelText('name')).toHaveValue(profile.name);
    expect(button('Save changes')).toBeDisabled();
  });
  test('saves only changed fields and trims the name', async () => {
    await setup();
    edit('name', ' Sarah Jones ');
    await save();
    await screen.findByText('Your profile has been updated successfully.');
    expect(saveProfile).toHaveBeenCalledWith({ name: 'Sarah Jones' });
    expect(button('Save changes')).toBeDisabled();
  });
  test('removes the username prefix before saving', async () => {
    await setup();
    edit('handle', '@new.user');
    await save();
    await waitFor(() => expect(saveProfile).toHaveBeenCalledWith({ handle: 'new.user' }));
  });
  test.each([['name', 'A', /name must be between/], ['name', 'a'.repeat(61), /name must be between/], ['handle', 'ab', /Choose a username/], ['handle', 'bad handle', /Choose a username/], ['bio', 'a'.repeat(251), /biography must not exceed/]])('rejects invalid %s', async (field, value, message) => {
    await setup();
    edit(field, value);
    await save();
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(saveProfile).not.toHaveBeenCalled();
  });
  test('does not save whitespace-only changes to existing values', async () => {
    await setup();
    edit('name', ` ${profile.name} `);
    await save();
    expect(saveProfile).not.toHaveBeenCalled();
    expect(button('Save changes')).toBeDisabled();
  });
  test('keeps edits when saving fails', async () => {
    saveProfile.mockRejectedValue(new Error('Save failed'));
    await setup();
    edit('name', 'Sarah Jones');
    await save();
    expect(await screen.findByRole('alert')).toHaveTextContent('Save failed');
    expect(screen.getByLabelText('name')).toHaveValue('Sarah Jones');
    expect(button('Save changes')).toBeEnabled();
  });
  test('saves a selected picture', async () => {
    await setup();
    await userEvent.click(button('Select picture'));
    await save();
    await waitFor(() => expect(saveProfile).toHaveBeenCalledWith({ picture: 'data:image/png;base64,AAAA' }));
  });
  test('removes a saved picture', async () => {
    getProfile.mockResolvedValue({ ...profile, picture: 'old-picture' });
    await setup();
    await userEvent.click(button('Remove picture'));
    await save();
    await waitFor(() => expect(saveProfile).toHaveBeenCalledWith({ picture: '' }));
  });
  test.each([['invalid', '', /valid new email/], [profile.email, 'password', /already your email/], ['new@example.com', '', /Enter your current password/]])('rejects invalid email changes', async (email, password, message) => {
    await setup();
    await tab('Account');
    edit('New email', email);
    edit('Current password', password);
    await save();
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(changeEmail).not.toHaveBeenCalled();
  });
  test('normalises the email and refreshes the session after saving', async () => {
    await setup();
    await tab('Account');
    edit('New email', ' NEW@example.com ');
    edit('Current password', 'password');
    await save();
    await screen.findByText(/Your email address has been updated/);
    expect(changeEmail).toHaveBeenCalledWith({ newEmail: 'new@example.com', currentPassword: 'password' });
    expect(fetchMe).toHaveBeenCalledWith({});
    expect(screen.getByLabelText('Current password')).toHaveValue('');
  });
  test('shows email update errors', async () => {
    changeEmail.mockRejectedValue(new Error('Incorrect password'));
    await setup();
    await tab('Account');
    edit('New email', 'new@example.com');
    edit('Current password', 'wrong');
    await save();
    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect password');
  });
  test('hides GitHub import for disconnected accounts', async () => {
    await setup();
    expect(screen.queryByRole('button', { name: 'Import GitHub' })).not.toBeInTheDocument();
  });
  test('imports GitHub profile details', async () => {
    getSession.mockReturnValue({ user: { githubConnected: true } });
    importGithubProfile.mockResolvedValue({ ...profile, handle: 'github-user' });
    await setup();
    await userEvent.click(button('Import GitHub'));
    await screen.findByText('Imported your GitHub username and profile picture.');
    expect(screen.getByLabelText('handle')).toHaveValue('github-user');
    expect(fetchMe).toHaveBeenCalled();
  });
  test('shows GitHub import errors', async () => {
    getSession.mockReturnValue({ user: { githubConnected: true } });
    importGithubProfile.mockRejectedValue(new Error('Import failed'));
    await setup();
    await userEvent.click(button('Import GitHub'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Import failed');
  });
  test('clears the session and redirects after a password change', async () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    await setup();
    await tab('Security');
    await userEvent.click(button('Password changed'));
    expect(alert).toHaveBeenCalled();
    expect(clearSession).toHaveBeenCalled();
    expect(window.location.hash).toBe('#login');
  });
});
