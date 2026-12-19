# Developer guide

The app is plain HTML, CSS and JavaScript with no build step and no runtime dependencies. Fonts load from Google Fonts, and Playwright is used only for the browser test. Every file in `app/` is served as is.

## Where it runs

- **Any static host (GitHub Pages, a local server).** Progress is saved in the browser's `localStorage`. The Coach and "Ask about this step" stay hidden, because they need Claude. The sync badge reads "This browser".
- **As a Claude artifact on claude.ai.** The app was first built as one, and the code still supports it. There, progress also syncs per user through the artifact's `db` capability, and the Coach and tutor run on the viewer's own Claude account through the `sample` capability. Publish with `capabilities: {db: {}, user: {}, sample: {}}`.

The code checks for `window.claude` before using any of this, so nothing breaks when it's missing.

## Run it locally

```bash
npx serve app        # or: python3 -m http.server --directory app
```

Opening `app/index.html` straight from disk also works.

## Checks

```bash
node scripts/checks/content-check.mjs   # structure, coverage and answer-cue checks; fails on a broken invariant
npm install && npx playwright install chromium
node scripts/checks/browser-suite.mjs   # visits every lesson step, drill, mock and page at desktop and phone sizes
```

The GitHub Actions workflow runs the content check on every push and pull request, and publishes `app/` to Pages from `main`. The browser suite isn't part of CI, so run it yourself before a larger change.

## Settings (`app/config.js`)

`window.CCA_AUDIO_BASE` turns the optional audio episodes on or off. It's `null` here, so there's no Listen page, Listen button or player. Set it to a folder or a release download URL that holds the recordings, ending in `/`, to turn the episodes on. The device's built-in voices aren't offered.

## Files

| File | Contents |
|---|---|
| `index.html` | Document, design tokens and all CSS, plus a static cover shown until `app.js` renders. |
| `app.js` | Engine: state and sync, readiness math, router, and views (path, lessons, practice, drills, mock exam, flashcards, blueprint). |
| `widgets.js`, `widgets2.js` | Interactive widgets (`WIDGETS`) and inline embeds (`EMBEDS`). `sorter` is the generic, config-driven one. |
| `audio.js`, `content/episodes.js` | The optional Listen page and player (off unless recordings are configured), and the 23 episode transcripts with quiz pauses. |
| `config.js` | Settings for running outside a Claude artifact (see above). |
| `favicon.svg` | The site icon. |
| `content/curriculum.js` | Blueprint domains and weights, 30 task statements, 6 scenarios, the module map, and the 9 distractor traps. |
| `content/f01.js`–`f04.js` | Foundations lessons that come before Module 0 (ids `f01`–`f04`). F4 covers what a model is and the out-of-scope terms an answer option can lean on (fine-tuning, RAG, temperature, caching and so on). |
| `content/mNN.js` | One lesson per module: `steps` (`read`, `widget`, `quiz`, `recap`) plus `cards` for flashcards. |
| `content/l01.js`–`l04.js` | The four labs: end-to-end builds that match the exam's scenarios. |
| `content/principles.js` | The Principles page (`#principles`): the design beliefs behind the right answers, grouped by theme. Each has a rule, why it holds, the wrong answer it beats, its trap pattern, task statement and bullet IDs. Load it before `app.js`. |
| `content/examday.js` | The exam-day playbook (`#exam-day`): the numbers, pacing, reading and eliminating, multiple-response technique, and logistics to confirm. Load it before `app.js`. |
| `content/bank.js` | Extra scenario questions used by drills and the mock exam. |
| `content/holdout.js` | The 66-item Readiness Check (`holdout: true`), 11 per scenario: 10 single-answer option-family questions and 1 multiple-response question. Never shown in lessons, drills or mocks; taken once. Load it after `bank.js`. |

**Question format.** Each question has an `id` and a task statement `ts`, and optionally a `scenario`. It has four `options`, each with text `t`, an explanation `why`, and optionally `ok: true` (exactly one per question) or a `trap` id. Options are shuffled for display using a seed from the question id. Set `holdout: true` to sequester an item from lessons, drills, mocks and readiness; it's reserved for the one-time Readiness Check. An optional `family` id links a holdout question to a practice twin in `bank.js` that has the same four options but a different correct one. `content-check.mjs` enforces the family rules, and a mock never draws two members of the same family.

