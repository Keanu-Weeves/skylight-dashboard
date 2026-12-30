import { isDemo } from '../demo/mode';
import { describeError, worthReporting } from '../lib/recovery';
import { supabase } from '../supabaseClient';

const sent = new Set(); // each problem once, until the page loads again
let screen = '';

/** Remembers which screen is showing, for any report that follows. */
export const setReportScreen = (name) => { screen = name; };

/** Tells the owner about a crash. Reporting must never cause a problem of its own. */
export async function reportCrash(error) {
  try {
    const details = describeError(error, window.location.origin);
    const key = `${details.name} ${details.at}`;
    if (!import.meta.env.PROD || isDemo || !worthReporting(details) || sent.has(key)) return;
    sent.add(key);
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    await fetch('/api/report-error', {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...details, screen }),
      keepalive: true, // finishes even if the page reloads
    });
  } catch (problem) {
    console.error('Could not report a crash:', problem);
  }
}

/** Reports errors that happen outside of drawing the screen, such as in a timer or a tap. */
export function watchForCrashes() {
  window.addEventListener('error', (event) => reportCrash(event.error));
  window.addEventListener('unhandledrejection', (event) => reportCrash(event.reason));
}
