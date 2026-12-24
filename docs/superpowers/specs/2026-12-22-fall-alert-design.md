# Fall alert: app and server

Date: 22 December 2026
Source: "KAKEHASHI fall alert: ESP32 design, parts and build plan" (Claude Doc), week 4 of its build plan.
Goal: when her pendant senses a possible fall, or she holds its button for help, the people she chose are asked to check on her. Built and tested with simulated events; no pendant exists yet.

## Promises the code must keep

- It never calls or messages her, and never calls 119. A person decides.
- The wording is "possible fall". It is an alert aid, not a medical device.
- Only the event, time, battery and device ID are kept. Anything else a device sends is dropped.
- "I'm OK" on the pendant (`cancelled`) is logged for tuning and never shown to family or students.
- She can switch it off and choose who is told. SOS always goes through, because she asked for help herself.
- Nobody is said to have been told unless the app can really show it to them. The neighbour and the coordinator have no login, so the app asks people to phone them.

## Rules (`packages/shared/fallAlert.ts`)

| Rule | Value |
|---|---|
| Possible fall while switched off | Logged, nobody asked, server answers `told: false` |
| SOS while switched off | Still opens an alert |
| Same alert arrives again within 60 s | A pendant retry: joins the open alert, nothing changes |
| Another alert after 60 s while one is open | Asks everyone again and clears "I'm checking" |
| SOS during a possible fall | The open alert becomes an SOS |
| Nobody taps "I'm checking" for 3 min | Stage `unanswered`: stronger banner, tell the coordinator |
| "I'm checking" but no result for 10 min | Stage `overdue`: others are asked again and can take over |
| Result "needs help" or "no answer" | Stage `decide`: reminder that a person decides about 119 |
| Result "fine" or "someone is with her" | Alert closes; the result stays visible for 30 min |
| She presses "I'm OK" on her screen | Shown to her circle and stops the 3-minute escalation. Does not close the alert: only a person who reached her does |
| Real event during a simulated alert | The simulated alert ends and a real one opens |
| Who can be told | Family, students, neighbour. Family or students must stay ticked, or nobody would see it |
| Pendant silent for 75 min, or battery at 20% or less | A notice for students, never an alarm |

Stages are worked out from timestamps when the app asks, so there are no timers to lose when the server restarts.

## Server

- `POST /api/pendant-events`, header `X-Pendant-Key`. Keys come from `PENDANT_KEYS=pendant-001:<key>` in `apps/server/.env`. Unknown device, wrong key or no keys set: 401. The pendant keeps beeping and retrying on any non-2xx answer, which is what we want.
- `GET /api/home/:id/fall-alert?role=her|family|student` returns only what that role should see.
- `POST .../fall-alert/settings`, `/check`, `/result`, `/ok`, `/simulate`. Simulating works only for the example family.
- Stored apart from `Home`, because the home bundle goes to every role and must not carry cancelled alarms.

## Screens

- Family and student: a banner pinned under the top bar on every page while an alert is open, checked every 10 s.
- Family: one line on the home page saying whether they would be told.
- Student: a "Pendant" task with last contact and battery.
- Until a pendant has been heard from, every screen says none is connected, so "on" never suggests protection that is not there.
- Her: "Fall alert" page under My Home, and one calm line on Today during an alert. It replaces the unused `HerCircle.tsx` preview.
- `/developer/agents`: a "Fall alert" task with the simulate buttons.

## After an alert: a safer home

- Once a person has reached her, students (if she asked them) get one question for the next visit. It is not shown to family, and never follows a cancelled alarm.
- The student picks the room she names. The app lists fixes already in the plan for that room but not done, then up to three ideas, with a night light first from 17:00 to 06:00 Japan time.
- Adding one uses the existing safer home plan, as a suggestion. She decides, as always. The note stays empty, because family who were not told about the alert can read the plan.
- "We talked about it", "It was not a fall" and "She'd rather not say" all end the question. Only the answer is kept, not the place.
- The bath and stairs are in the plan as places to make safer, not rooms to sort (`status: 'safety'`). They take no items or photos and do not count towards "rooms made safer". Homes saved before this gain them without losing anything.
- Ideas for the bath never include a night light, because it is a wet room. Ideas for the stairs never include "remove a step".
- Outside, and anywhere else, still goes to the field notes.

## Not in this version

Push notifications, logins for the neighbour and coordinator, more than one pendant per home, and anything on the pendant itself.
