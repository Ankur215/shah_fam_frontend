import { useEffect, useState } from 'react';
import { apiJson } from './api';

// Loads the family members the signed-in user may link to giving records
// (gifts or charity). Nothing is fetched while `enabled` is false.
// `recordLabel` names the records in the error message, e.g. "gift records".
export default function useGivingFamilyMembers(endpoint, enabled, recordLabel) {
  const [familyMembers, setFamilyMembers] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!enabled) return undefined;
    let isCurrent = true;

    async function loadFamilyMembers() {
      setError('');
      try {
        const data = await apiJson(endpoint);
        if (!Array.isArray(data)) {
          throw new Error('The server returned an invalid family member list.');
        }
        if (isCurrent) setFamilyMembers(data);
      } catch (loadError) {
        if (isCurrent) {
          setError(
            `Could not load family members for ${recordLabel}. ${loadError.message || 'Please try again.'}`
          );
        }
      }
    }

    loadFamilyMembers();
    return () => {
      isCurrent = false;
    };
  }, [endpoint, enabled, recordLabel]);

  return [familyMembers, error];
}
