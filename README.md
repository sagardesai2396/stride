# Stride: plan, track and finish what matters (iPhone web app)

One app for **projects, monthly goals, weekly plans, a 24-hour daily schedule and habits**, with a success score that tells you whether each project is on track.
Local-first: everything stays on your iPhone (IndexedDB). No account, no tracking, works offline.

## What it does
- **Projects → month → week → day.** A project has a deadline and a definition of success. Monthly goals break it down, weekly plans pull tasks from them, and the daily plan puts them on a 24-hour timeline.
- **Success score (0–100) per project:** 40% pace, 25% consistency, 20% plan accuracy, 15% momentum. Shows On track / At risk / Behind with the formula visible in the app.
- **24-hour planner:** tap to add, drag to move or resize, overlap warnings, auto-fit tasks into free time, daily routine (sleep, meals, deep-work windows).
- **Top 3, priorities, rollover** of unfinished tasks, **focus timer** with planned-vs-actual time, **weekly and monthly reviews**, **energy and best-hours insights**.
- **Habits and goals** with tiny versions, if-then plans and forgiving streaks.
- **Calendar alerts:** export the day or week to iPhone Calendar (alerts fire even when the app is closed).

## Put it on your iPhone
Served over HTTPS (GitHub Pages deploys automatically from `main`). Open the link in **Safari → Share → Add to Home Screen**.

## Develop
```
npm install
npm run dev       # local dev server
npm test          # engine tests (scheduling, planning, project health, calendar export, migration)
npm run build     # outputs dist/
```

## Known limits
- No real push notifications (a web app can't without a server). Use Calendar export for reminders.
- Data lives only on the device. Use **Preferences → Export backup** regularly. Deleting the Home Screen icon or clearing Safari data erases it.
- No home-screen widgets or cross-device sync (would need a native app or an account).
- Time blocking and weekly reviews are supported by practitioner evidence, not controlled trials. If-then planning has the strongest research support.
