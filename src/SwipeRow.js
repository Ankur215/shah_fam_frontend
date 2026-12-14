import { useRef, useState } from 'react';
import './SwipeRow.css';

// How far a finger must move sideways before the row starts to follow it, and
// how much more sideways than up-and-down the move must be. Anything else is
// treated as scrolling the page.
const START_DISTANCE = 10;
const SIDEWAYS_RATIO = 1.5;

// How far the row must be dragged before letting go runs the action: about a
// third of the row, but never less than 60px or more than 140px.
export function swipeThreshold(width) {
  return Math.max(60, Math.min(width * 0.35, 140));
}

// Dragging while typing should move the text cursor, not the row. Only the
// nearest contenteditable counts: a notebook's reminder list is a
// non-editable island inside its editable text.
function isEditing(target) {
  if (!target?.closest) return false;
  if (target.closest('input:focus, textarea:focus')) return true;
  const editable = target.closest('[contenteditable]');
  return Boolean(editable) && editable.getAttribute('contenteditable') !== 'false';
}

// A list row that can be swiped on a touch screen: to the right to run
// `right.run`, to the left to run `left.run`. Each action is
// `{ label, tone, run }`; `tone` picks the colour shown behind the row
// (complete, favorite, archive or delete).
//
// Swiping is only a shortcut: every action also has a button in the row, so
// mouse, keyboard and screen reader users lose nothing. That is why the colour
// behind the row is hidden from screen readers.
export default function SwipeRow({ as: Tag = 'li', className = '', right, left, disabled = false, children, ...rest }) {
  const [{ offset, threshold }, setSwipe] = useState({ offset: 0, threshold: 0 });
  const drag = useRef(null);
  const justSwiped = useRef(false);
  const active = !disabled && Boolean(right || left);

  function reset() {
    drag.current = null;
    setSwipe({ offset: 0, threshold: 0 });
  }

  function onPointerDown(event) {
    rest.onPointerDown?.(event);
    // A swipe does not always end in a click, so forget the last one here.
    justSwiped.current = false;
    if (!active || (event.pointerType !== 'touch' && event.pointerType !== 'pen') || isEditing(event.target)) return;
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      width: event.currentTarget.getBoundingClientRect().width,
      swiping: false,
    };
  }

  function onPointerMove(event) {
    rest.onPointerMove?.(event);
    const state = drag.current;
    if (!state || event.pointerId !== state.id) return;
    const dx = event.clientX - state.x;
    const dy = event.clientY - state.y;
    if (!state.swiping) {
      if (Math.abs(dy) > START_DISTANCE && Math.abs(dy) >= Math.abs(dx)) {
        // The person is scrolling the list.
        drag.current = null;
        return;
      }
      if (Math.abs(dx) <= START_DISTANCE || Math.abs(dx) <= Math.abs(dy) * SIDEWAYS_RATIO) return;
      state.swiping = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    // The row only moves in a direction that has an action.
    setSwipe({ offset: (dx > 0 && right) || (dx < 0 && left) ? dx : 0, threshold: swipeThreshold(state.width) });
  }

  function onPointerUp(event) {
    rest.onPointerUp?.(event);
    const state = drag.current;
    if (!state || event.pointerId !== state.id) return;
    if (state.swiping) {
      justSwiped.current = true;
      const dx = event.clientX - state.x;
      const action = dx > 0 ? right : left;
      if (action && Math.abs(dx) >= swipeThreshold(state.width)) action.run();
    }
    reset();
  }

  function onPointerCancel(event) {
    rest.onPointerCancel?.(event);
    reset();
  }

  // Lifting the finger after a swipe also fires a click on whatever was under
  // it; that click must not open the item.
  function onClickCapture(event) {
    if (!justSwiped.current) return;
    justSwiped.current = false;
    event.preventDefault();
    event.stopPropagation();
  }

  const action = offset > 0 ? right : offset < 0 ? left : null;
  const ready = action && Math.abs(offset) >= threshold;
  const moving = offset !== 0;
  const classes = [className, active && 'swipe-row', moving && 'swipe-row-active'].filter(Boolean).join(' ');
  const style = moving ? { ...rest.style, transform: `translateX(${offset}px)` } : rest.style;

  return <Tag {...rest} className={classes} style={style} onPointerDown={onPointerDown} onPointerMove={onPointerMove}
    onPointerUp={onPointerUp} onPointerCancel={onPointerCancel} onClickCapture={onClickCapture}>
    {children}
    {action && <span aria-hidden="true" data-testid="swipe-hint"
      className={`swipe-hint swipe-hint-${action.tone}${ready ? ' swipe-hint-ready' : ''}`}
      style={offset > 0 ? { left: -offset, width: offset } : { right: offset, width: -offset }}>
      {action.label}
    </span>}
  </Tag>;
}
