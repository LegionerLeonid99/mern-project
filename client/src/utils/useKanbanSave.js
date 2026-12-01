import { useRef, useState } from 'react';
import { notify } from './toasts.js';

export default function useKanbanSave() {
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
      notify(failure.message, 'error');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return { lock, busy, error, setError, run };
}
