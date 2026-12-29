import { useState, useEffect, useLayoutEffect } from 'react';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { supabase } from './supabaseClient';
import { fetchUpcomingCalendarEvents } from './services/calendarService';
import { signInWithGoogle, useGoogleToken } from './services/googleAuth';
import { fetchHub } from './services/hubService';
import { fetchLocalWeather } from './services/weatherService';
import { isDark } from './lib/look';
import { applyLook, loadLook, loadSun, saveLook, saveSun } from './lib/lookStorage';
import { motion, AnimatePresence } from 'framer-motion';
import LoginScreen from './LoginScreen';
import ConnectionProblem from './components/ConnectionProblem';
import SettingsModal from './components/SettingsModal';
import GlanceView from './components/GlanceView';
import GridView from './components/GridView';
import LookPanel from './components/LookPanel';
import Menu from './components/Menu';
import TaskView from './components/TaskView';
import './App.css';

const screens = ['home', 'calendar', 'tasks', 'kitchen'];
const NO_MEMBERS = [];
const RETRY_MS = 30 * 1000;

export default function App() {
  // --- AUTHENTICATION & HUB STATE ---
  const [session, setSession] = useState(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [authFailure, setAuthFailure] = useState(null); // a new object each time the sign-in can't be checked
  const [hubState, setHubState] = useState({}); // { userId, status: 'ready' | 'setup' | 'unreachable', hub, members }
  const [attempt, setAttempt] = useState(0); // going up tries to connect again
  const [showSettings, setShowSettings] = useState(false);
  const [upcomingEvents, setUpcomingEvents] = useState([]);
  const { googleToken, needsReconnect } = useGoogleToken(session);

  const userId = session?.user?.id;
  const accessToken = session?.access_token;
  const hubStatus = hubState.userId === userId ? hubState.status : undefined;
  const hubData = hubStatus === 'ready' ? hubState.hub : null;
  const hubMembers = hubStatus === 'ready' ? hubState.members : NO_MEMBERS;
  const connectionFailure = session ? (hubStatus === 'unreachable' ? hubState : null) : authFailure;

  // --- DASHBOARD NAVIGATION STATE ---
  const [currentIndex, setCurrentIndex] = useState(0);
  const [direction, setDirection] = useState(0);

  // --- GLOBAL SHARED STATE ---
  const [currentTime, setCurrentTime] = useState(new Date());
  const [weatherData, setWeatherData] = useState(null);

  // --- LOOK (kept on this screen only) ---
  const [look, setLook] = useState(loadLook);
  const [showLook, setShowLook] = useState(false);
  const [sun, setSun] = useState(loadSun); // the last known sunrise and sunset, kept if the weather can't be loaded
  const dark = isDark(look, currentTime, sun, sun?.timeZone);
  useLayoutEffect(() => applyLook(look.theme, dark), [look.theme, dark]);

  useEffect(() => saveLook(look), [look]);
  const changeLook = (change) => setLook((was) => ({ ...was, ...change }));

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
        // Whatever is already on screen stays there
        if (active) setHubState((was) => (was.userId === userId && was.status && was.status !== 'unreachable' ? was : { userId, status: 'unreachable' }));
      },
    );
    return () => { active = false; };
  }, [userId, accessToken, attempt]);

  // Try again a while after each failure. Waiting for one try to finish keeps slow ones from piling up.
  useEffect(() => {
    if (!connectionFailure) return;
    const retry = setTimeout(() => setAttempt((n) => n + 1), RETRY_MS);
    return () => clearTimeout(retry);
  }, [connectionFailure]);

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
        const events = await fetchUpcomingCalendarEvents(googleToken, hubMembers);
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
  }, [googleToken, hubMembers]);

  // --- FETCH LIVE WEATHER ---
  useEffect(() => {
    async function loadWeather() {
      if (hubData?.weather_location) {
        const liveWeather = await fetchLocalWeather(hubData.weather_location);
        setWeatherData(liveWeather);
        if (liveWeather.sun) {
          setSun(liveWeather.sun);
          saveSun(liveWeather.sun);
        }
      }
    }
    loadWeather();
    
    // Refresh weather every 30 minutes so it stays accurate
    const weatherInterval = setInterval(loadWeather, 30 * 60 * 1000);
    return () => clearInterval(weatherInterval);
  }, [hubData?.weather_location]);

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

  const handleNavigate = (screen) => {
    const targetIndex = screens.indexOf(screen);
    if (targetIndex === currentIndex) return;
    setDirection(targetIndex > currentIndex ? 1 : -1);
    setCurrentIndex(targetIndex);
  };

  const screen = screens[currentIndex];
  const renderScreen = () => {
    if (screen === 'home') return <GlanceView currentTime={currentTime} weatherData={weatherData} hubData={hubData} upcomingEvents={upcomingEvents} scene={look.scene} />;
    if (screen === 'calendar') return <GridView currentTime={currentTime} weatherData={weatherData} hubData={hubData} hubMembers={hubMembers} googleToken={googleToken} />;
    return <TaskView section={screen} hubData={hubData} hubMembers={hubMembers} currentTime={currentTime} timeZone={weatherData?.timeZone} />;
  };

  // --- APP ROUTER ---

  // Checking keys on initial load
  if (connectionFailure) return <ConnectionProblem onRetry={() => setAttempt((n) => n + 1)} />;

  if (loadingAuth || (session && !hubStatus)) {
    return <div className="full-message">Igniting HearthOS…</div>;
  }

  // Not logged in -> Show the brand Lock Screen
  if (!session) {
    return <LoginScreen />;
  }

  // Logged in, but needs to set up Hub
  if (hubStatus === 'setup') {
    return (
      <SettingsModal 
        session={session} 
        isOnboarding={true} 
        // Reload so the new hub and its members are fetched, as saving settings does
        onComplete={() => window.location.reload()} 
      />
    );
  }

  // Logged in & Hub Setup, Render the swipeable hub
  return (
    <div className="app-container">
      <Menu
        screen={screen}
        onNavigate={handleNavigate}
        lookOpen={showLook}
        onLook={() => setShowLook((open) => !open)}
        onSettings={() => setShowSettings(true)}
      />
      {showLook && <LookPanel look={look} onChange={changeLook} onClose={() => setShowLook(false)} />}

      {/* Render Settings Modal conditionally as an overlay */}
      {showSettings && (
        <SettingsModal 
          session={session} 
          isOnboarding={false} 
          onClose={() => setShowSettings(false)} 
          onComplete={() => {
            setShowSettings(false);
            // window reload to clean fetch new data and re-render UI
            window.location.reload(); 
          }} 
        />
      )}

      <main className="stage">
        {needsReconnect && (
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
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={1}
              onDragEnd={handleDragEnd}
              className="screen-wrapper"
            >
              {renderScreen()}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}
