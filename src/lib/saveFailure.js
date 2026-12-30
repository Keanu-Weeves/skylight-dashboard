/** Why a change to a list wasn't saved, in words. `result` is what Supabase answered. */
export function saveFailure({ error, status } = {}) {
  if (!error) return 'Someone deleted this on another screen.';
  // Without an answer there's no status and no code
  if (status || error.code) return "HearthOS couldn't save that. It isn't your connection, so wait a minute and try again.";
  return "That didn't save. Check your connection and try again.";
}
