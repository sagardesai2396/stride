# Stride: a psychology-based goal tracker (iPhone PWA)

Habits + milestone goals, built on behavior-change research (see **Me → The science** in the app).
Local-first: all data stays on the device (IndexedDB). No account, no tracking, works offline.

## Put it on your iPhone
The app must be served over **HTTPS** to install. Easiest options:
1. **Netlify Drop** – go to app.netlify.com/drop, drag the `dist/` folder (or `stride-dist.zip`). Open the URL in **Safari**.
2. **GitHub Pages / Vercel / Cloudflare Pages** – publish the contents of `dist/` (paths are relative, so subfolders work).
3. Then in Safari: **Share → Add to Home Screen**. It launches full-screen like a native app.

## Develop
```
npm install
npm run dev       # local dev server
npm test          # streak/freeze engine tests
npm run build     # outputs dist/
```

## Known limits (honest)
- iOS Web Push needs a push server, which this serverless app doesn't have. Reminders use **Add to Calendar (.ics)** per habit: recurring alert at the cue time, delivered by iOS even when the app is closed.
- iOS may clear website data for sites unused for weeks (in the installed app it's much safer). Use **Me → Export backup** now and then.
- No home-screen widgets (needs a native app).
