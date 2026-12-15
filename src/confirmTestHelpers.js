// Test helper: answers a question asked with useConfirm by clicking one of
// its buttons, as a person would.
import { fireEvent, screen, within } from '@testing-library/react';

export async function answerConfirmation(title, buttonName) {
  const dialog = await screen.findByRole('dialog', { name: title });
  fireEvent.click(within(dialog).getByRole('button', { name: buttonName }));
  return dialog;
}
