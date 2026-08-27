# Learner

A tiny spaced-repetition quiz PWA. A few minutes a day, remembered for good.

- **Method**: active recall + spaced repetition (simplified SM-2). Due reviews first, then a small batch of new cards each day.
- **Decks**: world capitals, flags, countries & places, solar system, space & astronomy, general knowledge — plus your own cards.
- **Stack**: zero-build vanilla JS. No npm, no bundler. Static files only.
- **Data**: everything stays on your device (localStorage). Export/Import backup from the Stats screen.
- **Offline**: full offline support via a service worker after first load.

## Develop

```sh
# serve the parent directory so the /learner/ subpath matches GitHub Pages
cd .. && python3 -m http.server 8000
# open http://localhost:8000/learner/
```

## Release

1. Bump `VERSION` in `sw.js` (and add any new files to its `ASSETS` list).
2. Commit and push to `main`. GitHub Pages serves the rest.

## Deck format

Deck content lives in `decks/*.json`, registered in `decks/index.json`. Card ids
(`deckSlug:stableKey`) are permanent — never reuse an id for a different fact, or
someone's review schedule will apply to the wrong card. New cards just appear as
unseen; editing a card's text keeps its schedule.
