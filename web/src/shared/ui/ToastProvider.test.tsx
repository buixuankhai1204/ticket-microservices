import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from './toast';
import { ToastProvider } from './ToastProvider';

function Saver() {
  const toast = useToast();
  return <button onClick={() => toast('Saved.')}>Save</button>;
}

const wait = (milliseconds: number) =>
  act(() => vi.advanceTimersByTime(milliseconds));

describe('toasts', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('stay while they are being read', () => {
    render(
      <ToastProvider>
        <Saver />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    fireEvent.mouseEnter(screen.getByText('Saved.'));
    fireEvent.focus(screen.getByRole('button', { name: 'Dismiss' }));
    wait(60_000);
    fireEvent.mouseLeave(screen.getByText('Saved.').parentElement as Element);
    wait(60_000);
    expect(screen.getByText('Saved.')).toBeInTheDocument();

    fireEvent.blur(screen.getByRole('button', { name: 'Dismiss' }));
    wait(6_000);
    expect(screen.queryByText('Saved.')).not.toBeInTheDocument();
  });
});