**Scoring.** Readiness and mastery use each question's *first* attempt (`state.first`), so retries don't inflate them. Mock exams report a domain-weighted percentage with a 95% Wilson interval, not a scaled score, because Anthropic doesn't publish its raw-to-scaled mapping. The 80% practice bar is the app's own, explained in [quality-checks.md](quality-checks.md); it isn't an official cut score. Multiple-response items (`type: "multi"`: 5 options, 2–3 keyed, and a stem that says "Select TWO") are scored all-or-nothing, so each still yields one right-or-wrong result. The Readiness Check has six of them (`hm-1` to `hm-6`), one per scenario; they aren't in option families.

## Notes on the engine

**Adding a module.**
1. Create `content/mNN.js` registering `window.LESSONS.mNN`.
2. Add a `<script>` tag for it in `index.html`, before `app.js`.
3. If you also publish it as a Claude artifact, include the file in the publish's `files` map.

**Mock composition.** `startMock()` meets the blueprint's domain quotas exactly, seats about 10% multiple-response items, and gives about half of each domain's seats to option-family questions from the drawn scenarios. The result page reports scores by question type (scenario judgment, recognition, multiple response), because the non-family questions mostly test recognizing the best practice and read higher.

**Exam mode.** A per-device toggle (in each lesson header and on the Exam vs. today page, stored in `localStorage` under `cca-exam-mode`) hides the "Real world today" callouts and any parenthetical aside that mentions "today" in lessons, flashcards and answer explanations. `T()` in `app.js` marks those notes at render time; the content files aren't changed.

**Step keys.** Step completion is saved under `module:key`. A step without a `key` uses its position among the unkeyed steps, so removing or inserting an unkeyed step shifts the ones after it. When you remove a step, give the later steps an explicit `key` equal to their old position (as in `m09.js` and `m12.js`) so saved progress still lines up.

**Today's session.** The home page leads with three parts: up to 12 due flashcards, ten mixed questions, then the next lesson steps. The mixed set (`sessionQuestions()`) takes misses and lucky guesses first, then unseen questions from finished modules spread across domains (weakest first), then the right answers given longest ago. Each part's progress is derived from timestamps already in the synced state, so there's no extra storage.

**Confidence mark.** Practice questions have a "Not sure?" toggle; in a mock, a flagged question counts as not sure. `state.first[id].sure` and `state.answers[id].sure` record it. A first attempt that was right but not sure is a lucky guess and stays in the `#drill-shaky` drill until it's answered right without the mark.

**Coach (Claude artifact only, `sample` capability).** After an answer, the learner can type an explanation for Claude to grade against the question's own explanations, and after a wrong answer can ask for a fresh variant. Both run on the viewer's Claude account, only on a click, and nothing returned is scored or saved; variants are labeled as unreviewed. The coach appears only when `claude.use("sample")` resolves, so the artifact must be published with `capabilities: {db: {}, user: {}, sample: {}}`. A declined or unavailable permission removes the coach for that view.

**Phone layout.** At 560px and under, a bottom tab bar (Today, Practice, Cards, More) replaces the top nav and hides inside lessons, drills and mocks. Lesson headers collapse after step 1, and tables with three or more columns stack into one card per row.

**Miss notes and the cram sheet.** A wrong answer shows a one-line "Why did you miss it?" field, saved in `state.notes[id]` (`{t, at}`, merged like answers). `#cram` lists every first-try miss, heaviest domain first, with the right option and its explanation, any trap pattern you picked, your note and the first matching principle. Readiness Check misses appear only after the check has been taken.

**Ask about this step (Claude artifact only).** On read and recap steps, a short tutor chat (`askBlock()`) sends the open lesson's text and the learner's question through the `sample` capability. The page keeps the last few turns; answers stream in, aren't saved, and are told to stay within the lesson text and the exam's framing. It shares the coach's availability: absent without `sample`, and removed for the view once Claude is declined.
