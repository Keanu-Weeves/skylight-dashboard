// The demo is the app at /?demo, so a link can open it, and leaving the address leaves the demo.
export const isDemo = typeof window !== 'undefined' && new URLSearchParams(window.location?.search).has('demo');
export const enterDemo = () => window.location.assign('/?demo');
export const leaveDemo = () => window.location.assign('/');
