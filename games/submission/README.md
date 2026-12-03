# Portal submission package

Two ready-to-upload packages: `coin-tycoon/` (submit first) and `merge-2048/` (a plain 2048 clone, likely to be rejected or ignored).

## What you do yourself (accounts and payouts are yours)
1. Create a developer account on **Poki for Developers** and on the **CrazyGames Developer Portal**.
2. Upload `<game>-build.zip`, the images and the text from `LISTING.md`. The upload form states the exact image sizes it wants. I made 1920x1080, 800x800, 800x1200 and 512x512, so check them against the form (I could not open the portals' docs from this session).
3. Add the portal's SDK script tag that the portal gives you to `index.html` (`games/<game>/index.html`, where the comment says so), rebuild with `npm run build`, and zip `dist/` again.
4. Test in the portal's own preview or inspector tool before sending for review.
5. Payout details (bank, tax) are filled in on the portal. CrazyGames pays from EUR 100.

## What the game already does
- `src/ads.ts` auto-detects `PokiSDK` or `CrazyGames.SDK`. Calls used: init, gameLoadingFinished, gameplayStart, gameplayStop, commercialBreak, rewardedBreak (Poki); the CrazyGames v3 equivalents. The Poki names match their public docs per my search, CrazyGames names are from memory. Check both against the current SDK docs.
- Rewarded ads are opt-in. A commercial break only comes at a natural pause. Builds are under 10 KB zipped with no external files.

## Limits and risks
- Nothing has been submitted. A portal may reject a game, and acceptance is not earnings. See the earlier estimate: a first game often makes little or nothing.
- The cover art shows the "(watch ad)" button text. If a portal dislikes that, take a new screenshot from the game after renaming the button.
