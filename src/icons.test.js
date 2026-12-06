import { fireEvent, render, screen } from '@testing-library/react';
import { ActionIconButton, BadgeGlyph, TabIcon } from './icons';

test.each(['edit', 'delete'])('renders an accessible %s icon action', (action) => {
  const onClick = jest.fn();
  render(<ActionIconButton action={action} label={`${action} record`} onClick={onClick} />);
  const button = screen.getByRole('button', { name: `${action} record` });
  expect(button).toHaveAttribute('title', `${action} record`);
  expect(button.textContent).toBe('');
  expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  fireEvent.click(button);
  expect(onClick).toHaveBeenCalledTimes(1);
});

test('preserves visible busy feedback and disables the action', () => {
  const onClick = jest.fn();
  render(<ActionIconButton action="delete" label="Delete record" status="Deleting…" disabled onClick={onClick} />);
  const button = screen.getByRole('button', { name: 'Delete record' });
  expect(button).toBeDisabled();
  expect(screen.getByRole('status')).toHaveTextContent('Deleting…');
  fireEvent.click(button);
  expect(onClick).not.toHaveBeenCalled();
});

test('the gift and house glyphs are drawn as SVG in badges and tabs; others stay text', () => {
  const { container: gift } = render(<span><BadgeGlyph glyph="🎁" /></span>);
  expect(gift.querySelector('svg')).not.toBeNull();
  expect(gift).not.toHaveTextContent('🎁');
  const { container: tab } = render(<TabIcon glyph="🎁" color="orange" />);
  expect(tab.querySelector('.tab-icon-svg svg')).not.toBeNull();
  const { container: text } = render(<span><BadgeGlyph glyph="✎" /></span>);
  expect(text.querySelector('svg')).toBeNull();
  expect(text).toHaveTextContent('✎');
});
