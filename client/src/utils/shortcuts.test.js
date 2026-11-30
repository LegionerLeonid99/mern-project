import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_SHORTCUTS,
  SHORTCUT_GROUPS,
  SHORTCUTS_HINT_SEEN_KEY,
  canFireSingleKeyShortcut,
  isTypingTarget,
  markShortcutsHintSeen,
  maybeShowShortcutsHint,
} from './shortcuts.js';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
  };
}

describe('SHORTCUT_GROUPS registry', () => {
  it('defines global, projects, and kanban groups with valid entries', () => {
    assert.deepEqual(
      SHORTCUT_GROUPS.map((group) => group.id),
      ['global', 'projects', 'kanban']
    );
    assert.ok(ALL_SHORTCUTS.length >= 20);
    for (const shortcut of ALL_SHORTCUTS) {
      assert.ok(shortcut.id);
      assert.ok(shortcut.keys);
      assert.ok(shortcut.action);
      assert.ok(shortcut.scope);
      assert.ok(Array.isArray(shortcut.alternatives) && shortcut.alternatives.length > 0);
    }
  });

  it('has no duplicate keybindings within a scope or conflicting with global shortcuts', () => {
    const byGroup = Object.fromEntries(SHORTCUT_GROUPS.map((g) => [g.id, g.shortcuts]));

    for (const group of SHORTCUT_GROUPS) {
      const seen = new Set();
      for (const item of group.shortcuts) {
        assert.equal(seen.has(item.keys), false, `Duplicate key "${item.keys}" in ${group.id}`);
        seen.add(item.keys);
      }
    }

    const globalKeys = new Set(byGroup.global.map((item) => item.keys));
    for (const item of byGroup.projects) {
      assert.equal(globalKeys.has(item.keys), false, `Projects key "${item.keys}" conflicts with global`);
    }
    for (const item of byGroup.kanban) {
      if (item.id === 'kanban-new-task') continue; // N is intentionally shared between Global and Board
      assert.equal(globalKeys.has(item.keys), false, `Kanban key "${item.keys}" conflicts with global`);
    }
  });
});

describe('isTypingTarget', () => {
  it('detects form fields and contentEditable targets', () => {
    assert.equal(isTypingTarget(null), false);
    assert.equal(isTypingTarget({ tagName: 'INPUT' }), true);
    assert.equal(isTypingTarget({ tagName: 'textarea' }), true);
    assert.equal(isTypingTarget({ tagName: 'SELECT' }), true);
    assert.equal(isTypingTarget({ tagName: 'DIV', isContentEditable: true }), true);
    assert.equal(
      isTypingTarget({
        tagName: 'SPAN',
        closest: (selector) => (selector === '[contenteditable="true"]' ? {} : null),
      }),
      true
    );
    assert.equal(isTypingTarget({ tagName: 'BUTTON', isContentEditable: false }), false);
  });
});

describe('canFireSingleKeyShortcut', () => {
  const baseEvent = {
    key: 'c',
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    target: { tagName: 'BUTTON', isContentEditable: false },
  };
  const cleanDoc = { querySelector: () => null };
  const openDialogDoc = { querySelector: (sel) => (sel === 'dialog[open]' ? {} : null) };

  it('allows single-key shortcuts when enabled on desktop with clean target and no open dialog', () => {
    assert.equal(
      canFireSingleKeyShortcut(baseEvent, {
        allowShortcuts: true,
        mobileShortcuts: false,
        isDesktop: true,
        doc: cleanDoc,
      }),
      true
    );
  });

  it('blocks when allowShortcuts is false or mobile without mobileShortcuts', () => {
    assert.equal(
      canFireSingleKeyShortcut(baseEvent, {
        allowShortcuts: false,
        isDesktop: true,
        doc: cleanDoc,
      }),
      false
    );
    assert.equal(
      canFireSingleKeyShortcut(baseEvent, {
        allowShortcuts: true,
        mobileShortcuts: false,
        isDesktop: false,
        doc: cleanDoc,
      }),
      false
    );
    assert.equal(
      canFireSingleKeyShortcut(baseEvent, {
        allowShortcuts: true,
        mobileShortcuts: true,
        isDesktop: false,
        doc: cleanDoc,
      }),
      true
    );
  });

  it('blocks modifier keys and shift unless allowShift is true', () => {
    assert.equal(
      canFireSingleKeyShortcut({ ...baseEvent, metaKey: true }, { allowShortcuts: true, isDesktop: true, doc: cleanDoc }),
      false
    );
    assert.equal(
      canFireSingleKeyShortcut({ ...baseEvent, ctrlKey: true }, { allowShortcuts: true, isDesktop: true, doc: cleanDoc }),
      false
    );
    assert.equal(
      canFireSingleKeyShortcut({ ...baseEvent, altKey: true }, { allowShortcuts: true, isDesktop: true, doc: cleanDoc }),
      false
    );
    assert.equal(
      canFireSingleKeyShortcut({ ...baseEvent, shiftKey: true }, { allowShortcuts: true, isDesktop: true, doc: cleanDoc }),
      false
    );
    assert.equal(
      canFireSingleKeyShortcut(
        { ...baseEvent, key: '?', shiftKey: true },
        { allowShortcuts: true, isDesktop: true, allowShift: true, doc: cleanDoc }
      ),
      true
    );
  });

  it('blocks typing targets, open popovers, and open dialogs unless allowInsideDialog is true', () => {
    assert.equal(
      canFireSingleKeyShortcut(
        { ...baseEvent, target: { tagName: 'INPUT' } },
        { allowShortcuts: true, isDesktop: true, doc: cleanDoc }
      ),
      false
    );
    assert.equal(
      canFireSingleKeyShortcut(
        {
          ...baseEvent,
          target: {
            tagName: 'BUTTON',
            closest: (sel) => (sel === '[popover]:popover-open' ? {} : null),
          },
        },
        { allowShortcuts: true, isDesktop: true, doc: cleanDoc }
      ),
      false
    );
    assert.equal(
      canFireSingleKeyShortcut(baseEvent, { allowShortcuts: true, isDesktop: true, doc: openDialogDoc }),
      false
    );
    assert.equal(
      canFireSingleKeyShortcut(baseEvent, {
        allowShortcuts: true,
        isDesktop: true,
        allowInsideDialog: true,
        doc: openDialogDoc,
      }),
      true
    );
  });
});

describe('maybeShowShortcutsHint', () => {
  it('shows the hint at most once per storage and respects markShortcutsHintSeen', () => {
    const storage = createMemoryStorage();
    const messages = [];
    const notifyFn = (msg, type) => messages.push({ msg, type });

    assert.equal(
      maybeShowShortcutsHint({ allowShortcuts: false, isDesktop: true, notifyFn, storage }),
      false
    );
    assert.equal(messages.length, 0);

    assert.equal(
      maybeShowShortcutsHint({ allowShortcuts: true, isDesktop: true, notifyFn, storage }),
      true
    );
    assert.equal(messages.length, 1);
    assert.equal(messages[0].type, 'info');
    assert.equal(storage.getItem(SHORTCUTS_HINT_SEEN_KEY), '1');

    assert.equal(
      maybeShowShortcutsHint({ allowShortcuts: true, isDesktop: true, notifyFn, storage }),
      false
    );
    assert.equal(messages.length, 1);

    const freshStorage = createMemoryStorage();
    markShortcutsHintSeen(freshStorage);
    assert.equal(
      maybeShowShortcutsHint({ allowShortcuts: true, isDesktop: true, notifyFn, storage: freshStorage }),
      false
    );
  });
});
