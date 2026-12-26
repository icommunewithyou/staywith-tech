# Hazard spots: a public record of dangerous places — design

Date: 2026-12-15. Site: staywith.tech (U.S.). Status: waiting for approval.

## 1. Intent and why

People post a dangerous place or condition near them (photos, the exact spot, a kind, a few words). Other people
press "I've seen this too". Everything is on a public page that needs no sign-in, with counts and a ranking per
county, so that:

- people who share an area take more care there;
- a public agency that comes to look finds a clear, countable record it can act on;
- later (not in this work) the records can feed the home-area risk index.

The site does not send anything to an agency. The owner decided this on 2026-12-15: the agency comes and looks.

## 2. Goals, non-goals, anti-goals

Goals
- Post a spot: 1 to 10 photos, the point on the ground, a kind, a short description.
- Agree with a spot ("I've seen this too"), once per account.
- Mark a spot fixed ("It's been fixed"), once per account; a spot counts as fixed at 3 marks.
- A public page: newest and most-agreed spots, filter by state and county, a county ranking, a county page with its
  totals and share fixed, and a file of a county's spots that anyone can download.
- An operator page to look at flagged spots and remove one.
- Records are stored so the index can use them later: county, kind, time, agree count, fixed state.

Non-goals (this work)
- No sending to agencies, no Open311, no e-mail to anyone.
- No change to the risk index. That needs enough records and its own check first.
- No map with tiles. Each spot links out to a map at its point. (My call, see section 7.)
- No comments under a spot.
- No change to the mobile app; the page works inside it as any page does.

Anti-goals
- A ranking that reads as "the most dangerous county". Counts follow how many people use the site there, not how
  dangerous the place is. The ranking is named by what it counts: "most spots posted", "most still open".
