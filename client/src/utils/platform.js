export const isMac =
    typeof navigator !== "undefined" &&
    /Mac|iPhone|iPad|iPod/i.test(
        navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || ""
    );

export const shortcutLabel = isMac ? "⌘K" : "Ctrl+K";
export const shortcutAria = isMac ? "Meta+K" : "Control+K";
export const saveShortcutLabel = isMac ? "⌘+Enter" : "Ctrl+Enter";
export const saveShortcutAria = isMac ? "Meta+Enter" : "Control+Enter";
export const DESKTOP_BREAKPOINT_QUERY = "(min-width: 1024px)";
