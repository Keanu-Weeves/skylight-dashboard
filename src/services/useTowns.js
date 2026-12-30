import { useEffect, useState } from 'react';
import { placeSearches, saysWhere } from '../lib/places';
import { searchPlaces } from './placeService';

const PAUSE_MS = 350; // waits for a pause in typing
const GIVE_UP_MS = 15 * 1000;

/**
 * Towns that match what's typed. `status` is 'empty', 'chosen', 'short' (too little to search for),
 * 'searching', 'found', 'none' or 'failed' (the search can't be reached).
 */
export function useTowns(saved = '') {
  const [text, setText] = useState(saved);
  const [chosen, setChosen] = useState(saysWhere(saved) ? saved : ''); // one that doesn't say which state is searched for again
  const [result, setResult] = useState({}); // { text, places } or { text, failed }
  const typed = text.trim();
  const searchable = typed !== chosen && placeSearches(typed).length > 0;

  useEffect(() => {
    if (!searchable) return;
    const controller = new AbortController();
    let active = true;
    const giveUp = setTimeout(() => controller.abort(), PAUSE_MS + GIVE_UP_MS);
    const start = setTimeout(() => {
      searchPlaces(typed, controller.signal).then(
        (places) => { if (active) setResult({ text: typed, places }); },
        (error) => {
          if (!active) return;
          console.error('The town search failed:', error);
          setResult({ text: typed, failed: true });
        },
      );
    }, PAUSE_MS);
    return () => {
      active = false;
      clearTimeout(start);
      clearTimeout(giveUp);
      controller.abort();
    };
  }, [typed, searchable]);

  const current = result.text === typed ? result : {};
  const status = !typed ? 'empty' : typed === chosen ? 'chosen' : !searchable ? 'short'
    : current.failed ? 'failed' : !current.places ? 'searching' : current.places.length ? 'found' : 'none';
  return {
    // Whether this can be saved: nobody should get another town's weather because they didn't pick theirs
    settled: ['empty', 'chosen', 'failed'].includes(status),
    text,
    typed,
    status,
    places: status === 'found' ? current.places : [],
    setText,
    choose: (label) => { setText(label); setChosen(label); },
  };
}
