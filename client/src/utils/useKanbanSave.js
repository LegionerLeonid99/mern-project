// Serializes saves and exposes errors for display inside the active dialog.
import { useRef, useState } from 'react';

export default function useKanbanSave() {
  // A ref blocks another submission before React renders the busy state.
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(operation) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await operation();
    } catch (failure) {
      setError(failure.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return { lock, busy, error, setError, run };
}
