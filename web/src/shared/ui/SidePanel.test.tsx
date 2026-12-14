import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { SidePanel } from './SidePanel';

function Opener() {
  const [open, setOpen] = useState(false);
  return (
    <main>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <SidePanel open={open} title="Details" onClose={() => setOpen(false)}>
        <p>Inside</p>
      </SidePanel>
    </main>
  );
}

describe('SidePanel', () => {
  it('gives focus back to what opened it, by Escape or the close button', async () => {
    render(<Opener />);
    const user = userEvent.setup();
    const opener = screen.getByRole('button', { name: 'Open' });

    for (const close of [
      () => user.keyboard('{Escape}'),
      () => user.click(screen.getByRole('button', { name: 'Close' })),
    ]) {
      await user.click(opener);
      expect(screen.getByRole('dialog', { name: 'Details' })).toHaveTextContent(
        'Inside',
      );
      await close();

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(opener).toHaveFocus();
    }
  });
});
