// Manages native modal dialogs and restores focus when they close.
import { useEffect, useRef } from 'react';

export default function useDialog() {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return undefined;
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    if (!dialog.open) dialog.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      if (dialog.open) dialog.close();
      document.body.style.overflow = overflow;
      // A saved or deleted record may remove the trigger while this dialog is open.
      if (previous?.isConnected) previous.focus();
      else {
        const parent = Array.from(document.querySelectorAll('dialog[open]')).at(-1);
        const target =
          parent?.querySelector('button, input, select, textarea, [tabindex]') ||
          parent ||
          document.getElementById('main-content');
        target?.focus();
      }
    };
  }, []);
  return ref;
}
