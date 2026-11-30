import { useEffect, useId } from 'react';
import useDialog from '../utils/useKanbanDialog.js';
import { usePreferences } from '../utils/preferences.js';
import { SHORTCUT_GROUPS, markShortcutsHintSeen } from '../utils/shortcuts.js';

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';

function KeyCombo({ alternatives }) {
  return (
    <span className="inline-flex shrink-0 flex-wrap items-center justify-end gap-1">
      {alternatives.map((tokens, altIndex) => (
        <span key={altIndex} className="inline-flex items-center gap-1">
          {altIndex > 0 && (
            <span aria-hidden="true" className="text-[11px] text-[var(--text)]">
              /
            </span>
          )}
          <span className="inline-flex items-center gap-0.5">
            {tokens.map((token, tokenIndex) => (
              <span key={tokenIndex} className="inline-flex items-center gap-0.5">
                {tokenIndex > 0 && (
                  <span aria-hidden="true" className="text-[10px] text-[var(--text)]">
                    +
                  </span>
                )}
                <kbd className="inline-flex min-h-6 min-w-6 items-center justify-center rounded border border-[var(--border-strong)] bg-[var(--bg)] px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none text-[var(--text-h)]">
                  {token}
                </kbd>
              </span>
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}

export default function KeyboardShortcutsModal({ currentScope = 'global', onClose }) {
  const dialogRef = useDialog();
  const headingId = useId();
  const [prefs, updatePrefs] = usePreferences();

  useEffect(() => {
    markShortcutsHintSeen();
  }, []);

  const orderedGroups = [...SHORTCUT_GROUPS].sort((a, b) => {
    if (a.id === currentScope) return -1;
    if (b.id === currentScope) return 1;
    if (a.id === 'global') return -1;
    if (b.id === 'global') return 1;
    return 0;
  });

  return (
    <dialog
      ref={dialogRef}
      data-shortcuts-modal="true"
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--code-bg)] p-0 text-left text-[var(--text-h)] shadow-[var(--shadow)] backdrop:bg-black/50"
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
          <div className="min-w-0">
            <h2 id={headingId} className="m-0 text-lg font-bold tracking-tight text-[var(--text-h)]">
              Keyboard Shortcuts
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text)]">
              Single-key shortcuts pause automatically while typing in inputs or when a dialog is open.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--bg)] text-xl leading-none text-[var(--text)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-h)] ${focusRing}`}
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>

        {!prefs.allowShortcuts && (
          <div
            role="status"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-bg)] px-4 py-3 text-xs text-[var(--text-h)]"
          >
            <span>
              Keyboard shortcuts are currently turned off in your preferences.
            </span>
            <button
              type="button"
              onClick={() => updatePrefs({ allowShortcuts: true })}
              className={`min-h-8 rounded-md bg-[var(--accent)] px-3 py-1 text-xs font-semibold text-[var(--bg)] hover:opacity-90 ${focusRing}`}
            >
              Enable shortcuts
            </button>
          </div>
        )}

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          {orderedGroups.map((group) => {
            const isCurrent = group.id === currentScope;
            return (
              <section
                key={group.id}
                aria-labelledby={`${headingId}-${group.id}`}
                className={`rounded-lg border p-4 ${
                  isCurrent
                    ? 'border-[var(--accent-border)] bg-[var(--bg)] md:col-span-2'
                    : 'border-[var(--border)] bg-[var(--bg)]'
                } ${prefs.allowShortcuts ? '' : 'opacity-65'}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2.5">
                  <div>
                    <h3
                      id={`${headingId}-${group.id}`}
                      className="m-0 text-sm font-semibold text-[var(--text-h)]"
                    >
                      {group.title}
                    </h3>
                    <p className="mt-0.5 text-[11px] text-[var(--text)]">
                      {group.description}
                    </p>
                  </div>
                  {isCurrent && (
                    <span className="rounded-sm bg-[var(--accent-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                      Current view
                    </span>
                  )}
                </div>

                <ul
                  className={`m-0 mt-2.5 list-none p-0 ${
                    isCurrent ? 'grid grid-cols-1 gap-x-6 sm:grid-cols-2' : 'space-y-1.5'
                  }`}
                >
                  {group.shortcuts.map((item) => (
                    <li
                      key={item.id}
                      className="flex min-h-8 items-center justify-between gap-3 border-b border-[var(--border)]/60 py-1.5 last:border-b-0"
                    >
                      <span className="min-w-0 text-xs font-medium text-[var(--text-h)]">
                        {item.action}
                      </span>
                      <KeyCombo alternatives={item.alternatives} />
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
          <a
            href="#preferences"
            onClick={onClose}
            className={`inline-flex min-h-9 items-center rounded-sm px-1 text-xs font-medium text-[var(--accent)] hover:underline ${focusRing}`}
          >
            Manage shortcut settings in Preferences →
          </a>
          <button
            type="button"
            onClick={onClose}
            className={`min-h-9 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-4 text-xs font-semibold text-[var(--text-h)] hover:bg-[var(--social-bg)] ${focusRing}`}
          >
            Close
          </button>
        </div>
      </div>
    </dialog>
  );
}
