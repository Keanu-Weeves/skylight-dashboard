import { Component } from 'react';
import { afterCrash } from '../lib/recovery';
import { reportCrash } from '../services/crashReport';

const KEY = 'hearthos-crash';
const RETRY = 30 * 1000;

function rememberCrash() {
  let past = null;
  try { past = JSON.parse(sessionStorage.getItem(KEY)); } catch { /* start counting again */ }
  const crash = afterCrash(past, Date.now());
  try { sessionStorage.setItem(KEY, JSON.stringify(crash)); } catch { /* the wait just won't grow */ }
  return crash.wait;
}

/** Catches a crash in whatever is inside, reports it, and starts again by itself, since a wall display may have nobody nearby. */
export default class CrashGuard extends Component {
  state = { crashed: false };

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  componentDidCatch(error) {
    reportCrash(error);
    clearTimeout(this.timer);
    this.timer = setTimeout(this.startAgain, rememberCrash());
  }

  // Tasks and Kitchen share one guard, and a crash in one shouldn't block the other
  componentDidUpdate(before) {
    if (this.state.crashed && before.screen !== this.props.screen) this.startAgain();
  }

  componentWillUnmount() {
    clearTimeout(this.timer);
  }

  // One screen can be drawn again by itself. When the whole app stopped, the page has to load again.
  startAgain = async () => {
    clearTimeout(this.timer);
    if (!this.props.wholeApp) {
      this.setState({ crashed: false });
      return;
    }
    // Reloading while offline would swap this message for the browser's error page, which may never retry
    const reachable = await fetch('/', { cache: 'no-store' }).then((res) => res.ok, () => false);
    if (reachable) window.location.reload();
    else {
      clearTimeout(this.timer);
      this.timer = setTimeout(this.startAgain, RETRY);
    }
  };

  render() {
    if (!this.state.crashed) return this.props.children;
    return (
      <div className="full-message" role="alert">
        <h1>This screen had a problem</h1>
        <p>Your family's information is safe. HearthOS will start it again by itself.</p>
        <button className="solid" onClick={this.startAgain}>Start again now</button>
      </div>
    );
  }
}
