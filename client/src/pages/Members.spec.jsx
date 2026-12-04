// SPRINT 6 - Test membership page logic with mocked API responses.
import { render, screen, within, fireEvent, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Members from './Members';
import { api } from '../api/projects';
import { loadMembers, inviteMember, changeMemberRole, removeMember, loadMemberTasks } from '../api/membersApi';

vi.mock('../api/projects', () => ({ api: vi.fn() }));
vi.mock('../api/membersApi', () => ({ loadMembers: vi.fn(), inviteMember: vi.fn(), changeMemberRole: vi.fn(), removeMember: vi.fn(), loadMemberTasks: vi.fn() }));
vi.mock('../components/members/MembersTable', () => ({ default: ({ members, canChangeRole, canRemoveMember, onViewProfile, onChangeRole, onRemoveMember }) => <div>{members.map(m => <div key={m.id} data-testid={`member-${m.id}`}><button onClick={() => onViewProfile(m)}>{m.name}</button><span>{m.role}</span>{canChangeRole(m) && <button onClick={() => onChangeRole(m)}>Change role</button>}{canRemoveMember(m) && <button onClick={() => onRemoveMember(m)}>Remove member</button>}</div>)}</div> }));
vi.mock('../components/members/PendingInvitations', () => ({ default: ({ invitations, isActiveInvitation }) => <section aria-label="Pending invitations">{invitations.map(i => <p key={i.email}>{i.email}: {isActiveInvitation(i) ? 'Active' : 'Expired'}</p>)}</section> }));
vi.mock('../components/members/InviteMemberModal', () => ({ default: ({ onInvite, allowedRoles, error, saving, onClose }) => <div role="dialog" aria-label="Invite"><form onSubmit={e => { e.preventDefault(); onInvite({ email: e.currentTarget.elements.email.value, role: e.currentTarget.elements.role.value }); }}><input name="email" aria-label="Invitation email"/><select name="role" aria-label="Invitation role">{allowedRoles.map(r => <option key={r}>{r}</option>)}</select><button disabled={saving}>Send invitation</button><button type="button" onClick={onClose}>Close invitation</button></form>{error && <p role="alert">{error}</p>}</div> }));
vi.mock('../components/invitations/InvitationCreatedModal', () => ({ default: ({ generatedInvitation }) => <div role="dialog" aria-label="Invitation created"><input aria-label="Invitation link" readOnly value={generatedInvitation.link}/></div> }));
vi.mock('../components/invitations/AcceptInvitationModal', () => ({ default: ({ handleAcceptInvitation, acceptLink, setAcceptLink, acceptError }) => <form onSubmit={handleAcceptInvitation}><input aria-label="Accept link" value={acceptLink} onChange={e => setAcceptLink(e.target.value)}/><button>Accept invitation</button>{acceptError && <p role="alert">{acceptError}</p>}</form> }));
vi.mock('../components/members/ChangeRoleModal', () => ({ default: ({ newRole, setNewRole, assignableRoles, saveRoleChange, error, saving }) => <div role="dialog" aria-label="Change role"><select aria-label="New role" value={newRole} onChange={e => setNewRole(e.target.value)}>{assignableRoles.map(r => <option key={r}>{r}</option>)}</select><button disabled={saving} onClick={saveRoleChange}>Save role</button>{error && <p role="alert">{error}</p>}</div> }));
vi.mock('../components/members/RemoveMemberModal', () => ({ default: ({ confirmRemoveMember, saving }) => <div role="dialog" aria-label="Remove member"><button disabled={saving} onClick={confirmRemoveMember}>Confirm removal</button></div> }));
vi.mock('./MemberProfile', () => ({ default: ({ member, tasks, tasksWarning, tasksLoading, onBack, onOpenTask }) => <div><h1>{member.name}</h1><button onClick={onBack}>Back to members</button>{tasksLoading && <p>Loading tasks</p>}{tasksWarning && <p>{tasksWarning}</p>}{tasks.map(t => <button key={t.id} disabled={!onOpenTask} onClick={() => onOpenTask(t.id)}>{t.title}</button>)}</div> }));

const projectId = 'a'.repeat(24);
const token = 'b'.repeat(64);
const owner = { id: 'owner', userId: 'u1', name: 'Alex Owner', email: 'alex@example.com', role: 'owner' };
const member = { id: 'member', name: 'Sarah Ahmed', username: 'sarahdev', email: 'sarah@example.com', role: 'junior developer' };
const manager = { id: 'manager', name: 'Sam Manager', email: 'sam@example.com', role: 'project manager' };
const permissions = ['view_members', 'view_tasks', 'invite_members', 'change_roles', 'remove_members'];
const project = { id: projectId, name: 'Demo project' };
const response = (actor = owner, perms = permissions) => ({ data: [owner, member, manager], meta: { currentMember: actor, permissions: perms } });
const row = id => within(screen.getByTestId(`member-${id}`));
const button = name => screen.getByRole('button', { name });
async function ready() { render(<Members/>); await screen.findByTestId('member-member'); }
async function invite(email) { await userEvent.click(button('Invite member')); await userEvent.type(screen.getByLabelText('Invitation email'), email); await userEvent.selectOptions(screen.getByLabelText('Invitation role'), 'Junior Developer'); await userEvent.click(button('Send invitation')); }
async function editRole() { await userEvent.click(row('member').getByRole('button', { name: 'Change role' })); await userEvent.selectOptions(screen.getByLabelText('New role'), 'Senior Developer'); await userEvent.click(button('Save role')); }
async function remove() { await userEvent.click(row('member').getByRole('button', { name: 'Remove member' })); await userEvent.click(button('Confirm removal')); }

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear(); sessionStorage.clear();
  window.history.replaceState(null, '', '/#members');
  api.mockResolvedValue([project]);
  loadMembers.mockResolvedValue(response());
  loadMemberTasks.mockResolvedValue({ data: [{ id: 'task1', title: 'Build login' }] });
});

