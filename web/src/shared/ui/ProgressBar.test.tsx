import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProgressBar } from './ProgressBar';

describe('ProgressBar', () => {
  it('exposes capacity progress to assistive technology and users', () => {
    render(<ProgressBar label="Tickets sold" value={6} max={10} />);

    expect(
      screen.getByRole('progressbar', { name: 'Tickets sold' }),
    ).toHaveAttribute('value', '6');
    expect(screen.getByRole('progressbar')).toHaveAttribute('max', '10');
    expect(screen.getByText('6 / 10')).toBeInTheDocument();
  });

  it('renders empty and bounded progress when capacity is invalid or exceeded', () => {
    const { rerender } = render(
      <ProgressBar label="Tickets sold" value={5} max={0} />,
    );

    expect(screen.getByRole('progressbar')).toHaveAttribute('value', '0');
    expect(screen.getByText('0 / 0')).toBeInTheDocument();

    rerender(<ProgressBar label="Tickets sold" value={12} max={10} />);

    expect(screen.getByRole('progressbar')).toHaveAttribute('value', '10');
    expect(screen.getByText('10 / 10')).toBeInTheDocument();
  });
});
