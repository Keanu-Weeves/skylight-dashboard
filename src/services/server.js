// Talks to HearthOS's own server functions in api/.
import { createDemoServer } from '../demo/server.js';
import { isDemo } from '../demo/mode.js';

const TIMEOUT = 30 * 1000; // a stalled request would leave a form waiting forever
const send = isDemo ? createDemoServer() : (url, options) => fetch(url, options);
let getToken = async () => null;

/** Tells this file how to get the signed-in person's session token. */
export const signInWith = (source) => { getToken = source; };

/** Asks a server function. Failures are errors whose `code` is the server's reason, or undefined when it couldn't be reached. */
export async function askServer(method, path, body) {
  const token = await getToken();
  const response = await send(`/api/${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  const answer = await response.json().catch(() => null);
  if (!response.ok || !answer) throw Object.assign(new Error(`The server answered ${response.status} ${answer?.error ?? ''}`), { code: answer?.error });
  return answer;
}
