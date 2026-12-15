# Face finder files

These files are copied unchanged on 2026-12-15: the first three from the npm registry (`npm pack --ignore-scripts @mediapipe/tasks-vision@1.4.0`), the model from Google's MediaPipe model store (`storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/`). They are served from this site so that looking for faces in a photo contacts no other server.
`vision_bundle.esm.js` is the package's `vision_bundle.mjs`, byte for byte, under a name this site's web server serves as a script (it does not know `.mjs`).
`ror-redact.js` loads it, and it loads the engine in `wasm/` and then the model. Only the engine pair without "module" in its name is kept; the other pair in the package is not used.
The bundle contains a client for a Google logging address. This site's Content-Security-Policy (`connect-src`) does not allow that address, so nothing can be sent to it.
`tools/us/redact.test.js` checks every file against the hash below.

| File | Bytes | SHA-256 | From | License |
|---|---|---|---|---|
| vision_bundle.esm.js | 156393 | 17897aaa970254b67480e15e574a07eefff881b837e64e686e0b09ccd1db80e6 | @mediapipe/tasks-vision@1.4.0 | Apache-2.0 |
| wasm/vision_wasm_internal.js | 336883 | 6923fb81cd329cc178bf6431810b075a5318ed82d4727ed0c14b99b4657159bb | @mediapipe/tasks-vision@1.4.0 | Apache-2.0 |
| wasm/vision_wasm_internal.wasm | 14754812 | f576c8eb51efd419e700b13c5802cfb9df1d150e1ada442a73eb1194bb2683e3 | @mediapipe/tasks-vision@1.4.0 | Apache-2.0 |
| blaze_face_short_range.tflite | 229746 | b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f | MediaPipe model store, BlazeFace short-range float16 v1 | Apache-2.0 |

License text: `LICENSE`; notices of the parts inside the engine: `NOTICE`.
To update: download the new versions the same way, replace the files, and rewrite this table.