- Anyone finding out who posted from anything but the ID the poster chose to show.
- A photo carrying hidden data (the camera's location tag, the phone model) onto the server.

## 3. Constraints

- Vanilla JS site, node:test, tests first. No new library on the page or the server.
- Until now the server never stored a location. This feature is the one exception, and the privacy notice says so:
  the point is of the hazard, it is public, and the poster is told before posting.
- The page's content policy allows images from the site itself only, so photos are served by the site's own server.
- Only signed-up accounts post, agree or mark fixed, with the feed's rules: the public-posting agreement, a daily
  allowance per account (smaller on an account's first day), a cap per network address, the feed's wording filter.
- Emergencies: the posting screen says "If someone is in danger right now, call 911" above the form.

## 4. Approaches considered

1. A new kind of post in the community feed. Fast, but the feed has no place, no photo and no county view.
2. A feature of its own that borrows the feed's account and allowance rules. **Chosen by the owner.**
3. The same without photos. Much lighter to run, but drops "take a picture and post it".

The owner's two changes to approach 2: a spot is **not hidden automatically** when it is flagged, it stays shown;
and **at most 10 photos** per spot.

## 5. What was decided, as decided

- Public page, no sign-in to read. (owner)
- No forwarding to agencies. (owner)
- County ranking and statistics. (owner)
- Flags do not hide a spot. (owner)
- At most 10 photos per spot. (owner) — I read this as per spot, not per person or per county.
- Index use comes later. (owner)

## 6. How it works

### 6.1 A spot

| Field | Rule |
|---|---|
| id | 12 hex characters, random |
| kind | one of: road, sidewalk, crossing, lighting, building, water, fire, other |
| text | 10 to 300 characters, the feed's wording filter (no markup, no contact details) |
| lat, lon | numbers inside the U.S. bounding boxes (the 50 states, DC and, since 2026-12-26, the five territories), rounded to 5 decimals (about 1 m) |
| county | 5-digit county code that exists in `api/us/counties.json`; the state comes from it |
| photos | 1 to 10 file names made by the server |
| who, name | the account's link key (never shown) and the ID as shown |
| t | time of posting; only the day is ever shown |
| agree, fixed, flags | lists of account keys; only their counts are shown, and the flag count is never shown |

### 6.2 Photos

- On the device, before sending: each photo is drawn onto a canvas, longest side at most 1600 px, saved as JPEG at
  quality 0.8. Redrawing drops the camera's hidden data.
- Photos go up one at a time, each as a raw JPEG body, before the spot itself is posted; the spot then names them.
  A photo that no spot names within an hour is deleted. (The server reads JSON bodies only today, so this needs one
  small raw-body reader; no proxy limit stands in the way.)
- The server accepts only JPEG (checked by the file's first bytes, not its name), each at most 600 KB, at most 10
  per spot. Uploading counts against the day's allowance: at most 10 photos per spot allowed that day.
- The server strips hidden-data segments again itself (a request not from our page could carry them).
- Files live under the data folder in `hazards/`, named `<spot id>-<n>.jpg`, and are served at
  `/api/hazards/photo/<name>` with a fixed image type and no script execution possible.
- Removing a spot removes its files. Deleting an account removes its spots and their files.
- The list shows one photo per spot; the others load when the spot is opened (every photo counts toward the
  server's per-address request limit).
- Photos are never kept for offline use (the service worker leaves `/api/` alone).

### 6.3 Finding the county

Two ways to give the point, both on the posting screen:

- "Use where I am": the device's location. For someone standing at the hazard.
- "Type the address or crossing": the text goes to the map service the site already uses (OpenStreetMap's
  Nominatim); the first U.S. result's point is taken, and the place name it returns is shown back ("Near Main St &
  3rd Ave, Springfield") with "Is this the place?" before posting.

Either way the device gets the ZIP code from the map service, then the county from the site's own ZIP table, on
the device, and sends the point and the county code. That code lives today inside the main page's scripts and
cannot be called from another page, so hazards.html gets its own small script for it.

Above the button: "This spot will be public. Do not use it from your own home." The server checks the code exists and the point is inside the U.S.; it does not check
that the point lies in that county (my call: a wrong county is the poster's mistake to correct by reposting, and an
operator can remove it).

### 6.4 Public page (`hazards.html`)

- Top: the 911 line, what this page is, how to post.
- List: newest first or most agreed first; filter by state, county and kind; open/fixed filter. 20 per page.
- A spot: photos, kind, text, county and state, day posted, ID of the poster, agree count, "fixed" badge, a link
  that opens the point in a map, buttons: I've seen this too / It's been fixed / Flag.
- County ranking: "Most spots posted", "Most still open". A county appears only with 3 or more spots.
- County view: totals, open, fixed, share fixed, spots by kind, and "Download this county's spots (CSV)".
- The CSV holds: id, day, kind, text, lat, lon, county, state, agree count, fixed (yes/no), photo links. No keys.
- Agree and fixed are toggles (press again to take it back). Nobody agrees with their own spot; the poster may
  mark their own spot fixed. Days are shown in UTC, as the feed does.
- CSV text cells that begin with = + - @ get a leading apostrophe, so a spreadsheet does not run them.
- Reading needs no account. Posting, agreeing, marking and flagging need one; someone without one is sent to the
  main page to sign up.
- Search engines may index the page (it is meant to be found). (my call)
- A line under every ranking: "These counts show where people have posted, not how dangerous a county is."

### 6.5 Flags and the operator

- "Flag" records the account's flag (once per account) and the spot **stays shown**.
- The operator page lists spots by flag count, newest flag first, with the photos, and offers Remove and Keep.
  "Keep" clears the flags' place in the list; later flags bring it back.
- The operator can block an account from posting here. This block list and the "my posts here are public"
  agreement are this feature's own, apart from the feed's (the wording agreed to is different).
- The poster can delete their own spot at any time.
- The first flag on a spot sends the operator a push alert with its own wording ("A hazard spot was flagged"),
  at most one an hour.

### 6.6 Allowances

Per account per day: 5 spots (2 on the first day), 100 agrees, 20 fixed marks, 20 flags. Per network address per
day: 10 spots. At most 20,000 spots are kept; past that the oldest fixed ones go first, then the oldest open ones.

### 6.7 Wording on the posting screen

- "If someone is in danger right now, call 911."
- "Everything you post here is public: the photos, the exact spot and your ID."
- "Do not post your own home, people's faces or licence plates."
- "Posting here does not report it to any agency."

## 7. Calls I made (not the owner's)

- No tile map now; each spot links out to a map. Cost if wrong: an agency sees a list, not a picture of where the
  spots cluster. A map can be added without changing the stored data.
- Kinds: the eight in 6.1.
- "Fixed" needs 3 marks. Cost if wrong: one person cannot close a spot; too high and nothing ever closes.
- A county needs 3 spots to be ranked.
- Photo limits: 1600 px, 600 KB each.
- The first flag alerts the operator, because nothing hides by itself any more.
- The county claimed by the device is trusted.
- The point can come from a typed address as well as the device's location (6.3). Cost if wrong: a typed address
  can land on the wrong spot; the name shown back before posting is the guard.
- I write the new privacy and terms paragraphs straight into `site/privacy.html` and `site/terms.html`, and correct
  the location note for this page (here the point does go to our server). `tools/build-legal.js` is not run.
- Search engines may index the page.
- The page is English with Korean strings alongside, as the rest of the site.

## 8. Risks the owner should know

- With no automatic hiding, a photo that should not be up (a face, a private home, something unlawful) stays public
  until the operator removes it. The first-flag alert is what shortens that time.
- Exact points and photos are a new kind of data for this site. The privacy notice and the terms need new text.
- Photos take disk space: at the limits, 20,000 spots could reach about 120 GB. The real number will be far lower,
  but the cap of 20,000 should be revisited against the server's disk before the feature is announced.
- A posted spot can be wrong or stale. The page says the records are from users and not checked.

## 9. Left to the builder

File layout, function names, the exact CSS, the JPEG segment stripper's shape, how the list is paged.

## 10. Added on request, December 15, 2026: covering faces and house numbers

The owner asked that faces and building numbers be covered automatically when a photo is uploaded.

- Where: on the device, before upload (`site/assets/ror-redact.js`). The server never receives the uncovered picture. Nothing is sent anywhere for the check.
- House numbers: the text reader already kept on the site (`/assets/ocr/`, sparse-text mode) reads the redrawn photo; a word that is mostly digits, read with a score of 60 or more and smaller than a quarter of the picture, is covered with 30 % room around it.
- Faces: the browser's own face finder (`FaceDetector`) where it exists. Most browsers do not have one, and no face-finding library is bundled (that would need a download the owner has not approved). Where it is missing the form says so and asks the person to cover faces by hand.
- Always: every chosen photo is shown with its covers marked. Dragging over an area adds a cover; tapping a cover removes it. The form tells the person to check every photo.
- A cover is at most 4 × 4 flat blocks of the area's average colour, painted into the pixels that are sent. It cannot be undone from the uploaded file.
- Limits, stated on the page and in the terms: the check misses things (angled, small or stylised numbers; all faces on most browsers); what is visible in a posted photo is the poster's responsibility.
- Also changed while testing: the typed location is a street address. The map service does not resolve "A St & B St" crossings, so the form no longer suggests them.
- Scope: staywith.tech only. Nothing is added to rorlabs.ai.
- Measured in the preview on December 15, 2026: the text reader found a drawn house number in one test picture and missed the same number in a plainer picture, at every setting tried (page modes 3, 6, 11, 12; three sizes; tiles). Automatic covering of numbers is therefore a help, not a guarantee; the dependable part is the person checking each photo and covering by hand. A cover is now one flat colour.

## 11. Changes after the two reviews (security, behaviour), December 15, 2026

- Photo check on the server: a frame must come before the scan, every scan is walked to the end mark, and everything after the end mark is cut off.
- Space: all photos together are limited to 4 GB; one address can send 60 photos a day; a photo file no record names is deleted at start.
- "Fixed": an account on its first day can mark one spot; the operator can clear the marks ("Not fixed"). Taking a mark back never uses the day's allowance.
- `POST /api/hazards/mine` tells an account which spots are its own and which it has marked, so Delete and the pressed state of the buttons are right on any device.
- Page: each screen has its own address (Back works); a second try at posting does not send photos again; a photo that comes out too large is saved again with less detail; drawing a cover with a finger starts only after "Cover an area", and "Add a cover in the middle" plus arrow keys work without dragging; without the cover-up script no photo is taken.
- Photos are cached by browsers for 5 minutes, not a day.
- Not changed, known: a blocked person can register a new ID; the site's own Content-Security-Policy header replaces the stricter one the photo route sends (the photo is still served as an image only); "most agreed" paging can skip or repeat a spot when counts change between pages; the first-flag e-mail is at most one an hour for all spots together.

## 12. Face finder added, December 15, 2026 (owner approved the download)

- Files under `site/assets/face/` (see `SOURCES.md` there): Google MediaPipe tasks-vision 1.4.0 (bundle 156 KB, engine 14.8 MB, about 4.2 MB compressed) and the BlazeFace short-range model (230 KB). Loaded only when a photo is chosen.
- Each photo is looked over whole, in nine overlapping half-size parts and in 49 overlapping quarter-size parts (about 0.3 s more per photo on the test computer), so a face that is small in the picture is seen larger; repeats of one face are merged. The browser's own finder is used only if this one cannot start.
- The bundle contains a client for a Google logging address and tries to use it. The site's `connect-src` blocks it (seen blocked in the preview; a test pins the policy).
- The bundle is stored as `vision_bundle.esm.js` because the live web server does not serve `.mjs` as a script.
- Measured in the preview: drawn faces about 180, 105 and 63 px wide in a 1600 px picture were found; the 180 px one was checked covered in the uploaded file. Not measured: real photographs, faces turned away, far away or partly hidden.

## 13. Text finder for house numbers, December 15, 2026 (owner approved the download)

- Files under `site/assets/text/` (see `SOURCES.md` there): onnxruntime-web 1.31.1 (two scripts 54 KB and 25 KB, engine 14.8 MB) and the PP-OCRv4 text detection model (4.7 MB). Loaded only when a photo is chosen.
- Two steps. The model marks every line of writing in the photo (about 0.4 s on the test computer). Each line, largest 30, is cut out and read with the reader already in `/assets/ocr/`.
- Rule: a line is covered unless it was read with confidence 70 or more as plain words (three letters or more, no digit). The reader misreads street writing too often to trust "this is not a number": a metal "1301" came back as "HOT)" at confidence 9. So misread lines are covered too, and some ordinary signs get a cover the person can tap off.
- If the text finder cannot start, the old way (reader over the whole photo) is used.
- Measured in the preview on four photographs from Wikimedia Commons (not kept in the repository): the house numbers were covered in all four (metal 1301; carved 166/164; painted 184 3/4 on a street front; a row of seven number plates). On the sign-heavy one 20 lines were covered and five sign lines left showing. 0.8 to 1.9 s per photo.
- Seen in the same run: the face finder put a large cover on things that are not faces in two of the four photographs, and missed a small face behind a window. Not measured: phones, night photos, licence plates on real cars.

## 14. Fewer covers on things that are not faces, December 15, 2026

- Measured: the face finder "found" a round metal ornament once (score 0.67, whole photo only) and carved stone several times (0.30 to 0.46, mostly once each). Drawn faces were found in three or more overlapping parts each (0.39 to 0.79).
- Rule (`sureFaces`): a find is kept when its best score is 0.75 or more; or two overlapping parts agree and the best is 0.5 or more; or three or more agree and the best is 0.4 or more. The finder's own cut is lowered to 0.3 so that weak agreeing finds count.
- After the change, in the preview: no face cover on the two photographs that had them; the three drawn faces still covered; one small cover remains on a door intercom in the fourth photograph.
- The numbers come from four photographs and one drawing. Not measured on photographs of real faces: the rule may now miss a real face that is found only once and weakly.

## 15. Face finder measured on photographs of people, December 15, 2026

Five street photographs from Wikimedia Commons (not kept in the repository), each looked at by eye against the finder's boxes, with the rule of section 14.

- Near, clear faces (three people walking toward the camera, faces about 90 px in a 1600 px picture): all found, scores 0.89 to 0.94, in three or four parts each. Covered.
- Small or far faces, and faces turned away (a walker on a bridge, people on crossings, a crowd under umbrellas): mostly not found at all. One blurred profile was found (0.42, three parts) and covered; the person next to them was not.
- Things that are not faces: many finds between 0.30 and 0.70 (traffic lights, windows, bags, legs, a round vent, a patch of road). Most are dropped by the rule, but some pass because several parts agree: about ten in the crowded photograph, one or two in each of the others.
- So the score separates clear faces (0.89 and up) from everything else; agreement between parts does not separate real small faces from look-alikes. Keeping only finds of 0.75 or more would remove nearly all wrong covers and lose the one blurred profile. Finding small faces needs a different model, not a different threshold.
