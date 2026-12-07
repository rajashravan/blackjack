# Twenty-One

A blackjack desktop app (Electron + React) for learning the odds. Beginner mode adds a coach that shows the
exact win/push/lose odds and expected value of every move, explains the best play, and can quiz and grade you.

- `npm run dev`: hot-reloading dev app
- `npm start`: build and run
- `npm run dist`: package `release/mac-arm64/Twenty-One.app`
- `npm test`: engine and game tests

Odds come from an exact EV calculation using the shoe's composition minus the cards on the table
(`src/engine/odds.ts`). The strategy chart is computed from the same engine, so it updates with the table rules.

Play it in the browser: https://rajashravan.github.io/blackjack/
