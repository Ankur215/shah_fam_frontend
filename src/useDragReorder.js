// Reordering a list by dragging a handle, with a mouse, pen or finger (pointer
// events), or with the arrow keys while the handle has focus. `ids` are the
// rows that can move, top to bottom; `onReorder(newIds)` gets their new order.
// Each handle (from handleProps) sits inside its row's `.nr-line`, which is
// measured when a drag starts.
import { useRef, useState } from 'react';

function moved(ids, id, index) {
  const rest = ids.filter((other) => other !== id);
  rest.splice(index, 0, id);
  return rest;
}

export default function useDragReorder(ids, onReorder) {
  // { id, index }: the row being dragged and where it would land among the others.
  const [drag, setDrag] = useState(null);
  const current = useRef(null);

  function start(event, id) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    // The handle is not a swipe (SwipeRow) or a text selection.
    event.preventDefault();
    event.stopPropagation();
    const list = event.currentTarget.closest('ul');
    // The other rows' middles: the row lands after every middle above the pointer.
    const middles = [...list.querySelectorAll('[data-reorder-id]')]
      .filter((handle) => Number(handle.dataset.reorderId) !== id)
      .map((handle) => {
        const box = handle.closest('.nr-line').getBoundingClientRect();
        return box.top + box.height / 2;
      });
    const from = ids.indexOf(id);
    current.current = { id, index: from };
    setDrag({ id, index: from });

    function move(moveEvent) {
      const index = middles.filter((middle) => middle < moveEvent.clientY).length;
      if (index === current.current.index) return;
      current.current.index = index;
      setDrag({ id, index });
    }
    function end(endEvent) {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      const { index } = current.current;
      current.current = null;
      setDrag(null);
      if (endEvent.type === 'pointerup' && index !== from) onReorder(moved(ids, id, index));
    }
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  function keyDown(event, id) {
    const offset = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!offset) return;
    event.preventDefault();
    const index = ids.indexOf(id) + offset;
    if (index >= 0 && index < ids.length) onReorder(moved(ids, id, index));
  }

  // Props for the drag handle of row `id`; `name` says which row it moves.
  function handleProps(id, name) {
    return {
      'data-reorder-id': id,
      'aria-label': `Reorder ${name} (drag, or use the arrow keys)`,
      title: 'Drag to reorder',
      onPointerDown: (event) => start(event, id),
      onKeyDown: (event) => keyDown(event, id),
    };
  }

  // Where the dragged row would land: before `beforeId`, or after `afterId` at the end.
  const rest = drag ? ids.filter((other) => other !== drag.id) : [];
  const drop = drag && (drag.index < rest.length ? { beforeId: rest[drag.index] } : { afterId: rest.at(-1) });
  return { draggingId: drag?.id ?? null, drop, handleProps };
}
