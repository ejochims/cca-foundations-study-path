# How the course was checked

A practice score is only useful if it predicts the real exam. The first version of this app didn't: its questions could be answered without reading them, retries overwrote first attempts, and the mock exam reused questions I had already seen with their explanations. This page lists what was measured, what changed, and how to rerun the checks.

## 1. Answer cues

Multiple-choice questions leak their answers when the correct option is the longest, the most hedged, or always in the same place. `scripts/checks/content-check.mjs` measures these cues on every run.

| Check | First version (120 questions) | Now (283 single-answer questions) |
|---|---|---|
| Correct option is the longest or tied | 81.7% | 28.3% |
| Correct option more than 1.25× longer than the longest wrong one | 56 questions | 5 |
| Absolute words ("always", "never") in correct vs. wrong options | 20.8% vs 28.9% | 23.7% vs 22.3% |
| Correct option's display position | fixed by authoring order | shuffled per question: 68 / 81 / 65 / 69 |

## 2. Independent solvers

Fresh Claude sessions that hadn't written the questions answered them:

- **With the full question:** they agreed with the answer key on every item (204 of 204 in one pass, and the 60 Readiness Check questions in option families plus their 60 practice twins in a later one). Where a solver found a second defensible option, the question was reworded so the deciding detail is in it.
- **With the question hidden, options only:** at first a model that already knows agent best practices picked the right answer 93% of the time on the Readiness Check, because the right option was simply the recommended pattern. So every Readiness Check question became half of an **option family**: two questions with the same four options and different correct answers, each decided by one constraint in the question. The same options-only model then scored 28%, close to the 25% you'd get by guessing, and memorizing a practice answer points you to the wrong answer on its twin.

## 3. Facts against the docs

Every technical claim in the course (991 of them in the first pass: API behavior, Claude Code settings, Agent SDK options, MCP, batch limits, numbers) was checked against Anthropic's public documentation. 750 were correct as written. 48 were wrong and 18 were out of date, and all were fixed. 132 matched the exam's framing but not today's products: 43 were reworded and 89 now carry a "Real world today" note. 7 made-up example figures gained a label. Of the 36 claims the public docs couldn't confirm, 10 were reworded and 26 were kept as exam guidance with no source that contradicts them. Places where the exam's wording differs from today's products are labeled, and the **Exam vs. today** page lists each one with a link to the current docs.

## 4. An honest readiness signal

- **First attempts only.** Readiness and mastery count each question's first answer. Retrying a question you missed doesn't raise them.
- **A held-out test.** The 66-question Readiness Check never appears in lessons, drills or mocks, and you take it once.
- **Mocks that match the blueprint.** Every mock meets the exam's domain weights exactly and draws 4 of the 6 scenarios, as the real exam does.
- **No fake scaled score.** Anthropic doesn't publish how raw scores convert to its 1000-point scale, so mocks report a domain-weighted percentage with a 95% confidence interval instead of a guessed "scaled" number.
- **The 80% bar is the app's own.** It's a practice target set to sit well above the pass mark, not an official cut score. The app suggests booking when two mocks a week apart reach 80% and a cold Readiness Check reaches 80% with no domain under 70%.

## 5. What stays out of the repo

The official exam guide is distributed to candidates through Anthropic's certification site and isn't reproduced here. The app names the five domains, their weights and the 30 task statements in its own short wording, and teaches the skills behind them. Its practice questions are original. None come from the real exam, and none were changed after I sat it.

## Rerun the checks

The content check recomputes the answer-cue numbers in section 1 on every run. A one-time test of the best "pick by length or wording" strategy, with no knowledge of the topic, scored 81% on the first version and about 31% after the fixes (chance is 25%); no script reruns it. The solver results in section 2 and the fact check in section 3 were one-time reviews too by separate Claude sessions, so no script reruns them. (The content check also prints an "options-only ceiling" of 48%: that's the most a guesser could score across both members of a family, not a measured result.)

```bash
node scripts/checks/content-check.mjs
node scripts/checks/browser-suite.mjs   # needs Playwright and a Chromium build
```
