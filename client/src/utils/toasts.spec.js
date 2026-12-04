// Tests for the two toast helpers: utils/toasts.js (notify -> "kardex:toast") and utils/toast.js
// (showToast -> "toast"). They only send a browser event; ToastHost components display it.
import { TOAST_EVENT, notify } from './toasts.js';
import { showToast } from './toast.js';

function capture(name) {
  const events = [];
  const listener = (event) => events.push(event.detail);
  window.addEventListener(name, listener);
  return { events, stop: () => window.removeEventListener(name, listener) };
}

describe('notify', () => {
  test('sends a kardex:toast event with the message and a default "success" type', () => {
    const { events, stop } = capture(TOAST_EVENT);
    notify('Saved');
    notify('Careful', 'info');
    stop();
    expect(TOAST_EVENT).toBe('kardex:toast');
    expect(events).toEqual([
      { message: 'Saved', type: 'success' },
      { message: 'Careful', type: 'info' },
    ]);
  });

  test('turns the message into text and ignores an empty one', () => {
    const { events, stop } = capture(TOAST_EVENT);
    notify(42);
    notify('');
    notify(undefined);
    stop();
    expect(events).toEqual([{ message: '42', type: 'success' }]);
  });
});

describe('showToast', () => {
  test('sends a toast event with a new id each time and a default "info" type', () => {
    const { events, stop } = capture('toast');
    const first = showToast('Hello');
    const second = showToast('Oops', 'error');
    stop();
    expect(second).toBe(first + 1);
    expect(events).toEqual([
      { id: first, message: 'Hello', type: 'info' },
      { id: second, message: 'Oops', type: 'error' },
    ]);
  });
});
