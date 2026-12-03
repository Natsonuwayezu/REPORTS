ECOLE LA FONTAINE — Parent Portal entry page

INSTALL
1. Back up the current parent/index.html.
2. Copy this package's index.html, entry.css and entry.js into the existing parent/ folder.
3. Keep the existing shared/ and js/ folders unchanged. This page loads the same tokens.css, base.css, components.css, layout.css, pages.css, config.js, i18n.js and shell.js as the other portal pages.
4. Put the campus background photo at parent/assets/campus.jpg. Create the assets folder if it does not exist. The original index page used this same relative path.
5. The school logo, language selector and light/dark theme controls are supplied by the existing shared topbar in shell.js; this package does not draw a replacement logo or duplicate those controls.

ROUTES
The current entry script forwards incoming tokens and scanned/pasted tokens to landing.html?t=TOKEN. If your actual next page has a different filename, change the single landing.html destination in entry.js.

CAMERA
Camera scanning requires HTTPS (or localhost), browser permission, and BarcodeDetector support. QR image upload also depends on BarcodeDetector support. Manual link/token entry remains available.

NOTE
This package assumes the existing parent portal shared files are present at the relative paths used by the other parent pages. It does not include or replace those shared files.
