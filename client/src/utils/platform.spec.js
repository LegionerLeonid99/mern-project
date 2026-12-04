// Tests for utils/platform.js: keyboard shortcut labels for Mac and non-Mac browsers. The module
// decides at load time, so each test sets the platform and then imports a fresh copy.
function setPlatform(platform) {
  Object.defineProperty(navigator, 'platform', { value: platform, configurable: true });
}

async function load() {
  vi.resetModules();
  return import('./platform.js');
}

afterEach(() => setPlatform(''));

describe('platform', () => {
  test('on a Mac the labels use ⌘ and Meta', async () => {
    setPlatform('MacIntel');
    const platform = await load();
    expect(platform.isMac).toBe(true);
    expect(platform.shortcutLabel).toBe('⌘K');
    expect(platform.shortcutAria).toBe('Meta+K');
    expect(platform.saveShortcutLabel).toBe('⌘+Enter');
    expect(platform.saveShortcutAria).toBe('Meta+Enter');
  });

  test('on an iPhone or iPad it is treated as a Mac too', async () => {
    setPlatform('iPhone');
    expect((await load()).isMac).toBe(true);
  });

  test('on Windows or Linux the labels use Ctrl', async () => {
    setPlatform('Win32');
    const platform = await load();
    expect(platform.isMac).toBe(false);
    expect(platform.shortcutLabel).toBe('Ctrl+K');
    expect(platform.shortcutAria).toBe('Control+K');
    expect(platform.saveShortcutLabel).toBe('Ctrl+Enter');
    expect(platform.saveShortcutAria).toBe('Control+Enter');
  });

  test('exports the desktop breakpoint query used by the layout', async () => {
    expect((await load()).DESKTOP_BREAKPOINT_QUERY).toBe('(min-width: 1024px)');
  });
});
