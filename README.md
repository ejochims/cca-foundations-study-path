<div align="center">

# CCA Foundations Study Path

**A free, unofficial study app for the Claude Certified Architect – Foundations exam.**<br>
I built it with Claude, studied with it, and passed the exam on December 18, 2026.

### [Open the app →](https://ejochims.github.io/cca-foundations-study-path/)

No sign-up and nothing to install. It runs in your browser, and your progress stays there.

<img src="docs/images/hero.png" alt="The CCA Foundations Study Path home page" width="880">
<br><sub>The home page, shown with sample progress and a sample exam date.</sub>

</div>

---

| 23 | 319 | 38 | 139 |
|:---:|:---:|:---:|:---:|
| chapters | questions | interactive exercises | flashcards |

Four foundation lessons, 15 modules and 4 hands-on labs, about 10 hours of study by the app's estimate. The questions are 253 for practice plus a sealed 66-question Readiness Check, with 36 multiple-response items across the course. Timed mock exams follow the real exam's format and domain mix.

Every one of the exam's 30 task statements has at least six questions, and each domain gets close to its share of the exam.

> [!NOTE]
> This is an independent study guide. It isn't affiliated with, endorsed by or sponsored by Anthropic. It was written from Anthropic's published exam guide and public documentation. Every practice question is original. None comes from the real exam, and I didn't add or change any question based on what I saw when I took it.

## Contents

