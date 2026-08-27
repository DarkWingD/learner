// Builds and runs today's session queue: due reviews first, then new cards.

import { loadState, getCardState, setCardState, saveState, logAnswer } from "./store.js";
import {
  newCardState, schedule, isDue, relativeOverdueness, dayKey, RATING,
} from "./scheduler.js";
import { enabledDecks, cardType } from "./decks.js";

// New cards are held back while a big review backlog exists.
const NEW_SUPPRESS_THRESHOLD = 25;

export function sessionCounts(shipped, now = Date.now()) {
  const { due, fresh } = collect(shipped, now);
  return { due: due.length, fresh: fresh.length, total: due.length + fresh.length };
}

function collect(shipped, now) {
  const state = loadState();
  const { newPerDay, maxReviewsPerDay } = state.settings;
  const today = dayKey(now);
  const introducedToday = (state.log[today] || {}).new || 0;

  const due = [];
  const fresh = [];
  for (const deck of enabledDecks(shipped)) {
    for (const card of deck.cards) {
      const cs = getCardState(card.id);
      if (!cs || cs.state === "new" || cs.state === "learning") {
        const s = cs || newCardState();
        fresh.push({ card, deck, cs: s, wasNew: s.state === "new" });
      } else if (isDue(cs, now)) {
        due.push({ card, deck, cs });
      }
    }
  }

  due.sort((a, b) => relativeOverdueness(b.cs, now) - relativeOverdueness(a.cs, now));
  const cappedDue = due.slice(0, maxReviewsPerDay);

  let newBudget = Math.max(0, newPerDay - introducedToday);
  if (due.length > NEW_SUPPRESS_THRESHOLD) newBudget = 0;
  // learning cards (seen but not yet passed) always come back regardless of budget
  const learning = fresh.filter((i) => i.cs.state === "learning");
  const brandNew = fresh.filter((i) => i.cs.state === "new").slice(0, newBudget);

  return { due: cappedDue, fresh: [...learning, ...brandNew], backlog: due.length - cappedDue.length };
}

export function buildSession(shipped, now = Date.now()) {
  const { due, fresh, backlog } = collect(shipped, now);
  return {
    queue: [...due, ...fresh],
    backlog,
    answered: 0,
    newLearned: 0,
    startedAt: now,
  };
}

// Answer the current item; mutates the session queue (requeue on Forgot).
export function answer(session, item, rating, now = Date.now()) {
  // wasNew is stamped at queue-build time: a Forgot flips state to "learning",
  // but the card still counts as today's new introduction when finally passed.
  const wasNew = !!item.wasNew;
  const next = schedule(item.cs, rating, now);
  item.cs = next;
  setCardState(item.card.id, next);

  if (rating === RATING.FORGOT || next.state === "learning") {
    // Re-ask a few cards later in this same session until it sticks.
    const pos = Math.min(session.queue.length, 3);
    session.queue.splice(pos, 0, item);
  } else {
    session.answered += 1;
    if (wasNew) session.newLearned += 1;
    logAnswer(dayKey(now), wasNew);
  }
}

export function finishSession(now = Date.now()) {
  const state = loadState();
  const today = dayKey(now);
  const st = state.streak;
  if (st.lastDay !== today) {
    const yesterday = dayKey(now - 86400000);
    st.current = st.lastDay === yesterday ? st.current + 1 : 1;
    st.best = Math.max(st.best, st.current);
    st.lastDay = today;
    saveState();
  }
  return st;
}

// Cards due strictly tomorrow (for the done/today screens).
export function dueTomorrow(shipped, now = Date.now()) {
  const tomorrowKey = dayKey(now + 86400000);
  let n = 0;
  for (const deck of enabledDecks(shipped)) {
    for (const card of deck.cards) {
      const cs = getCardState(card.id);
      if (cs && cs.state === "review" && dayKey(cs.due) <= tomorrowKey && !isDue(cs, now)) n += 1;
    }
  }
  return n;
}
