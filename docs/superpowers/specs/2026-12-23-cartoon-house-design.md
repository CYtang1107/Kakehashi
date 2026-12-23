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
| Place | Name, room, size (small, medium, large) and where it is kept: a piece of furniture with room for it, or the floor. A free place is chosen first, so this is optional. Free places also show as a plus in the house |
| Story | The item drops in, then: "Would she like to tell its story now?" Record, write, or another time |

`cutout.ts` finds the item with GrabCut: two colour models, one for the item and one for the room, and a cut along the strongest edge between them, five rounds. The background model learns only from a ring near the frame, and pixels near the middle lean towards the item. `cartoon.ts` then smooths the colours, reduces them to a small set and adds a dark outline. The result is a small PNG, because the 3D library on phones cannot read WebP.

## The house

- One camera distance is worked out from the screen's shape, so the whole house always fits.
- Items are pictures that face the camera, with a soft shadow. They are life-size next to the furniture: about 30 cm, 50 cm or 80 cm high for small, medium and large. A selected item gets a round badge, so a small one is still easy to see and tap.
- Every room has furniture (`packages/shared/furniture.ts`). Each kind lists its places: how high, whether the item stands on it, hangs in it or lies in a drawer, and the largest size that fits. A drawer with something in it is drawn open.
- An item remembers its place (`kept: { piece, slot }`), not only a point on the floor. One place holds one item.
- Tapping a piece of furniture lists what is kept there. Choosing an item from the list on a phone moves the camera to it.
- While looking inside a room, tall furniture standing in front of it is hidden, whichever way the house is turned.
- Items that have left are drawn as a pale shape with a soft line (a small shader on the same picture), and come back in full in memory mode.
- Room names show in the whole view; item names show inside a room. Names move apart when they would overlap.
- The scene redraws only when something changes. With reduced motion, nothing bounces, sweeps or flies.

## Server routes

| Route | Does |
|---|---|
| `POST /api/cartoon` | Makes a cartoon from a photo and a frame. Saves nothing |
| `POST /api/items` | Adds an item, with or without a photo, on the floor or in a piece of furniture (`kept`) |
| `POST /api/items/:id/details` | Name, size, room and place. A place that is taken or too small is refused (409) |
| `POST /api/items/:id/icon` | Makes the picture from another photo, or goes back to the drawing |
| `DELETE /api/items/:id`, `POST /api/items/:id/restore` | Remove and undo |

## Known limits

- An item made of very different materials (a sewing machine on a dark wooden base) can lose a part, which has to be painted back by hand.
- Tested in a browser at phone and laptop size. Not tested as an installed iOS or Android app.
- The floor plan and the furniture are the example home's, not her real ones. They cannot be edited in the app yet.
