// Deck loading and card lookup. Shipped decks come from static JSON;
// custom cards live in user state and are merged in as a virtual "mine" deck.

import { loadState } from "./store.js";

let decksCache = null;

export async function loadDecks() {
  if (decksCache) return decksCache;
  const registry = await fetchJSON("./decks/index.json");
  const decks = await Promise.all(registry.decks.map((slug) => fetchJSON(`./decks/${slug}.json`)));
  decksCache = decks;
  return decksCache;
}

async function fetchJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url}: ${res.status}`);
  return res.json();
}

export function customDeck() {
  const cards = loadState().customCards;
  return {
    id: "mine",
    name: "My Cards",
    icon: "✏️",
    version: 1,
    defaultType: "basic",
    cards,
  };
}

// All decks including the user's custom deck (when it has cards).
export function allDecks(shipped) {
  const mine = customDeck();
  return mine.cards.length ? [...shipped, mine] : shipped;
}

export function enabledDecks(shipped) {
  const enabled = loadState().settings.enabledDecks;
  return allDecks(shipped).filter((d) => d.id === "mine" || !enabled || enabled.includes(d.id));
}

export function cardType(card, deck) {
  return card.type || deck.defaultType || "basic";
}

// 3 distractors sampled from other cards' backs in the same deck, deduped.
export function makeChoices(card, deck) {
  if (card.choices) {
    return shuffle([card.back, ...card.choices.filter((c) => c !== card.back)]).slice(0, 4);
  }
  const pool = [...new Set(deck.cards.map((c) => c.back))].filter((b) => b !== card.back);
  shuffle(pool);
  return shuffle([card.back, ...pool.slice(0, 3)]);
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
