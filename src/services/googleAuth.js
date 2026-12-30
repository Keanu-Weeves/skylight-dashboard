import { useEffect, useState } from 'react';
import { isDemo, leaveDemo } from '../demo/mode';
import { supabase } from '../supabaseClient';

const ENDPOINT = '/api/google-token';
const MINUTE = 60 * 1000;

export function signInWithGoogle() {
  return supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      scopes: 'https://www.googleapis.com/auth/calendar',
      queryParams: {
        access_type: 'offline',
        prompt: 'consent',
      },
    },
  });
}

export async function signOut() {
  if (isDemo) return leaveDemo();
  // Still sign out if this fails. The saved access only works for the account it belongs to.
  await fetch(ENDPOINT, { method: 'DELETE', signal: AbortSignal.timeout(5000) }).catch(() => {});
  return supabase.auth.signOut();
}

async function requestToken(refreshToken) {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return {};
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(refreshToken ? { refresh_token: refreshToken } : {}),
      signal: AbortSignal.timeout(MINUTE / 2), // A stalled request would hold up every later check
    });
    const body = await response.json();
    if (body.error === 'reconnect') return { reconnect: true };
    return response.ok && body.access_token ? { token: body.access_token, seconds: Number(body.expires_in) || 3600 } : {};
  } catch {
    return {}; // Offline, or running without the endpoint. The next check tries again.
  }
}

/** Google Calendar access that renews itself, and whether the person has to sign in again to restore it. */
export function useGoogleToken(session) {
  const [access, setAccess] = useState({});
  const userId = session?.user?.id;
  // Supabase only includes this just after signing in.
  const refreshToken = session?.provider_refresh_token;

  useEffect(() => {
    if (!userId || isDemo) return;
    let active = true;
    let busy = false;
    let renewAt = 0;

    const renew = async () => {
      if (busy || Date.now() < renewAt) return;
      busy = true;
      const result = await requestToken(refreshToken);
      busy = false;
      if (!active) return;
      if (result.token) {
        const expiresAt = Date.now() + result.seconds * 1000;
        renewAt = expiresAt - 5 * MINUTE;
        setAccess({ userId, token: result.token, expiresAt });
      } else if (result.reconnect) {
        renewAt = Infinity;
        setAccess({ userId, reconnect: true });
      } else {
        // Keep a token that still works. Without one, say so and keep trying.
        const now = Date.now();
        setAccess((was) => (was.userId === userId && was.expiresAt > now ? was : { userId, expired: true }));
      }
    };

    renew();
    // Checking the clock each minute still works after the screen has been asleep.
    const timer = setInterval(renew, MINUTE);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [userId, refreshToken]);

  const mine = access.userId === userId ? access : {};
  return {
    googleToken: mine.token || session?.provider_token || null,
    needsReconnect: Boolean(mine.reconnect || (mine.expired && !session?.provider_token)),
  };
}
