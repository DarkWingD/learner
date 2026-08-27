// Simplified SM-2 scheduler. Pure functions only — no storage, no DOM.

const DAY_MS = 86400000;
const EASE_START = 2.5;
const EASE_MIN = 1.3;
const EASE_MAX = 3.0;
const IVL_CAP = 365;

export const RATING = { FORGOT: 0, GOT_IT: 1, EASY: 2 };

export function newCardState() {
  return { ease: EASE_START, ivl: 0, due: 0, reps: 0, lapses: 0, state: "new" };
}

export function dayKey(ts) {
  const d = new Date(ts);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function startOfLocalDay(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function isDue(cardState, now) {
  return cardState.state === "review" && cardState.due <= now;
}

export function overdueDays(cardState, now) {
  if (cardState.state !== "review") return 0;
  return Math.max(0, Math.floor((startOfLocalDay(now) - cardState.due) / DAY_MS));
}

// Fragile short-interval cards sort first when clearing a backlog.
export function relativeOverdueness(cardState, now) {
  return overdueDays(cardState, now) / Math.max(1, cardState.ivl);
}

function finishSuccess(s, ivl, now) {
  ivl = Math.round(ivl * (0.95 + Math.random() * 0.1));
  ivl = Math.min(Math.max(1, ivl), IVL_CAP);
  s.ivl = ivl;
  s.due = startOfLocalDay(now) + ivl * DAY_MS;
  s.state = "review";
  return s;
}

// schedule(cardState, rating, now) -> new state object (or null when the card
// should be requeued in-session with no persisted change).
export function schedule(cardState, rating, now) {
  const s = { ...cardState };

  if (s.state === "new" || s.state === "learning") {
    if (rating === RATING.FORGOT) {
      // Stays in the session loop; persist only the learning state.
      s.state = "learning";
      return s;
    }
    s.reps += 1;
    return finishSuccess(s, rating === RATING.EASY ? 4 : 1, now);
  }

  // review card
  if (rating === RATING.FORGOT) {
    s.lapses += 1;
    s.ease = Math.max(EASE_MIN, s.ease - 0.2);
    s.ivl = 1;
    s.state = "learning";
    return s;
  }

  s.reps += 1;
  // Overdue credit: correctly recalling after a gap proves stronger memory.
  const effIvl = s.ivl + Math.floor(overdueDays(s, now) / 2);
  if (rating === RATING.EASY) {
    const next = Math.round(effIvl * s.ease * 1.3);
    s.ease = Math.min(EASE_MAX, s.ease + 0.15);
    return finishSuccess(s, next, now);
  }
  return finishSuccess(s, Math.max(effIvl + 1, Math.round(effIvl * s.ease)), now);
}

// Projected next interval in days, for button sublabels ("Got it · 6d").
export function projectInterval(cardState, rating, now) {
  if (rating === RATING.FORGOT) return 0;
  if (cardState.state !== "review") return rating === RATING.EASY ? 4 : 1;
  const effIvl = cardState.ivl + Math.floor(overdueDays(cardState, now) / 2);
  const raw = rating === RATING.EASY
    ? effIvl * cardState.ease * 1.3
    : Math.max(effIvl + 1, effIvl * cardState.ease);
  return Math.min(Math.max(1, Math.round(raw)), IVL_CAP);
}
