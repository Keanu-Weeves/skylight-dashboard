import { useState, useEffect, useLayoutEffect, useMemo } from 'react';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { supabase } from './supabaseClient';
import { isDemo, leaveDemo } from './demo/mode';
import { fetchHomeEvents } from './services/calendarService';
import { signInWithGoogle, useGoogleToken } from './services/googleAuth';
import { fetchHub } from './services/hubService';
import { setReportScreen } from './services/crashReport';
import { useWeather } from './services/useWeather';
import { useSleep } from './lib/useSleep';
import { forecastView } from './lib/weather';
import { isDark, isNight } from './lib/look';
import { applyLook, loadLook, loadSun, saveLook, saveSun } from './lib/lookStorage';
import { motion, AnimatePresence, useDragControls } from 'framer-motion';
import LoginScreen from './LoginScreen';
import ConnectionProblem from './components/ConnectionProblem';
import CrashGuard from './components/CrashGuard';
import SettingsModal from './components/SettingsModal';
import Setup from './components/Setup';
import GlanceView from './components/GlanceView';
import GridView from './components/GridView';
import LookPanel from './components/LookPanel';
import Menu from './components/Menu';
import ListsView from './components/ListsView';
import './App.css';

const screens = ['home', 'calendar', 'tasks', 'kitchen'];
const NO_MEMBERS = [];
const RETRY_MS = 30 * 1000;

