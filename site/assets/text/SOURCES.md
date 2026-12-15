# Text finder files

These files are copied unchanged on 2026-12-15: the first three from the npm registry (`npm pack --ignore-scripts onnxruntime-web@1.31.1`, folder `dist/`), the model from Hugging Face `SWHL/RapidOCR` (`PP-OCRv4/ch_PP-OCRv4_det_infer.onnx`, the PaddleOCR PP-OCRv4 text detection model converted to ONNX). They are served from this site so that looking for writing in a photo contacts no other server.
The two script files are the package's `ort.wasm.min.mjs` and `ort-wasm-simd-threaded.mjs`, byte for byte, under names this site's web server serves as scripts (it does not know `.mjs`); the model is stored as `text-det.onnx`.
`ror-redact.js` loads the first file and tells it where the other two are, then loads the model. The model only says where writing is; what it says is read with the reader in `/assets/ocr/`.
`tools/us/redact.test.js` checks every file against the hash below.

| File | Bytes | SHA-256 | From | License |
|---|---|---|---|---|
| ort.wasm.min.esm.js | 53725 | c21d9c326d453a4a61398270c804d5979e118540597cb0c07f7b3d64e6098234 | onnxruntime-web@1.31.1 (Microsoft) | MIT |
| ort-wasm-simd-threaded.esm.js | 24738 | 30ed0b5cd1182ede931fea448afb567d4dc705ec957af09f108a2be5f770dac3 | onnxruntime-web@1.31.1 (Microsoft) | MIT |
| ort-wasm-simd-threaded.wasm | 14848852 | 4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d | onnxruntime-web@1.31.1 (Microsoft) | MIT |
| text-det.onnx | 4745517 | d2a7720d45a54257208b1e13e36a8479894cb74155a5efe29462512d42f49da9 | SWHL/RapidOCR, PP-OCRv4 detection (PaddleOCR) | Apache-2.0 |

The npm package carries no licence file; its `package.json` names the MIT licence, whose text is in the ONNX Runtime repository (github.com/microsoft/onnxruntime, `LICENSE`).
To update: download the new versions the same way, replace the files, and rewrite this table.
