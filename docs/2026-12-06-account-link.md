# One account on several devices (2026-12-06)

Status: deployed 2026-12-06 (API restarted). Server backup before the upload: `/root/backup/staywith-before-link-20261206-020528.tgz`. Version `20261206a`, cache `staywith-v17`.
Design: `docs/superpowers/specs/2026-12-06-account-link-design.md`

## What it is

Until now an account could not be opened on a second device, so a person who signed up on a computer had to make a second ID to post from a phone. Now a signed-in device makes a 6-digit code and the new device joins the same account with it.

- Signed-in device: sign-up box → "Use on another device" → type the passphrase → a code (10 minutes, works once).
- New device: sign-up box or sign-up form → "I already have an account" → ID, code, the same passphrase → Connect.
- The same dialog lists the account's devices (kind, day added, day last used) and removes one after a second tap. The last device cannot be removed.
- Answers and the index do not travel. Only the account does: the ID for the feed, the marketing choice, and the recovery seal (so the five questions are not asked again).

## Files

- `api/account.js`: `init(dataDir, mail, { now })`; `linkStart`, `linkCheck`, `linkClaim`, `devices`, `deviceRemove`; `stats().devices`. Any device's token signs the account in.
- `api/server.js`: `POST /api/account/link/start`, `/link/check`, `/link/claim`, `/api/account/devices`, `/api/account/devices/remove`. `GET /api/offers/admin` also returns `accounts` and `devices: { one, two, more }`.
- `site/assets/ror-link.js` (new): both dialogs. `site/assets/ror-account.js`: the two entry buttons, `RORAccount.prove`, a line in "Change passphrase".
- `site/biz-admin.html`, `site/assets/biz-admin-text.js`: the totals. `site/privacy.html`: a "Connected devices" row, the effective-date line, the delete paragraph. `site/assets/ror-onboard.js`: the delete confirmation.
- `tools/dev-server.js`: `node tools/dev-server.js 8793 api` starts the real API on a throwaway data folder (launch entry `staywith-full`).
- Tests: `tools/us/account-link.test.js`, `account-link-routes.test.js`, `link-page.test.js`.

## Rules

- Code: 6 digits, 10 minutes, kept in memory only, one live code per account. Five wrong tries throw the code away. One address gets 10 wrong tries an hour.
- Passphrase: never sent. The device that makes the code proves the passphrase against its own locked data, then sends a "check" (a random secret encrypted with a key made from the passphrase) and the secret's hash (the lock). Both wait with the code. The new device opens the check with the passphrase typed there and sends the secret back as its key; the server compares it with the lock. The ID and the code alone do not join an account. A wrong key counts like a wrong code.
- A device is removed by a short id from the list, not by its place in it. A device cannot remove itself. Removing a device, or deleting the account, throws away a code that is waiting.
- Devices: 5 per account. Each has its own token; the server keeps the token's hash, the kind the device says it is (computer, phone, tablet), the day added and the day last used.
- An account with one device has no list, and nothing is written about when it is used. The list starts when a second device joins and is deleted when the account is back to one device.
- "Delete everything" on any device deletes the account for all of them.

## Decisions made while building (not yet confirmed by the operator)

- The day of last use is kept only for accounts with two or more devices, so nothing new is recorded about people who do not use this.
- The device that made the code gets its kind recorded when the new device joins.
- A device that was removed sees "no longer connected" and a "Connect again" button; connecting again keeps the data locked on that device and only takes a new token.
- The privacy policy says the device part applies when a person connects another device.
- rorlabs.ai does not have this yet.

## Checked

- `node --test tools/us`: 456 pass.
- Code review and security review (done separately): nothing critical. Fixed afterwards, each with a failing test first: a code that outlived its account, a code left behind by a removed device, removal by place in the list (now by id), the ID and code being enough to join (now the key is needed too), a device removing itself, very long addresses in the wrong-try counter, and the words shown when the new device cannot save.
- After those fixes, against the real API in a browser: a join without the key is refused, a wrong passphrase does not open the check, the right one joins, self-removal is refused, removal by id works.
- In a browser against the real API on the developer's computer (test account): sign-up, wrong then right passphrase when making a code, joining as a phone-sized second device with a wrong then the right passphrase, the device list with kinds and days, removing a device with two taps, the removed device's message. Light and dark, width 375 and desktop.

- After the upload, on the live site: the API answers, the page loads `ror-link.js`, the sign-up box shows "I already have an account" and its dialog opens, a made-up ID and code are refused, the privacy policy shows the new row. No account was made or joined on the live site.

## Not checked, and known limits

- "Connect again" was not clicked through in the browser (tests only). The operator page totals were not opened in a browser (tests only).
- Anyone who knows an ID can spoil a waiting code by sending five wrong codes, so the owner has to make a new one. One address can do this to two codes an hour. Nothing is lost, but it can be a nuisance.
- A person holding the ID and a live code can fetch the check and try passphrases against it on their own computer. They cannot join without finding the passphrase.
- Any device on an account can remove the others, change the recovery seal or delete the account. Someone who gets a device and its passphrase can lock the owner out; there is no way back in for a removed owner without a code from a remaining device.
- The join answer carries the recovery seal to the new device. It is only sent after the key is proven.
- Limits per address use the first `X-Forwarded-For` value, like the rest of the site.
- A browser is counted, not a device: two browsers on one computer are two devices, and clearing site data means connecting again.
- If saving on the new device fails after the server has added it, the account shows a device nobody can use until it is removed from the list.
- Nothing stops a person from signing up again under a new ID.
- The privacy policy wording was not reviewed by a lawyer.
