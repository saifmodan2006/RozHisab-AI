# Architecture

~~~text
Microphone → browser recognition ┐
                                 ├→ parser → conversation → confirmed draft → IndexedDB
Optional text entry ──────────────┘      ↑                          │              │
                                        └──────── saved records ──┴──────────────┘
                                  localized visual reply → optional browser synthesis
~~~

| Module | Responsibility |
| --- | --- |
| `src/parser.ts` | Normalization, supported intents, amount/date validation and correction extraction. Produces candidate fields. |
| `src/conversation.ts` | Completeness, contractor resolution, clarification, review, balances and weekly answers. |
| `src/useConversation.ts` | Serializes capture, interpretation, commit and spoken reply. Retains the draft on a write failure. |
| `src/ledger.ts` | Integer paise, record types, IST dates and Monday–Sunday weeks. |
| `src/storage.ts` | IndexedDB schema, snapshot reads and atomic writes. |
| `src/speech.ts` | Per-turn recognition, voice selection and cancellation. |
| `src/App.tsx` and `src/styles.css` | Responsive interface, history, employers, settings, demo and JSON export. |

Idle → listening → interpreting → clarifying or awaiting confirmation. Text begins at interpreting. Clarification preserves candidate values while collecting missing details. A correction returns to review if complete. An unclear correction invalidates the previous review. A complete draft moves from awaiting confirmation to saving only on approval. A failed commit retains its draft and command ID for retry. Cancellation discards the draft.

Recognition buffers the first nonempty final transcript and waits for recognition to end before interpreting. Interim results are display-only. One tap opens one session. Capture cannot overlap playback or saving. Final results stop capture. Stop or timeout aborts it. There are no automatic restart loops. Synthesis uses an available voice for the selected language. Playback errors fall back to readable replies.

Separate `rozhisab-real` and `rozhisab-demo` version-1 databases contain `employers`, `entries`, `corrections` and `commands`. Work and payment rows share the entries store, with a kind and common command ID for combined saves. Indexes support employer, business date and correction target. Versioned browser preferences store the interface, speech language, playback preference and active workspace.

A write transaction checks the command ID, resolves or creates the employer, writes the rows and records the result. Replay returns the previous result. Separate confirmed commands can contain identical receipts. Saved corrections replace active values and write an audit snapshot and command in the same transaction. Stale corrections are rejected. Success follows transaction completion.

Per employer, earnings minus receipts gives the balance. Positive balances contribute to pending. Negative balances contribute to advance/excess. Across employers these totals stay separate. A labelled advance is one receipt. The weekly report uses a date filter for earnings and receipts and the full ledger for current pending wages.

Business dates use `YYYY-MM-DD` in Asia/Kolkata. Creation and update timestamps are stored separately in UTC. Export is a versioned snapshot of the active database.
