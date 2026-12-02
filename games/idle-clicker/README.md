# Coin Tycoon (Phase 1 game #2, idle clicker)

Tap the coin, buy upgrades, earn while away, prestige for permanent bonuses. Built for web game portals, later an Android wrap (Capacitor + AdMob).

```
npm install
npm run dev     # local
npm test        # game rules (costs, income, offline, prestige, save/load)
npm run build   # dist/ -> zip and upload to a portal
```

## Monetisation hooks (src/ads.ts is shared with merge-2048)
- Rewarded, opt-in: "2x coins 60s" and "Collect 2x" for offline earnings. If the ad fails the player still gets the base reward.
- Interstitial: only when the player confirms Prestige (natural break). Never mid-tap.
- `ads.gameplayStart/Stop` wrap real play (portals require it).

## Tuning knobs (src/logic.ts)
`UPGRADES`, `COST_GROWTH` (1.15), `OFFLINE_CAP_SECONDS` (2h), `OFFLINE_RATE` (0.5), `STAR_BONUS` (+25%/star), `PRESTIGE_DIVISOR`.
Tune using portal stats: session length and day-1 retention.

## Before submitting to a portal
- Check each portal's current SDK docs and rules; add its `<script>` tag to index.html.
- Add a 512x512 icon and 2-3 screenshots.
