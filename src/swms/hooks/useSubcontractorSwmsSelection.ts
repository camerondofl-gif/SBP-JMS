import { useState, useCallback, useEffect } from 'react';

/** Tracks which subcontractor SWMS rows are checked for bulk actions.
 * `ids` is the current full list of selectable row ids (changes as data loads/refetches). */
export function useSubcontractorSwmsSelection(ids: number[]) {
  const [selected, setSelected] = useState<Set<number>>(new Set());

  // Drop any selected id that's no longer in the list (e.g. after a delete or refetch).
  useEffect(() => {
    setSelected(prev => {
      const idSet = new Set(ids);
      const next = new Set([...prev].filter(id => idSet.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [ids]);

  const toggle = useCallback((id: number) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const toggleAll = useCallback(() => {
    setSelected(prev => (prev.size === ids.length && ids.length > 0 ? new Set() : new Set(ids)));
  }, [ids]);

  const clear = useCallback(() => setSelected(new Set()), []);

  const allSelected = ids.length > 0 && selected.size === ids.length;

  return { selected, toggle, toggleAll, clear, allSelected };
}
