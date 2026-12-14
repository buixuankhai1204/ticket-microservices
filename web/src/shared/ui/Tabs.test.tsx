import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Tabs } from './Tabs';

function TwoTabs() {
  const [value, setValue] = useState('unknown');
  return (
    <Tabs
      label="Sections"
      value={value}
      onChange={setValue}
      tabs={[
        { value: 'form', label: 'Form', content: <input aria-label="Name" /> },
        { value: 'history', label: 'History', content: <p>Changes</p> },
      ]}
    />
  );
}

describe('Tabs', () => {
  it('moves with the arrow keys, mounts a panel on first visit and keeps it', async () => {
    render(<TwoTabs />);
    const user = userEvent.setup();

    expect(screen.queryByText('Changes')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Name'), 'typed');
    await user.click(screen.getByRole('tab', { name: 'Form' }));
    await user.keyboard('{ArrowRight}');

    expect(screen.getByRole('tab', { name: 'History' })).toHaveFocus();
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Changes');

    await user.keyboard('{ArrowRight}');

    expect(screen.getByRole('tab', { name: 'Form' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByLabelText('Name')).toHaveValue('typed');
  });
});
