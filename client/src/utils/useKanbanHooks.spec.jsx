// Tests for the small Kanban hooks: useKanbanLoad (abortable loading with retry and refresh),
// useKanbanSave (one save at a time, busy and error state) and useKanbanDialog (opens a native
// dialog, locks page scroll, and returns focus when it closes).
import { act, render, renderHook, waitFor } from '@testing-library/react';
import { useState } from 'react';
import useKanbanLoad from './useKanbanLoad.js';
import useKanbanSave from './useKanbanSave.js';
import useDialog from './useKanbanDialog.js';

// A promise we can settle by hand.
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('useKanbanLoad', () => {
  test('starts loading, then holds the data', async () => {
    const load = vi.fn().mockResolvedValue({ items: [1] });
    const { result } = renderHook(() => useKanbanLoad(load, 0));
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('success'));
    expect(result.current.data).toEqual({ items: [1] });
    expect(load).toHaveBeenCalledWith(expect.any(AbortSignal));
  });

  test('reports a failure with its message', async () => {
    const load = vi.fn().mockRejectedValue(new Error('Boom'));
    const { result } = renderHook(() => useKanbanLoad(load, 0));
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.message).toBe('Boom');
  });

  test('a null result leaves the state loading (the page decided to skip it)', async () => {
    const load = vi.fn().mockResolvedValue(null);
    const { result } = renderHook(() => useKanbanLoad(load, 0));
    await waitFor(() => expect(load).toHaveBeenCalled());
    await Promise.resolve();
    expect(result.current.status).toBe('loading');
  });

  test('retry clears the data and loads again; retry with keepData keeps what is shown', async () => {
    const load = vi.fn().mockResolvedValueOnce('first').mockResolvedValueOnce('second').mockResolvedValue('third');
    const { result } = renderHook(() => useKanbanLoad(load, 0));
    await waitFor(() => expect(result.current.data).toBe('first'));

    act(() => result.current.retry({ keepData: true }));
    expect(result.current.status).toBe('loading');
    expect(result.current.data).toBe('first'); // still on screen while reloading
    await waitFor(() => expect(result.current.data).toBe('second'));

    act(() => result.current.retry());
    expect(result.current.data).toBeNull();
    await waitFor(() => expect(result.current.data).toBe('third'));
  });

  test('refresh loads again without resetting the state', async () => {
    const load = vi.fn().mockResolvedValueOnce('a').mockResolvedValue('b');
    const { result } = renderHook(() => useKanbanLoad(load, 0));
    await waitFor(() => expect(result.current.data).toBe('a'));
    act(() => result.current.refresh());
    expect(result.current.status).toBe('success');
    await waitFor(() => expect(result.current.data).toBe('b'));
  });

  test('a new refresh key loads again', async () => {
    const load = vi.fn().mockResolvedValue('x');
    const { rerender } = renderHook(({ key }) => useKanbanLoad(load, key), { initialProps: { key: 1 } });
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    rerender({ key: 2 });
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  });

  test('updateData changes the loaded data in place', async () => {
    const load = vi.fn().mockResolvedValue([1, 2]);
    const { result } = renderHook(() => useKanbanLoad(load, 0));
    await waitFor(() => expect(result.current.status).toBe('success'));
    act(() => result.current.updateData((current) => [...current, 3]));
    expect(result.current.data).toEqual([1, 2, 3]);
  });

  test('an answer that arrives after leaving the page is ignored (the request is aborted)', async () => {
    const pending = deferred();
    let signal;
    const load = vi.fn((s) => {
      signal = s;
      return pending.promise;
    });
    const { result, unmount } = renderHook(() => useKanbanLoad(load, 0));
    unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => {
      pending.resolve('too late');
    });
    expect(result.current.status).toBe('loading');
  });
});

describe('useKanbanSave', () => {
  test('is busy while the operation runs, then idle', async () => {
    const pending = deferred();
    const { result } = renderHook(() => useKanbanSave());
    let running;
    act(() => {
      running = result.current.run(() => pending.promise);
    });
    expect(result.current.busy).toBe(true);
    expect(result.current.lock.current).toBe(true);
    await act(async () => {
      pending.resolve();
      await running;
    });
    expect(result.current.busy).toBe(false);
    expect(result.current.lock.current).toBe(false);
    expect(result.current.error).toBe('');
  });

  test('a failure sets the error and releases the lock', async () => {
    const { result } = renderHook(() => useKanbanSave());
    await act(async () => {
      await result.current.run(async () => {
        throw new Error('Could not save');
      });
    });
    expect(result.current.error).toBe('Could not save');
    expect(result.current.busy).toBe(false);
    expect(result.current.lock.current).toBe(false);
  });

  test('a second save while one is running is ignored', async () => {
    const pending = deferred();
    const first = vi.fn(() => pending.promise);
    const second = vi.fn();
    const { result } = renderHook(() => useKanbanSave());
    let running;
    act(() => {
      running = result.current.run(first);
    });
    await act(async () => {
      await result.current.run(second);
    });
    expect(second).not.toHaveBeenCalled();
    await act(async () => {
      pending.resolve();
      await running;
    });
  });

  test('starting a new save clears the old error, and setError can set one', async () => {
    const { result } = renderHook(() => useKanbanSave());
    act(() => result.current.setError('Old problem'));
    expect(result.current.error).toBe('Old problem');
    await act(async () => {
      await result.current.run(async () => {});
    });
    expect(result.current.error).toBe('');
  });
});

describe('useKanbanDialog', () => {
  function Demo() {
    const ref = useDialog();
    return (
      <dialog ref={ref}>
        <button type="button">Inside</button>
      </dialog>
    );
  }

  function Host() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>Open</button>
        <button type="button" onClick={() => setOpen(false)}>Close</button>
        {open && <Demo />}
      </>
    );
  }

  test('opens the dialog as a modal and stops the page scrolling behind it', () => {
    document.body.style.overflow = 'auto';
    const { container, unmount } = render(<Demo />);
    expect(container.querySelector('dialog')).toHaveAttribute('open');
    expect(document.body.style.overflow).toBe('hidden');
    unmount();
    expect(document.body.style.overflow).toBe('auto'); // restored
  });

  test('returns focus to the button that opened it', () => {
    const { getByText } = render(<Host />);
    const opener = getByText('Open');
    opener.focus();
    act(() => opener.click());
    expect(document.querySelector('dialog')).toHaveAttribute('open');
    act(() => getByText('Close').click());
    expect(document.querySelector('dialog')).toBeNull();
    expect(opener).toHaveFocus();
  });
});
