# Stride: plan, track and finish what matters (iPhone web app)

One app for **projects, monthly goals, weekly plans, a 24-hour daily schedule and habits**, with a success score that tells you whether each project is on track.
Local-first: everything stays on your iPhone (IndexedDB). No account, no tracking, works offline.

## What it does
- **Write the work, give it a date, Stride plans the rest.** Create a project (name + final deadline), then add work items with a *complete by* date and a priority (High / Medium / Low). Type a whole item in one line (`Design logo 15 Dec high`) or paste a list.
- **Month, week and day are built for you.** Work is grouped by the month it must be finished in. Stride spreads each item over the days before its deadline (High priority first, evenly loaded, never earlier than a lead time before the deadline) so your weekly plan and today's to-do fill in by themselves. Anything you place by hand is never moved.
- **Success score (0-100) per project:** 40% pace, 25% consistency, 20% deadlines kept, 15% momentum. Shows On track / At risk / Behind with the formula in the app.
- **Today:** a simple to-do, a Catch up card when things slip, and a 24-hour *Time blocks* view (tap to add, drag to move or resize, auto-fit, daily routine).
- **Focus timer** with planned-vs-actual time, **weekly and monthly reviews**, **energy and best-hours insights**, **habits and goals** with tiny versions and forgiving streaks.
- **Calendar alerts:** export the day or week to iPhone Calendar (alerts fire even when the app is closed).

## Put it on your iPhone
Served over HTTPS (GitHub Pages deploys automatically from `main`). Open the link in **Safari → Share → Add to Home Screen**.

## Develop
```
npm install
npm run dev       # local dev server
npm test          # engine tests (auto-planner, list parser, scheduling, project health, calendar export, migration)
npm run build     # outputs dist/
```

## Known limits
- No real push notifications (a web app can't without a server). Use Calendar export for reminders.
- Data lives only on the device. Use **Preferences → Export backup** regularly. Deleting the Home Screen icon or clearing Safari data erases it.
- No home-screen widgets or cross-device sync (would need a native app or an account).
- Time blocking and weekly reviews are supported by practitioner evidence, not controlled trials. If-then planning has the strongest research support.
