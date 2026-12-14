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

test('Gifts & Charity opens with either gifts or charity access', () => {
  renderHelp(['charity']);
  expect(screen.getByRole('button', { name: 'Open Gifts & Charity' })).toBeInTheDocument();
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

test('explains reminder quick-add, note recovery, and theme previews', async () => {
  renderHelp(['notes']);
  await userEvent.click(screen.getByText('How do I add a reminder?'));
  expect(screen.getByText(/In Today, All or Flagged, choose a list/i)).toBeVisible();
  await userEvent.click(screen.getByText('What if I forget a note password?'));
  expect(screen.getByText(/recovery key.*replaces the old one/i)).toBeVisible();
  await userEvent.click(screen.getByText('How do I change the family name or colors?'));
  expect(screen.getByText(/Leaving Settings without saving cancels the preview/i)).toBeVisible();
});

test('answers notebook questions, and the Notes and Reminders ones while those tabs are on', () => {
  renderHelp(['notes']);
  expect(screen.getByText('How do I star or copy a notebook?')).toBeInTheDocument();
  expect(screen.getByText('Who sees the reminders in a shared notebook?')).toBeInTheDocument();
  expect(screen.getByText('Where did a deleted notebook or reminder go?')).toBeInTheDocument();
  expect(screen.getByText(/choose \+ Reminder List/)).toBeInTheDocument();
  expect(screen.queryByText(/Choose Sections › Reminders section/)).not.toBeInTheDocument();
  expect(screen.getByText('What if I forget a note password?')).toBeInTheDocument();
});
