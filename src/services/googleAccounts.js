// The Google accounts and calendars a family has connected.
import { askServer } from './server.js';

export const fetchAccounts = async () => (await askServer('GET', 'calendars')).accounts;
export const shareCalendar = (change) => askServer('PUT', 'calendars', change);
export const disconnectAccount = (account) => askServer('DELETE', 'calendars', { account });

/** Leaves for Google's permission screen. Pass an email to reconnect that account. */
export async function connectAccount(email) {
  const { url } = await askServer('POST', 'google-connect', { email });
  window.location.assign(url);
}

// Google sends people back with this in the address. It works once, so it's taken out of the address and the history right away.
function readReturn() {
  if (typeof window === 'undefined' || !window.location?.hash.startsWith('#connect=')) return null;
  const params = new URLSearchParams(window.location.hash.slice(1));
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  return { result: params.get('connect'), code: params.get('google_code'), state: params.get('google_state') };
}
let returned = readReturn();

const REASONS = {
  expired: 'That took too long, or was started by someone else. Try connecting again.',
  permission: 'HearthOS needs both boxes ticked to show and add events. Connect again and leave them ticked.',
  reconnect: "Google didn't finish connecting. Try again.",
};

/** Finishes connecting if someone just came back from Google. Answers with a message and whether it worked, or null if nobody did. */
export async function finishConnecting() {
  if (!returned) return null;
  const { result, code, state } = returned;
  returned = null; // a second call must not use the code again
  if (result !== 'done') return { ok: false, text: 'Nothing was connected.' };
  try {
    const { account } = await askServer('POST', 'google-connect', { code, state });
    return { ok: true, account, text: "Connected. Now choose what to show and who it's for." };
  } catch (error) {
    console.error('Connecting failed:', error);
    return { ok: false, text: REASONS[error.code] ?? "That didn't go through. Check your connection and try again." };
  }
}
