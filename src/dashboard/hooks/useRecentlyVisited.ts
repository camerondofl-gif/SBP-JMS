import { useState, useEffect, useCallback } from 'react';

export interface RecentlyVisitedItem {
  type: 'job' | 'po';
  id: string;
  label: string;
  path: string;
  visitedAt: string;
}

const STORAGE_KEY = 'sbp_recently_visited';
const MAX_ITEMS = 5;

export function useRecentlyVisited() {
  const [items, setItems] = useState<RecentlyVisitedItem[]>([]);

  // Load from localStorage on mount
  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      try {
        setItems(JSON.parse(stored));
      } catch {
        // Ignore parse errors
      }
    }
  }, []);

  const recordVisit = useCallback((item: Omit<RecentlyVisitedItem, 'visitedAt'>) => {
    setItems((prev) => {
      const now = new Date().toISOString();
      const newItem: RecentlyVisitedItem = { ...item, visitedAt: now };

      // Deduplicate by type+id, keeping newest
      const filtered = prev.filter((i) => !(i.type === item.type && i.id === item.id));

      // Add new item at front, keep only MAX_ITEMS
      const updated = [newItem, ...filtered].slice(0, MAX_ITEMS);

      // Persist to localStorage
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));

      return updated;
    });
  }, []);

  return { items, recordVisit };
}
