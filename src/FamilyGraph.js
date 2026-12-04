import { useEffect, useMemo, useRef, useState } from 'react';
import EmptyState from './EmptyState';
import './FamilyGraph.css';
import { FamilyGraphPanel, RelationPicker, birthdayText } from './FamilyGraphPanel';
import { buildFamilyIndex, directRelatives, lineageIds, relationshipText } from './kinship';
import { daysUntilBirthday, memberFullName, memberInitials, memberYears } from './members';
import PerspectivePicker from './PerspectivePicker';

const NODE_WIDTH = 110;
const NODE_GAP = 16;
const NODE_HEIGHT = 92;
const ROW_GAP = 80;
const GRAPH_MARGIN = 8;
const GRAPH_TOP = 40;

function getRelationshipOrder(member) {
  const relationship = (member.relationship || '').toLocaleLowerCase();
  if (relationship === 'self') return 0;
  if (
    ['sibling', 'brother', 'sister', 'brother-in-law', 'sister-in-law'].includes(
      relationship
    )
  ) {
    return 1;
  }
  if (relationship === 'spouse') return 2;
  return 3;
}

function getParentBranchOrder(members) {
  const relationships = new Set(
    members.map((member) => (member.relationship || '').toLocaleLowerCase())
  );
  if (relationships.has('spouse')) return 0;
  if (relationships.has('self')) return 1;
  return 2;
}

function compareParentIds(firstIds, secondIds) {
  const sharedLength = Math.min(firstIds.length, secondIds.length);
  for (let index = 0; index < sharedLength; index += 1) {
    if (firstIds[index] !== secondIds[index]) {
      return firstIds[index] - secondIds[index];
    }
  }
  return firstIds.length - secondIds.length;
}

