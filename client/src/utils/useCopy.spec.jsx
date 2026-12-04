// Tests for utils/useCopy.js: copying text to the clipboard and the notice it reports.
import { act, renderHook } from '@testing-library/react';
import useCopy from './useCopy.js';

function setClipboard(value) {
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true });
}

afterEach(() => setClipboard(undefined));

describe('useCopy', () => {
  test('starts with an empty notice', () => {
    const { result } = renderHook(() => useCopy());
    expect(result.current[0]).toEqual({ text: '', error: false });
  });

  test('copies the text and says "<label> copied."', async () => {
    const writeText = vi.fn().mockResolvedValue();
    setClipboard({ writeText });
    const { result } = renderHook(() => useCopy());
    await act(async () => {
      await result.current[1]('hello', 'Prompt');
    });
    expect(writeText).toHaveBeenCalledWith('hello');
    expect(result.current[0]).toEqual({ text: 'Prompt copied.', error: false });
  });

  test('reports an error when the browser refuses', async () => {
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) });
    const { result } = renderHook(() => useCopy());
    await act(async () => {
      await result.current[1]('hello', 'Prompt');
    });
    expect(result.current[0].error).toBe(true);
    expect(result.current[0].text).toMatch(/Could not copy/);
  });

  test('reports an error when there is no clipboard at all', async () => {
    setClipboard(undefined);
    const { result } = renderHook(() => useCopy());
    await act(async () => {
      await result.current[1]('hello', 'Prompt');
    });
    expect(result.current[0].error).toBe(true);
  });
});
