import { useSyncExternalStore } from 'react';

const query = window.matchMedia('(max-width: 860px)'); // the same width as in the stylesheets
const subscribe = (onChange) => {
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

/** Whether this is a phone-sized screen, where a week shows one day at a time. */
export const useNarrow = () => useSyncExternalStore(subscribe, () => query.matches);