describe('Members', () => {
  test('loads members and stores the selected project', async () => { await ready(); expect(screen.getByText('3 members')).toBeInTheDocument(); expect(localStorage.getItem('activeProjectId')).toBe(projectId); expect(loadMembers).toHaveBeenCalledWith(projectId, expect.any(AbortSignal)); });
  test('shows loading while projects are retrieved', async () => {
    api.mockReturnValue(new Promise(() => {}));
    await act(async () => {
      render(<Members />);
    });
    expect(screen.getByText('Loading members...')).toBeInTheDocument();
  });
  test('handles no accessible projects', async () => { api.mockResolvedValue([]); render(<Members/>); expect(await screen.findByText(/Create a project from the Projects page/)).toBeInTheDocument(); expect(loadMembers).not.toHaveBeenCalled(); });
  test('shows a member loading error', async () => { loadMembers.mockRejectedValue(new Error('Access denied')); render(<Members/>); expect(await screen.findByRole('alert')).toHaveTextContent('Access denied'); expect(screen.queryByTestId('member-member')).not.toBeInTheDocument(); });
  test.each([' SARAH ', 'sarahdev', 'sarah@example.com'])('searches by %s', async query => { await ready(); fireEvent.change(screen.getByRole('searchbox'), { target: { value: query } }); expect(screen.getByTestId('member-member')).toBeInTheDocument(); expect(screen.queryByTestId('member-owner')).not.toBeInTheDocument(); });
  test('hides members without view permission', async () => { loadMembers.mockResolvedValue(response(owner, [])); render(<Members/>); await waitFor(() => expect(screen.queryByText('Loading members...')).not.toBeInTheDocument()); expect(screen.queryByTestId('member-member')).not.toBeInTheDocument(); });
  test('protects the owner from role changes and removal', async () => { await ready(); expect(row('owner').queryByRole('button', { name: 'Change role' })).toBeNull(); expect(row('owner').queryByRole('button', { name: 'Remove member' })).toBeNull(); });
  test('hides management actions for a read-only member', async () => { loadMembers.mockResolvedValue(response(member, ['view_members'])); await ready(); expect(screen.queryByRole('button', { name: 'Invite member' })).toBeNull(); expect(screen.queryByRole('button', { name: 'Change role' })).toBeNull(); expect(screen.queryByRole('button', { name: 'Remove member' })).toBeNull(); });
  test('prevents a manager from removing themselves', async () => { loadMembers.mockResolvedValue(response(manager, permissions)); await ready(); expect(row('manager').queryByRole('button', { name: 'Remove member' })).toBeNull(); expect(row('member').getByRole('button', { name: 'Remove member' })).toBeInTheDocument(); });
  test('rejects invitations to existing members', async () => { await ready(); await invite('SARAH@example.com'); expect(screen.getByRole('alert')).toHaveTextContent('already a project member'); expect(inviteMember).not.toHaveBeenCalled(); });
  test('rejects duplicate active invitations', async () => { api.mockResolvedValue([{ ...project, inviteDetails: [{ email: 'new@example.com', expiresAt: '2099-01-01', status: 'pending' }] }]); await ready(); await invite('new@example.com'); expect(screen.getByRole('alert')).toHaveTextContent('already has an active invitation'); expect(inviteMember).not.toHaveBeenCalled(); });
  test('displays legacy invitations as expired', async () => { api.mockResolvedValue([{ ...project, invites: ['old@example.com'] }]); await ready(); expect(screen.getByText('old@example.com: Expired')).toBeInTheDocument(); });
  test('creates a private invitation link', async () => { inviteMember.mockResolvedValue({ data: { projectId, token, email: 'new@example.com', role: 'junior developer', expiresAt: '2099-01-01' } }); await ready(); await invite('NEW@example.com'); expect(inviteMember).toHaveBeenCalledWith(projectId, { email: 'new@example.com', role: 'junior developer' }); const link = new URL((await screen.findByLabelText('Invitation link')).value); expect(link.searchParams.get('inviteToken')).toBe(token); expect(link.searchParams.get('inviteProject')).toBe(projectId); });
  test('handles a missing invitation token', async () => { inviteMember.mockResolvedValue({ data: {} }); await ready(); await invite('new@example.com'); expect(await screen.findByRole('alert')).toHaveTextContent('secure invitation token'); });
  test('shows invitation API errors', async () => { inviteMember.mockRejectedValue(new Error('Invitation failed')); await ready(); await invite('new@example.com'); expect(await screen.findByRole('alert')).toHaveTextContent('Invitation failed'); });
  test('updates a member role after saving', async () => { changeMemberRole.mockResolvedValue({ data: { ...member, role: 'senior developer' } }); await ready(); await editRole(); expect(changeMemberRole).toHaveBeenCalledWith(projectId, member.id, 'senior developer'); expect(await screen.findByText("Sarah Ahmed's role was changed to Senior Developer.")).toBeInTheDocument(); expect(row('member').getByText('Senior Developer')).toBeInTheDocument(); });
  test('shows role update errors', async () => { changeMemberRole.mockRejectedValue(new Error('Role denied')); await ready(); await editRole(); expect(await screen.findByRole('alert')).toHaveTextContent('Role denied'); });
  test('removes a member after confirmation', async () => { removeMember.mockResolvedValue({}); await ready(); await remove(); expect(removeMember).toHaveBeenCalledWith(projectId, member.id); expect(await screen.findByText('Sarah Ahmed was removed from the project.')).toBeInTheDocument(); expect(screen.queryByTestId('member-member')).toBeNull(); });
  test('keeps the member when removal fails', async () => { removeMember.mockRejectedValue(new Error('Member has assigned tasks')); await ready(); await remove(); expect(await screen.findByRole('alert')).toHaveTextContent('Member has assigned tasks'); expect(screen.getByTestId('member-member')).toBeInTheDocument(); });
  test('loads assigned tasks and opens the correct Kanban task', async () => { await ready(); await userEvent.click(button('Sarah Ahmed')); expect(loadMemberTasks).toHaveBeenCalledWith(projectId, member.id, expect.any(AbortSignal)); await userEvent.click(await screen.findByRole('button', { name: 'Build login' })); expect(sessionStorage.getItem('kanban_pending_open_task')).toBe('task1'); expect(window.location.hash).toBe('#kanban?view=board'); });
  test('does not request tasks without permission', async () => { loadMembers.mockResolvedValue(response(owner, ['view_members'])); await ready(); await userEvent.click(button('Sarah Ahmed')); expect(screen.getByText('You do not have permission to view project tasks.')).toBeInTheDocument(); expect(loadMemberTasks).not.toHaveBeenCalled(); });
  test('shows assigned task request errors', async () => { loadMemberTasks.mockRejectedValue(new Error('Tasks unavailable')); await ready(); await userEvent.click(button('Sarah Ahmed')); expect(await screen.findByText('Tasks unavailable')).toBeInTheDocument(); });
  test('aborts pending tasks when returning to members', async () => { loadMemberTasks.mockReturnValue(new Promise(() => {})); await ready(); await userEvent.click(button('Sarah Ahmed')); const signal = loadMemberTasks.mock.calls[0][2]; await userEvent.click(button('Back to members')); expect(signal.aborted).toBe(true); expect(screen.getByTestId('member-member')).toBeInTheDocument(); });
  test('reloads membership on project changes', async () => { await ready(); loadMembers.mockResolvedValue({ data: [owner], meta: { currentMember: owner, permissions } }); await act(async () => { window.dispatchEvent(new Event('projectschange')); }); await waitFor(() => expect(screen.getByText('1 member')).toBeInTheDocument()); expect(screen.queryByTestId('member-member')).toBeNull(); });
  test('removes invitation credentials from the URL and accepts the link', async () => { window.history.replaceState(null, '', `/?inviteProject=${projectId}&inviteToken=${token}#members`); api.mockImplementation(async path => path === '' ? [project] : { projectId, projectName: project.name, role: 'junior developer' }); await ready(); expect(window.location.search).toBe(''); await userEvent.click(button('Accept invitation')); expect(await screen.findByText(/You have successfully joined Demo project/)).toBeInTheDocument(); expect(api).toHaveBeenCalledWith(`/${projectId}/accept-invitation`, { method: 'POST', body: JSON.stringify({ token }) }); });
});