export default function App() {
  // --- AUTHENTICATION & HUB STATE ---
  const [session, setSession] = useState(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [authFailure, setAuthFailure] = useState(null); // a new object each time the sign-in can't be checked
  const [hubState, setHubState] = useState({}); // { userId, status: 'ready' | 'setup' | 'unreachable', hub, members, stale }. `stale` is a new object each time a reload fails.
  const [attempt, setAttempt] = useState(0); // going up tries to connect again
  const [showSettings, setShowSettings] = useState(null); // the section it opens at
  const [upcomingEvents, setUpcomingEvents] = useState(null); // null until they load
  const [eventChanges, setEventChanges] = useState(0); // going up loads Home's events again
  const reloadEvents = () => setEventChanges((n) => n + 1);
  const { googleToken, needsReconnect } = useGoogleToken(session);

  const userId = session?.user?.id;
  const accessToken = session?.access_token;
  const hubStatus = hubState.userId === userId ? hubState.status : undefined;
  const hubData = hubStatus === 'ready' ? hubState.hub : null;
  const hubMembers = hubStatus === 'ready' ? hubState.members : NO_MEMBERS;
  const stale = hubState.userId === userId ? hubState.stale : null;
  const connectionFailure = session ? (hubStatus === 'unreachable' ? hubState : null) : authFailure;

  // --- DASHBOARD NAVIGATION STATE ---
  const [currentIndex, setCurrentIndex] = useState(0);
  const [direction, setDirection] = useState(0);
  const swipe = useDragControls();

  // --- GLOBAL SHARED STATE ---
  const [currentTime, setCurrentTime] = useState(new Date());
  const { weather, problem: weatherProblem } = useWeather(hubData?.weather_location, Boolean(hubData));
  const minute = Math.floor(currentTime / 60000); // the forecast is too much work to repeat every second
  const forecast = useMemo(() => forecastView(weather, new Date(minute * 60000)), [weather, minute]);

  // --- LOOK (kept on this screen only) ---
  const [look, setLook] = useState(loadLook);
  const [showLook, setShowLook] = useState(false);
  const [savedSun] = useState(loadSun); // the last known sunrise and sunset, for when the weather can't be loaded
  const sun = weather?.sunrise != null ? weather : savedSun;
  const dark = isDark(look, currentTime, sun, sun?.timeZone);
  useLayoutEffect(() => applyLook(look.theme, dark), [look.theme, dark]);

  // The demo is a visit, so it leaves this screen's own look alone
  useEffect(() => { if (!isDemo) saveLook(look); }, [look]);
  useEffect(() => {
    if (weather?.sunrise != null && !isDemo) saveSun({ sunrise: weather.sunrise, sunset: weather.sunset, timeZone: weather.timeZone });
  }, [weather]);
  const changeLook = (change) => setLook((was) => ({ ...was, ...change }));

  const handleNavigate = (screen) => {
    const targetIndex = screens.indexOf(screen);
    if (targetIndex === currentIndex) return;
    setDirection(targetIndex > currentIndex ? 1 : -1);
    setCurrentIndex(targetIndex);
  };

  const night = isNight(look, currentTime, sun?.timeZone);
  const [asleep, sleepNow] = useSleep(night ? 1 : look.sleep, hubStatus === 'ready' && !connectionFailure, () => {
    handleNavigate('home');
    setShowLook(false);
    setShowSettings(null);
  });

  // Listen for sign-ins / sign-outs
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session) setAuthFailure(null);
    });
    return () => subscription.unsubscribe();
  }, []);

  // Check for a saved sign-in. Failing to renew it is not the same as being signed out.
  useEffect(() => {
    supabase.auth.getSession()
      .catch((error) => ({ data: { session: null }, error }))
      .then(({ data: { session }, error }) => {
        if (session) setSession(session);
        setAuthFailure(!session && isAuthRetryableFetchError(error) ? {} : null);
        setLoadingAuth(false);
      });
  }, [attempt]);

  // Load the hub, and again each time the sign-in renews (about hourly) to pick up changes from other screens
  useEffect(() => {
    if (!userId) return;
    let active = true;
    fetchHub(userId).then(
      ({ hub, members }) => {
        if (active) setHubState({ userId, status: hub ? 'ready' : 'setup', hub, members });
      },
      (error) => {
        console.error('Failed to load the hub:', error);
        // Whatever is already on screen stays there while it tries again
        if (active) setHubState((was) => (was.userId === userId && was.status && was.status !== 'unreachable' ? { ...was, stale: {} } : { userId, status: 'unreachable' }));
      },
    );
    return () => { active = false; };
  }, [userId, accessToken, attempt]);

  // Try again a while after each failure. Waiting for one try to finish keeps slow ones from piling up.
  useEffect(() => {
    if (!connectionFailure && !stale) return;
    const retry = setTimeout(() => setAttempt((n) => n + 1), RETRY_MS);
    return () => clearTimeout(retry);
  }, [connectionFailure, stale]);

  // Source of truth for the clock
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Load upcoming events, and check for changes every 5 minutes
  useEffect(() => {
    if (!googleToken) return;
    let active = true;
    async function loadEvents() {
      try {
        const events = await fetchHomeEvents(googleToken, hubMembers);
        if (active) setUpcomingEvents(events);
      } catch (error) {
        console.error("Failed to fetch calendar events:", error); // The last events stay on screen
      }
    }
    loadEvents();
    const eventsInterval = setInterval(loadEvents, 5 * 60 * 1000);
    return () => {
      active = false;
      clearInterval(eventsInterval);
    };
  }, [googleToken, hubMembers, eventChanges]);

  // --- SWIPE ANIMATION LOGIC ---
  const slideVariants = {
    enter: (dir) => ({ x: dir > 0 ? 1000 : -1000, opacity: 0 }),
    center: { x: 0, opacity: 1 },
    exit: (dir) => ({ x: dir < 0 ? 1000 : -1000, opacity: 0 }),
  };

  const handleDragEnd = (e, { offset, velocity }) => {
    const swipePower = Math.abs(offset.x) * velocity.x;
    const swipeThreshold = 5000;
    if (swipePower < -swipeThreshold && currentIndex < screens.length - 1) {
      setDirection(1);
      setCurrentIndex((prev) => prev + 1);
    } else if (swipePower > swipeThreshold && currentIndex > 0) {
      setDirection(-1);
      setCurrentIndex((prev) => prev - 1);
    }
  };

  const screen = screens[currentIndex];
  useLayoutEffect(() => setReportScreen(screen), [screen]);
  const renderScreen = () => {
    if (screen === 'home') return (
      <GlanceView
        currentTime={currentTime}
        forecast={forecast}
        weatherProblem={weatherProblem}
        timeZone={sun?.timeZone}
        hubData={hubData}
        events={upcomingEvents}
        look={look}
        asleep={asleep}
        night={night}
        disconnected={needsReconnect}
        onSleep={sleepNow}
        onNavigate={handleNavigate}
        hubMembers={hubMembers}
        googleToken={googleToken}
        onEventsChanged={reloadEvents}
      />
    );
    if (screen === 'calendar') return <GridView currentTime={currentTime} forecast={forecast} weatherProblem={weatherProblem} hubMembers={hubMembers} googleToken={googleToken} weekStart={hubData?.week_starts_on} swipe={swipe} onChanged={reloadEvents} />;
    return <ListsView section={screen} hubData={hubData} hubMembers={hubMembers} currentTime={currentTime} timeZone={sun?.timeZone} />;
  };

  // --- APP ROUTER ---

  // Checking keys on initial load
  if (connectionFailure) return <ConnectionProblem onRetry={() => setAttempt((n) => n + 1)} />;

  if (loadingAuth || (session && !hubStatus)) {
    return <div className="full-message">Igniting HearthOS…</div>;
  }

  // Not logged in -> Show the brand Lock Screen
  if (!session) {
    return <LoginScreen now={currentTime} />;
  }

  // Logged in, but needs to set up Hub
  if (hubStatus === 'setup') {
    return <Setup key={userId} userId={userId} look={look} now={currentTime} onLook={changeLook} onDone={() => setAttempt((n) => n + 1)} />;
  }

  // Logged in & Hub Setup, Render the swipeable hub
  return (
    <div className={`app-container ${asleep ? 'asleep' : ''}`}>
      <Menu
        screen={screen}
        onNavigate={handleNavigate}
        lookOpen={showLook}
        onLook={() => setShowLook((open) => !open)}
        onSettings={() => setShowSettings('family')}
      />
      {showLook && <LookPanel look={look} onChange={changeLook} onSleepSettings={() => { setShowLook(false); setShowSettings('screen'); }} onClose={() => setShowLook(false)} />}

      {showSettings && (
        <SettingsModal
          session={session}
          look={look}
          startAt={showSettings}
          onLook={changeLook}
          onClose={() => setShowSettings(null)}
          onSaved={() => {
            setShowSettings(null);
            setAttempt((n) => n + 1); // loads the family again
          }}
        />
      )}

      <main className="stage">
        {isDemo && !asleep && (
          <p className="demo-note">You're visiting the Riveras. Nothing here is saved.<button onClick={leaveDemo}>Set up my family</button></p>
        )}
        {needsReconnect && !asleep && (
          <button className="reconnect-btn" onClick={signInWithGoogle}>
            Calendar disconnected. Tap to reconnect Google.
          </button>
        )}
        <div className="screens">
          <AnimatePresence initial={false} custom={direction}>
            <motion.div
              // Tasks and Kitchen share one view, so its live updates are only subscribed to once
              key={screen === 'kitchen' ? 'tasks' : screen}
              custom={direction}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ type: 'spring', stiffness: 300, damping: 30 }}
              drag="x"
              dragControls={swipe}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={1}
              onDragEnd={handleDragEnd}
              className="screen-wrapper"
            >
              <CrashGuard screen={screen}>{renderScreen()}</CrashGuard>
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}
