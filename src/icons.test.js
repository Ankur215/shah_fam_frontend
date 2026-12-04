import { fireEvent, render, screen } from '@testing-library/react';
import { ActionIconButton } from './icons';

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
