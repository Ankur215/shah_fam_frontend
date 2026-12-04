import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import HelpPage from './HelpPage';

function renderHelp(accessPages, handlers = {}) {
  const props = { onOpenSection: jest.fn(), onOpenAccess: jest.fn(), onOpenSharing: jest.fn(), ...handlers };
  render(<HelpPage accessPages={accessPages} {...props} />);
  return props;
}

test('shows which sections this account can open, and opens them', async () => {
  const { onOpenSection } = renderHelp(['family', 'notes']);
  expect(screen.getByRole('heading', { name: 'How this site works' })).toBeInTheDocument();

  const family = screen.getByRole('heading', { name: 'Family' }).closest('article');
  expect(within(family).getByText('You can open')).toBeInTheDocument();
  const medical = screen.getByRole('heading', { name: 'Medical' }).closest('article');
  expect(within(medical).getByText('Ask your super admin')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Open Medical' })).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Open Reminders' }));
  expect(onOpenSection).toHaveBeenCalledWith('Reminders');
  await userEvent.click(screen.getByRole('button', { name: 'Open Family' }));
  expect(onOpenSection).toHaveBeenCalledWith('family');
});

test('Gifts & Giving opens with either gifts or charity access', () => {
  renderHelp(['charity']);
  expect(screen.getByRole('button', { name: 'Open Gifts & Giving' })).toBeInTheDocument();
});

test('links to Sharing and Your access, and answers common questions', async () => {
  const { onOpenSharing, onOpenAccess } = renderHelp(['family']);
  await userEvent.click(screen.getByRole('button', { name: 'Open Sharing' }));
  expect(onOpenSharing).toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'See Your access' }));
  expect(onOpenAccess).toHaveBeenCalled();

  await userEvent.click(screen.getByText('Why can’t I edit something?'));
  expect(screen.getByText(/shared with you to view only/i)).toBeVisible();
});