- [A tour of the app](#a-tour-of-the-app)
- [Where your progress is saved](#where-your-progress-is-saved)
- [How I built it](#how-i-built-it)
- [How the questions were checked](#how-the-questions-were-checked)
- [Run your own copy](#run-your-own-copy)
- [Found a mistake?](#found-a-mistake)
- [What's in this repo](#whats-in-this-repo)
- [License](#license)

## A tour of the app

### 1. Today

The home page, pictured at the top of this page, tells you what to do next. Each day's session has three parts: flashcards that are due, ten mixed questions chosen from your misses, lucky guesses and topics you haven't seen in a while, and then the next lesson steps. The ring shows your first-attempt accuracy, weighted by domain.

### 2. The study path

The course starts from zero. Four foundation lessons explain what a Claude API call actually is, how tool use works, how the products fit together, and why common fixes such as a bigger model don't solve design problems. Fifteen modules then build up to exam judgment, from the agentic loop to CI/CD and escalation. Four labs end the course with end-to-end builds that match the exam's scenarios.

<img src="docs/images/path.png" alt="The end of the study path: modules marked done, the capstone in progress and the four labs still to start" width="820">

### 3. Inside a lesson

<img src="docs/images/lesson.png" alt="A lesson exercise sorting requirements into prompt or code, with feedback on each answer" width="820">

Most lessons move through the same steps: read a short explanation, try an interactive exercise (such as sorting rules into "prompt" or "code"), answer a quiz with an explanation for every option, then review a recap. Callouts mark where the exam's wording differs from how Claude Code works today, and an exam-mode switch hides those notes when you want the exam's view only.

### 4. Practice

<img src="docs/images/practice.png" alt="The Practice page with the mock exam, misses to retry and lucky guesses to confirm" width="820">

Drill any of the six exam scenarios, retry only the questions you missed, or confirm your lucky guesses: right answers you marked "Not sure?" come back until you get them right without doubt. The Practice page tracks your accuracy over time and builds a **trap profile**: which of the nine recurring wrong-answer patterns you fall for most, such as "prompt where code is needed" or "bigger model or bigger window". After a miss, you can write a one-line note on why you missed it, and the **cram sheet** collects every miss with the right answer, its explanation and your note.

<img src="docs/images/progress.png" alt="Weekly first-attempt accuracy by domain, and the trap profile" width="820">

### 5. Mock exams

<img src="docs/images/mock.png" alt="A multiple-response mock exam question with the timer and question palette" width="820">

A mock is built like the real exam: 60 questions in 120 minutes, 4 of the 6 scenarios drawn at random, each domain at its blueprint weight, and no feedback until you submit. Results come as a domain-weighted percentage with a confidence range, broken down by domain and question type.

### 6. The Readiness Check

66 questions you never see anywhere else in the app, taken once. 60 of them have a practice twin with the same four options and a different correct answer, so memorized answers don't carry over. The other 6 are multiple-response. A cold first attempt at 80% or more, with no domain under 70%, is the app's signal that you're ready to book.

### 7. Flashcards, principles and reference pages

<p>
<img src="docs/images/cards.png" alt="A flashcard with its answer showing" width="49%">
<img src="docs/images/principles.png" alt="The Principles page" width="49%">
</p>

- **Flashcards** come back on a spaced schedule, so the ones you miss show up sooner.
- **Principles** gathers the 74 design beliefs behind the right answers, such as "prompts guide, code guarantees". Each one has the rule, why it holds, the wrong answer it beats and the trap it avoids.
- **Plan** spreads the remaining lessons across the days before your exam date and tells you whether you're on pace.
- **Glossary** defines the exam's terms in plain language.
- **Blueprint** shows your accuracy on each of the 30 task statements, so gaps are easy to see.
- **Exam vs. today** lists where the exam's terms differ from current products, with a link to the official docs for each.
- **Exam day** is a playbook: pacing, how to eliminate options, multiple-response technique and what to confirm about check-in.

### 8. Listen

<img src="docs/images/listen.png" alt="The Listen page with one episode per chapter" width="820">

Every chapter has an audio episode: a conversation between two hosts that teaches the chapter and ends with a spoken quiz, with a pause to answer out loud. Your device's built-in voices read them, and a transcript follows along. Episodes run 9 to 16 minutes, 23 in all.

## Where your progress is saved

Your answers, notes, flashcard schedule and plan are saved in your browser's local storage. Your progress isn't sent anywhere, and there's no account.

- Progress belongs to one browser on one device. To move it, use **Download progress** on the Plan page, then **Import progress** in the other browser.
- Clearing your browser's site data erases it, so download a backup first.
- **Start over** lets you reset all progress or one part of it, such as only mocks or only flashcards.

## How I built it

I wanted to pass the Claude Certified Architect – Foundations exam, and I'm not a developer by training. So I used Claude to build the course I needed, starting from what a model call actually is.

I gave Claude the exam guide and Anthropic's documentation and set two rules: teach from first principles, explaining how things work before the exam's patterns, and make it complete enough that I wouldn't need another course. Claude wrote the lessons and questions, and I studied them. Where I got questions wrong, we went back and made the lesson clearer. Over about seven weeks that grew into this app: the lessons, the labs, the practice engine, the mock exams and the audio episodes.

The part that mattered most was checking whether a good score meant anything. Early on, my practice score looked great, and it turned out the questions could be answered without reading them. So I had Claude test the course the way a skeptic would, fix what it found, and test again. [How the questions were checked](#how-the-questions-were-checked) has the details.

I'm sharing it so anyone studying for the same exam can use it. You can find me on GitHub as [@ejochims](https://github.com/ejochims).

## How the questions were checked

- **Answer cues removed.** In the first version the right answer was the longest option 82% of the time. Now it's 28%, close to the 25% you'd expect by chance.
- **Checked by fresh solvers.** Claude sessions that hadn't written the questions answered every one. They agreed with the answer key, and any question with a second defensible answer was reworded.
- **Facts checked against the docs.** 991 technical claims were checked against Anthropic's documentation, and every wrong or outdated one was fixed.
- **First attempts only.** Retrying a question doesn't raise your readiness score.

The full write-up, with before-and-after numbers, is in [docs/quality-checks.md](docs/quality-checks.md).

## Run your own copy

The app is plain HTML, CSS and JavaScript, with no build step and no runtime dependencies.

```bash
git clone https://github.com/ejochims/cca-foundations-study-path.git
cd cca-foundations-study-path
npx serve app        # or: python3 -m http.server --directory app
```

Before you open a pull request, run `npm run check`. It checks the course's structure, coverage and answer cues, and the workflow runs it on every pull request too. A browser test of every page is in `npm run test:browser`; it needs Playwright and doesn't run in CI.

To host your own copy, fork this repo and go to **Settings → Pages → Source: GitHub Actions**. The included workflow checks the course content and publishes `app/` on every push to `main`.

The [developer guide](docs/developer-guide.md) explains the files, the question format, how mocks are assembled and how to add a module.

## Found a mistake?

If an answer looks wrong or a fact is out of date, [open an issue](https://github.com/ejochims/cca-foundations-study-path/issues) with the question's text or its `id` from the content files, and what you think is right, with a link to the docs if you have one.

## What's in this repo

```
app/                   the site: index.html, the engine (app.js), widgets and audio player
app/content/           lessons, question bank, Readiness Check, principles, episodes
docs/                  developer guide, quality checks, screenshots
scripts/checks/        content checks and an end-to-end browser test
.github/workflows/     checks content, then publishes app/ to GitHub Pages
```

## License

The code is under the [MIT License](LICENSE). The course content (lessons, questions, explanations, flashcards and episode scripts) is under [Creative Commons Attribution 4.0](LICENSE-CONTENT.md): you can share and adapt it, including for commercial use, as long as you credit this project.

"Claude" and "Claude Certified Architect" are Anthropic's names, used here only to say what the course prepares you for.
