import { useState } from 'react';

/** Малко състояние, което се пази в localStorage между сесиите. */
export function useLocalStorage<T>(key: string, initial: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) return { ...initial, ...(JSON.parse(raw) as T) };
    } catch {
      /* ignore */
    }
    return initial;
  });
  const update = (next: T) => {
    setValue(next);
    try {
      window.localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };
  return [value, update];
}
