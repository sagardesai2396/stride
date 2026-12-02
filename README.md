# Stride: plan, track and finish what matters (iPhone web app)

One app for **projects, monthly goals, weekly plans, a 24-hour daily schedule and habits**, with a success score that tells you whether each project is on track.
Local-first: everything stays on your iPhone (IndexedDB). No account, no tracking, works offline.

## What it does
- **Give every work item a start date and an end date, and Today fills itself.** Create a project (name + final deadline), then add work with a *Start* and a *Finish by* date and a priority (High / Medium / Low). Type it in one line (`Design logo 10 Dec to 15 Dec high`, `Write copy 10-15 Dec`, `Call suppliers 20 Dec`) or paste a list with a preview.
- **Today (automatic):** an item appears when its start date arrives and stays until you finish it, labelled *Finish by Fri, Dec 18 · 3 days left*. Sections: **Overdue** (one-tap: Finish today, +1 day, +1 week, pick a date, drop), **Finish today**, **In progress**. With only an end date, the item starts today.
- **Priority and order on Today:** tap a task's priority flag to switch High / Medium / Low, and drag the ⋮⋮ handle to put tasks in your own order inside each group (Overdue, Finish today, In progress). Arrow keys work too. "Sort by priority" returns a group to automatic order.
- **Month, week and project views are built from the same dates:** work grouped by the month it must be finished in with progress, a week view showing what starts, is due or continues each day, and a week load bar.
- **Success score (0-100) per project:** 40% pace, 25% consistency, 20% deadlines kept, 15% momentum. Shows On track / At risk / Behind with the formula in the app.
- **Time blocks:** a 24-hour view (tap to add, drag to move or resize, auto-fit, daily routine) when you want to pin work to times.
- **Focus timer** with planned-vs-actual time, **weekly and monthly reviews**, **energy and best-hours insights**, **habits and goals** with tiny versions and forgiving streaks.
- **Calendar alerts:** export the day or week to iPhone Calendar (alerts fire even when the app is closed).

## Put it on your iPhone
Served over HTTPS (GitHub Pages deploys automatically from `main`). Open the link in **Safari → Share → Add to Home Screen**.

## Develop
```
npm install
npm run dev       # local dev server
npm test          # engine tests (start/end windows, list parser, scheduling, project health, calendar export, migration)
npm run build     # outputs dist/
```

## Known limits
- No real push notifications (a web app can't without a server). Use Calendar export for reminders.
- Data lives only on the device. Use **Preferences → Export backup** regularly. Deleting the Home Screen icon or clearing Safari data erases it.
- No home-screen widgets or cross-device sync (would need a native app or an account).
- Time blocking and weekly reviews are supported by practitioner evidence, not controlled trials. If-then planning has the strongest research support.
