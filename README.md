# RozHisab AI

**Every Workday Counts. Every Rupee Matters.**

RozHisab AI is a voice-first wage ledger for Hindi-speaking construction workers who receive partial payments from one or more contractors. It asks for missing details, reads back the entry, and saves only after confirmation. The hackathon theme is **Livelihoods and small business**.

## Open on Android

Open the [hosted app](https://saifmodan2006.github.io/RozHisab-AI/) in Chrome and switch to the demo ledger. Keep the speech language set to Hindi (India), then tap the mic and allow microphone access. The hosted ledger has separate browser storage from localhost.

## Run in Docker

From the source directory, with Docker and Compose running:

~~~sh
docker compose up
~~~

Open [the local ledger](http://localhost:8080). No `.env`, account, Node installation on the host, or API key is needed. The first build may download images and packages. Set `ROZHISAB_PORT` before running Compose to change the host port. The app has no required environment variables.

## Run and test locally

Use Node.js 24 and npm. Open the URL printed by Vite, normally [localhost port 5173](http://localhost:5173).

~~~sh
npm ci
npm run dev
~~~

~~~sh
npm run build
npm test
npx playwright install chromium
npm run test:browser
~~~

The browser suite starts a production preview by default. `ROZHISAB_TEST_URL=http://localhost:8080` targets Docker. `ROZHISAB_CHROME_CHANNEL=chrome` uses installed Google Chrome.

## Use the ledger

Tap **Tap to speak** each turn, allow the microphone, and wait for the reply before tapping again. **Type instead** uses the same review and confirmation flow. Change the interface and speech language independently in Settings. When an installed Hindi voice is available, the default read-back speaks Hindi. If it is absent, read the visual reply or choose an installed English voice in Settings.

| What to do | Example |
| --- | --- |
| Log work and partial payment | “Aaj Ramesh ke site par 800 rupaye kamaye aur 300 rupaye mile.” |
| Log work with missing details | “Aaj 800 rupaye kamaye.” Then give the contractor’s name and amount received. Say “zero” if nothing was received. |
| Fix a draft | “700 nahi, 800 rupaye kamaye.” Name the field if the old amount could refer to two fields. Review and confirm again. |
| Confirm or cancel | “Haan”, “हाँ”, or “yes”. Say “nahi”, “नहीं”, or “cancel” to discard. |
| Repeat or retry a failed save | “Dobara bolo” / “repeat”. “Phir koshish karo” / “retry”. The microphone button stops listening or stops playback. |
| Ask about a contractor | “Ramesh ke kitne paise baaki hain?” or “balance for Ramesh”. |
| Record another receipt | “Ramesh ne aaj 200 rupaye aur diye.” |
| Record an advance | “Sita ne aaj 125 rupaye advance diye.” The receipt is counted once. |
| Ask about the week | “Is hafte ka hisab batao” or “इस हफ्ते का हिसाब बताओ”. Weekly activity and current pending wages appear separately. |
| Correct a saved item | Open **History → Correct entry** on the work or payment row, give a new amount or date, then confirm the old and new values. Open **Correction history** to review the audit trail. |

### Supported language and money

- Hindi/Hinglish in Roman script or Devanagari works for the listed intents. Use `aaj`, `आज`, `today`, `2026-11-27`, `27/11/2026`, or `27 नवंबर 2026`. The app asks for an exact date for `kal` and for conflicting, invalid or future dates. Business dates use Asia/Kolkata. Weeks run Monday through Sunday.
- Use Arabic or Devanagari digits (`800`, `८००`), plain decimals of up to two fractional digits, or supported number words. The word grammar covers zero, units one to nine, descending thousands and hundreds, and an optional trailing unit. Examples include `aath sau`, `आठ सौ`, `teen sau`, `तीन सौ`, `three hundred`, `do hazaar teen sau`, and `दो हजार तीन सौ`. If the speech service spells a decimal in words, type it in digits. An individual amount is capped at ₹99,99,999.99.
- The app asks for actual amounts when phrasing includes rates, estimates, promises, outgoing payments, negative values or unrecognized number expressions. “₹300 nahi mile” does not create a ₹300 receipt.
- Contractor names match exactly after normalization of spaces, case and Unicode. Use the same spelling and script for the same person. Add a site to distinguish same-name contractors, for example `Aaj Ramesh at Noida ke site par 800 kamaye` or `आज रमेश साइट नोएडा के लिए ८०० कमाए`. If a name or site matches several saved employers, choose the correct option.

### Data and browser support

The personal ledger starts empty. **Open demo ledger** switches to a separate workspace. **Restart empty demo** clears it. **Load sample data** fills it with fictional entries. You can switch back to your personal ledger.

Records are self-reported and unverified. One profile lives in IndexedDB in the current browser and site origin. A different browser, device, protocol, hostname, or port opens a different store. Clearing site data, private browsing or browser eviction can lose records. Settings exports versioned JSON. Cloud sync and in-app restore are outside this prototype.

The app does not save raw audio or transcripts. A browser speech service may require connectivity and process audio remotely. Ledger storage is browser-local. Offline speech and installable offline use are outside this prototype.

Chrome on Windows was used for desktop and emulated-phone checks. Chrome on Android is the intended demonstration browser. See the [test report](docs/test-report.md) for real-device status. Use localhost on the same device or HTTPS on a phone accessing a hosted build. Check browser microphone permissions, the device input and connectivity if recognition fails, then retry or use text entry.

## Submission assets

[Architecture](docs/architecture.md) · [Dependency report](docs/dependencies.md) · [Test report](docs/test-report.md) · [2:40 demo script](docs/demo-script.md) · [Submission checklist](docs/submission-checklist.md) · [Pitch PDF](output/pdf/RozHisab-AI-Pitch.pdf) · [Editable pitch source](submission/pitch/index.html)
