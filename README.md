# KAKEHASHI 架け橋

実家じまい, started early and done together. The same two students visit an older parent every month: tea first, her stories, one room at a time, and a safer home. She decides everything, and "Not now" is the default answer. The adult child far away follows along in a digital 実家 and a monthly letter.

TGIC 2026 (Tokyo Global Innovation Challenge) entry. The app ships with an example family: Michiko Tanaka in Niigata, her son Kenji, and students Yui and Arif. All people are illustrative.

**Try it online:** https://kakehashi-epq6.onrender.com (free hosting: the first visit after a quiet spell takes up to a minute, and the example family resets when the service restarts).

## Who uses it

| Role | What they can do |
| --- | --- |
| **Michiko** (her own screen) | Large text, few choices. See who is visiting next and who is coming to help, with the door rule against repair scams. Ask for help in two taps. Say how a job went. Choose who is asked to check on her if her pendant senses a possible fall. |
| **Family** | The visit thread (every visit as a knot on a thread). The **digital 実家**: 3D house, floor plan, memory mode, neighbourhood map. Item stories and recordings. Share a **wish** about an item (never a vote). Safer home plan with costs, the house's future, help bookings, live outings. Plan and payment, visit reports, the monthly letter, call notes. |
| **Students** | A **Wallet** of earnings and a savings goal. A visit in three steps: **Before** (field notes, consent), **With her** (items, her stories, item photos, room photos, safer home, help, the house's future, activities, outing sharing), **After** (visit report with a fresh-eyes check, monthly letter, calls). **Team** tab: the seven-step evaluation every student passes. |
| **Helpers** | Checked local workers find jobs on the **job board**, at a price set beforehand, and see what they receive after the 15% fee. |
| **Story readers** | Anyone: read stories she chose to share, and send kind words that students approve. |

Every screen switches between Japanese and English.

## Run it

Requires Node.js 20 or newer.

```
npm install
npm run dev
```

This starts the API server on port 4100 and the Expo app on port 8081.

- **Browser:** open http://localhost:8081
- **Phone:** install **Expo Go** and scan the QR code Expo prints (phone and laptop on the same Wi-Fi). Taking photos, audio recording and location sharing work best here.
- If the phone can't reach the server, copy `apps/mobile/.env.example` to `apps/mobile/.env` and set `EXPO_PUBLIC_API_URL` to the address the server prints (for example `http://192.168.1.20:4100`).
- The maps need an internet connection.
- An "error installing React Native DevTools" line at start-up is harmless; the app runs without the debugger.

The example family's dates move along with today, so its next visit is always still to come. To start over with it: `npm run reset` (while the server runs).

To check colour contrast after changing the theme: `npm run contrast -w apps/mobile` (every text and background pair must meet WCAG AA).

### Public demo link (Render)

`render.yaml` sets up one free Render web service: the server is the API and also serves the built web app, so there is a single link to share. On [render.com](https://render.com), sign in with GitHub, choose **New → Blueprint**, pick this repository and apply.

- The free service sleeps after about 15 minutes without visitors; the first visit after that takes up to a minute.
- Demo data resets to the example family whenever the service restarts, and changes visitors make are shared by everyone using the link.
- No API keys are set: AI estimates run offline and payments stay in demo mode. Don't add live keys to a public demo.
- Demo photos are the team's own pictures, committed in `apps/server/demo` (the sunglasses), so the hosted demo shows them too. Never use a stranger's or a seller's photo. To add one: `npx tsx scripts/make-demo-asset.ts <photo> <item id>` in `apps/server` makes a resized WebP without metadata (phone photos can carry GPS); then add its frame to `scripts/make-demo-cartoons.ts` and run that to make its cartoon picture.

To try the hosted build locally: `EXPO_PUBLIC_API_URL=same-origin npm run build:hosted`, then `npm run start:hosted` and open http://localhost:4100.

## Features

### Visits, stories and her choice

- Her stories: the story behind an item in her words and her real voice (with consent), kept for the family even after the item has gone.
- **Item photo album:** swipe through an item's pictures like a post: a photo of the item today, old family photos, and illustrations, which always carry an "Illustration (AI-made)" label so nothing imagined passes as a real memory. Photos stay private to the family.
- **Scan an item:** the student ticks "She said it is OK to photograph this item", takes a photo and draws a frame round the item. A light sweeps over it, the room fades away and the item is left as a cartoon. They can rub out what does not belong or paint back a missing part, then choose its size, its room and **where it is kept** (on the shelf, in a drawer of the chest, in the wardrobe, on the floor), and it drops into the house. The app then asks whether she would like to tell its story now. All of this runs on KAKEHASHI's own server (no AI service, no key), and saved photos lose their hidden location data. Without a photo, the item gets a drawing.
- **Change, move or remove an item**, with an undo. A removed item can come back for 24 hours, then its photos and story are deleted. An item with a delivery or a handover record cannot be removed.
- Her choice for each item, with **Not now** first. An item she agrees to let go stays home until the next visit, in case she changes her mind.
- Visit reports pass a **fresh-eyes check** for pushy or disrespectful wording, then the student ticks **"I read this report myself"** before it can be sent. The family sees "Read by Yui before sending". The monthly letter can't be marked printed until a student confirms they read the whole letter.
- Between visits: a printed monthly letter (思い出だより) and a phone call, logged for the family with her agreement.

### Digital 実家

- **3D house** in cartoon style that fits a phone: drag to turn, zoom with the buttons, a pinch or the scroll wheel, tap a room to look inside, tap an item to see a card with its story. Every room has its **furniture, and items are life-size: on it, hanging in it or in an open drawer**. **A scanned item becomes a solid thing, not a flat picture**: it gets its shape from the outline of its photo, turns with its furniture, and has the room's light and a shadow. Tap a piece of furniture to see what is kept there, or pick an item from the list to be shown where it is. **An item that has left stays as a pale shape** where it used to stand, with its story and where it went. **Colour by** her choices, stories or planned fixes, with counts. **Evening light** shows the house at night lit only by night lights: *Tonight* (installed) or *With her plan* (also the ones she agreed to); unfixed fall risks pulse red.
- **Arrange the furniture** so the house looks like her real home: add a piece from 14 kinds, drag it or tap the floor where it goes, nudge it with arrows, turn it, move it to another room, name it ("Father's bookshelf") or remove it. Pieces stay inside the walls, never overlap and turn their back to a wall. **What is kept in a piece goes with it**; when a piece is removed its items stay in the house, on the floor close by, and undo puts everything back for 24 hours. For the family and the visiting student; her own view does not show it.
- **Floor plan** with the same furniture, item pictures and room photos, and **memory mode** (the house at dusk, every item with a story glowing, plus a memory tour).
- **Neighbourhood map** (MapLibre GL, OpenFreeMap tiles): her places as lettered pins (A–F: activity venues, her care support centre, doctor, supermarket, library) and every other clinic, pharmacy, care place and shop nearby as dots, with walking times and directions. The places are real, copied from OpenStreetMap (see `apps/server/src/nearby.ts`); her home and the activities are examples.

### Safer home plan (安心リフォーム)

Students note small fixes with her (handrail, removing a step, non-slip floor, sliding door, night light) in any room, the bath or the stairs, with a length, count or area. She decides each one. The family sees a costed plan and an estimate of the care-insurance home-modification subsidy (介護保険の住宅改修: usually up to ¥200,000 of eligible work, often 90% covered, after care-level certification and approval). Prices in `packages/shared` are examples for QS members to replace with real local quotes.

### The house's future (家のこれから)

Japan has about 9 million empty homes (空き家). Only if she brings it up, students write down her wish for the house in her own words ("not decided yet" is the default). The family adds notes (wishes, not votes) and sees the condition noted on visits, what the house would cost each year if it stood empty, and early steps such as the inheritance registration required since April 2024. It is not a listing: KAKEHASHI never sells houses and takes no fees from estate agents.

### Help at home and the job board

1. She asks for help (garden, cleaning, small repair, heavy lifting) on her screen, by phone or on a visit.
2. With her, a student sets the price and date, ticks that she agreed to the price, and **posts it to the job board** (or books a helper directly).
3. **Helpers** who passed ID, interview and training checks see open jobs matching their skills: the price, the date, the **area only** (never her name or address), what they receive, and the fee.
4. A helper accepts; the job appears on her screen under "Who is coming". Afterwards she rates it.

**Commission:** KAKEHASHI keeps **15%** of each job for checks, insurance and coordination; the helper keeps 85% (a ¥6,000 job pays the helper ¥5,100).

**Rules for helpers** (shown on their screen): only checked helpers see or accept jobs; the price is fixed before they go, with no extra charges, new work or selling on the day; no cash or gifts from her, payment only through KAKEHASHI; go only on the booked day and show the ID; take, buy or throw away nothing outside the job; she rates every job and repeated complaints end access.

A safer-home fix she agreed to can be booked with a registered builder; finishing the job marks the fix done.

### Where is it now?

Each item's journey on a map: her home, the partner repair shop, the licensed recycler, and the new owner's **area** (a circle, never an address). While a student delivers an item, a marker moves along the route. The demo delivery (the writing desk) is simulated and labelled.

### Outing sharing

While a student walks her to an activity, the family follows the walk live on the neighbourhood map. It uses the **student's** phone, starts only after the student ticks that she agreed for this outing, stops when the outing ends or after 4 hours, and the route is then deleted (only its length is kept). Locations far from her home are refused. The demo walk is simulated and labelled.

### Weather check-in (天気の見守り)

Official warnings for her area come live from the Japan Meteorological Agency (気象庁, `/bosai/warning/data/r8/` feed since the 2026 warning revision), refreshed every 10 minutes. On any warning or emergency warning, and on heavy-snow or low-temperature advisories, students see "Call her today" and log the call: she's fine, needs help, or no answer. The family sees who called and when, with clear next steps if she needs help or did not answer; her screen shows one calm line of advice. If the weather service can't be reached the app says so. A labelled demo switch simulates a warning outside the season.

### Student wallet (学生の報酬)

A **Wallet** tab for students, like EVE's points screen. Pay is added automatically when the work is logged: each visit (when the report is sent), check-in call, weather check-in call and outing. It shows this month, waiting to be paid and paid so far, with a demo payday that pays to the student's own bank account. Students can set a **savings goal** (what for, a target, and the share of each payment to put aside) and watch it add up. A folded **long-term saving** section gives neutral information about NISA and links to the Financial Services Agency's official guide. KAKEHASHI never holds or invests students' money and gives no investment advice. Pay rates (¥1,300 an hour, ¥500 a call) are example assumptions.

### Story feed (物語の広場)

With her consent, a story can be shared publicly, named as she chooses (her first name or "someone in Niigata"), with or without her voice. She can take it down any time. Each story shows as a post: the item's photos to swipe through (only photos of the item itself, and only if she agrees; old family photos and illustrations stay with the family), or the story itself as the post when there are none, with hearts, messages and a share link. Visitors can leave their name blank to post as "Anonymous".

Above the posts, a **story globe** (adapted from EVE's EVEth) shows every shared story as a light on its town, rounded to about 10 km and never the home. Drag to spin, zoom in and out, and tap a light to open the story with "Where it went": the stages and dates of its journey, with no names or places. The demo adds six invented example stories from other towns (Akita, Sendai, Kanazawa, Onomichi, Kagoshima, Sapporo) so the globe shows how it fills up; they are marked "Example" in gold and take no messages. Messages appear only after a student approves them, and messages with links, phone numbers or emails are refused.

### EverCircle (test version)

The second pillar: a small agent on her own screen that knows only what she chooses to share. Everything runs locally with fictional people; nothing is sent anywhere.

- **Companion** (`/her/companion`): she talks about her day or her hobbies. An interest it notices (for example gardening or orchids) is only a suggestion until she taps **Remember**, and she can delete it later. Supported requests open the right KAKEHASHI screen: memories, help, today's plans, safety, smart home.
- **Friends** (`/her/friends`): matching stays off until she turns it on and chooses which remembered interests to share. A fictional neighbour then appears with the shared hobbies and an explained score. Inviting, accepting, messaging, declining, blocking and reporting each need a confirmation; blocking closes the conversation for both sides.
- **Smart home** (`/her/smart-home`): simulated lights and devices by tap, by short text command or by browser voice (reviewed before it applies). No real hardware is connected.
- **My Day**: her own reminders and activities beside the student visits, which are read from the existing visit plan and never duplicated.
- **Agent collaboration** (`/developer/agents`): a diagram of the seven logical agents for demos. Each step is shown, a permission gate can stop a workflow, and replays never repeat an action. Web builds include it only with `EXPO_PUBLIC_EVERCIRCLE_DEVELOPER=1` (set in `render.yaml`); the fictional persona switch there is not a login.

Family and student screens never read her companion conversation or remembered interests, and the raw conversation is not saved.
### Fall alert (転倒のお知らせ)

When her pendant senses a possible fall, or she holds its button for help, the people she chose are asked to check on her. The pendant is an ESP32 design that has not been built yet, so today the events are simulated.

1. The pendant beeps for 30 seconds first. If she presses "I'm OK", nobody is told; the cancel is only logged, and no screen shows it.
2. Otherwise family and students see a banner at the top of every page while the app is open. The first to tap **I'm Checking** has it, and the others see who.
3. After 3 minutes with no answer the banner gets stronger and says to phone the student coordinator. If the person checking goes quiet for 10 minutes, the others are asked again.
4. They record how she is. "Needs help" and "no answer" stay open, with a reminder to decide about 119, until someone is with her.

5. On the next visit, students see one gentle question under **With her → Home Safety and Future**: where did it happen, if she wants to talk about it? The app shows fixes already planned for that room but not done, then up to three ideas (a night light first if it was dark). She decides each one. It is asked once, the place is not saved, and the plan the family sees never mentions the alert.

On **My Home → Fall Alert** she switches it on or off and chooses who is asked. SOS works even when it is off. Students also see the pendant's battery and last contact.

**What it never does:** call or message her, call 119, or keep a location, sound or movement data. It says "possible fall", it can miss one, and it is an alert aid, not a medical device.

**Try it:** open `/developer/agents` → **Fall Alert** and press the buttons. Alerts made there say "Simulated".

**A real pendant** posts to `/api/pendant-events` with its key. Set `PENDANT_KEYS` in `apps/server/.env` (see `.env.example`), and add this line to the sketch before it sends:

```
http.addHeader("X-Pendant-Key", DEVICE_KEY);
```

## No pressure to let go

- **"Not now" is the first and default choice.** Most visits, nothing leaves the house.
- **Resale money belongs to her.** It never reduces the family's fee, and students earn nothing from resale.
- **The family shares wishes, not votes.**
- **Value is shown only when someone asks.**
- **Progress is measured in visits, stories and safer rooms**, never in items removed.

## Privacy and AI defaults

- Story recordings need her consent; the server refuses uploads without it.
- Public stories need her consent per story; visitors' messages are moderated.
- Job listings show the area only; item tracking shows the new owner's area only.
- Live location only during an outing she agreed to, deleted when it ends.
- AI never calls or texts her. Behind the scenes it checks reports, helps with letters and estimates value only when asked, and a person confirms they read anything before it goes out; the server refuses reports and letter printing without that confirmation. The one exception is the optional EverCircle companion on her own screen, which answers only when she opens it and saves nothing without her approval.

## Design

- **Visit thread:** the family home opens on a year of visits drawn as knots on a white thread over indigo cloth (藍染): done, next, and months ahead.
- Warm ivory backgrounds, sage surfaces, deep-green actions and charcoal text. Shared body text starts at 19 logical units; primary actions have a minimum height of 60. The device's own font carries the interface and Shippori Mincho remains for stories (on the web a small copy with the letters it needs, made by `apps/mobile/scripts/story-font.py`).
- **Reading settings** in the toolbar offer Normal, Large and Extra Large text, stronger contrast and reduced motion across roles. Shared controls and the older-adult pilot adopt these preferences; inline screen styles are being migrated separately. Preferences persist on web and are session-only on native.
- Long screens use **folds** with a stable labelled header, wrapping status and an announced expanded state.
- [Design system](apps/mobile/DESIGN.md), [component reference](apps/mobile/app/design-system.tsx) (`/design-system`), and [Stage 1 verification](docs/evercircle-integration/progress.md) document the implemented foundations and remaining device checks.
- **Night band:** every screen opens under a night-indigo band (夜) holding the title, with kinari text and persimmon (柿) accents; the bottom tab bars match. Pages sit on cool washi-grey paper below.
- **Decision colours keep their meaning everywhere:** moss = keep, plum = family, indigo = pass on, persimmon = recycle (in lists, the floor plan and the 3D house).
- **Laptop layout:** from 1,240 px wide the family's and the students' menu stands beside the page instead of below it, and the picture of the house is always as tall as the window allows, so all of it is in view. From 1,000 px pages with a lot on them use two columns. Phones keep one column that scrolls as usual. Her screen keeps its large text in both.
- **Accessibility:** every text and background pair meets WCAG AA (checked by `npm run contrast`), text is at least 12 px, and buttons and links are at least 44 px tall. The chosen language is remembered after a reload.
- **Visit thread:** the family home shows a year of visits drawn as knots on a white thread over indigo cloth (藍染): done, next, and months ahead.
- Long screens use **folds**: a section shows one line (title and status) until tapped.
- The design decisions and the build plan are in `docs/superpowers/`.

## AI features (optional)

Without a key, value estimates come from simple offline rules and the fresh-eyes check uses an English/Japanese word list. With a key, Claude estimates value from the photo and reviews visit reports like a cold reader:

1. Create an API key at https://console.anthropic.com and set a monthly spend limit.
2. Copy `apps/server/.env.example` to `apps/server/.env` and set `ANTHROPIC_API_KEY=...`.
3. Restart `npm run dev`.

The key stays on the server and is never sent to the app.

## Payments (optional, test mode only)

Without a key, checkout runs in **demo mode** and records a payment without charging anything. To try Stripe's test screens, set `STRIPE_SECRET_KEY=sk_test_...` in `apps/server/.env`, restart, and pay with the test card `4242 4242 4242 4242`. Live keys (`sk_live_`) are refused on purpose: this pilot never moves real money.

## Project layout

```
apps/server            Express API, JSON-file storage (apps/server/data, not committed)
  src/index.ts         API routes
  src/seed.ts          The example family
  src/mapPage.ts       Neighbourhood map page (/map/:homeId)
  src/trackPage.ts     Item tracking page (/track/:itemId)
  src/weather.ts       Live JMA weather warnings
  src/items.ts         Adding, scanning, moving and removing items
  src/cutout.ts        Finds the item inside the frame (GrabCut, plain TypeScript)
  src/cartoon.ts       Turns the cut-out into its cartoon picture (sharp)
  src/nearby.ts        Real nearby places from OpenStreetMap
  demo/                The team's own demo photos and their cartoon pictures
  scripts/             make-demo-asset.ts (photo), make-demo-cartoons.ts (cartoon pictures)
apps/mobile            Expo Router app (iOS, Android, web)
  app/                 Screens per role: her/, family/, student/, worker/, stories/, item/
  src/                 Shared components (3D house, maps, story globe, cards, i18n)
  assets/items/        Drawings for items without a photo
  scripts/             check-contrast.ts (WCAG check for the theme colours), make-item-drawings.cjs
packages/shared        Types and rules shared by both
docs/superpowers       Design specs and build plans
render.yaml            The public demo on Render
```

## Checks

```
npm run typecheck -w apps/mobile
npm test -w apps/server                                # fall alert, pendant endpoint and safer home plan
npm test -w apps/mobile                                # the solid shape an item gets from its picture
node apps/mobile/scripts/verify-all.cjs --domain-only   # 50 domain checks, no browser needed
node apps/mobile/scripts/verify-all.cjs                 # plus 7 browser suites
```

The browser suites need a web export (`EXPO_PUBLIC_API_URL=same-origin EXPO_PUBLIC_EVERCIRCLE_DEVELOPER=1 npx expo export -p web --output-dir dist --clear` in `apps/mobile`), the disposable fixture host (`node apps/mobile/scripts/preview-design-system.cjs`, in-memory data only) and a headless Chrome on `--remote-debugging-port=9223` with a temporary profile. Results go to `apps/mobile/.impeccable/review/verify-all.json`. The Stage 8 report and demo script are in [docs/evercircle-integration/stage8-final.md](docs/evercircle-integration/stage8-final.md).

## Known limits

- A pilot prototype: the sign-in is only a demonstration (one login opens every part, and the browser remembers it until you log out), and data is a JSON file.
- EverCircle keeps its data in the browser (or memory on native): not encrypted, not shared between tabs, and the fictional persona switch is not authentication. Its smart-home devices are simulated.
- Browser checks run on Chrome against an export; not yet tested end to end on a phone, with VoiceOver/TalkBack or with OS text scaling.
- Not yet tested end to end on a phone.
- Fall alerts show only while the app is open: there are no push notifications. The neighbour and the coordinator have no login, so someone has to phone them. No real pendant has been connected yet, and the free Render server sleeps and resets, so it must not be used for a real home.
- Prices, fees and subsidy figures are examples to verify.
- Demo IDs include the example family's surname; a real build should use random IDs.

## Data and credits

Map data © OpenStreetMap contributors (ODbL). Map tiles by OpenFreeMap. Weather warnings: Japan Meteorological Agency (気象庁). Places near the demo home were copied on 10 October 2026. Story globe coastlines: Natural Earth 1:50m land (public domain), via the world-atlas package. The sunglasses photo is our own.
