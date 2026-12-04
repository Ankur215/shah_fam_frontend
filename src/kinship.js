// Works out how every family member is related to one person ("you") from the
// parent and spouse links in the family tree, e.g. "Grandmother", "Cousin",
// "Sister-in-law" or "Mother's cousin's husband".
//
// Members need `id`, `gender`, `parentIds` and `spouseIds`. Labels are only as
// good as the links: someone with no path to "you" gets no computed label, and
// the hand-picked relationship is shown instead.

const MAX_CHAIN_STEPS = 6;

function pick(member, male, female, neutral) {
  const gender = (member?.gender || '').toLowerCase();
  if (gender === 'male') return male;
  if (gender === 'female') return female;
  return neutral;
}

const ORDINALS = ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth'];
const REMOVED = ['', 'once', 'twice', 'three times', 'four times', 'five times'];

function lowerFirst(text) {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

// withGreats(2, 'Grandfather') -> "Great-great-grandfather".
function withGreats(count, word) {
  return count > 0 ? `Great-${'great-'.repeat(count - 1)}${lowerFirst(word)}` : word;
}

function possessive(text) {
  return /s$/i.test(text) ? `${text}'` : `${text}'s`;
}

// Build lookup maps once per member list. Spouse links are made two-way and
// links to people not in the list are dropped.
export function buildFamilyIndex(members) {
  const byId = new Map(members.map((member) => [member.id, member]));
  const parents = new Map();
  const children = new Map();
  const spouses = new Map();
  members.forEach((member) => {
    parents.set(member.id, [...new Set(member.parentIds || [])].filter((id) => byId.has(id) && id !== member.id));
    children.set(member.id, []);
    spouses.set(member.id, new Set());
  });
  members.forEach((member) => {
    parents.get(member.id).forEach((parentId) => children.get(parentId).push(member.id));
    (member.spouseIds || []).forEach((spouseId) => {
      if (!byId.has(spouseId) || spouseId === member.id) return;
      spouses.get(member.id).add(spouseId);
      spouses.get(spouseId).add(member.id);
    });
  });
  return { byId, parents, children, spouses };
}

// Every ancestor of a person with how many generations up they are (self = 0).
function ancestorDistances(index, id) {
  const distances = new Map([[id, 0]]);
  const queue = [id];
  while (queue.length) {
    const current = queue.shift();
    (index.parents.get(current) || []).forEach((parentId) => {
      if (distances.has(parentId)) return;
      distances.set(parentId, distances.get(current) + 1);
      queue.push(parentId);
    });
  }
  return distances;
}

// Blood relation between two people through their closest common ancestor:
// `up` generations from the first person, `down` generations to the second.
function bloodPath(index, ancestorsCache, fromId, toId) {
  const ancestors = (id) => {
    if (!ancestorsCache.has(id)) ancestorsCache.set(id, ancestorDistances(index, id));
    return ancestorsCache.get(id);
  };
  const fromAncestors = ancestors(fromId);
  const toAncestors = ancestors(toId);
  let best = null;
  fromAncestors.forEach((up, ancestorId) => {
    const down = toAncestors.get(ancestorId);
    if (down === undefined) return;
    if (!best || up + down < best.up + best.down || (up + down === best.up + best.down && up < best.up)) {
      best = { up, down };
    }
  });
  return best;
}

function isHalfSibling(index, firstId, secondId) {
  const first = index.parents.get(firstId) || [];
  const second = index.parents.get(secondId) || [];
  if (first.length < 2 || second.length < 2) return false;
  return first.filter((id) => second.includes(id)).length === 1;
}

// The name of a blood relative `up` generations up and `down` generations down.
export function bloodLabel(up, down, member, { half = false } = {}) {
  if (up === 0 && down === 0) return 'You';
  if (down === 0) {
    if (up === 1) return pick(member, 'Father', 'Mother', 'Parent');
    return withGreats(up - 2, pick(member, 'Grandfather', 'Grandmother', 'Grandparent'));
  }
  if (up === 0) {
    if (down === 1) return pick(member, 'Son', 'Daughter', 'Child');
    return withGreats(down - 2, pick(member, 'Grandson', 'Granddaughter', 'Grandchild'));
  }
  if (up === 1 && down === 1) {
    const sibling = pick(member, 'Brother', 'Sister', 'Sibling');
    return half ? `Half-${lowerFirst(sibling)}` : sibling;
  }
  if (up === 1) {
    const base = pick(member, 'Nephew', 'Niece', 'Niece or nephew');
    if (down === 2) return base;
    return withGreats(down - 3, `Grand${lowerFirst(base)}`);
  }
  if (down === 1) {
    const base = pick(member, 'Uncle', 'Aunt', 'Aunt or uncle');
    if (up === 2) return base;
    return withGreats(up - 2, base);
  }
  const degree = Math.min(up, down) - 1;
  const removed = Math.abs(up - down);
  const cousin = degree === 1 ? 'Cousin' : `${ORDINALS[degree] || `${degree}th`} cousin`;
  if (!removed) return cousin;
  return `${cousin} ${REMOVED[removed] || `${removed} times`} removed`;
}

function spouseWord(member) {
  return pick(member, 'Husband', 'Wife', 'Spouse');
}

// Relatives of your spouse: parents-in-law, siblings-in-law, stepchildren...
function spouseSideLabel({ up, down }, member, spouse) {
  if (up === 1 && down === 0) return pick(member, 'Father-in-law', 'Mother-in-law', 'Parent-in-law');
  if (up === 2 && down === 0) return pick(member, 'Grandfather-in-law', 'Grandmother-in-law', 'Grandparent-in-law');
  if (up === 0 && down === 1) return pick(member, 'Stepson', 'Stepdaughter', 'Stepchild');
  if (up === 1 && down === 1) return pick(member, 'Brother-in-law', 'Sister-in-law', 'Sibling-in-law');
  return `${possessive(spouseWord(spouse))} ${lowerFirst(bloodLabel(up, down, member))}`;
}

// Spouses of your blood relatives: step-parents, children-in-law, aunts by marriage...
function marriedInLabel({ up, down }, member, relative, half) {
  if (up === 1 && down === 0) return pick(member, 'Stepfather', 'Stepmother', 'Step-parent');
  if (up === 0 && down === 1) return pick(member, 'Son-in-law', 'Daughter-in-law', 'Child-in-law');
  if (up === 0 && down === 2) return pick(member, 'Grandson-in-law', 'Granddaughter-in-law', 'Grandchild-in-law');
  if (up === 1 && down === 1) return pick(member, 'Brother-in-law', 'Sister-in-law', 'Sibling-in-law');
  if (up >= 2 && down === 1) return bloodLabel(up, down, member);
  if (up === 1 && down === 2) return pick(member, 'Nephew-in-law', 'Niece-in-law', 'Niece or nephew-in-law');
  return `${possessive(bloodLabel(up, down, relative, { half }))} ${lowerFirst(spouseWord(member))}`;
}

// Last resort: the shortest chain of links, e.g. "Wife's sister's husband".
function chainLabel(index, fromId, toId) {
  const previous = new Map([[fromId, null]]);
  const queue = [fromId];
  while (queue.length && !previous.has(toId)) {
    const current = queue.shift();
    const steps = [
      ...(index.parents.get(current) || []).map((id) => [id, 'parent']),
      ...(index.children.get(current) || []).map((id) => [id, 'child']),
      ...[...(index.spouses.get(current) || [])].map((id) => [id, 'spouse']),
    ];
    steps.forEach(([id, step]) => {
      if (previous.has(id)) return;
      previous.set(id, { from: current, step });
      queue.push(id);
    });
  }
  if (!previous.has(toId)) return null;
  const path = [];
  for (let id = toId; previous.get(id); id = previous.get(id).from) {
    path.unshift({ id, ...previous.get(id) });
  }
  if (path.length > MAX_CHAIN_STEPS) return null;
  const words = [];
  for (let position = 0; position < path.length; position += 1) {
    const { id, step } = path[position];
    const member = index.byId.get(id);
    const next = path[position + 1];
    if (step === 'parent' && next?.step === 'child') {
      words.push(pick(index.byId.get(next.id), 'Brother', 'Sister', 'Sibling'));
      position += 1;
    } else if (step === 'parent') words.push(pick(member, 'Father', 'Mother', 'Parent'));
    else if (step === 'child') words.push(pick(member, 'Son', 'Daughter', 'Child'));
    else words.push(spouseWord(member));
  }
  return words.map((word, position) => (position ? lowerFirst(word) : word))
    .map((word, position, all) => (position < all.length - 1 ? possessive(word) : word))
    .join(' ');
}

function labelFor(index, ancestorsCache, meId, member) {
  const id = member.id;
  if (id === meId) return 'You';
  const blood = bloodPath(index, ancestorsCache, meId, id);
  if (blood) {
    return bloodLabel(blood.up, blood.down, member, {
      half: blood.up === 1 && blood.down === 1 && isHalfSibling(index, meId, id),
    });
  }
  const mySpouses = [...index.spouses.get(meId)];
  if (mySpouses.includes(id)) return spouseWord(member);

  let best = null;
  const consider = (path, label) => {
    if (path && (!best || path.up + path.down < best.distance)) best = { distance: path.up + path.down, label };
  };
  mySpouses.forEach((spouseId) => {
    const path = bloodPath(index, ancestorsCache, spouseId, id);
    if (path) consider(path, spouseSideLabel(path, member, index.byId.get(spouseId)));
  });
  index.spouses.get(id).forEach((relativeId) => {
    const path = bloodPath(index, ancestorsCache, meId, relativeId);
    const half = path?.up === 1 && path?.down === 1 && isHalfSibling(index, meId, relativeId);
    if (path) consider(path, marriedInLabel(path, member, index.byId.get(relativeId), half));
  });
  if (best) return best.label;
  return chainLabel(index, meId, id);
}

// Map of member id -> label relative to `meId`. Members with no link to
// `meId` are left out. Returns an empty map without a valid `meId`.
export function computeRelationships(members, meId) {
  const labels = new Map();
  const index = buildFamilyIndex(members);
  if (!index.byId.has(meId)) return labels;
  const ancestorsCache = new Map();
  members.forEach((member) => {
    const label = labelFor(index, ancestorsCache, meId, member);
    if (label) labels.set(member.id, label);
  });
  return labels;
}

// Who "you" are until someone else is chosen: the member with the signed-in
// account's email (a super admin's own member is created that way), else a
// member marked "Self" that has no email of its own. Someone else's "Self"
// member (with a different email) never becomes your point of view.
export function defaultPerspectiveId(members, email = '') {
  const own = String(email || '').trim().toLowerCase();
  if (own) {
    const match = members.find((member) => String(member.email || '').trim().toLowerCase() === own);
    if (match) return match.id;
  }
  return members.find((member) => (member.relationship || '').toLowerCase() === 'self'
    && !String(member.email || '').trim())?.id ?? null;
}

// What to show for a member: the computed label, else the hand-picked one.
export function relationshipText(member, labels) {
  return labels?.get(member.id) || member.relationship || 'Family member';
}

// Direct links of one person, for the graph's side panel. Siblings share at
// least one parent.
export function directRelatives(index, id) {
  const parents = index.parents.get(id) || [];
  const siblings = new Set();
  parents.forEach((parentId) => (index.children.get(parentId) || []).forEach((childId) => {
    if (childId !== id) siblings.add(childId);
  }));
  return {
    parents,
    spouses: [...(index.spouses.get(id) || [])],
    children: index.children.get(id) || [],
    siblings: [...siblings],
  };
}

// A person's line: themselves, their spouses, every ancestor and every
// descendant (with the descendants' spouses).
export function lineageIds(index, id) {
  const ids = new Set([id, ...(index.spouses.get(id) || [])]);
  const visit = (next, onVisit) => {
    const seen = new Set([id]);
    const queue = [id];
    while (queue.length) {
      (next.get(queue.shift()) || []).forEach((relativeId) => {
        if (seen.has(relativeId)) return;
        seen.add(relativeId);
        ids.add(relativeId);
        onVisit?.(relativeId);
        queue.push(relativeId);
      });
    }
  };
  visit(index.parents);
  visit(index.children, (childId) => (index.spouses.get(childId) || []).forEach((spouseId) => ids.add(spouseId)));
  return ids;
}
