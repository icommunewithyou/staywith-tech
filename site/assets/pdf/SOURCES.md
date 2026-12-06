# PDF reader (pdf.js) files

These files are copied unchanged from the npm registry on 2026-12-06 (`npm pack pdfjs-dist@6.5.438 --ignore-scripts`; the package's registry integrity value was checked: `sha512-vg8Pw1x+AFKy4AMDvhuWl5cOYV8d698UoEANoFFhc79hqXDnZQqnOXoxw3HG907WHOg1JYOvLhP756boddFxpA==`). Only the names changed: `.mjs` became `.js`, so that every web server sends them with the JavaScript type a browser requires for a module.
They are served from this site so that reading a PDF contacts no other server. Both are the "legacy" build, which also runs in older browsers.
The page loads `pdf.min.js` as a module (`<script type="module">`); it starts `pdf.worker.min.js` as its worker. Only text is read (first 30 pages); nothing is drawn.
`tools/us/pdf.test.js` checks every file against the hash below.

Why this release: pdf.js before 4.2.67 could be made to run code hidden in a PDF (CVE-2024-4367, GitHub advisory GHSA-wgrm-67xf-hhpq). The site used 3.11.174 from cdnjs until 2026-12-06.

| File | Bytes | SHA-256 | From | License |
|---|---|---|---|---|
| pdf.min.js | 537769 | 522ad2c83bc8a0010e7f0cc60d0892b77c8d2bf2c9702dc12288311d94270f42 | pdfjs-dist@6.5.438 (legacy/build/pdf.min.mjs) | Apache-2.0 |
| pdf.worker.min.js | 1327591 | b4c8353ded0d88d2e2009574a29eb4e0c3ff7e942ecdf51ef5f71566a9667f31 | pdfjs-dist@6.5.438 (legacy/build/pdf.worker.min.mjs) | Apache-2.0 |
| LICENSE | 10174 | 0d542e0c8804e39aa7f37eb00da5a762149dc682d7829451287e11b938e94594 | pdfjs-dist@6.5.438 | Apache-2.0 |

To update: download the new version the same way, replace the files (keeping these names), and rewrite this table.
