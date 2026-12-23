# Cartoon house and item scan

Date: 23 December 2026
Goal: make the house and its items clean, friendly and easy to use on a phone, and make adding an item a moment worth showing: the item is scanned, lifted out of its room and set down in the house where it really stands.

## Promises the code must keep

- Nobody photographs her things without asking. The photo buttons wait for the tick "She said it is OK to photograph this item", and the server refuses a photo without it.
- Photos go only to KAKEHASHI's own server. The cartoon is made there, without an AI service or a key.
- Saved photos lose their hidden details, such as where they were taken.
- An item that has left keeps its place, its story and where it went.
- Removing is for mistakes. It can be undone for 24 hours, and it is refused once an item has a delivery or a handover record.
- The labels "Illustration (AI-made)" stay on the demo pictures.

## The scan

| Step | What happens |
|---|---|
| Photo | Her OK, then take or choose a photo, or go on without one and use a drawing |
| Frame | Drag the corners or the whole frame, or use Smaller and Bigger |
| Scan | A light sweeps the frame while the server finds the item (about half a second on a laptop) |
| Check | Rub out what does not belong, paint back what is missing, undo a stroke |
| Place | Name, room, size (small, medium, large) and a tap on the floor. A free spot is chosen first, so the tap is optional |
| Story | The item drops in, then: "Would she like to tell its story now?" Record, write, or another time |

`cutout.ts` finds the item with GrabCut: two colour models, one for the item and one for the room, and a cut along the strongest edge between them, five rounds. The background model learns only from a ring near the frame, and pixels near the middle lean towards the item. `cartoon.ts` then smooths the colours, reduces them to a small set and adds a dark outline. The result is a small PNG, because the 3D library on phones cannot read WebP.

## The house

- One camera distance is worked out from the screen's shape, so the whole house always fits.
- Items are pictures that face the camera, sized by small, medium or large, with a soft shadow.
- Items that have left are drawn as a pale shape with a soft line (a small shader on the same picture), and come back in full in memory mode.
- Room names show in the whole view; item names show inside a room. Names move apart when they would overlap.
- The scene redraws only when something changes. With reduced motion, nothing bounces, sweeps or flies.

## Server routes

| Route | Does |
|---|---|
| `POST /api/cartoon` | Makes a cartoon from a photo and a frame. Saves nothing |
| `POST /api/items` | Adds an item, with or without a photo |
| `POST /api/items/:id/details` | Name, size, room and place |
| `POST /api/items/:id/icon` | Makes the picture from another photo, or goes back to the drawing |
| `DELETE /api/items/:id`, `POST /api/items/:id/restore` | Remove and undo |

## Known limits

- An item made of very different materials (a sewing machine on a dark wooden base) can lose a part, which has to be painted back by hand.
- Tested in a browser at phone and laptop size. Not tested as an installed iOS or Android app.
- The floor plan is the example home's, not her real one.
