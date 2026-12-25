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
- Items are solid (`itemShape.ts`). The app follows the outline of the cartoon picture, gives it depth with rounded edges and wraps the picture round it; the sides take the colour next to the outline. So an item faces the way its furniture faces, has the same light and dark line, and casts a shadow. It works on any picture, old or new, and saves nothing extra.
- A photo taken from a corner (a desk, an open box) only looks right from where it was taken. The app sees this when the outline would tip over on its lowest point, and keeps that item as a picture that faces you, with a real shadow. The photo step asks for a photo straight from the front.
- Items are life-size next to the furniture: about 30 cm, 50 cm or 80 cm for small, medium and large. A chosen item gets a pointer that shows through furniture. While the house is coloured by her choices or stories, items are flat pictures on a round badge, so none is missed.
- Every room has furniture (`packages/shared/furniture.ts`). Each kind lists its places: how high, whether the item stands on it, hangs in it or lies in a drawer, and the largest size that fits. A drawer with something in it is drawn open.
- An item remembers its place (`kept: { piece, slot }`), not only a point on the floor. One place holds one item.
- Tapping a piece of furniture lists what is kept there. Choosing an item from the list on a phone moves the camera to it.
- The family and the student can arrange the furniture (`ArrangeFurniture.tsx`): add, drag, nudge, turn (four ways), change room, name, remove. While it is dragged, a piece already shows where it would really stand. A pointer above the chosen piece shows through other furniture, so it is never lost. A new plant or box goes into a free corner.
- The rules for where a piece fits are shared by the app and the server: inside the walls with room for its open drawer or its rug, never on another piece, back to the wall when it is put down close to one. The stairs stay clear, and only the bath takes a tub.
- Items kept in a piece move with it. Things on the floor step aside for it. Removing a piece never removes an item.
- While looking inside a room, tall furniture standing in front of it is hidden, whichever way the house is turned.
- Items that have left are drawn as a pale, see-through shape with a soft line, and come back in full in memory mode, where items with a story shine by themselves.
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
| `POST /api/home/:id/furniture` | Adds a piece where it fits: along a wall if it has a back |
| `POST /api/home/:id/furniture/:pieceId` | Moves, turns or names it. Refused (409) where there is no room |
| `DELETE /api/home/:id/furniture/:pieceId`, `POST …/restore` | Remove and undo, with the items it held |

## Known limits

- An item made of very different materials (a sewing machine on a dark wooden base) can lose a part, which has to be painted back by hand.
- An item's depth is a guess from its outline, and its back is a mirrored copy of its front: one photo cannot show more.
- Tested in a browser at phone and laptop size. Not tested as an installed iOS or Android app.
- The rooms and walls are the example home's. The furniture can be arranged, but the floor plan cannot be changed in the app yet.
- Furniture has one size and colour for each kind. In an installed app a piece is moved by tapping the floor or with the arrows; dragging works in a browser.
