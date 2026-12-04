// Tests for the Invitations page: the Received / Sent / History tabs, accept and decline,
// pasting a private link, cancelling a sent invite, search and sort, and the history filters.
// fetch is replaced by a small fake server keyed by URL, so no backend is needed.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Invitations from './Invitations';
import { cancelSentInvitation } from '../api/dashboard';

vi.mock('../api/auth', () => ({ authHeaders: (extra = {}) => extra }));
vi.mock('../api/dashboard', () => ({ cancelSentInvitation: vi.fn() }));

const PROJECT_ID = 'a'.repeat(24);
const TOKEN = 'b'.repeat(64);
const LINK = `http://localhost/#projects?inviteProject=${PROJECT_ID}&inviteToken=${TOKEN}`;

const received = (over) => ({
  id: 'r1', projectId: 'p1', projectName: 'Kardex', role: 'developer', inviterName: 'Ana Smith',
  status: 'pending', invitedAt: '2026-11-01T00:00:00Z', expiresAt: '2026-11-08T00:00:00Z', ...over,
});
const sent = (over) => ({
  id: 's1', projectId: 'p1', projectName: 'Kardex', email: 'ben@example.com', role: 'observer',
  status: 'pending', invitedAt: '2026-11-01T00:00:00Z', expiresAt: '2026-11-08T00:00:00Z', ...over,
});
const historyEntry = (over) => ({
  id: 'h1', projectName: 'Old Project', direction: 'received', status: 'accepted', role: 'developer',
  invitedAt: '2026-10-01T00:00:00Z', resolvedAt: '2026-10-02T00:00:00Z', ...over,
});

// Fake API. `routes` maps a URL fragment to either data or { error } / a function.
let routes;
let calls;
function installFetch() {
  calls = [];
  globalThis.fetch = vi.fn((url, options = {}) => {
    const path = String(url).replace('http://localhost:5001', '');
    calls.push({ path, options });
    const key = Object.keys(routes).find((fragment) => path.includes(fragment));
    const result = typeof routes[key] === 'function' ? routes[key](path, options) : routes[key];
    if (result?.error) {
      return Promise.resolve({ ok: false, json: () => Promise.resolve({ ok: false, error: result.error }) });
    }
    return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, data: result ?? [] }) });
  });
}
const tab = (name) => screen.getByRole('tab', { name: new RegExp(name) });

