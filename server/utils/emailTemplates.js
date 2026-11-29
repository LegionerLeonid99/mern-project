/**
 * server/utils/emailTemplates.js
 * Pure HTML + plain-text email template builders styled with KARDEX's
 * MongoDB LeafyGreen palette (#00684a accent, #001e2b headings, #f9fbfa canvas).
 */

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderLayout({ title, preheader, bodyHtml, ctaLabel, ctaUrl, footerNote, preferencesUrl }) {
  const safeTitle = escapeHtml(title);
  const safePreheader = escapeHtml(preheader || title);
  const ctaBlock =
    ctaLabel && ctaUrl
      ? `<p style="margin:24px 0 8px;">
          <a href="${escapeHtml(ctaUrl)}" style="display:inline-block;background-color:#00684a;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 20px;border-radius:6px;">
            ${escapeHtml(ctaLabel)}
          </a>
        </p>
        <p style="margin:10px 0 0;font-size:12px;color:#5c6c75;word-break:break-all;">
          If the button does not work, copy and paste this link:<br />
          <a href="${escapeHtml(ctaUrl)}" style="color:#00684a;">${escapeHtml(ctaUrl)}</a>
        </p>`
      : '';

  const prefLinkHtml = preferencesUrl
    ? ` &middot; <a href="${escapeHtml(preferencesUrl)}" style="color:#00684a;text-decoration:underline;">Manage email preferences</a>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${safeTitle}</title>
</head>
<body style="margin:0;padding:0;background-color:#f9fbfa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#3d4f58;">
  <span style="display:none;max-height:0;overflow:hidden;opacity:0;">${safePreheader}</span>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f9fbfa;padding:28px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#ffffff;border:1px solid #e8edeb;border-radius:10px;overflow:hidden;">
          <tr>
            <td style="background-color:#00684a;height:5px;line-height:5px;font-size:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:24px 28px 14px;border-bottom:1px solid #e8edeb;">
              <p style="margin:0;font-size:13px;font-weight:700;letter-spacing:0.08em;color:#00684a;text-transform:uppercase;">KARDEX</p>
              <h1 style="margin:8px 0 0;font-size:20px;line-height:1.3;color:#001e2b;font-weight:700;">${safeTitle}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 28px;font-size:14px;line-height:1.6;color:#3d4f58;">
              ${bodyHtml}
              ${ctaBlock}
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px;background-color:#f9fbfa;border-top:1px solid #e8edeb;font-size:12px;line-height:1.5;color:#5c6c75;">
              ${escapeHtml(footerNote || 'You received this email from your KARDEX workspace.')}${prefLinkHtml}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function verifyEmailTemplate({ name, verifyUrl, expiresHours = 24 }) {
  const safeName = escapeHtml(name || 'there');
  const subject = 'Verify your KARDEX email address';
  const html = renderLayout({
    title: 'Verify your email address',
    preheader: 'Confirm your email address to complete your KARDEX account setup.',
    bodyHtml: `<p style="margin:0 0 12px;">Hi ${safeName},</p>
      <p style="margin:0 0 12px;">Thanks for signing up for KARDEX. Please confirm your email address using the button below.</p>
      <p style="margin:0;color:#5c6c75;font-size:13px;">This verification link expires in ${escapeHtml(expiresHours)} hours.</p>`,
    ctaLabel: 'Verify email address',
    ctaUrl: verifyUrl,
    footerNote: 'If you did not create a KARDEX account, you can safely ignore this email.',
  });
  const text = [
    `Hi ${name || 'there'},`,
    '',
    'Thanks for signing up for KARDEX. Verify your email address by opening this link:',
    verifyUrl,
    '',
    `This verification link expires in ${expiresHours} hours.`,
    'If you did not create a KARDEX account, you can safely ignore this email.',
  ].join('\n');
  return { subject, html, text };
}

function resetPasswordTemplate({ name, resetUrl, expiresMinutes = 60 }) {
  const safeName = escapeHtml(name || 'there');
  const subject = 'Reset your KARDEX password';
  const html = renderLayout({
    title: 'Reset your password',
    preheader: 'Use this single-use link to reset your KARDEX password.',
    bodyHtml: `<p style="margin:0 0 12px;">Hi ${safeName},</p>
      <p style="margin:0 0 12px;">We received a request to reset the password for your KARDEX account. Use the button below to choose a new password.</p>
      <p style="margin:0;color:#5c6c75;font-size:13px;">This single-use link expires in ${escapeHtml(expiresMinutes)} minutes.</p>`,
    ctaLabel: 'Reset password',
    ctaUrl: resetUrl,
    footerNote: 'If you did not request a password reset, you can safely ignore this email.',
  });
  const text = [
    `Hi ${name || 'there'},`,
    '',
    'We received a request to reset the password for your KARDEX account.',
    `Open this single-use link within ${expiresMinutes} minutes to set a new password:`,
    resetUrl,
    '',
    'If you did not request a password reset, you can safely ignore this email.',
  ].join('\n');
  return { subject, html, text };
}

function securityAlertTemplate({ name, eventTitle, detail, timestamp, preferencesUrl }) {
  const safeName = escapeHtml(name || 'there');
  const safeEvent = escapeHtml(eventTitle || 'Security update');
  const safeDetail = escapeHtml(detail || '');
  const when = timestamp ? new Date(timestamp).toUTCString() : new Date().toUTCString();
  const subject = `KARDEX security notice: ${eventTitle || 'Account updated'}`;
  const html = renderLayout({
    title: eventTitle || 'Security notice',
    preheader: detail || eventTitle,
    bodyHtml: `<p style="margin:0 0 12px;">Hi ${safeName},</p>
      <p style="margin:0 0 12px;"><strong>${safeEvent}</strong></p>
      <p style="margin:0 0 12px;">${safeDetail}</p>
      <p style="margin:0;font-size:12px;color:#5c6c75;">Recorded at: ${escapeHtml(when)}</p>`,
    footerNote: 'Security notifications are always sent for account protection.',
    preferencesUrl,
  });
  const text = [
    `Hi ${name || 'there'},`,
    '',
    eventTitle || 'Security notice',
    detail || '',
    `Recorded at: ${when}`,
    preferencesUrl ? `Manage preferences: ${preferencesUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  return { subject, html, text };
}

function projectInviteTemplate({ inviterName, projectName, role, inviteUrl, expiresAt }) {
  const safeInviter = escapeHtml(inviterName || 'A teammate');
  const safeProject = escapeHtml(projectName || 'a KARDEX project');
  const safeRole = escapeHtml(role || 'member');
  const expiryText = expiresAt ? new Date(expiresAt).toDateString() : '7 days';
  const subject = `You're invited to join "${projectName || 'a project'}" on KARDEX`;
  const html = renderLayout({
    title: 'Project invitation',
    preheader: `${inviterName || 'A teammate'} invited you to join ${projectName || 'a project'}.`,
    bodyHtml: `<p style="margin:0 0 12px;">Hello,</p>
      <p style="margin:0 0 12px;"><strong>${safeInviter}</strong> has invited you to collaborate on <strong>${safeProject}</strong> as <strong>${safeRole}</strong>.</p>
      <p style="margin:0;font-size:13px;color:#5c6c75;">Invitation expires: ${escapeHtml(expiryText)}</p>`,
    ctaLabel: 'Review invitation',
    ctaUrl: inviteUrl,
    footerNote: 'You can accept or decline this invitation from your KARDEX Invitations page.',
  });
  const text = [
    'Hello,',
    '',
    `${inviterName || 'A teammate'} invited you to join "${projectName || 'a KARDEX project'}" as ${role || 'member'}.`,
    `Invitation expires: ${expiryText}`,
    '',
    `Review invitation: ${inviteUrl}`,
  ].join('\n');
  return { subject, html, text };
}

function pendingInviteReminderTemplate({ name, invitations, invitationsUrl, preferencesUrl }) {
  const safeName = escapeHtml(name || 'there');
  const list = Array.isArray(invitations) ? invitations : [];
  const rowsHtml = list
    .map(
      (inv) =>
        `<li style="margin:0 0 8px;"><strong>${escapeHtml(inv.projectName)}</strong> (role: ${escapeHtml(inv.role || 'member')})</li>`,
    )
    .join('');
  const subject =
    list.length === 1
      ? `Reminder: pending invitation to "${list[0].projectName}"`
      : `Reminder: ${list.length} pending project invitations on KARDEX`;
  const html = renderLayout({
    title: 'Pending project invitations',
    preheader: `You have ${list.length} pending invitation(s) waiting on KARDEX.`,
    bodyHtml: `<p style="margin:0 0 12px;">Hi ${safeName},</p>
      <p style="margin:0 0 12px;">You have ${list.length === 1 ? 'a pending invitation' : `${list.length} pending invitations`} waiting for your response:</p>
      <ul style="margin:0 0 12px;padding-left:20px;">${rowsHtml}</ul>`,
    ctaLabel: 'Open invitations',
    ctaUrl: invitationsUrl,
    footerNote: 'You can turn off pending invitation reminders anytime in Preferences.',
    preferencesUrl,
  });
  const text = [
    `Hi ${name || 'there'},`,
    '',
    'You have pending project invitations waiting on KARDEX:',
    ...list.map((inv) => `- ${inv.projectName} (${inv.role || 'member'})`),
    '',
    `Open invitations: ${invitationsUrl}`,
    preferencesUrl ? `Manage email preferences: ${preferencesUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  return { subject, html, text };
}

function renderTaskListHtml(label, tasks, accentColor) {
  if (!tasks.length) return '';
  const items = tasks
    .map(
      (task) =>
        `<li style="margin:0 0 8px;">
          <strong style="color:#001e2b;">${escapeHtml(task.title)}</strong>
          <span style="color:#5c6c75;font-size:13px;"> &mdash; ${escapeHtml(task.projectName || 'Project')} (due ${escapeHtml(task.dueDate)})</span>
        </li>`,
    )
    .join('');
  return `<p style="margin:14px 0 6px;font-size:13px;font-weight:700;color:${accentColor};text-transform:uppercase;letter-spacing:0.04em;">${escapeHtml(label)} (${tasks.length})</p>
    <ul style="margin:0 0 12px;padding-left:20px;">${items}</ul>`;
}

function dueTasksDigestTemplate({ name, overdueTasks = [], dueSoonTasks = [], tasksDueUrl, preferencesUrl }) {
  const safeName = escapeHtml(name || 'there');
  const total = overdueTasks.length + dueSoonTasks.length;
  const subject =
    overdueTasks.length > 0
      ? `KARDEX reminder: ${overdueTasks.length} overdue & ${dueSoonTasks.length} upcoming task(s)`
      : `KARDEX reminder: ${dueSoonTasks.length} task(s) due soon`;

  const html = renderLayout({
    title: 'Task deadline reminder',
    preheader: `You have ${total} open task(s) needing attention.`,
    bodyHtml: `<p style="margin:0 0 12px;">Hi ${safeName},</p>
      <p style="margin:0 0 8px;">Here is a summary of your assigned tasks that are overdue or due soon:</p>
      ${renderTaskListHtml('Overdue', overdueTasks, '#b42318')}
      ${renderTaskListHtml('Due soon', dueSoonTasks, '#00684a')}`,
    ctaLabel: 'View due tasks',
    ctaUrl: tasksDueUrl,
    footerNote: 'You can change reminder lead time or digest frequency in Preferences.',
    preferencesUrl,
  });

  const textLines = [`Hi ${name || 'there'},`, '', 'Here are your assigned tasks needing attention:'];
  if (overdueTasks.length) {
    textLines.push('', `OVERDUE (${overdueTasks.length}):`);
    overdueTasks.forEach((t) => textLines.push(`- ${t.title} (${t.projectName || 'Project'}, due ${t.dueDate})`));
  }
  if (dueSoonTasks.length) {
    textLines.push('', `DUE SOON (${dueSoonTasks.length}):`);
    dueSoonTasks.forEach((t) => textLines.push(`- ${t.title} (${t.projectName || 'Project'}, due ${t.dueDate})`));
  }
  textLines.push('', `View due tasks: ${tasksDueUrl}`);
  if (preferencesUrl) textLines.push(`Manage email preferences: ${preferencesUrl}`);

  return { subject, html, text: textLines.join('\n') };
}

function taskAssignedTemplate({ actorName, taskTitle, projectName, dueDate, taskUrl, preferencesUrl }) {
  const safeActor = escapeHtml(actorName || 'A teammate');
  const safeTask = escapeHtml(taskTitle || 'Untitled task');
  const safeProject = escapeHtml(projectName || 'your project');
  const dueLine = dueDate
    ? `<p style="margin:0;font-size:13px;color:#5c6c75;">Due date: <strong>${escapeHtml(dueDate)}</strong></p>`
    : '';
  const subject = `Assigned to you: "${taskTitle || 'Task'}" (${projectName || 'KARDEX'})`;
  const html = renderLayout({
    title: 'New task assignment',
    preheader: `${actorName || 'A teammate'} assigned "${taskTitle || 'a task'}" to you.`,
    bodyHtml: `<p style="margin:0 0 12px;"><strong>${safeActor}</strong> assigned a task to you in <strong>${safeProject}</strong>:</p>
      <p style="margin:0 0 10px;padding:12px 14px;background-color:#f9fbfa;border:1px solid #e8edeb;border-radius:6px;font-weight:600;color:#001e2b;">${safeTask}</p>
      ${dueLine}`,
    ctaLabel: 'Open board',
    ctaUrl: taskUrl,
    footerNote: 'You can toggle task assignment emails in Preferences.',
    preferencesUrl,
  });
  const text = [
    `${actorName || 'A teammate'} assigned a task to you in ${projectName || 'KARDEX'}:`,
    `Task: ${taskTitle || 'Untitled task'}`,
    dueDate ? `Due date: ${dueDate}` : '',
    `Open board: ${taskUrl}`,
    preferencesUrl ? `Manage email preferences: ${preferencesUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  return { subject, html, text };
}

function mentionTemplate({ authorName, taskTitle, projectName, excerpt, taskUrl, preferencesUrl }) {
  const safeAuthor = escapeHtml(authorName || 'A teammate');
  const safeTask = escapeHtml(taskTitle || 'a task');
  const safeProject = escapeHtml(projectName || 'your project');
  const safeExcerpt = escapeHtml(excerpt || '');
  const subject = `${authorName || 'Someone'} mentioned you on "${taskTitle || 'a task'}"`;
  const html = renderLayout({
    title: 'You were mentioned in a comment',
    preheader: `${authorName || 'Someone'} mentioned you on ${taskTitle || 'a task'}.`,
    bodyHtml: `<p style="margin:0 0 12px;"><strong>${safeAuthor}</strong> mentioned you on <strong>${safeTask}</strong> in <strong>${safeProject}</strong>:</p>
      <blockquote style="margin:0 0 12px;padding:10px 14px;border-left:3px solid #00684a;background-color:#f9fbfa;color:#001e2b;">${safeExcerpt}</blockquote>`,
    ctaLabel: 'View task comment',
    ctaUrl: taskUrl,
    footerNote: 'You can toggle @mention emails in Preferences.',
    preferencesUrl,
  });
  const text = [
    `${authorName || 'A teammate'} mentioned you on "${taskTitle || 'a task'}" in ${projectName || 'KARDEX'}:`,
    `"${excerpt || ''}"`,
    '',
    `View task comment: ${taskUrl}`,
    preferencesUrl ? `Manage email preferences: ${preferencesUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  return { subject, html, text };
}

function testEmailTemplate({ name, email, preferencesUrl }) {
  const safeName = escapeHtml(name || 'there');
  const safeEmail = escapeHtml(email || '');
  const subject = 'KARDEX email notifications test';
  const html = renderLayout({
    title: 'Email delivery test succeeded',
    preheader: 'Your KARDEX email notifications are configured and working.',
    bodyHtml: `<p style="margin:0 0 12px;">Hi ${safeName},</p>
      <p style="margin:0 0 12px;">This is a test notification sent from your KARDEX Preferences page to <strong>${safeEmail}</strong>.</p>
      <p style="margin:0;">Your notification preferences are saved and active.</p>`,
    ctaLabel: 'Return to Preferences',
    ctaUrl: preferencesUrl,
    footerNote: 'Sent at your request from KARDEX Preferences.',
  });
  const text = [
    `Hi ${name || 'there'},`,
    '',
    `This is a test notification sent from your KARDEX Preferences page to ${email || ''}.`,
    'Your notification preferences are saved and active.',
    preferencesUrl ? `Preferences: ${preferencesUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  return { subject, html, text };
}

module.exports = {
  escapeHtml,
  verifyEmailTemplate,
  resetPasswordTemplate,
  securityAlertTemplate,
  projectInviteTemplate,
  pendingInviteReminderTemplate,
  dueTasksDigestTemplate,
  taskAssignedTemplate,
  mentionTemplate,
  testEmailTemplate,
};
