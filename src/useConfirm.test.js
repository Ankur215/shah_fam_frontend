import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import FormDialog from './FormDialog';
import useConfirm from './useConfirm';
import { answerConfirmation } from './confirmTestHelpers';

// A dialog with a delete button that asks first, like the app's edit dialogs.
function EditDialog({ onAnswer, onClose = jest.fn() }) {
  const [confirm, confirmDialog] = useConfirm();
  const [isOpen, setIsOpen] = useState(true);
  if (!isOpen) return null;
  return <FormDialog title="Edit Rent" onClose={() => { setIsOpen(false); onClose(); }}>
    <button type="button" onClick={async () => onAnswer(await confirm({
      title: 'Delete “Rent”?', message: 'This cannot be undone.', confirmLabel: 'Delete',
    }))}>Delete Rent</button>
    {confirmDialog}
  </FormDialog>;
}

test('confirm resolves true when the person confirms and false when they cancel', async () => {
  const onAnswer = jest.fn();
  render(<EditDialog onAnswer={onAnswer} />);

  fireEvent.click(screen.getByRole('button', { name: 'Delete Rent' }));
  const question = await answerConfirmation('Delete “Rent”?', 'Delete');
  expect(question).toHaveTextContent('This cannot be undone.');
  await waitFor(() => expect(onAnswer).toHaveBeenLastCalledWith(true));
  expect(screen.queryByRole('dialog', { name: 'Delete “Rent”?' })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Delete Rent' }));
  await answerConfirmation('Delete “Rent”?', 'Cancel');
  await waitFor(() => expect(onAnswer).toHaveBeenLastCalledWith(false));
});

test('Escape closes only the question, not the dialog it was asked from', async () => {
  const onAnswer = jest.fn();
  const onClose = jest.fn();
  render(<EditDialog onAnswer={onAnswer} onClose={onClose} />);

  fireEvent.click(screen.getByRole('button', { name: 'Delete Rent' }));
  await screen.findByRole('dialog', { name: 'Delete “Rent”?' });
  fireEvent.keyDown(document, { key: 'Escape' });

  await waitFor(() => expect(onAnswer).toHaveBeenCalledWith(false));
  expect(screen.queryByRole('dialog', { name: 'Delete “Rent”?' })).toBeNull();
  expect(screen.getByRole('dialog', { name: 'Edit Rent' })).toBeInTheDocument();
  expect(onClose).not.toHaveBeenCalled();

  // With the question gone, Escape reaches the dialog again.
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(onClose).toHaveBeenCalled();
});
