# ECOLE LA FONTAINE — Parent Portal entry page

This is a code-built recreation of the approved index/entry-page visual reference. The page layout, typography, report preview, crest treatment, icons, buttons, borders and responsive behavior are HTML/CSS/SVG. It does **not** display the approved screenshot as a page image.

## Files
- `index.html` — semantic page structure
- `styles.css` — responsive visual design
- `app.js` — QR scanner dialog, QR image upload, manual token entry, and incoming `?t=` handling
- `assets/campus.jpg` — the campus photograph cropped as an individual background asset from the approved visual reference

## Run
Open `index.html` in a browser for visual review. Camera scanning requires HTTPS or localhost and browser support for `BarcodeDetector`; the upload/manual-entry options are provided as fallbacks. For a real hosted deployment, use HTTPS.

## Roadmap boundary
This implements only plan step 0 (the entry page). `landing.html` is intentionally not included because the next page must be designed and approved separately. QR tokens are forwarded to `landing.html?t=...` when that page is implemented. Do not deploy this package as a complete portal yet.

The language selector is a visual control only at this stage; translations will be wired to the project's `i18n/en.json`, `fr.json`, and `rw.json` in the integration pass.