function createFamilyGraph(members) {
  const memberById = new Map(members.map((member) => [member.id, member]));
  const rootById = new Map(members.map((member) => [member.id, member.id]));

  function findRoot(memberId) {
    const rootId = rootById.get(memberId);
    if (rootId !== memberId) {
      rootById.set(memberId, findRoot(rootId));
    }
    return rootById.get(memberId);
  }

  function joinSpouses(firstId, secondId) {
    if (!rootById.has(firstId) || !rootById.has(secondId)) return;
    const firstRoot = findRoot(firstId);
    const secondRoot = findRoot(secondId);
    if (firstRoot !== secondRoot) rootById.set(secondRoot, firstRoot);
  }

  members.forEach((member) => {
    (member.spouseIds || []).forEach((spouseId) => joinSpouses(member.id, spouseId));
  });

  const unitsById = new Map();
  const unitIdByMemberId = new Map();
  members.forEach((member) => {
    const unitId = findRoot(member.id);
    unitIdByMemberId.set(member.id, unitId);
    if (!unitsById.has(unitId)) {
      unitsById.set(unitId, { id: unitId, members: [], parentUnitIds: new Set() });
    }
    unitsById.get(unitId).members.push(member);
  });

  const units = [...unitsById.values()];
  units.forEach((unit) => {
    unit.members.sort((first, second) =>
      memberFullName(first).localeCompare(memberFullName(second))
    );
    unit.members.forEach((member) => {
      (member.parentIds || []).forEach((parentId) => {
        const parentUnitId = unitIdByMemberId.get(parentId);
        if (parentUnitId !== undefined && parentUnitId !== unit.id) {
          unit.parentUnitIds.add(parentUnitId);
        }
      });
    });
  });

  const generationByUnitId = new Map();
  function getGeneration(unitId, visited = new Set()) {
    if (generationByUnitId.has(unitId)) return generationByUnitId.get(unitId);
    if (visited.has(unitId)) return 0;

    const nextVisited = new Set(visited);
    nextVisited.add(unitId);
    const unit = unitsById.get(unitId);
    const parentGenerations = [...unit.parentUnitIds].map((parentUnitId) =>
      getGeneration(parentUnitId, nextVisited)
    );
    const generation = parentGenerations.length
      ? Math.max(...parentGenerations) + 1
      : 0;
    generationByUnitId.set(unitId, generation);
    return generation;
  }

  const unitsByGeneration = new Map();
  units.forEach((unit) => {
    const generation = getGeneration(unit.id);
    if (!unitsByGeneration.has(generation)) unitsByGeneration.set(generation, []);
    unitsByGeneration.get(generation).push(unit);
  });

  const generationRows = [...unitsByGeneration.entries()]
    .sort(([first], [second]) => first - second)
    .map(([generation, rowUnits]) => ({
      generation,
      units: rowUnits,
      members: [],
      cardHeight: NODE_HEIGHT,
    }));

  const childBranchOrderByParentUnitId = new Map();
  const membersByParentKey = new Map();
  const getParentIds = (member) =>
    [...new Set(member.parentIds || [])].sort((a, b) => a - b);
  members.forEach((member) => {
    const parentIds = getParentIds(member);
    if (parentIds.length === 0) return;
    const parentKey = parentIds.join(',');
    if (!membersByParentKey.has(parentKey)) membersByParentKey.set(parentKey, []);
    membersByParentKey.get(parentKey).push(member);
  });
  const branchOrderByParentKey = new Map(
    [...membersByParentKey].map(([parentKey, branchMembers]) => [
      parentKey,
      getParentBranchOrder(branchMembers),
    ])
  );
  membersByParentKey.forEach((branchMembers, parentKey) => {
    const branchOrder = branchOrderByParentKey.get(parentKey);
    const parentUnitIds = new Set(
      parentKey
        .split(',')
        .map(Number)
        .map((parentId) => unitIdByMemberId.get(parentId))
        .filter((unitId) => unitId !== undefined)
    );
    parentUnitIds.forEach((parentUnitId) => {
      const currentOrder = childBranchOrderByParentUnitId.get(parentUnitId);
      if (currentOrder === undefined || branchOrder < currentOrder) {
        childBranchOrderByParentUnitId.set(parentUnitId, branchOrder);
      }
    });
  });

  const compareMembersByBranch = (first, second) => {
    const firstParentIds = getParentIds(first);
    const secondParentIds = getParentIds(second);
    const firstBranchOrder =
      branchOrderByParentKey.get(firstParentIds.join(',')) ?? 2;
    const secondBranchOrder =
      branchOrderByParentKey.get(secondParentIds.join(',')) ?? 2;
    if (firstBranchOrder !== secondBranchOrder) {
      return firstBranchOrder - secondBranchOrder;
    }
    const parentDifference = compareParentIds(firstParentIds, secondParentIds);
    if (parentDifference !== 0) return parentDifference;
    const relationshipDifference =
      getRelationshipOrder(first) - getRelationshipOrder(second);
    if (relationshipDifference !== 0) return relationshipDifference;
    return memberFullName(first).localeCompare(memberFullName(second));
  };
  const getUnitAnchor = (unit) =>
    unit.members
      .filter((member) => getParentIds(member).some((id) => memberById.has(id)))
      .sort(compareMembersByBranch)[0];
  const compareUnits = (first, second) => {
    const firstAnchor = getUnitAnchor(first);
    const secondAnchor = getUnitAnchor(second);
    if (firstAnchor && secondAnchor) {
      return compareMembersByBranch(firstAnchor, secondAnchor) || first.id - second.id;
    }
    if (firstAnchor) return -1;
    if (secondAnchor) return 1;
    const branchDifference =
      (childBranchOrderByParentUnitId.get(first.id) ?? 2) -
      (childBranchOrderByParentUnitId.get(second.id) ?? 2);
    return branchDifference || first.id - second.id;
  };
  const compareMembersInUnit = (first, second) => {
    const firstHasParents = getParentIds(first).some((id) => memberById.has(id));
    const secondHasParents = getParentIds(second).some((id) => memberById.has(id));
    if (firstHasParents !== secondHasParents) {
      return firstHasParents ? -1 : 1;
    }
    return firstHasParents
      ? compareMembersByBranch(first, second)
      : memberFullName(first).localeCompare(memberFullName(second));
  };

  const childrenByParentUnitId = new Map();
  members.forEach((member) => {
    const childUnitId = unitIdByMemberId.get(member.id);
    const parentUnitIds = new Set(
      getParentIds(member)
        .map((parentId) => unitIdByMemberId.get(parentId))
        .filter((parentUnitId) => parentUnitId !== undefined && parentUnitId !== childUnitId)
    );
    parentUnitIds.forEach((parentUnitId) => {
      if (!childrenByParentUnitId.has(parentUnitId)) {
        childrenByParentUnitId.set(parentUnitId, new Set());
      }
      childrenByParentUnitId.get(parentUnitId).add(member.id);
    });
  });

  let nextTop = GRAPH_TOP;
  const memberPositions = new Map();
  const unitLeftById = new Map();
  const unitWidth = (unit) =>
    unit.members.length * NODE_WIDTH + (unit.members.length - 1) * NODE_GAP;
  const placeUnit = (unit, left, top) => {
    unitLeftById.set(unit.id, left);
    unit.members.forEach((member, index) => {
      const memberLeft = left + index * (NODE_WIDTH + NODE_GAP);
      memberPositions.set(member.id, {
        left: memberLeft,
        top,
        centerX: memberLeft + NODE_WIDTH / 2,
        cardHeight: NODE_HEIGHT,
      });
    });
  };
  const updateRowWidth = (row) => {
    row.width = Math.max(
      GRAPH_MARGIN * 2 + NODE_WIDTH,
      ...row.members.map(
        (member) => memberPositions.get(member.id).left + NODE_WIDTH + GRAPH_MARGIN
      )
    );
  };

  generationRows.forEach((row) => {
    row.units.sort(compareUnits);
    row.units.forEach((unit) => {
      unit.members.sort(compareMembersInUnit);
      row.members.push(...unit.members);
    });

    row.top = nextTop;
    let nextLeft = GRAPH_MARGIN;
    row.units.forEach((unit) => {
      placeUnit(unit, nextLeft, row.top);
      nextLeft += unitWidth(unit) + NODE_GAP;
    });
    updateRowWidth(row);
    nextTop += row.cardHeight + ROW_GAP;
  });

  for (let rowIndex = generationRows.length - 2; rowIndex >= 0; rowIndex -= 1) {
    const row = generationRows[rowIndex];
    const placements = row.units
      .map((unit, index) => {
        const childCenters = [...(childrenByParentUnitId.get(unit.id) || [])]
          .map((childId) => memberPositions.get(childId)?.centerX)
          .filter((centerX) => centerX !== undefined);
        const desiredLeft = childCenters.length
          ? childCenters.reduce((total, centerX) => total + centerX, 0) /
              childCenters.length -
            unitWidth(unit) / 2
          : unitLeftById.get(unit.id);
        return { unit, desiredLeft, index };
      })
      .sort(
        (first, second) =>
          first.desiredLeft - second.desiredLeft || first.index - second.index
      );

    let nextLeft = GRAPH_MARGIN;
    row.units = placements.map(({ unit, desiredLeft }) => {
      const left = Math.max(GRAPH_MARGIN, desiredLeft, nextLeft);
      placeUnit(unit, left, row.top);
      nextLeft = left + unitWidth(unit) + NODE_GAP;
      return unit;
    });
    row.members = row.units.flatMap((unit) => unit.members);
    updateRowWidth(row);
  }

  const childrenByParentAndGeneration = new Map();
  members.forEach((member) => {
    const childUnitId = unitIdByMemberId.get(member.id);
    const generation = generationByUnitId.get(childUnitId);
    const parentIds = [...new Set(member.parentIds || [])]
      .filter(
        (parentId) =>
          memberById.has(parentId) &&
          unitIdByMemberId.get(parentId) !== childUnitId
      )
      .sort((first, second) => first - second);
    if (parentIds.length === 0) return;

    const groupKey = `${parentIds.join(',')}:${generation}`;
    if (!childrenByParentAndGeneration.has(groupKey)) {
      childrenByParentAndGeneration.set(groupKey, {
        parentIds,
        generation,
        childMemberIds: [],
      });
    }
    childrenByParentAndGeneration.get(groupKey).childMemberIds.push(member.id);
  });

  const childGroups = [...childrenByParentAndGeneration.values()];
  const childGroupCounts = new Map();
  childGroups.forEach(({ generation }) => {
    childGroupCounts.set(generation, (childGroupCounts.get(generation) || 0) + 1);
  });
  const childGroupIndices = new Map();
  const edges = childGroups.flatMap(
    ({ parentIds, generation, childMemberIds }) => {
      const childPositions = childMemberIds
        .map((childMemberId) => memberPositions.get(childMemberId))
        .sort((first, second) => first.left - second.left);
      const groupIndex = childGroupIndices.get(generation) || 0;
      childGroupIndices.set(generation, groupIndex + 1);
      const branchRatio =
        (groupIndex + 1) / (childGroupCounts.get(generation) + 1);
      const parentUnitIds = new Set(
        parentIds.map((parentId) => unitIdByMemberId.get(parentId))
      );
      const sources =
        parentIds.length > 1 && parentUnitIds.size === 1
          ? (() => {
              const parentPositions = parentIds
                .map((parentId) => memberPositions.get(parentId))
                .filter(Boolean);
              return [
                {
                  id: `unit-${parentUnitIds.values().next().value}`,
                  position: {
                    centerX:
                      parentPositions.reduce(
                        (total, position) => total + position.centerX,
                        0
                      ) / parentPositions.length,
                    top: parentPositions[0].top,
                    cardHeight: parentPositions[0].cardHeight,
                  },
                },
              ];
            })()
          : parentIds.map((parentId) => ({
              id: `member-${parentId}`,
              position: memberPositions.get(parentId),
            }));

      return sources.map(({ id, position }) => {
        const fromX = position.centerX;
        const fromY = position.top + position.cardHeight;
        const toY = childPositions[0].top;
        const branchY = fromY + (toY - fromY) * branchRatio;
        if (childPositions.length === 1) {
          const toX = childPositions[0].centerX;
          return {
            id: `${id}-${childMemberIds[0]}-${generation}`,
            path: `M ${fromX} ${fromY} C ${fromX} ${branchY}, ${toX} ${branchY}, ${toX} ${toY}`,
          };
        }

        const firstChildX = childPositions[0].centerX;
        const lastChildX = childPositions[childPositions.length - 1].centerX;
        const branchStartX = Math.min(fromX, firstChildX);
        const branchEndX = Math.max(fromX, lastChildX);
        const drops = childPositions
          .map((childPosition) => `M ${childPosition.centerX} ${branchY} V ${childPosition.top}`)
          .join(' ');
        return {
          id: `${id}-${generation}`,
          path: `M ${fromX} ${fromY} V ${branchY} H ${branchStartX} H ${branchEndX} ${drops}`,
        };
      });
    }
  );

  const spouseEdges = [];
  members.forEach((member) => {
    (member.spouseIds || []).forEach((spouseId) => {
      if (member.id >= spouseId) return;
      const firstPosition = memberPositions.get(member.id);
      const secondPosition = memberPositions.get(spouseId);
      if (!firstPosition || !secondPosition) return;

      const leftPosition =
        firstPosition.left < secondPosition.left ? firstPosition : secondPosition;
      const rightPosition =
        leftPosition === firstPosition ? secondPosition : firstPosition;
      spouseEdges.push({
        id: `${member.id}-${spouseId}`,
        path: `M ${leftPosition.left + NODE_WIDTH} ${
          leftPosition.top + NODE_HEIGHT / 2
        } H ${rightPosition.left}`,
      });
    });
  });

  return {
    edges,
    memberPositions,
    spouseEdges,
    hasConnections: members.some(
      (member) =>
        (member.parentIds || []).some((id) => memberById.has(id)) ||
        (member.spouseIds || []).some((id) => memberById.has(id))
    ),
    height: Math.max(170, nextTop - ROW_GAP + GRAPH_TOP),
    rows: generationRows,
    width: Math.max(
      GRAPH_MARGIN * 2 + NODE_WIDTH,
      ...generationRows.map((row) => row.width)
    ),
  };
}

