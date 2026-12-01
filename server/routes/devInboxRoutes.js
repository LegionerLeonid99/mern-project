/**
 * server/routes/devInboxRoutes.js
 * Non-production web inbox & JSON API mounted at /dev/emails so developers on
 * locked-down university laptops can inspect all outgoing KARDEX emails locally
 * without Docker, admin passwords, or outbound SMTP access.
 */

const express = require('express');
const { listDevEmails, getDevEmail, clearDevEmails } = require('../utils/devInbox');

const router = express.Router();

router.use((req, res, next) => {
  if (process.env.NODE_ENV === 'production') {
    return res.status(404).end();
  }
  res.set('Cache-Control', 'no-store');
  return next();
});

router.get('/api', (req, res) => {
  res.json({ ok: true, data: listDevEmails() });
});

router.get('/api/:id', (req, res) => {
  const email = getDevEmail(req.params.id);
  if (!email) {
    return res.status(404).json({ ok: false, error: 'Email not found.' });
  }
  return res.json({ ok: true, data: email });
});

router.delete('/api', (req, res) => {
  clearDevEmails();
  res.json({ ok: true, data: { cleared: true } });
});

const INBOX_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>KARDEX Local Dev Inbox</title>
  <style>
    :root {
      --bg: #ffffff;
      --surface: #f9fbfa;
      --border: #e8edeb;
      --border-strong: #5c6c75;
      --text-h: #001e2b;
      --text: #3d4f58;
      --accent: #00684a;
      --accent-bg: rgba(0, 104, 74, 0.1);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: var(--surface);
      color: var(--text);
      min-height: 100vh;
      display: flex;
      flex-direction: column;
    }
    header {
      background: var(--bg);
      border-bottom: 1px solid var(--border);
      padding: 14px 24px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .brand { display: flex; align-items: center; gap: 10px; }
    .pill {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--accent);
      background: var(--accent-bg);
      border: 1px solid var(--accent);
      border-radius: 999px;
      padding: 2px 8px;
    }
    h1 { margin: 0; font-size: 18px; color: var(--text-h); }
    .sub { margin: 2px 0 0; font-size: 12px; color: var(--text); }
    .actions { display: flex; align-items: center; gap: 8px; }
    button {
      min-height: 36px;
      padding: 6px 12px;
      border-radius: 6px;
      border: 1px solid var(--border-strong);
      background: var(--bg);
      color: var(--text-h);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    button:hover { background: var(--surface); }
    button.primary {
      background: var(--accent);
      border-color: var(--accent);
      color: #ffffff;
    }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    main {
      flex: 1;
      display: grid;
      grid-template-columns: minmax(260px, 360px) 1fr;
      min-height: 0;
    }
    @media (max-width: 820px) {
      main { grid-template-columns: 1fr; }
    }
    .list {
      border-right: 1px solid var(--border);
      background: var(--bg);
      overflow-y: auto;
      max-height: calc(100vh - 69px);
    }
    .list-item {
      width: 100%;
      text-align: left;
      border: 0;
      border-bottom: 1px solid var(--border);
      border-radius: 0;
      background: var(--bg);
      padding: 12px 16px;
      display: block;
    }
    .list-item:hover { background: var(--surface); }
    .list-item.active { background: var(--accent-bg); border-left: 3px solid var(--accent); }
    .item-subject { font-size: 13px; font-weight: 700; color: var(--text-h); margin: 0 0 4px; }
    .item-meta { font-size: 12px; color: var(--text); margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .viewer {
      padding: 20px 24px;
      display: flex;
      flex-direction: column;
      gap: 14px;
      min-width: 0;
    }
    .meta-card {
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 14px 16px;
    }
    .meta-card h2 { margin: 0 0 8px; font-size: 17px; color: var(--text-h); }
    .meta-row { font-size: 12px; margin: 2px 0; }
    .tabs { display: flex; gap: 8px; margin-top: 10px; }
    .tab.active { background: var(--accent); border-color: var(--accent); color: #ffffff; }
    iframe {
      width: 100%;
      flex: 1;
      min-height: 460px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: #ffffff;
    }
    pre {
      margin: 0;
      padding: 16px;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 8px;
      font-size: 13px;
      line-height: 1.5;
      white-space: pre-wrap;
      word-break: break-word;
      color: var(--text-h);
    }
    .empty { padding: 28px; text-align: center; font-size: 14px; color: var(--text); }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <div>
        <div style="display:flex;align-items:center;gap:8px;">
          <h1>KARDEX Local Dev Inbox</h1>
          <span class="pill" id="count-pill">0 emails</span>
        </div>
        <p class="sub">Zero-admin local email capture for development and university laptops.</p>
      </div>
    </div>
    <div class="actions">
      <button type="button" class="primary" id="refresh-btn">Refresh</button>
      <button type="button" id="clear-btn">Clear inbox</button>
    </div>
  </header>
  <main>
    <section class="list" aria-label="Captured emails" id="email-list"></section>
    <section class="viewer" aria-live="polite" id="email-viewer">
      <div class="empty">Loading captured emails…</div>
    </section>
  </main>
  <script>
    const listEl = document.getElementById('email-list');
    const viewerEl = document.getElementById('email-viewer');
    const countPill = document.getElementById('count-pill');
    const refreshBtn = document.getElementById('refresh-btn');
    const clearBtn = document.getElementById('clear-btn');

    let emails = [];
    let selectedId = null;
    let viewMode = 'html';

    function formatTime(iso) {
      try { return new Date(iso).toLocaleString(); } catch { return iso || ''; }
    }

    function renderList() {
      countPill.textContent = emails.length + (emails.length === 1 ? ' email' : ' emails');
      listEl.replaceChildren();
      if (!emails.length) {
        const empty = document.createElement('p');
        empty.className = 'empty';
        empty.textContent = 'No emails captured yet. Trigger sign-up, password reset, invite, or Send test email.';
        listEl.appendChild(empty);
        return;
      }
      for (const item of emails) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'list-item' + (item.id === selectedId ? ' active' : '');
        btn.onclick = () => { selectedId = item.id; renderList(); renderViewer(); };

        const subj = document.createElement('p');
        subj.className = 'item-subject';
        subj.textContent = item.subject || '(No subject)';

        const meta = document.createElement('p');
        meta.className = 'item-meta';
        meta.textContent = 'To: ' + item.to + ' • ' + formatTime(item.createdAt);

        btn.append(subj, meta);
        listEl.appendChild(btn);
      }
    }

    function renderViewer() {
      viewerEl.replaceChildren();
      const selected = emails.find((e) => e.id === selectedId) || null;
      if (!selected) {
        const empty = document.createElement('div');
        empty.className = 'empty';
        empty.textContent = emails.length ? 'Select an email to inspect it.' : 'Inbox is empty.';
        viewerEl.appendChild(empty);
        return;
      }

      const card = document.createElement('div');
      card.className = 'meta-card';

      const h2 = document.createElement('h2');
      h2.textContent = selected.subject || '(No subject)';

      const fromRow = document.createElement('p');
      fromRow.className = 'meta-row';
      fromRow.textContent = 'From: ' + selected.from;

      const toRow = document.createElement('p');
      toRow.className = 'meta-row';
      toRow.textContent = 'To: ' + selected.to;

      const dateRow = document.createElement('p');
      dateRow.className = 'meta-row';
      dateRow.textContent = 'Sent: ' + formatTime(selected.createdAt);

      const tabs = document.createElement('div');
      tabs.className = 'tabs';

      const htmlBtn = document.createElement('button');
      htmlBtn.type = 'button';
      htmlBtn.className = 'tab' + (viewMode === 'html' ? ' active' : '');
      htmlBtn.textContent = 'HTML preview';
      htmlBtn.onclick = () => { viewMode = 'html'; renderViewer(); };

      const textBtn = document.createElement('button');
      textBtn.type = 'button';
      textBtn.className = 'tab' + (viewMode === 'text' ? ' active' : '');
      textBtn.textContent = 'Plain text';
      textBtn.onclick = () => { viewMode = 'text'; renderViewer(); };

      tabs.append(htmlBtn, textBtn);
      card.append(h2, fromRow, toRow, dateRow, tabs);
      viewerEl.appendChild(card);

      if (viewMode === 'html' && selected.html) {
        const frame = document.createElement('iframe');
        frame.title = 'Email HTML preview';
        frame.setAttribute('sandbox', 'allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation');
        frame.srcdoc = '<base target="_blank" />' + selected.html;
        viewerEl.appendChild(frame);
      } else {
        const pre = document.createElement('pre');
        pre.textContent = selected.text || '(No plain-text body)';
        viewerEl.appendChild(pre);
      }
    }

    async function loadEmails() {
      try {
        const res = await fetch('/dev/emails/api', { cache: 'no-store' });
        const body = await res.json();
        emails = Array.isArray(body?.data) ? body.data : [];
        if (!selectedId || !emails.some((e) => e.id === selectedId)) {
          selectedId = emails[0]?.id || null;
        }
        renderList();
        renderViewer();
      } catch {
        viewerEl.replaceChildren();
        const err = document.createElement('div');
        err.className = 'empty';
        err.textContent = 'Could not load emails from /dev/emails/api.';
        viewerEl.appendChild(err);
      }
    }

    refreshBtn.onclick = loadEmails;
    clearBtn.onclick = async () => {
      await fetch('/dev/emails/api', { method: 'DELETE' });
      selectedId = null;
      await loadEmails();
    };

    loadEmails();
    setInterval(loadEmails, 5000);
  </script>
</body>
</html>`;

router.get('/', (req, res) => {
  res.type('html').send(INBOX_HTML);
});

module.exports = router;
