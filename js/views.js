// Screen renderers. Each returns HTML for #app and wires events via delegation in app.js.

import { loadState, saveState, exportJSON, importJSON } from "./store.js";
import { getCardState } from "./store.js";
import { RATING, projectInterval } from "./scheduler.js";
import { allDecks, enabledDecks, cardType, makeChoices } from "./decks.js";
import {
  buildSession, answer, finishSession, sessionCounts, dueTomorrow,
} from "./session.js";

let session = null;          // active review session
let revealed = false;        // basic card: back shown?
let choiceResult = null;     // choice card: { picked, correct }
let currentChoices = null;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
));

const isEmojiFront = (s) => /^\p{RGI_Emoji}$/v.test(s.trim());

/* ================= Today ================= */

export function renderToday(shipped) {
  const state = loadState();
  if (!state.onboarded) return renderOnboarding(shipped);

  const counts = sessionCounts(shipped);
  const st = state.streak;
  const flame = st.current > 0 ? "🔥" : "🌱";

  let action;
  if (counts.total === 0) {
    action = `<div class="card-panel" style="text-align:center">
      <p style="font-size:2rem">✓</p>
      <p><strong>All done for today.</strong></p>
      <p class="dim small">${dueTomorrow(shipped)} cards due tomorrow.</p>
    </div>`;
  } else {
    const parts = [];
    if (counts.due) parts.push(`${counts.due} due`);
    if (counts.fresh) parts.push(`${counts.fresh} new`);
    action = `<button class="btn-primary" data-action="start-session" style="min-height:64px">
      Start session<span class="btn-sub">${parts.join(" · ")}</span>
    </button>`;
  }

  return `
    <div class="hero">
      <div class="flame">${flame}</div>
      <div class="streak">${st.current}</div>
      <div class="dim small">day streak${st.best > st.current ? ` · best ${st.best}` : ""}</div>
    </div>
    <div class="stack">${action}</div>
  `;
}

function renderOnboarding(shipped) {
  const checks = shipped.map((d) => `
    <label class="check-row">
      <input type="checkbox" name="deck" value="${d.id}" checked>
      <span>${d.icon} ${esc(d.name)} <span class="dim small">(${d.cards.length})</span></span>
    </label>`).join("");
  return `
    <div class="hero"><div class="flame">🧠</div><h1>Learner</h1>
      <p class="dim">A few minutes a day. Quizzed right before you'd forget, so it finally sticks.</p>
    </div>
    <div class="card-panel">
      <h2 style="margin-top:0">Pick your decks</h2>
      ${checks}
      <div style="margin-top:16px">
        <button class="btn-primary" data-action="finish-onboarding">Start learning</button>
      </div>
    </div>
  `;
}

/* ================= Review ================= */

export function startSession(shipped) {
  session = buildSession(shipped);
  revealed = false;
  choiceResult = null;
  currentChoices = null;
}

export function hasActiveSession() {
  return session && session.queue.length > 0;
}

export function renderReview(shipped) {
  if (!session) startSession(shipped);
  if (session.queue.length === 0) return renderDone(shipped);

  const item = session.queue[0];
  const total = session.answered + session.queue.length;
  const pct = Math.round((session.answered / total) * 100);
  const type = cardType(item.card, item.deck);

  const progress = `<div class="progress"><div style="width:${pct}%"></div></div>`;
  const frontCls = isEmojiFront(item.card.front) ? "review-front emoji-front" : "review-front";

  if (type === "choice") {
    if (!currentChoices) currentChoices = makeChoices(item.card, item.deck);
    const note = item.card.note && choiceResult
      ? `<p class="review-note" style="margin-top:12px">💡 ${esc(item.card.note)}</p>` : "";
    const buttons = currentChoices.map((c) => {
      let cls = "choice-btn";
      if (choiceResult) {
        if (c === item.card.back) cls += " correct";
        else if (c === choiceResult.picked) cls += " wrong";
      }
      return `<button class="${cls}" data-action="pick-choice" data-choice="${esc(c)}" ${choiceResult ? "disabled" : ""}>${esc(c)}</button>`;
    }).join("");
    const next = choiceResult
      ? `<button class="btn-primary" data-action="next-card" style="margin-top:10px">Next</button>` : "";
    return `${progress}
      <div class="review-card" style="cursor:default;min-height:26dvh">
        <div class="${frontCls}">${esc(item.card.front)}</div>
        <div class="review-hint dim">${esc(item.deck.name)}</div>${note}
      </div>
      <div class="stack">${buttons}${next}</div>`;
  }

  // basic card
  if (!revealed) {
    return `${progress}
      <div class="review-card" data-action="reveal">
        <div class="${frontCls}">${esc(item.card.front)}</div>
        <div class="review-hint">tap to reveal · ${esc(item.deck.name)}</div>
      </div>`;
  }
  const note = item.card.note ? `<p class="review-note">💡 ${esc(item.card.note)}</p>` : "";
  const sub = (r) => {
    const d = projectInterval(item.cs, r, Date.now());
    return d === 0 ? "again soon" : d === 1 ? "1 day" : `${d} days`;
  };
  return `${progress}
    <div class="review-card" style="cursor:default">
      <div class="${frontCls}">${esc(item.card.front)}</div>
      <div class="review-back">${esc(item.card.back)}</div>${note}
    </div>
    <div class="stack">
      <button class="btn-forgot" data-action="rate" data-rating="${RATING.FORGOT}">Forgot<span class="btn-sub">${sub(RATING.FORGOT)}</span></button>
      <button class="btn-gotit" data-action="rate" data-rating="${RATING.GOT_IT}">Got it<span class="btn-sub">${sub(RATING.GOT_IT)}</span></button>
      <button class="btn-easy" data-action="rate" data-rating="${RATING.EASY}">Easy<span class="btn-sub">${sub(RATING.EASY)}</span></button>
    </div>`;
}