const DRAG_THRESHOLD = 6;
const ZOOM_STEPS = [0.5, 0.65, 0.8, 1, 1.25, 1.5];
const BIRTHDAY_SOON_DAYS = 14;
const EDGE_SCROLL_ZONE = 40;

function memberIdAt(x, y) {
  const node = document.elementFromPoint?.(x, y)?.closest?.('[data-member-id]');
  return node ? Number(node.dataset.memberId) : null;
}

function isConnected(index, id) {
  return (index.parents.get(id) || []).length > 0
    || (index.children.get(id) || []).length > 0
    || (index.spouses.get(id) || new Set()).size > 0;
}

// One person's box, in the tree or in the "Not connected yet" tray.
function MemberCard({ member, label, className, style, today, pressed, extraLabel, onPointerDown, onClick }) {
  const years = memberYears(member);
  const birthdayDays = daysUntilBirthday(member, today);
  const birthdaySoon = birthdayDays !== null && birthdayDays <= BIRTHDAY_SOON_DAYS;
  const deceased = member.isDeceased || Boolean(member.dateOfDeath);
  return (
    <button
      type="button"
      className={`family-graph-member-node${deceased ? ' family-graph-member-memory' : ''}${className ? ` ${className}` : ''}`}
      data-member-id={member.id}
      aria-pressed={pressed}
      aria-label={`${memberFullName(member)}, ${label}${deceased ? ', in memory' : ''}${extraLabel || ''}`}
      style={style}
      onPointerDown={onPointerDown}
      onClick={onClick}
    >
      <span className="family-graph-node-top">
        <span className={`family-avatar family-avatar-small${deceased ? ' family-avatar-memory' : ''}`}
          aria-hidden="true">{memberInitials(member)}</span>
        {birthdaySoon && <span className="family-graph-birthday" title={birthdayText(birthdayDays)}
          aria-hidden="true">🎂</span>}
      </span>
      <strong>{memberFullName(member)}</strong>
      <span className="family-graph-node-label" title={label}>{label}</span>
      {years && <span className="family-graph-node-years">{years}</span>}
    </button>
  );
}

