import { useEffect, useState } from 'react';
import { isDemo, leaveDemo } from '../demo/mode';
import { supabase } from '../supabaseClient';
import { askServer } from './server';

const MINUTE = 60 * 1000;

export function signInWithGoogle() {
  return supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      scopes: 'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly',
      queryParams: {
        access_type: 'offline',
        prompt: 'consent',
      },
    },
  });
}

export async function signOut() {
  if (isDemo) return leaveDemo();
  // Still sign out if this fails. What's left in the cookie only works for the account it belongs to.
  await fetch('/api/google-token', { method: 'DELETE', signal: AbortSignal.timeout(5000) }).catch(() => {});
  return supabase.auth.signOut();
}

/**
 * Hands the calendar access that came with signing in to the family's shared calendars.
 * Answers with a number that is 0 until that has been tried, and goes up when there may be a new calendar to load.
 */
export function useHandOver(session, hubStatus) {
  const [done, setDone] = useState({}); // { stage, count }
  const userId = session?.user?.id;
  const refreshToken = session?.provider_refresh_token; // Supabase only includes this just after signing in
  const known = hubStatus === 'ready' || hubStatus === 'setup';
  const stage = `${userId} ${hubStatus}`; // access waits during setup, and is only shared once there's a family

  useEffect(() => {
    if (!userId || !known || isDemo) return;
    let active = true;
    let timer;
    const handOver = async (isRetry) => {
      let failed = false;
      try {
        await askServer('PUT', 'google-token', refreshToken ? { refresh_token: refreshToken } : {});
      } catch (error) {
        console.error('The calendar was not handed over:', error);
        failed = true;
      }
      if (!active) return;
      if (failed) timer = setTimeout(() => handOver(true), MINUTE);
      if (!failed || !isRetry) setDone((was) => ({ stage, count: (was.stage === stage ? was.count : 0) + 1 }));
    };
    handOver(false);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [userId, refreshToken, known, stage]);

  if (isDemo) return 1;
  return done.stage === stage ? done.count : 0;
}
