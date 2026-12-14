import { fireEvent, render, screen } from '@testing-library/react';
import SwipeRow, { swipeThreshold } from './SwipeRow';
import { swipe } from './swipeTestHelpers';

function renderRow(props = {}) {
  const right = { label: 'Complete', tone: 'complete', run: jest.fn() };
  const left = { label: 'Trash', tone: 'delete', run: jest.fn() };
  const onOpen = jest.fn();
  render(<ul><SwipeRow right={right} left={left} data-testid="row" {...props}>
    <button type="button" onClick={onOpen}>Open</button>
  </SwipeRow></ul>);
  return { row: screen.getByTestId('row'), right, left, onOpen };
}

const at = (x, y = 100) => ({ pointerId: 1, pointerType: 'touch', clientX: x, clientY: y });

test('swiping right past the threshold runs the right action only', () => {
  const { row, right, left } = renderRow();
  swipe(row, 90);
  expect(right.run).toHaveBeenCalledTimes(1);
  expect(left.run).not.toHaveBeenCalled();
});

test('swiping left past the threshold runs the left action only', () => {
  const { row, right, left } = renderRow();
  swipe(row, -90);
  expect(left.run).toHaveBeenCalledTimes(1);
  expect(right.run).not.toHaveBeenCalled();
});

test('a short swipe snaps back without running anything', () => {
  const { row, right, left } = renderRow();
  swipe(row, 40);
  swipe(row, -40);
  expect(right.run).not.toHaveBeenCalled();
  expect(left.run).not.toHaveBeenCalled();
  expect(row).not.toHaveStyle({ transform: 'translateX(40px)' });
});

test('scrolling up and down is not a swipe', () => {
  const { row, right, left } = renderRow();
  swipe(row, 80, { dy: 200 });
  expect(right.run).not.toHaveBeenCalled();
  expect(left.run).not.toHaveBeenCalled();
});

test('a mouse drag is not a swipe, so desktop text selection is untouched', () => {
  const { row, right } = renderRow();
  swipe(row, 120, { pointerType: 'mouse' });
  expect(right.run).not.toHaveBeenCalled();
});

test('a disabled row (view only or busy) does not swipe', () => {
  const { row, right, left } = renderRow({ disabled: true });
  swipe(row, 120);
  swipe(row, -120);
  expect(right.run).not.toHaveBeenCalled();
  expect(left.run).not.toHaveBeenCalled();
  expect(row).not.toHaveClass('swipe-row');
});

test('a direction without an action does not move or run', () => {
  const { row, right } = renderRow({ left: null });
  swipe(row, -120);
  expect(right.run).not.toHaveBeenCalled();
});

test('while dragging, the row follows the finger and shows what letting go will do', () => {
  const { row } = renderRow();
  fireEvent.pointerDown(row, at(100));
  fireEvent.pointerMove(row, at(130));
  expect(row).toHaveClass('swipe-row-active');
  expect(row).toHaveStyle({ transform: 'translateX(30px)' });
  expect(screen.getByTestId('swipe-hint')).toHaveTextContent('Complete');
  expect(screen.getByTestId('swipe-hint')).not.toHaveClass('swipe-hint-ready');
  fireEvent.pointerMove(row, at(30));
  expect(screen.getByTestId('swipe-hint')).toHaveTextContent('Trash');
  expect(screen.getByTestId('swipe-hint')).toHaveClass('swipe-hint-delete', 'swipe-hint-ready');
  fireEvent.pointerCancel(row, at(30));
  expect(row).not.toHaveClass('swipe-row-active');
  expect(screen.queryByTestId('swipe-hint')).not.toBeInTheDocument();
});

test('the click that follows a swipe does not open the item, but the next tap does', () => {
  const { row, onOpen } = renderRow();
  swipe(row, 90);
  fireEvent.click(screen.getByRole('button', { name: 'Open' }));
  expect(onOpen).not.toHaveBeenCalled();
  fireEvent.pointerDown(row, at(100));
  fireEvent.pointerUp(row, at(100));
  fireEvent.click(screen.getByRole('button', { name: 'Open' }));
  expect(onOpen).toHaveBeenCalledTimes(1);
});

test('dragging inside a text box being edited moves the cursor, not the row', () => {
  const right = { label: 'Complete', tone: 'complete', run: jest.fn() };
  render(<ul><SwipeRow right={right} data-testid="row"><input aria-label="Title" /></SwipeRow></ul>);
  const input = screen.getByRole('textbox', { name: 'Title' });
  input.focus();
  swipe(input, 120);
  expect(right.run).not.toHaveBeenCalled();
});

test('the threshold is about a third of the row, between 60 and 140 pixels', () => {
  expect(swipeThreshold(0)).toBe(60);
  expect(swipeThreshold(300)).toBe(105);
  expect(swipeThreshold(1000)).toBe(140);
});

test('rich text being edited does not swipe, but a non-editable list inside it does', () => {
  const inText = { label: 'Complete', tone: 'complete', run: jest.fn() };
  const inList = { label: 'Complete', tone: 'complete', run: jest.fn() };
  render(<div contentEditable suppressContentEditableWarning>
    <SwipeRow as="p" right={inText} data-testid="text">Notes</SwipeRow>
    <section contentEditable={false}><ul><SwipeRow right={inList} data-testid="row">Refill</SwipeRow></ul></section>
  </div>);
  swipe(screen.getByTestId('text'), 120);
  expect(inText.run).not.toHaveBeenCalled();
  swipe(screen.getByTestId('row'), 120);
  expect(inList.run).toHaveBeenCalledTimes(1);
});
