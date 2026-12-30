import { createClient } from '@supabase/supabase-js';
import { createDemoClient } from './demo/client';
import { isDemo } from './demo/mode';
import { signInWith } from './services/server';

// Google or Supabase sends people back with this when signing in didn't work. Read first, since the client can clear it.
export const signInFailed = /[?#&]error(_code|_description)?=/.test(window.location.href);

export const supabase = isDemo ? createDemoClient() : createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY);
signInWith(async () => (await supabase.auth.getSession()).data.session?.access_token ?? null);
