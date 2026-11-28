// Pomodoro timer state. Pure: the caller supplies elapsed seconds.
export function createTimer({ focusMin = 25, breakMin = 5 } = {}) {
  const f = clampMin(focusMin, 25), b = clampMin(breakMin, 5);
  return { phase: 'focus', focusMin: f, breakMin: b, remaining: f * 60, running: false, cycles: 0 };
}
export function clampMin(v, fallback) { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(1, Math.min(180, n)) : fallback; }

export const startTimer = (s) => ({ ...s, running: true });
export const pauseTimer = (s) => ({ ...s, running: false });
export const resetTimer = (s) => ({ ...s, phase: 'focus', remaining: s.focusMin * 60, running: false });

// Moves the clock on. When a phase ends the timer switches to the other phase and keeps running.
// Returns { state, finished } where finished is the phase that just ended, or null.
export function tickTimer(s, seconds = 1) {
  if (!s.running || !(seconds > 0)) return { state: s, finished: null };
  const left = s.remaining - seconds;
  if (left > 0) return { state: { ...s, remaining: left }, finished: null };
  const finished = s.phase;
  const next = finished === 'focus' ? 'break' : 'focus';
  return { state: { ...s, phase: next, remaining: (next === 'focus' ? s.focusMin : s.breakMin) * 60, cycles: s.cycles + (finished === 'focus' ? 1 : 0) }, finished };
}

export function formatClock(sec) {
  const s = Math.max(0, Math.round(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
