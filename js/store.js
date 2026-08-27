// State persistence: one JSON blob in localStorage, with schema migrations.

const KEY = "learner.state";
const SCHEMA_VERSION = 1;

// Ordered migrations: migrations[n] upgrades a state at schemaVersion n to n+1.
const migrations = [];

function defaultState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: {
      newPerDay: 8,
      maxReviewsPerDay: 60,
      enabledDecks: null, // null = all decks (set on onboarding)
    },
    cards: {},       // cardId -> scheduler state
    customCards: [], // { id, deck, front, back, type }
    log: {},         // dayKey -> { reviews, new }
    streak: { current: 0, best: 0, lastDay: null },
    onboarded: false,
  };
}

let state = null;

export function loadState() {
  if (state) return state;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      state = JSON.parse(raw);
      while (state.schemaVersion < SCHEMA_VERSION) {
        migrations[state.schemaVersion](state);
        state.schemaVersion += 1;
      }
    }
  } catch (e) {
    console.error("Failed to load state, starting fresh:", e);
  }
  if (!state) state = defaultState();
  return state;
}

export function saveState() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.error("Failed to save state:", e);
  }
}

export function getCardState(cardId) {
  return loadState().cards[cardId] || null;
}

export function setCardState(cardId, cardState) {
  loadState().cards[cardId] = cardState;
  saveState();
}

export function logAnswer(day, isNew) {
  const s = loadState();
  const entry = s.log[day] || (s.log[day] = { reviews: 0, new: 0 });
  if (isNew) entry.new += 1;
  else entry.reviews += 1;
  saveState();
}

export function exportJSON() {
  return JSON.stringify(loadState(), null, 2);
}

export function importJSON(text) {
  const parsed = JSON.parse(text);
  if (typeof parsed.schemaVersion !== "number" || typeof parsed.cards !== "object") {
    throw new Error("Not a Learner backup file");
  }
  while (parsed.schemaVersion < SCHEMA_VERSION) {
    migrations[parsed.schemaVersion](parsed);
    parsed.schemaVersion += 1;
  }
  state = parsed;
  saveState();
  return state;
}
