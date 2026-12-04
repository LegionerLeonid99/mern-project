// Manages cancellable data loads and retries while letting callers retain existing data.
import { useEffect, useState } from 'react';

const initialResult = { status: 'loading', data: null, message: '' };

// A null result means the caller handled the request without displaying data.
export default function useKanbanLoad(load, refreshKey) {
  const [result, setResult] = useState(initialResult);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    load(signal).then(
      (data) => {
        if (!signal.aborted && data !== null) setResult({ status: 'success', data, message: '' });
      },
      (failure) => {
        if (!signal.aborted)
          setResult((current) => ({ ...current, status: 'error', message: failure.message }));
      },
    );
    return () => controller.abort();
  }, [load, attempt, refreshKey]);

  function refresh() {
    setAttempt((value) => value + 1);
  }

  function retry({ keepData = false } = {}) {
    setResult((current) => ({ ...initialResult, data: keepData ? current.data : null }));
    refresh();
  }

  function updateData(update) {
    setResult((current) => ({ ...current, data: update(current.data) }));
  }

  return { ...result, refresh, retry, updateData };
}
