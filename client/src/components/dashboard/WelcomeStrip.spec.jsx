// Tests for WelcomeStrip: default and custom greeting, and the children slot.
import { render, screen } from '@testing-library/react';
import WelcomeStrip from './WelcomeStrip';

describe('WelcomeStrip', () => {
  test('greets the user with the default "Welcome back"', () => {
    render(<WelcomeStrip userName="Laura" statusLine="All good" />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Welcome back, Laura');
    expect(screen.getByText('All good')).toBeInTheDocument();
  });

  test('uses a custom greeting', () => {
    render(<WelcomeStrip greeting="Welcome" userName="Laura" statusLine="x" />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Welcome, Laura');
  });

  test('renders children in the top-right slot', () => {
    render(<WelcomeStrip userName="L" statusLine="x"><button type="button">Slot</button></WelcomeStrip>);
    expect(screen.getByRole('button', { name: 'Slot' })).toBeInTheDocument();
  });
});
