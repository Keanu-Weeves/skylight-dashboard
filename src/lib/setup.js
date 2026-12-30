import { PERSON_COLORS } from './look.js';
import { newId } from './newId.js';

export const LONGEST_NAME = 30;
export const STEPS = ['family', 'people', 'town', 'look'];

// Places in PERSON_COLORS, in an order that keeps the first few people easy to tell apart
const TONE_ORDER = [0, 7, 2, 9, 5, 10, 3, 8, 1, 6, 11, 4];
const nextTone = (members) => TONE_ORDER.find((tone) => !members.some((m) => m.tone === tone)) ?? TONE_ORDER[members.length % TONE_ORDER.length];

// The id is chosen here so that saving twice can't add someone twice
export const newMember = (members, name = '') => ({ id: newId(), name: name.trim().slice(0, LONGEST_NAME), avatar: '👤', tone: nextTone(members), is_new: true });

/** What someone calls their family, without the parts Home adds, so "The Rivera Family" doesn't become "The Rivera Family family". */
export const cleanFamilyName = (text) => {
  const typed = text.trim().replace(/\s+/g, ' ');
  return typed.replace(/^the\s+(?=\S)/i, '').replace(/(\S)\s+family$/i, '$1') || typed;
};

const WELCOMES = [(n) => `Welcome, ${n}.`, (n) => `The room just got brighter, ${n}.`, (n) => `Good to have you here, ${n}.`, (n) => `Come in and get warm, ${n}.`, (n) => `There you are, ${n}.`];
export const welcomeLine = (members) => {
  if (members.length === 0) return 'Your mantel is waiting for its first candle.';
  return WELCOMES[(members.length - 1) % WELCOMES.length](members.at(-1).name);
};

/** A setup that was interrupted, such as by a refresh. Anything damaged is left out. */
export function readDraft(text) {
  let saved;
  try { saved = JSON.parse(text); } catch { /* damaged, so it starts over */ }
  const string = (value) => (typeof value === 'string' ? value : '');
  const seen = new Set();
  const members = (Array.isArray(saved?.members) ? saved.members : []).flatMap((member) => {
    const name = string(member?.name).trim().slice(0, LONGEST_NAME);
    const { id, tone } = member ?? {};
    if (!name || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) || seen.has(id) || !Number.isInteger(tone) || !PERSON_COLORS[tone]) return [];
    seen.add(id);
    return [{ id, name, tone, avatar: '👤', is_new: true }];
  });
  const familyName = string(saved?.familyName).slice(0, LONGEST_NAME * 2);
  // Never further than what's filled in
  const furthest = !familyName.trim() ? 0 : members.length === 0 ? 1 : STEPS.length - 1;
  const step = Number.isInteger(saved?.step) && saved.step > 0 ? Math.min(saved.step, furthest) : 0;
  return { familyName, members, town: string(saved?.town), step };
}
