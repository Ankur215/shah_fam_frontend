// Asks a yes/no question in the app's ConfirmDialog instead of the browser's
// window.confirm, which cannot be styled, ignores the app's theme and is
// blocked in some installed (home-screen) apps.
//
//   const [confirm, confirmDialog] = useConfirm();
//   if (!(await confirm({ title: 'Delete “Rent”?', message: 'This cannot be undone.', confirmLabel: 'Delete' }))) return;
//   ...
//   return <>{...}{confirmDialog}</>;
//
// `confirm` resolves true when the person confirms and false when they cancel.
// Questions are destructive (a red button) unless `danger: false` is passed.
import { useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import ConfirmDialog from './ConfirmDialog';

export default function useConfirm() {
  const [question, setQuestion] = useState(null);

  const confirm = useCallback(({ title, message = null, confirmLabel, danger = true }) => new Promise((resolve) => {
    setQuestion({ title, message, confirmLabel, danger, resolve });
  }), []);

  function answer(isConfirmed) {
    question.resolve(isConfirmed);
    setQuestion(null);
  }

  // A portal keeps the dialog above whatever opened it, even another dialog.
  const confirmDialog = question && createPortal(
    <ConfirmDialog title={question.title} confirmLabel={question.confirmLabel} danger={question.danger}
      onConfirm={() => answer(true)} onClose={() => answer(false)}>
      {typeof question.message === 'string' ? <p>{question.message}</p> : question.message}
    </ConfirmDialog>,
    document.body,
  );

  return [confirm, confirmDialog];
}
