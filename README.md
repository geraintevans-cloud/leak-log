# Leak Log

A personal, offline log of leak finds for a phone. Plain HTML, CSS and JavaScript: no build step, no server, no login, no analytics.

## Put it online

The site is the `app` folder. It is live at https://leak-log.vercel.app. Until GitHub is connected inside Vercel, a push does not publish by itself: a new Vercel deployment has to be started, which copies `app` from `main`. The site holds only the empty app; finds never leave the phone.

Keep the same address for good. Finds belong to the address the app was installed from, so moving it means a backup and restore.

## Install on a phone

**iPhone:** open the link in Safari, tap Share, then Add to Home Screen, then Add. Do this before logging anything, because finds saved in Safari don't move to the installed app.

**Android:** open the link in Chrome, tap the three dots, then Add to Home screen or Install app.

Open it once from the new icon with signal. After that it works with none.

## How the figures work

| Figure | Rule |
|---|---|
| Finds | Suspected, confirmed and repaired. "Not found" visits are counted separately |
| Confirmed % | Confirmed plus repaired, out of every job logged |
| Loss located | Confirmed and repaired finds with an estimate |
| Homes | Litres/day divided by 350 |
| This week arrow | Finds so far this week against the same point last week. Weeks start on Monday |
| Samples | Never in reports or the CSV. Ignored by the dashboard after the first real find |

Only the JSON backup resets the backup reminder, because a CSV can't be restored.

## Pipe card

MDPE and PVC ranges come from published correlator tables and field tests (Sewerin). The other ranges are calculated from typical pipe stiffness and wall thickness; the metals agree with the 1,200 m/s quoted in the IWA leak detection guide. A leakage engineer should look it over before anyone relies on it.

## Updating

Change `V` in `sw.js` with every release, or phones will keep the old version. The app then offers "Update now".

## Ideas for version 2

1. Follow-up list for suspected leaks not yet confirmed
2. Link repeat visits to the original find
3. Monthly trend chart for appraisals
4. Encrypted backups
5. Correlator distance calculator
