// Test helpers for swiping a SwipeRow with a finger. Only test files import
// this.
import { fireEvent } from '@testing-library/react';

// jsdom has no PointerEvent, so the events would lose their position and
// pointer type. This stand-in carries both.
if (typeof window.PointerEvent === 'undefined') {
  class TestPointerEvent extends MouseEvent {
    constructor(type, init = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.pointerType = init.pointerType ?? 'mouse';
    }
  }
  window.PointerEvent = TestPointerEvent;
}

// Drags `row` sideways by `dx` (and down by `dy`) and lets go. In jsdom rows
// have no width, so the smallest threshold (60px) applies.
export function swipe(row, dx, { dy = 0, pointerType = 'touch' } = {}) {
  const at = (x, y) => ({ pointerId: 1, pointerType, clientX: x, clientY: y, bubbles: true });
  fireEvent.pointerDown(row, at(100, 100));
  fireEvent.pointerMove(row, at(100 + dx / 2, 100 + dy / 2));
  fireEvent.pointerMove(row, at(100 + dx, 100 + dy));
  fireEvent.pointerUp(row, at(100 + dx, 100 + dy));
}
