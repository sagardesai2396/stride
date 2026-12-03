# Portal submission package

Two packages: `coin-tycoon/` (submit first) and `merge-2048/` (a plain 2048 clone, likely to be rejected or ignored).
Each folder has:
- `<game>-crazygames.zip`: build WITH the CrazyGames SDK v3 script. Upload this one to CrazyGames.
- `<game>-build.zip`: plain build with no portal SDK (for Poki after you add their tag, or your own site).
- `icon-512x512.png`, `cover-1920x1080.png`, `cover-800x800.png`, `cover-800x1200.png`, `screenshot-*.png`, `LISTING.md` (text to paste into the form).

## What you do yourself (accounts and payouts are yours)
1. Create a developer account on the **CrazyGames Developer Portal** (free; CrazyGames does not require exclusivity).
2. Upload `<game>-crazygames.zip`, the images and the text from `LISTING.md`. Check the image sizes against the upload form (I made 1920x1080, 800x800, 800x1200, 512x512; the official docs were not reachable from here).
3. Use the portal's preview tool, then send for review.
4. Account > Billing: finish all 4 steps (name, PAN-matching legal name, bank or PayPal, tax form). Do this early, because mistakes there delay payouts. Minimum payout EUR 100, paid monthly.
5. Poki: apply at Poki for Developers. Read the deal first (default can be web-exclusive for years). Use the script tag Poki gives you, add it to `games/<game>/index.html`, `npm run build`, zip `dist/`.
6. Never share bank, PAN or passwords in chat; enter them only in the portal's own Billing form.

## What the build already does
- `src/ads.ts` auto-detects `CrazyGames.SDK` or `PokiSDK`. For CrazyGames (official v3 docs): `SDK.init()`, `game.loadingStart/loadingStop`, `game.gameplayStart/gameplayStop`, `ad.requestAd('midgame'|'rewarded', {adStarted, adFinished, adError})`.
- Rewarded ads are opt-in; no reward if the ad errors or has no fill. A midgame ad only comes at a natural pause (Prestige, Play again).
- `npm run build:crazygames` in each game folder rebuilds the CrazyGames version into `dist-crazygames/`.
- Tested in a browser against a fake SDK: right calls at the right moments, reward on adFinished, none on adError, game still works if the SDK fails to load. Not tested against the real SDK or portal.

## Limits and risks
- Nothing has been submitted. A portal may reject a game, and acceptance is not earnings; a first game often makes little or nothing.
- Cover art shows the "(watch ad)" button text. If a portal dislikes it, rename the button and retake the screenshot.
- If the SDK is blocked (for example by an ad blocker), the game falls back to a stub that gives rewards without an ad. Harmless, but no revenue from that player.
