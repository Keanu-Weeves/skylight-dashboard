import { useEffect, useState } from 'react';
import { enterDemo } from './demo/mode';
import { signInWithGoogle } from './services/googleAuth';
import { signInFailed } from './supabaseClient';
import Scene from './components/Scene';
import './components/GlanceView.css';
import './LoginScreen.css';

/** The front door. */
export default function LoginScreen({ now }) {
  const [problem, setProblem] = useState(signInFailed ? "Google didn't finish signing you in. Try again when you're ready." : '');
  const [leaving, setLeaving] = useState(false);

  // Coming back from Google with the Back button can restore this page as it was left
  useEffect(() => {
    const back = () => setLeaving(false);
    window.addEventListener('pageshow', back);
    return () => window.removeEventListener('pageshow', back);
  }, []);

  const handleGoogleLogin = async () => {
    setLeaving(true);
    setProblem('');
    const { error } = await signInWithGoogle().catch((thrown) => ({ error: thrown }));
    if (!error) return; // the browser is on its way to Google
    console.error('Error signing in:', error);
    setProblem("Google sign-in didn't open. Check your connection and try again.");
    setLeaving(false);
  };

  return (
    <main className="login">
      <Scene id="hearth" now={now}>
        <p className="login-brand"><img src="/logo.svg" alt="" />HearthOS</p>
        <div className="login-door">
          <h1>Gather your family’s day in one warm place.</h1>
          <p>Your calendar, tasks, dinners and groceries, beside a fire that never goes out.</p>
          <div className="login-actions">
            <button className="login-google" disabled={leaving} onClick={handleGoogleLogin}><img src="/google.svg" alt="" />{leaving ? 'Opening Google…' : 'Sign in with Google'}</button>
            <button className="login-demo" onClick={enterDemo}>Look around first</button>
          </div>
          {problem && <p className="login-problem" role="alert">{problem}</p>}
          <p className="login-note">Signing in also connects your Google Calendar.</p>
        </div>
      </Scene>
    </main>
  );
}
