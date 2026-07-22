# Privacy Policy — Gym App

_Last updated: 2026-07-22_

Gym App ("the app") is developed by Evgeny Shmargunov. This policy explains
what data the app collects and how it's used.

## Summary

The app works entirely offline and stores all of your data locally on your
device. There is no user account, no login, no cloud sync, no analytics, no
advertising, and no third-party trackers. Nothing you enter — your profile,
workout history, or photos — is ever sent to us or to any third party.

## Data collected and where it's stored

All of the following is stored **only in a local database on your device**
(SQLite), never transmitted anywhere:

- Profile information you provide: first name, height, weight, birth date,
  gender, fitness level, and training goal
- A profile photo, if you choose to add one — stored as a local file on
  your device, never uploaded
- Your workout history: sessions, exercises, sets, weights, reps, and your
  equipment list
- Your exercise likes/dislikes

Uninstalling the app, or deleting your profile from within the app, removes
this data from your device.

## Permissions the app requests

- **Photos (read-only)** — used only if you choose to set a profile photo,
  to let you pick an image from your library. The app cannot access your
  camera and does not browse your photos for any other purpose.
- **Notifications** — used to alert you when your rest timer finishes if
  the app is in the background. You can deny this permission; the in-app
  rest timer still works without it.

## Network access

The app is offline-first: workout logging, history, and the rest timer all
work without an internet connection. The one exception is exercise
photos — for the long tail of exercises (not the small set of "staple"
movements bundled with the app), a photo is fetched over HTTPS from our
Cloudflare R2 storage the first time you view that exercise, then cached
on your device. This is a one-way, anonymous fetch of a static image file;
no information about you or your device is sent as part of it beyond what
any standard HTTPS image request includes (e.g. your IP address, handled by
Cloudflare as our hosting provider).

## Third parties

We do not share, sell, or transmit your data to any third party, because
your data never leaves your device in the first place. The app does not
integrate any analytics, crash-reporting, or advertising SDKs.

## Children's privacy

The app is not directed at children and does not knowingly collect data
from children, since all data is user-entered profile/workout information
provided voluntarily by the person using the app.

## Changes to this policy

If this policy changes, the "Last updated" date above will be revised.

## Contact

Questions about this policy: eshmargunov@gmail.com