export function handleReviewAction(action, el, shipped, rerender) {
  const item = session && session.queue[0];
  if (!item) return;
  if (action === "reveal") {
    revealed = true;
  } else if (action === "rate") {
    answer(session, session.queue.shift(), Number(el.dataset.rating));
    revealed = false;
  } else if (action === "pick-choice" && !choiceResult) {
    const picked = el.dataset.choice;
    choiceResult = { picked, correct: picked === item.card.back };
    rerender();
    return;
  } else if (action === "next-card") {
    answer(session, session.queue.shift(), choiceResult.correct ? RATING.GOT_IT : RATING.FORGOT);
    choiceResult = null;
    currentChoices = null;
  }
  rerender();
}

function renderDone(shipped) {
  const st = finishSession();
  const s = session;
  session = null;
  const backlogNote = s.backlog > 0
    ? `<p class="dim small">You cleared a big chunk — ${s.backlog} more whenever you're ready.</p>` : "";
  return `
    <div class="hero">
      <div class="flame">🎉</div>
      <div class="streak">${st.current}</div>
      <div class="dim small">day streak</div>
    </div>
    <div class="card-panel" style="text-align:center">
      <p><strong>${s.answered} cards reviewed</strong>${s.newLearned ? ` · ${s.newLearned} new learned` : ""}</p>
      <p class="dim small">Due tomorrow: ${dueTomorrow(shipped)}</p>
      ${backlogNote}
      <div style="margin-top:14px"><a class="btn btn-primary" href="#/today">Back to Today</a></div>
    </div>`;
}

/* ================= Decks ================= */

export function renderDecks(shipped, params) {
  const decks = allDecks(shipped);
  if (params) {
    const deck = decks.find((d) => d.id === params);
    if (deck) return renderDeckDetail(deck);
  }
  const state = loadState();
  const enabled = state.settings.enabledDecks;
  const rows = decks.map((d) => {
    const counts = deckCounts(d);
    const isOn = d.id === "mine" || !enabled || enabled.includes(d.id);
    const toggle = d.id === "mine" ? "" : `
      <span class="switch"><input type="checkbox" data-action="toggle-deck" data-deck="${d.id}" ${isOn ? "checked" : ""}><span class="knob"></span></span>`;
    return `
      <div class="deck-row">
        <span class="deck-icon">${d.icon}</span>
        <a href="#/decks/${d.id}" style="flex:1;text-decoration:none;color:inherit">
          <div><strong>${esc(d.name)}</strong></div>
          <div class="deck-meta">${counts.total} cards · ${counts.newC} new · ${counts.learning} learning · ${counts.known} known</div>
        </a>
        ${toggle}
      </div>`;
  }).join("");
  return `<h1>Decks</h1><div class="card-panel" style="padding:4px 14px">${rows}</div>`;
}

