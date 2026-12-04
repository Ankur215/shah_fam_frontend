// Whose point of view relationship labels use ("you"), remembered per account
// in this browser, plus the computed labels for every member.
import { useMemo, useState } from 'react';
import { computeRelationships, defaultPerspectiveId } from './kinship';

function readStored(key) {
  try {
    const value = window.localStorage.getItem(key);
    return value === null ? undefined : JSON.parse(value);
  } catch {
    return undefined;
  }
}

export default function useRelationshipLabels(members, userId, email = '') {
  const storageKey = `family-perspective:${userId ?? 'default'}`;
  const [choice, setChoice] = useState(() => ({ key: storageKey, value: readStored(storageKey) }));
  const chosen = choice.key === storageKey ? choice.value : readStored(storageKey);
  // A stored choice wins while that member still exists; `null` means "use saved labels".
  const meId = chosen === null ? null
    : members.some((member) => member.id === chosen) ? chosen : defaultPerspectiveId(members, email);
  const labels = useMemo(() => computeRelationships(members, meId), [members, meId]);
  function setMeId(id) {
    setChoice({ key: storageKey, value: id });
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(id));
    } catch {
      // Storage unavailable: the choice lasts for this visit only.
    }
  }
  return { meId, setMeId, labels };
}
