# Dependencies, cost and availability

Sources checked 27 November 2026. Exact packages and npm integrity hashes are in `package-lock.json`. The app has no paid API integration or application credentials.

| Dependency | Version and license | Role and credentials | Cost basis and risk |
| --- | --- | --- | --- |
| [React and React DOM](https://react.dev/learn) | 19.3.1, MIT | UI, no credentials | Bundled local runtime. Browser rendering requires JavaScript. |
| [Lucide React](https://lucide.dev/guide/react) | 1.82.0, ISC with upstream Feather artwork under MIT | Icons, no credentials | Bundled assets, no CDN. [License](https://lucide.dev/license) |
| [Vite](https://vite.dev/guide/) and [TypeScript](https://www.typescriptlang.org/docs/) | 8.4.0 MIT and 7.0.2 Apache-2.0 | Build, no credentials | Compatible Node, npm access or populated cache. Types are locked as development dependencies. |
| [Vitest](https://vitest.dev/guide/), [fake-indexeddb](https://github.com/dumbmatter/fakeIndexedDB), [Playwright](https://playwright.dev/docs/intro) | 5.1.2 MIT, 6.2.8 Apache-2.0, 1.65.1 Apache-2.0 | Tests, no credentials | Browser downloads. CI compute and storage can have separate costs. |
| [Node image](https://hub.docker.com/_/node), [nginx image](https://hub.docker.com/_/nginx) | Node 24 Alpine (Node MIT), nginx stable Alpine (nginx BSD-2-Clause), plus component licenses | Build and static hosting, public images | No image credentials needed in the verified build. Registry access and quotas affect fresh builds. Hosting, domain and traffic are separate. [Docker Hub limits](https://docs.docker.com/docker-hub/usage/pulls/) · [Docker Desktop licensing](https://docs.docker.com/subscription-billing/desktop-license/) |
| [IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API) | Browser implementation | Local records, no credentials | No service charge. Origin changes, quota, private browsing, eviction or site data clearing can make records unavailable. |
| [Web Speech recognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition) | Browser implementation of the [Web Speech specification](https://webaudio.github.io/web-speech-api/) | Transcription, no app API key | No billed account for this prototype. Production pricing and SLA are unknown. Browser support, microphone permission, connectivity and service availability vary. Audio processing may be remote. |
| [Web Speech synthesis](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis/getVoices) | Browser and OS voices | Read-back, no app API key | Voice inventory varies. Readable replies are available. Provider pricing or SLA, if any, is unknown. |

Measure recognition failures by device, browser, network and utterance in the pilot. If those findings justify an independent provider, evaluate a consented adapter with separately budgeted usage and secrets kept on the server.