describe('Invitations page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.location.hash = '#invitations';
    routes = {
      '/api/invitations/received': [received()],
      '/api/invitations/sent': [sent()],
      '/api/invitations/history': [historyEntry()],
    };
    installFetch();
  });

  test('has one h1 and a breadcrumb back to Home', async () => {
    render(<Invitations />);
    expect(screen.getByRole('heading', { level: 1, name: 'Invitations' })).toBeInTheDocument();
    const trail = screen.getByRole('navigation', { name: 'Invitations breadcrumb' });
    expect(within(trail).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '#home');
    await screen.findByText('Kardex');
  });

  test('shows a loading message, then the received invitations', async () => {
    render(<Invitations />);
    expect(screen.getByText('Loading invitations...')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Kardex' })).toBeInTheDocument();
    expect(screen.getByText('Invited by Ana Smith')).toBeInTheDocument();
    expect(screen.getByText('Developer')).toBeInTheDocument();
  });

  test('tab labels show the counts', async () => {
    render(<Invitations />);
    await screen.findByRole('heading', { name: 'Kardex' });
    expect(tab('Received')).toHaveTextContent('Received (1)');
    await waitFor(() => expect(tab('Sent')).toHaveTextContent('Sent (1)'));
    await waitFor(() => expect(tab('History')).toHaveTextContent('History (1)'));
  });

  test('shows an empty state when there are no received invitations', async () => {
    routes['/api/invitations/received'] = [];
    render(<Invitations />);
    expect(await screen.findByText('No received invitations')).toBeInTheDocument();
  });

  test('shows the server error for a failed load', async () => {
    routes['/api/invitations/received'] = { error: 'Not signed in' };
    render(<Invitations />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Not signed in');
  });

  describe('accept and decline', () => {
    test('accepting from the inbox posts the request and shows a success message', async () => {
      routes['/accept-invitation'] = { projectId: 'p1', projectName: 'Kardex', role: 'developer' };
      render(<Invitations />);
      await userEvent.click(await screen.findByRole('button', { name: 'Accept invitation' }));
      expect(await screen.findByText('You successfully joined Kardex as Developer.')).toBeInTheDocument();
      const post = calls.find((c) => c.path.includes('/accept-invitation'));
      expect(post.options.method).toBe('POST');
      expect(JSON.parse(post.options.body)).toEqual({ source: 'inbox' });
      expect(screen.queryByRole('heading', { name: 'Kardex', level: 3 })).not.toBeInTheDocument();
      expect(localStorage.getItem('activeProjectId')).toBe('p1');
    });

    test('accepting tells the rest of the app that projects changed', async () => {
      routes['/accept-invitation'] = { projectId: 'p1', projectName: 'Kardex', role: 'developer' };
      const listener = vi.fn();
      window.addEventListener('projectschange', listener);
      render(<Invitations />);
      await userEvent.click(await screen.findByRole('button', { name: 'Accept invitation' }));
      await screen.findByText(/You successfully joined/);
      window.removeEventListener('projectschange', listener);
      expect(listener).toHaveBeenCalledTimes(1);
    });

    test('after accepting, "View project members" goes to #members', async () => {
      routes['/accept-invitation'] = { projectId: 'p1', projectName: 'Kardex', role: 'developer' };
      render(<Invitations />);
      await userEvent.click(await screen.findByRole('button', { name: 'Accept invitation' }));
      await userEvent.click(await screen.findByRole('button', { name: 'View project members' }));
      expect(window.location.hash).toBe('#members');
    });

    test('a failed accept shows the error and keeps the invitation', async () => {
      routes['/accept-invitation'] = { error: 'Invitation expired' };
      render(<Invitations />);
      await userEvent.click(await screen.findByRole('button', { name: 'Accept invitation' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Invitation expired');
      expect(screen.getByRole('heading', { name: 'Kardex' })).toBeInTheDocument();
    });

    test('declining removes the invitation and says so', async () => {
      routes['/decline'] = {};
      render(<Invitations />);
      await userEvent.click(await screen.findByRole('button', { name: 'Decline' }));
      expect(await screen.findByText('You declined the invitation to Kardex.')).toBeInTheDocument();
      expect(await screen.findByText('No received invitations')).toBeInTheDocument();
    });
  });

  describe('pasting a private link', () => {
    test('rejects text that is not a valid invitation link', async () => {
      render(<Invitations />);
      await screen.findByRole('heading', { name: 'Kardex' });
      await userEvent.type(screen.getByLabelText('Invitation link'), 'not a link');
      await userEvent.click(screen.getByRole('button', { name: 'Load invitation' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Please enter a valid private invitation link.');
    });

    test('the Load button is disabled until something is typed', async () => {
      render(<Invitations />);
      await screen.findByRole('heading', { name: 'Kardex' });
      expect(screen.getByRole('button', { name: 'Load invitation' })).toBeDisabled();
    });

    test('a valid link loads a preview, and accepting uses the private token', async () => {
      routes['/preview'] = received({ id: 'r9', projectId: PROJECT_ID, projectName: 'Private Project' });
      routes['/accept-invitation'] = { projectId: PROJECT_ID, projectName: 'Private Project', role: 'developer' };
      render(<Invitations />);
      await screen.findByRole('heading', { name: 'Kardex' });
      await userEvent.click(screen.getByLabelText('Invitation link'));
      await userEvent.paste(LINK);
      await userEvent.click(screen.getByRole('button', { name: 'Load invitation' }));

      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByRole('heading', { name: 'Private Project' })).toBeInTheDocument();
      const preview = calls.find((c) => c.path.includes('/preview'));
      expect(JSON.parse(preview.options.body)).toEqual({ token: TOKEN });

      await userEvent.click(within(dialog).getByRole('button', { name: 'Accept invitation' }));
      await screen.findByText(/You successfully joined Private Project/);
      const accept = calls.find((c) => c.path.includes('/accept-invitation'));
      expect(JSON.parse(accept.options.body)).toEqual({ token: TOKEN });
    });

    test('the preview can be closed without answering', async () => {
      routes['/preview'] = received({ projectId: PROJECT_ID });
      render(<Invitations />);
      await screen.findByRole('heading', { name: 'Kardex' });
      await userEvent.click(screen.getByLabelText('Invitation link'));
      await userEvent.paste(LINK);
      await userEvent.click(screen.getByRole('button', { name: 'Load invitation' }));
      await userEvent.click(await screen.findByRole('button', { name: 'Close project preview' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  describe('search and sort', () => {
    beforeEach(() => {
      routes['/api/invitations/received'] = [
        received({ id: '1', projectName: 'Alpha', invitedAt: '2026-01-01T00:00:00Z' }),
        received({ id: '2', projectName: 'Bravo', invitedAt: '2026-03-01T00:00:00Z' }),
      ];
    });

    test('search narrows the list', async () => {
      render(<Invitations />);
      await screen.findByRole('heading', { name: 'Alpha' });
      await userEvent.type(screen.getByLabelText('Search invitations'), 'brav');
      expect(screen.queryByRole('heading', { name: 'Alpha' })).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Bravo' })).toBeInTheDocument();
    });

    test('a search with no match says so', async () => {
      render(<Invitations />);
      await screen.findByRole('heading', { name: 'Alpha' });
      await userEvent.type(screen.getByLabelText('Search invitations'), 'zzz');
      expect(screen.getByText('No matching invitations')).toBeInTheDocument();
    });

    test('newest first by default, oldest first when chosen', async () => {
      render(<Invitations />);
      await screen.findByRole('heading', { name: 'Alpha' });
      const order = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
      expect(order()).toEqual(['Bravo', 'Alpha']);
      await userEvent.selectOptions(screen.getByLabelText('Sort invitations'), 'oldest');
      expect(order()).toEqual(['Alpha', 'Bravo']);
    });
  });

  describe('tabs', () => {
    test('switching to Sent shows invites I sent', async () => {
      render(<Invitations />);
      await screen.findByRole('heading', { name: 'Kardex' });
      await userEvent.click(tab('Sent'));
      expect(await screen.findByText('ben@example.com')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Cancel invite' })).toBeInTheDocument();
    });

    test('arrow, Home and End keys move between tabs', async () => {
      render(<Invitations />);
      await screen.findByRole('heading', { name: 'Kardex' });
      tab('Received').focus();
      await userEvent.keyboard('{ArrowRight}');
      expect(tab('Sent')).toHaveAttribute('aria-selected', 'true');
      await userEvent.keyboard('{End}');
      expect(tab('History')).toHaveAttribute('aria-selected', 'true');
      await userEvent.keyboard('{ArrowRight}');
      expect(tab('Received')).toHaveAttribute('aria-selected', 'true');
      await userEvent.keyboard('{ArrowLeft}');
      expect(tab('History')).toHaveAttribute('aria-selected', 'true');
      await userEvent.keyboard('{Home}');
      expect(tab('Received')).toHaveAttribute('aria-selected', 'true');
    });

    test('the panel is labelled by the active tab', async () => {
      render(<Invitations />);
      await screen.findByRole('heading', { name: 'Kardex' });
      await userEvent.click(tab('Sent'));
      expect(screen.getByRole('tabpanel')).toHaveAccessibleName(/Sent/);
    });
  });

  describe('Sent tab', () => {
    test('cancelling an invite calls the API and removes the row', async () => {
      cancelSentInvitation.mockResolvedValue({});
      render(<Invitations />);
      await screen.findByRole('heading', { name: 'Kardex' });
      await userEvent.click(tab('Sent'));
      await userEvent.click(await screen.findByRole('button', { name: 'Cancel invite' }));
      expect(cancelSentInvitation).toHaveBeenCalledWith('p1', 'ben@example.com');
      expect(await screen.findByText('Cancelled the invitation to ben@example.com.')).toBeInTheDocument();
      expect(await screen.findByText('No sent invitations')).toBeInTheDocument();
    });

    test('a failed cancel shows the error and keeps the row', async () => {
      cancelSentInvitation.mockRejectedValue(new Error('Only the owner can cancel'));
      render(<Invitations />);
      await screen.findByRole('heading', { name: 'Kardex' });
      await userEvent.click(tab('Sent'));
      await userEvent.click(await screen.findByRole('button', { name: 'Cancel invite' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Only the owner can cancel');
      expect(screen.getByText('ben@example.com')).toBeInTheDocument();
    });
  });

  describe('History tab', () => {
    test('lists resolved invitations with a status label', async () => {
      routes['/api/invitations/history'] = [
        historyEntry({ id: 'a', projectName: 'Accepted One', status: 'accepted' }),
        historyEntry({ id: 'b', projectName: 'Declined One', status: 'declined' }),
      ];
      render(<Invitations />);
      await userEvent.click(tab('History'));
      expect(await screen.findByText('Accepted One')).toBeInTheDocument();
      expect(screen.getByText('Accepted')).toBeInTheDocument();
      expect(screen.getByText('Declined')).toBeInTheDocument();
      expect(screen.getAllByText('You joined as Developer')).toHaveLength(2);
    });

    test('shows an empty state', async () => {
      routes['/api/invitations/history'] = [];
      render(<Invitations />);
      await userEvent.click(tab('History'));
      expect(await screen.findByText('No invitation history yet')).toBeInTheDocument();
    });

    test('the direction filter is sent to the server', async () => {
      render(<Invitations />);
      await userEvent.click(tab('History'));
      await userEvent.selectOptions(await screen.findByLabelText('Filter by direction'), 'sent');
      await waitFor(() => expect(calls.at(-1).path).toContain('/api/invitations/history?direction=sent'));
    });

    test('a quick range fills the date fields and is highlighted', async () => {
      render(<Invitations />);
      await userEvent.click(tab('History'));
      await userEvent.click(await screen.findByRole('button', { name: 'Last 7 days' }));
      expect(screen.getByLabelText('Invited after')).not.toHaveValue('');
      expect(screen.getByLabelText('Invited before')).not.toHaveValue('');
      await waitFor(() => expect(calls.at(-1).path).toMatch(/from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}/));
    });

    test('"All time" clears the date range', async () => {
      render(<Invitations />);
      await userEvent.click(tab('History'));
      await userEvent.click(await screen.findByRole('button', { name: 'Last 30 days' }));
      await userEvent.click(screen.getByRole('button', { name: 'All time' }));
      expect(screen.getByLabelText('Invited after')).toHaveValue('');
      expect(screen.getByLabelText('Invited before')).toHaveValue('');
    });

    test('opening a row shows its details, and it can be closed', async () => {
      render(<Invitations />);
      await userEvent.click(tab('History'));
      await userEvent.click(await screen.findByRole('button', { name: /Old Project/ }));
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText('Role')).toBeInTheDocument();
      await userEvent.click(within(dialog).getByRole('button', { name: 'Close invitation history detail' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});
