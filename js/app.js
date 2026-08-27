import { loadState, saveState, exportJSON, importJSON } from "./store.js";
import { loadDecks } from "./decks.js";
import {
  renderToday, renderReview, renderDecks, renderAdd, renderStats,
  startSession, handleReviewAction, handleAddSubmit, toggleDeck,
} from "./views.js";

const app = document.getElementById("app");
const tabbar = document.getElementById("tabbar");
let shipped = [];

function route() {
  const hash = location.hash || "#/today";
  const [, path, params] = hash.split("/"); // "#/decks/capitals" -> ["#", "decks", "capitals"]
  return { path: path || "today", params };
}

function render() {
  const { path, params } = route();
  let html;
  try {
    if (path === "today") html = renderToday(shipped);
    else if (path === "review") html = renderReview(shipped);
    else if (path === "decks") html = renderDecks(shipped, params);
    else if (path === "add") html = renderAdd();
    else if (path === "stats") html = renderStats(shipped);
    else html = renderToday(shipped);
  } catch (e) {
    console.error(e);
    html = `<div class="card-panel"><p><strong>Something went wrong.</strong></p>
      <p class="small dim">${String(e.message || e)}</p>
      <button data-action="retry" style="margin-top:10px">Retry</button></div>`;
  }
  app.innerHTML = html;
  tabbar.classList.toggle("hidden", path === "review");
  for (const a of tabbar.querySelectorAll("a")) {
    a.classList.toggle("active", a.dataset.tab === path);
  }
  window.scrollTo(0, 0);
}

app.addEventListener("click", (e) => {
  const el = e.target.closest("[data-action]");
  if (!el) return;
  const action = el.dataset.action;

  if (action === "start-session") {
    startSession(shipped);
    location.hash = "#/review";
  } else if (["reveal", "rate", "pick-choice", "next-card"].includes(action)) {
    handleReviewAction(action, el, shipped, render);
  } else if (action === "finish-onboarding") {
    const picked = [...app.querySelectorAll('input[name="deck"]:checked')].map((i) => i.value);
    const state = loadState();
    state.settings.enabledDecks = picked.length ? picked : null;
    state.onboarded = true;
    saveState();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
    render();
  } else if (action === "toggle-deck") {
    toggleDeck(shipped, el.dataset.deck, el.checked);
    render();
  } else if (action === "export") {
    downloadBackup();
  } else if (action === "import") {
    document.getElementById("import-file").click();
  } else if (action === "retry") {
    render();
  }
});

app.addEventListener("change", (e) => {
  if (e.target.id === "import-file" && e.target.files[0]) {
    e.target.files[0].text().then((text) => {
      try {
        importJSON(text);
        toast("Progress imported ✓");
        render();
      } catch (err) {
        toast(`Import failed: ${err.message}`);
      }
    });
  }
});

app.addEventListener("submit", (e) => {
  if (e.target.id === "add-form") {
    e.preventDefault();
    if (handleAddSubmit(e.target)) toast("Card saved ✓");
  }
});

function downloadBackup() {
  const blob = new Blob([exportJSON()], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `learner-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---------- Toast ---------- */

const toastEl = document.getElementById("toast");
let toastTimer = null;

function toast(msg, actionLabel, onAction) {
  toastEl.innerHTML = `<span>${msg}</span>${actionLabel ? "<button></button>" : ""}`;
  if (actionLabel) {
    const btn = toastEl.querySelector("button");
    btn.textContent = actionLabel;
    btn.onclick = onAction;
  }
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  if (!actionLabel) toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2500);
}

/* ---------- Service worker + update flow ---------- */

async function registerSW() {
  if (!("serviceWorker" in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register("./sw.js");
    reg.addEventListener("updatefound", () => {
      const worker = reg.installing;
      worker.addEventListener("statechange", () => {
        if (worker.state === "installed" && navigator.serviceWorker.controller) {
          toast("Update ready", "Reload", () => worker.postMessage({ type: "SKIP_WAITING" }));
        }
      });
    });
    navigator.serviceWorker.addEventListener("controllerchange", () => location.reload());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") reg.update();
    });
  } catch (e) {
    console.warn("SW registration failed:", e);
  }
}

/* ---------- Boot ---------- */

async function boot() {
  loadState();
  try {
    shipped = await loadDecks();
  } catch (e) {
    app.innerHTML = `<div class="card-panel"><p><strong>Couldn't load decks.</strong></p>
      <p class="small dim">Check your connection and try again.</p>
      <button onclick="location.reload()" style="margin-top:10px">Retry</button></div>`;
    return;
  }
  window.addEventListener("hashchange", render);
  render();
  registerSW();
}

boot();