function deckCounts(deck) {
  let newC = 0, learning = 0, known = 0, review = 0;
  for (const card of deck.cards) {
    const cs = getCardState(card.id);
    if (!cs || cs.state === "new") newC += 1;
    else if (cs.state === "learning") learning += 1;
    else if (cs.ivl >= 21) known += 1;
    else review += 1;
  }
  return { total: deck.cards.length, newC, learning, known, review };
}

function renderDeckDetail(deck) {
  const rows = deck.cards.map((card) => {
    const cs = getCardState(card.id);
    const cls = !cs || cs.state === "new" ? "new"
      : cs.state === "learning" ? "learning"
      : cs.ivl >= 21 ? "known" : "review";
    return `<div class="card-list-row">
      <span class="state-dot ${cls}"></span>
      <span style="flex:1">${esc(card.front)}</span>
      <span class="dim small">${esc(card.back)}</span>
    </div>`;
  }).join("");
  return `
    <div class="row"><a href="#/decks" class="dim" style="text-decoration:none">← Decks</a></div>
    <h1 style="margin-top:10px">${deck.icon} ${esc(deck.name)}</h1>
    <div class="card-panel" style="padding:4px 14px">${rows}</div>`;
}

export function toggleDeck(shipped, deckId, on) {
  const state = loadState();
  let enabled = state.settings.enabledDecks;
  if (!enabled) enabled = shipped.map((d) => d.id);
  enabled = on ? [...new Set([...enabled, deckId])] : enabled.filter((id) => id !== deckId);
  state.settings.enabledDecks = enabled;
  saveState();
}

/* ================= Add ================= */

export function renderAdd() {
  return `
    <h1>Add a card</h1>
    <p class="dim small" style="margin-bottom:16px">Caught yourself not knowing something? Turn it into a card.</p>
    <form id="add-form" class="card-panel">
      <label class="field">Question (front)<textarea name="front" required placeholder="What's the deepest lake on Earth?"></textarea></label>
      <label class="field">Answer (back)<input type="text" name="back" required placeholder="Lake Baikal"></label>
      <button class="btn-primary" type="submit">Save card</button>
    </form>`;
}

export function handleAddSubmit(form) {
  const front = form.front.value.trim();
  const back = form.back.value.trim();
  if (!front || !back) return false;
  const state = loadState();
  state.customCards.push({
    id: `user:${Date.now()}`,
    deck: "mine",
    front,
    back,
    type: "basic",
  });
  saveState();
  form.reset();
  return true;
}

/* ================= Stats ================= */

export function renderStats(shipped) {
  const state = loadState();
  const decks = allDecks(shipped);
  let newC = 0, learning = 0, known = 0, review = 0, total = 0;
  for (const d of decks) {
    const c = deckCounts(d);
    newC += c.newC; learning += c.learning; known += c.known; review += c.review; total += c.total;
  }

  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const entry = state.log[key] || { reviews: 0, new: 0 };
    days.push({ label: d.getDate(), count: entry.reviews + entry.new });
  }
  const max = Math.max(1, ...days.map((d) => d.count));
  const bars = days.map((d) => `<div class="bar" style="height:${Math.round((d.count / max) * 100)}%" title="${d.count}"></div>`).join("");
  const labels = days.map((d, i) => `<span>${i % 2 ? "" : d.label}</span>`).join("");

  return `
    <h1>Stats</h1>
    <div class="stat-grid" style="margin-top:14px">
      <div class="stat-tile"><div class="num">🔥 ${state.streak.current}</div><div class="lbl">CURRENT STREAK</div></div>
      <div class="stat-tile"><div class="num">${state.streak.best}</div><div class="lbl">BEST STREAK</div></div>
      <div class="stat-tile"><div class="num">${known}</div><div class="lbl">CARDS KNOWN</div></div>
      <div class="stat-tile"><div class="num">${dueTomorrow(shipped)}</div><div class="lbl">DUE TOMORROW</div></div>
    </div>
    <div class="card-panel">
      <strong class="small">Last 14 days</strong>
      <div class="bars">${bars}</div>
      <div class="bars-labels">${labels}</div>
    </div>
    <div class="card-panel" style="margin-top:10px">
      <p class="small dim">${total} cards total · ${newC} unseen · ${learning} learning · ${review} reviewing</p>
    </div>
    <h2>Backup</h2>
    <div class="stack">
      <button data-action="export">Export progress (JSON)</button>
      <button data-action="import">Import progress</button>
      <input type="file" id="import-file" accept="application/json" hidden>
    </div>`;
}

export { exportJSON, importJSON };
