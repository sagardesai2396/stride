# Merge 2048 (Phase 1 game #1)

Casual HTML5 puzzle, built for web game portals (Poki / CrazyGames / GameDistribution) and later an Android wrap (Capacitor + AdMob).

```
npm install
npm run dev     # local
npm test        # game rules
npm run build   # dist/ -> zip and upload to a portal
```

## Monetisation hooks (src/ads.ts)
- Interstitial: only after game over, when the player presses Play again.
- Rewarded: "Undo (watch ad)". Player opts in, never forced.
- `ads.gameplayStart/Stop` wrap real play (portals require it).
- Portal SDK is auto-detected (`PokiSDK`, `CrazyGames.SDK`); otherwise a dev stub runs. Add the portal's `<script>` tag in index.html when submitting.

## Before submitting to a portal
- Check each portal's current SDK docs and rules (ads.ts follows them from memory).
- Add a 512x512 icon + 2-3 screenshots; most portals ask for them.
- Judge by portal stats: day-1 retention and session time, not downloads.
