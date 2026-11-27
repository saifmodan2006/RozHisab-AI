# Verification report

27 November 2026 · Windows 11 Pro 10.0.26300 on an HP EliteBook 840 G6. Node.js 24.21.0, Docker Engine 29.8.2, nginx 1.30.8, Google Chrome 158.0.8127.38.

## Passed

| Check | Result |
| --- | --- |
| `npm run build` | Type check and production bundle passed on Windows and in the Docker build. The bundler reports that Lucide’s optional React Server Component directive is ignored in this client-only build. |
| `npm test` | 79 tests passed. Exact money strings, supported number/date forms, ambiguous and negated phrases, corrections, separate employer balances and sites, advances, and Kolkata week boundaries. |
| IndexedDB unit checks | Verified against fake-indexeddb for idempotency under concurrent replay, two distinct ₹200 receipts, rollback of a failing combined transaction, persistence of a saved correction, and rejection of a stale edit. |
| `npm run test:browser` | Six passed with Playwright’s Chromium build against the local preview and with installed Chrome against the Docker build. Coverage includes the text workflow, saved corrections, cancellation, workspace isolation, JSON export, write-failure retry, the narrow Hindi interface, recoverable speech errors and two mocked voice workflows. Browser tests use actual IndexedDB with an injected fault in the failure case. |
| Speech mocks | Verified denied permission, network error, unavailable recognition, absent Hindi voice, interim/repeated final events, and a full Hindi demo sequence including playback exclusion, ₹500 pending and ₹300 pending after a new receipt and reload. Recognition and synthesis are simulated where the test says so. |
| `docker compose up` | Ran from a fresh extraction of the source with no `.env`, app keys or host dependencies in the extracted directory. nginx served the main screen and route fallback on localhost:8080. |
| App visual review | Checked Home, History, Employers, employer details, and both Settings languages at 1440, 768, 393, and 320 pixels wide. Verified section navigation, logo loading, and no horizontal overflow or browser errors. Visually inspected the desktop and mobile captures and the corrected confirmation panel. Actual phone rendering is pending. |
| Physical microphone access | The real Intel Smart Sound Technology microphone array opened as a live track on localhost using installed Chrome. The native recognition API was present. The probe retained no audio. |
| Pitch | Nine pages, tagged PDF, under 0.5 MB. Rendered and visually inspected all nine pages. Extracted and checked the title, solution, market estimate, dependencies, go-to-market, pilot metrics and Round 3 text. The figures in the screenshots are also stated as editable and extractable text. |

The first build exposed a missing CSS type declaration. Adding Vite’s client types resolved it. The first Windows production bundle then hit a native CSS-minifier load error. Production builds now bundle the small CSS file without minification. The JavaScript bundle is still minified.

## Failed and unrun

| Check | Result |
| --- | --- |
| Spoken-audio check on Windows | Failed to transcribe. Played the synthetic English test phrase “Today eight hundred earned and three hundred received” through the system output during an unmocked Chrome microphone turn with English (India) selected. Chrome reported no speech, produced no transcript, and saved no entries. Pending remained ₹0. No installed Hindi synthesis voice was reported by the headless Chrome probe. |
| Android Chrome voice and Hindi playback | Unrun. An Android demonstration device and human speaker were unavailable to this session. The automated voice tests establish handling of browser events and transcript content, and the Windows probe establishes physical input access. Live Hindi recognition and playback on the intended device still need verification. |
| Genuine demo recording and upload | Unrun. The timed script and recording checklist are complete. No video or deployed app URL was produced. |

## Complete the intended-device check

1. Start `docker compose up`. On Android, open the same build over HTTPS. For a connected debugging phone, forward the host port with `adb reverse tcp:8080 tcp:8080` and open `http://localhost:8080` in Android Chrome. Record device model, OS and browser versions, origin, and the connection type.
2. Open the demo workspace and restart it empty. Keep the speech language set to Hindi (India). Check microphone permission and note whether Settings detects Hindi output. If unavailable, record that finding and use the visual reply.
3. Tap the mic and speak “Aaj Ramesh ke site par saat sau rupaye kamaye aur teen sau rupaye mile.” Record the exact words spoken and the recognized transcript. The draft should show ₹700 and ₹300 and the saved dashboard should show zero.
4. After the spoken reply stops, tap again and say “Saat sau nahi, aath sau rupaye kamaye.” Verify the corrected draft. Tap and say “Haan.” Record the transcript and saved work and payment. The pending figure should be ₹500.
5. Ask “Ramesh ke kitne paise baaki hain?” Verify the answer from saved records. Tap and say “Ramesh ne aaj do sau rupaye aur diye.” Confirm after review. Verify ₹300 pending after a reload and a separate ₹200 payment in History.
6. Add one entry for a second contractor with a distinct amount. Check that the balance for Ramesh is unchanged. To test date and payment clarification, say “Kal 925 rupaye kamaye,” then respond with a name, an exact date and an explicit payment amount. Record any error and retry result. Retain the verified values and exact transcripts in the test report without keeping audio.
