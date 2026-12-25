# Haiz Giveaway × Guardixa

Public preview. Production admin and bot integration are pending. Do not store secrets in this repository.

## Pages
- `/` giveaway landing page
- `/admin` admin integration placeholder (no management access until authentication and backend are implemented)


## Local test (website + WhatsApp quiz bot)

Requirements: Node.js 20 or newer and a WhatsApp account for linking the test bot.

1. Open a terminal in the repository folder.
2. Run `cd local-test`
3. Run `npm install`
4. Run `npm start`
5. Open `http://localhost:3000` in your browser.
6. Scan the QR printed in the terminal using WhatsApp > Linked devices.
7. Register a participant on the website using the same WhatsApp number (digits only, e.g. 62812...).
8. Send `.quiz` to the linked bot. Use `.poin` to check points.

Admin page: `http://localhost:3000/admin.html`  
Initial local admin PIN: `246810` (change it in `local-test/server.js` before any network exposure).

Local test data and WhatsApp session are stored in `local-test/data/` and `local-test/auth_info/`; these folders are ignored by Git. This is a development prototype: it uses local JSON storage, has no production-grade admin authentication, and should not be exposed publicly. WhatsApp automation may carry account restrictions; use a test number.