function FamilyGraph({
  members, isLoading, isLoadError, onRetry, onManageMembers, labels, meId, onChangeMe,
  canEdit = false, onLink, onUnlink, onEditMember, onAddRelative, focus,
}) {
  const index = useMemo(() => buildFamilyIndex(members), [members]);
  const treeMembers = useMemo(() => members.filter((member) => isConnected(index, member.id)), [members, index]);
  const unconnected = useMemo(() => members.filter((member) => !isConnected(index, member.id)), [members, index]);
  const graph = useMemo(() => createFamilyGraph(treeMembers), [treeMembers]);
  const [selectedId, setSelectedId] = useState(null);
  const [connectFromId, setConnectFromId] = useState(null);
  const [pending, setPending] = useState(null); // { memberId, relatedId } awaiting a relation choice
  const [drag, setDrag] = useState(null); // { fromId, overId, x, y (graph), clientX, clientY }
  const [zoom, setZoom] = useState(1);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const scrollRef = useRef(null);
  const contentRef = useRef(null);
  const pointer = useRef(null);
  const suppressClick = useRef(false);

  const selected = index.byId.get(selectedId) || null;
  const connectFrom = index.byId.get(connectFromId) || null;
  const lineage = useMemo(() => (selected ? lineageIds(index, selected.id) : null), [index, selected]);
  const trimmedQuery = query.trim().toLocaleLowerCase();
  const matches = useMemo(() => (trimmedQuery
    ? members.filter((member) => memberFullName(member).toLocaleLowerCase().includes(trimmedQuery))
    : []), [members, trimmedQuery]);

  useEffect(() => {
    if (selectedId !== null && !index.byId.has(selectedId)) setSelectedId(null);
  }, [index, selectedId]);

  useEffect(() => {
    function onKeyDown(event) {
      if (event.key !== 'Escape' || pending) return;
      if (connectFromId !== null) setConnectFromId(null);
      else if (selectedId !== null && !event.target.closest?.('input, select, textarea')) setSelectedId(null);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [connectFromId, selectedId, pending]);

  function scrollToMember(id) {
    // After the panel opens the layout shifts, so wait a frame.
    requestAnimationFrame(() => {
      document.querySelector(`.family-graph-page [data-member-id="${id}"]`)
        ?.scrollIntoView?.({ block: 'center', inline: 'center', behavior: 'smooth' });
    });
  }

  function selectMember(id) {
    setSelectedId(id);
    setConnectFromId(null);
    setError('');
    scrollToMember(id);
  }

  // "Show in tree" from the members list.
  useEffect(() => {
    if (focus && index.byId.has(focus.id)) selectMember(focus.id);
    // Only when a new request arrives; `focus` changes identity per request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  function activateMember(id) {
    if (connectFromId !== null) {
      if (id !== connectFromId) setPending({ memberId: connectFromId, relatedId: id });
      setConnectFromId(null);
      return;
    }
    setSelectedId((current) => (current === id ? null : id));
    setError('');
  }

  async function runChange(change) {
    setBusy(true);
    setError('');
    try {
      await change();
    } catch (changeError) {
      setError(changeError.message || 'Could not change the family connection.');
    } finally {
      setBusy(false);
    }
  }

  // Dragging a box onto another (mouse or pen), within the tree or from the
  // tray. Touch keeps scrolling; on touch screens people use "Connect to…".
  function graphPoint(event) {
    const rect = contentRef.current?.getBoundingClientRect();
    return rect ? { x: (event.clientX - rect.left) / zoom, y: (event.clientY - rect.top) / zoom } : { x: 0, y: 0 };
  }

  function onNodePointerDown(event, id) {
    if (!canEdit || busy || event.pointerType === 'touch' || event.button > 0) return;
    pointer.current = { id, startX: event.clientX, startY: event.clientY, dragging: false };
  }

  function onPointerMove(event) {
    const state = pointer.current;
    if (!state) return;
    const scroller = scrollRef.current;
    if (state.pan) {
      scroller.scrollLeft = state.scrollLeft - (event.clientX - state.startX);
      scroller.scrollTop = state.scrollTop - (event.clientY - state.startY);
      return;
    }
    if (!state.dragging) {
      if (Math.hypot(event.clientX - state.startX, event.clientY - state.startY) < DRAG_THRESHOLD) return;
      state.dragging = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    const box = scroller?.getBoundingClientRect();
    if (box && event.clientY > box.top && event.clientY < box.bottom) {
      if (event.clientX > box.right - EDGE_SCROLL_ZONE) scroller.scrollLeft += 12;
      if (event.clientX < box.left + EDGE_SCROLL_ZONE) scroller.scrollLeft -= 12;
      if (event.clientY > box.bottom - EDGE_SCROLL_ZONE) scroller.scrollTop += 12;
      if (event.clientY < box.top + EDGE_SCROLL_ZONE) scroller.scrollTop -= 12;
    }
    const overId = memberIdAt(event.clientX, event.clientY);
    setDrag({
      fromId: state.id, overId: overId === state.id ? null : overId,
      ...graphPoint(event), clientX: event.clientX, clientY: event.clientY,
    });
  }

  function onPointerUp(event) {
    const state = pointer.current;
    pointer.current = null;
    if (!state || state.pan) return;
    if (state.dragging) {
      // Ignore the click the browser may send right after a drag; if it never
      // comes (the drag ended on another box), stop ignoring straight after.
      suppressClick.current = true;
      setTimeout(() => { suppressClick.current = false; }, 0);
      const overId = memberIdAt(event.clientX, event.clientY);
      if (overId !== null && overId !== state.id) setPending({ memberId: state.id, relatedId: overId });
    }
    setDrag(null);
  }

  // Click-and-drag on empty space pans the tree with a mouse.
  function onBackgroundPointerDown(event) {
    if (event.pointerType !== 'mouse' || event.button !== 0 || event.target.closest('[data-member-id]')) return;
    pointer.current = {
      pan: true, startX: event.clientX, startY: event.clientY,
      scrollLeft: scrollRef.current.scrollLeft, scrollTop: scrollRef.current.scrollTop,
    };
  }

  // Next zoom step up or down; works from an in-between level set by "Fit".
  function zoomBy(direction) {
    setZoom((current) => (direction > 0
      ? ZOOM_STEPS.find((step) => step > current + 0.001) ?? current
      : [...ZOOM_STEPS].reverse().find((step) => step < current - 0.001) ?? current));
  }

  function fitToScreen() {
    const width = scrollRef.current?.clientWidth || graph.width;
    setZoom(Math.max(0.4, Math.min(1, Math.floor((width / graph.width) * 100) / 100)));
  }

  const today = new Date();
  function cardProps(member) {
    const isTarget = connectFromId !== null && member.id !== connectFromId;
    return {
      member,
      today,
      label: relationshipText(member, labels),
      pressed: member.id === selectedId,
      extraLabel: isTarget ? '. Connect with this person' : '',
      className: [
        member.id === meId && 'family-graph-member-me',
        member.id === selectedId && 'family-graph-member-selected',
        lineage && connectFromId === null && !lineage.has(member.id) && 'family-graph-member-dimmed',
        trimmedQuery && matches.includes(member) && 'family-graph-member-match',
        drag?.overId === member.id && 'family-graph-member-drop',
        drag?.fromId === member.id && 'family-graph-member-dragged',
        isTarget && 'family-graph-member-target',
      ].filter(Boolean).join(' '),
      onPointerDown: (event) => onNodePointerDown(event, member.id),
      onClick: () => {
        if (suppressClick.current) {
          suppressClick.current = false;
          return;
        }
        activateMember(member.id);
      },
    };
  }

  const dragFrom = drag ? graph.memberPositions.get(drag.fromId) : null;
  const hint = canEdit
    ? 'Drag one person onto another to connect them, or select someone to see and change their links.'
    : 'Select someone to see their family links.';
  // The row under the tabs, like the Notes and Reminders toolbar: search on
  // the left, point of view and actions on the right.
  const header = (
    <div className="members-panel nr-search-panel family-graph-header">
      <h2 id="family-graph-title" className="visually-hidden">Family hierarchy</h2>
      <div className="member-toolbar nr-search-toolbar">
        <form className="search-box family-graph-search" role="search" onSubmit={(event) => {
          event.preventDefault();
          if (matches[0]) selectMember(matches[0].id);
        }}>
          <span className="search-icon" aria-hidden="true">⌕</span>
          <input type="search" placeholder="Find a person…" aria-label="Find a person in the hierarchy"
            value={query} disabled={!members.length} onChange={(event) => setQuery(event.target.value)} />
          {trimmedQuery && <span className="family-graph-match-count" aria-live="polite">
            {matches.length ? `${matches.length} found` : 'No one found'}
          </span>}
        </form>
        <div className="nr-search-actions family-graph-actions">
          {onChangeMe && members.length > 1 && (
            <PerspectivePicker members={members} meId={meId} onChange={onChangeMe} />
          )}
          <button className="secondary-button" type="button" onClick={onManageMembers}>
            View family members
          </button>
        </div>
      </div>
    </div>
  );

  if (isLoading || isLoadError || members.length === 0) {
    return (
      <section className="family-graph-page" aria-labelledby="family-graph-title">
        {header}
        {isLoading ? (
          <div className="family-graph-state" role="status">Loading your family hierarchy…</div>
        ) : isLoadError ? (
          <div className="family-graph-state" role="alert">
            <p>Your family hierarchy is unavailable because family members could not be loaded.</p>
            <button className="retry-button" type="button" onClick={onRetry}>Retry</button>
          </div>
        ) : (
          <div className="family-graph-state">
            <EmptyState icon="❖" color="blue" title="Add family members to begin"
              action={<button className="primary-button" type="button" onClick={onManageMembers}>
                Go to family members
              </button>}>
              Your hierarchy will appear here after you add people to your family space.
            </EmptyState>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="family-graph-page" aria-labelledby="family-graph-title">
      {header}
      <section className="family-graph-panel" aria-label="Family relationships">
        <div className="family-graph-toolbar">
          <p className="family-graph-instructions">{hint}</p>
          {treeMembers.length > 0 && <div className="family-graph-zoom" role="group" aria-label="Zoom">
            <button type="button" aria-label="Zoom out" disabled={zoom <= ZOOM_STEPS[0]} onClick={() => zoomBy(-1)}>−</button>
            <button type="button" className="family-graph-zoom-level" aria-label="Reset zoom to 100%"
              onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
            <button type="button" aria-label="Zoom in" disabled={zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]} onClick={() => zoomBy(1)}>+</button>
            <button type="button" onClick={fitToScreen}>Fit</button>
          </div>}
        </div>
        {connectFrom && (
          <div className="family-graph-connect-banner" role="status">
            <span>Choose who to connect with <strong>{memberFullName(connectFrom)}</strong>.</span>
            <button type="button" className="secondary-button" onClick={() => setConnectFromId(null)}>Cancel</button>
          </div>
        )}
        {error && <p className="family-graph-error" role="alert">{error}</p>}
        <div className={`family-graph-body${selected ? ' family-graph-body-with-side' : ''}`}>
          <div
            className={`family-graph-main${drag ? ' family-graph-dragging' : ''}`}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => { pointer.current = null; setDrag(null); }}
          >
            {unconnected.length > 0 && (
              <section className="family-graph-tray" aria-labelledby="family-graph-tray-title">
                <div className="family-graph-tray-heading">
                  <h3 id="family-graph-tray-title">Not connected yet</h3>
                  <span>{canEdit
                    ? (treeMembers.length ? 'Drag someone into the tree, or select them and use Connect.'
                      : 'Drag one person onto another to start your tree.')
                    : `${unconnected.length} ${unconnected.length === 1 ? 'person has' : 'people have'} no family links yet.`}
                  </span>
                </div>
                <div className="family-graph-tray-list">
                  {unconnected.map((member) => <MemberCard key={member.id} {...cardProps(member)} />)}
                </div>
              </section>
            )}
            {treeMembers.length > 0 && <>
              <div className="family-graph-legend">
                <span className="family-graph-legend-parent" aria-hidden="true" />
                <span>Parent to child</span>
                <span className="family-graph-legend-spouse" aria-hidden="true" />
                <span>Spouse</span>
              </div>
              <div
                className="family-graph-scroll"
                ref={scrollRef}
                role="group"
                aria-label="Family members arranged by generation"
                onPointerDown={onBackgroundPointerDown}
              >
                <div className="family-graph-canvas">
                  <div
                    className="family-graph-sizer"
                    style={{ width: `${graph.width * zoom}px`, height: `${graph.height * zoom}px` }}
                  >
                    <div
                      className="family-graph-content"
                      ref={contentRef}
                      style={{
                        width: `${graph.width}px`,
                        height: `${graph.height}px`,
                        transform: zoom === 1 ? undefined : `scale(${zoom})`,
                      }}
                    >
                      <svg
                        className="family-graph-edges"
                        width={graph.width}
                        height={graph.height}
                        viewBox={`0 0 ${graph.width} ${graph.height}`}
                        role="img"
                        aria-label="Parent, child, and spouse connections"
                      >
                        {graph.edges.map((edge) => (
                          <path className="family-graph-parent-edge" key={`parent-${edge.id}`} d={edge.path} />
                        ))}
                        {graph.spouseEdges.map((edge) => (
                          <path className="family-graph-spouse-edge" key={`spouse-${edge.id}`} d={edge.path} />
                        ))}
                        {drag && dragFrom && (
                          <path className="family-graph-drag-line"
                            d={`M ${dragFrom.centerX} ${dragFrom.top + NODE_HEIGHT / 2} L ${drag.x} ${drag.y}`} />
                        )}
                      </svg>
                      {graph.rows.map((row) => (
                        <section
                          className="family-graph-generation"
                          key={row.generation}
                          aria-labelledby={`generation-${row.generation}`}
                          style={{ top: `${row.top}px` }}
                        >
                          <h2 id={`generation-${row.generation}`}>Generation {row.generation + 1}</h2>
                          {row.members.map((member) => {
                            const position = graph.memberPositions.get(member.id);
                            return <MemberCard key={member.id} {...cardProps(member)}
                              style={{ left: `${position.left}px`, height: `${position.cardHeight}px` }} />;
                          })}
                        </section>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </>}
            {drag && !dragFrom && (
              <div className="family-graph-drag-ghost" aria-hidden="true"
                style={{ left: `${drag.clientX}px`, top: `${drag.clientY}px` }}>
                {memberFullName(index.byId.get(drag.fromId))}
              </div>
            )}
          </div>
          {selected && (
            <FamilyGraphPanel
              member={selected}
              relatives={directRelatives(index, selected.id)}
              membersById={index.byId}
              labels={labels}
              meId={meId}
              canEdit={canEdit}
              busy={busy}
              onSelect={selectMember}
              onClose={() => setSelectedId(null)}
              onConnect={() => { setConnectFromId(selected.id); setError(''); }}
              onUnlink={(link) => runChange(() => onUnlink(link))}
              onAddRelative={(kind) => onAddRelative?.(kind, selected)}
              onEdit={() => onEditMember?.(selected)}
              onChangeMe={onChangeMe}
            />
          )}
        </div>
      </section>
      {pending && index.byId.has(pending.memberId) && index.byId.has(pending.relatedId) && (
        <RelationPicker
          member={index.byId.get(pending.memberId)}
          related={index.byId.get(pending.relatedId)}
          onSave={(type) => onLink(type, pending.memberId, pending.relatedId)}
          onClose={() => setPending(null)}
        />
      )}
    </section>
  );
}

export default FamilyGraph;
