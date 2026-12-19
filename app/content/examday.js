// Exam-day playbook (#exam-day): pacing, question technique and logistics, in one place.
// Facts marked "official" come from the Exam Guide v1.1 (November 2026), downloaded from the Partner Academy, and Pearson's
// exam page (updated Dec 4, 2026); "verified" ones from the certification FAQ cited in m00 (checked Dec 8, 2026). Where the older
// FAQ and the newer guide differ (rescheduling), the guide wins. Proctoring details vary by delivery method and change over time,
// so they're phrased as things to confirm in your Pearson confirmation, not as rules.
window.EXAM_DAY = [
  { id: "changes", title: "What changed (updated December 8, 2026)", kind: "check", items: [
    ["What you're tested on", "Unchanged. Exam Guide v1.1 (November 2026) keeps the same 5 domains, 30 task statements, 6 scenarios, 60 questions, 120 minutes and 720 to pass. Anthropic's December 7, 2026 update changed three other exams (Associate Foundations, Developer Foundations and Architect Professional), not this one."],
    ["Booking and ID", "Reschedule or cancel up to 1 hour before an online exam, or 48 hours before a test-center exam (it was 24 hours). Schedule through the Partner Academy, then Continue to Pearson. Pearson VUE is now called Pearson Professional Assessments. You can fix your name once in your Partner Academy profile. Smart glasses are now on the banned list."],
    ["Practice exam", "The official practice exam on Anthropic's old training platform was retired in the move to Pearson. Your readiness bar is now two mocks at 80% a week apart and the Readiness Check."],
    ["This course", "Logistics updated here and in Module 0. The Exam vs. today page was rechecked against current Anthropic docs on December 8, and three rows got clearer wording. Added the exam guide's competitor price-match example of a policy gap (Module 13) and its retriable spelling for errors (Module 4). The Module 0 and Module 14 audio episodes were recorded earlier and still give the 24-hour rescheduling rule and the retired practice exam; the written lessons and this page are current."]
  ] },
  { id: "facts", title: "The numbers", kind: "facts", items: [
    ["120 minutes", "of exam time. Plan for about 135 minutes of seat time, which includes check-in, instructions and a short survey (verified)."],
    ["60 questions", "Stated in the Exam Guide (official). That's 2 minutes per question."],
    ["4 of 6 scenarios", "Questions are grouped under scenarios drawn at random from the six in the blueprint."],
    ["Multiple choice and multiple response", "Both appear, and each item states how many responses to select (official)."],
    ["720 of 1,000 to pass", "Scaled 100–1,000 against a fixed standard set by subject-matter experts, not curved against other candidates. The report shows pass/fail, your scaled score and percent-correct per domain; the domain figures don't decide the result. The raw-to-scaled mapping isn't published, so no app can convert a percentage exactly (official)."],
    ["4 attempts in 12 months", "Rolling 12 months, fee per attempt. After a fail you wait 14 days, then 30, then 90 (official). The credential is valid 12 months; renewing on time is a free, non-proctored assessment, but a lapse means retaking the full exam."]
  ] },
  { id: "pace", title: "Pacing plan", kind: "steps", items: [
    ["First pass: about 90 seconds a question", "Answer everything you can decide quickly. If you're still torn after 2 minutes, pick your best guess, flag it and move on. A guess is always better than a blank."],
    ["Checkpoint at the halfway mark", "Around question 30 you should have about 60 minutes left. If you have less, shorten your reading of the scenario text, not the question."],
    ["Second pass: the flagged questions", "Expect to have 20–30 minutes. Re-read only the question and the deciding constraint; your first reading of the scenario still holds."],
    ["Last 5 minutes", "Make sure nothing is unanswered. Change an answer only when you can name the specific reason, such as a constraint you misread."]
  ] },
  { id: "read", title: "Reading a scenario question", kind: "steps", items: [
    ["Read the question line first", "Know what's being asked (the cause? the first step? the best fix?) before reading the setup."],
    ["Find the deciding constraint", "Most options describe something that's good practice somewhere. One fact in the stem (a stakes level, a latency need, “must always”, a team versus personal need) decides which one fits here."],
    ["Name the domain", "Is this about the loop, tools, Claude Code config, prompting or reliability? It tells you which principles apply."],
    ["Match the question's verb", "“Most likely cause” wants a diagnosis; “first step” wants the cheapest effective move; “most reliable” usually wants code over prompt."]
  ] },
  { id: "elim", title: "Eliminating options", kind: "steps", items: [
    ["Strike the trap patterns", "Prompt where code is needed, an over-built first step, a bigger model or window, an unreliable proxy (sentiment, raw confidence), consolidating everything, hiding or hammering errors, fixing the wrong component, invented features, and “just try harder”. The Principles page lists each with examples."],
    ["Prefer the proportionate root-cause fix", "Between two options that would both work, the exam usually wants the smaller change that addresses the cause."],
    ["Check scope and authority", "If the agent is allowed to resolve it, resolving beats escalating; if a rule must always hold, enforcement beats instruction."],
    ["Beware the true-but-irrelevant option", "A correct statement that doesn't address this scenario's problem is still wrong."]
  ] },
  { id: "multi", title: "Multiple-response questions", kind: "steps", items: [
    ["Pick exactly the number asked", "“Select TWO” means two. Treat scoring as all-or-nothing unless told otherwise: one wrong pick costs the whole question."],
    ["Judge each option on its own", "Ask of each: is this right for this scenario? Don't pick a pair because they sound good together."],
    ["Expect one true-but-irrelevant distractor", "Often one option is good practice that doesn't address what the stem asks. Two options that fix different stated problems are a common correct pair."],
    ["Practice them", "The app's 30 multiple-response questions appear in drills, and every mock includes at least 6, and a “Select 2” or “Select 3” chip marks them."]
  ] },
  { id: "logistics", title: "Before and on exam day", kind: "check", items: [
    ["The week before", "Take your Readiness Check (see your Study plan). Re-read the Principles page in “Rules only” mode. Stop adding new material in the last two days."],
    ["Confirm the delivery details", "Online-proctored (OnVUE) or test center, start time and time zone are in your Pearson confirmation. Bring a valid, unexpired, government-issued photo ID whose name matches your Partner Academy profile exactly (official)."],
    ["If your name doesn't match", "You can correct it yourself once in your Partner Academy profile, and it locks when you confirm it. Online exams pick up the change almost at once; for a test center, change it at least 24 hours ahead (official). For anything else, email certifications-support@anthropic.com."],
    ["If you test online", "Run the system test on the exact computer and network you'll use, well before the day. Expect a room and desk check; clear the desk and plan to have no phone, notes or second screen within reach. Confirm the specifics in your confirmation email."],
    ["If you test at a center", "Plan to arrive early for check-in. Personal items usually go in a locker. Confirm the specifics in your confirmation email."],
    ["Rescheduling", "Up to 1 hour before an online exam, or 48 hours before a test-center exam. Later than that, or a no-show, forfeits the fee (official). Year-end slots fill quickly, so if you move the date, rebook at once. The older FAQ still says 24 hours; the newer guide wins."],
    ["What you may have", "No phone, smart watch, smart glasses, headphones, notes or recording device. Scratch paper only if Pearson provides it. Online, you stay in webcam view the whole time, and browser translation tools aren't allowed (official)."],
    ["Accommodations", "They must be approved before you schedule; the FAQ asks for the request at least 10 days ahead (official)."],
    ["The NDA", "You accept a confidentiality agreement before the first question; declining ends the session with no refund (official)."],
    ["Breaks", "Don't assume a scheduled break. Check your confirmation for whether breaks are allowed and whether the timer keeps running."],
    ["The night before and the morning of", "Sleep beats a last cram. Eat, arrive or log in early, and spend the first minute reading the instructions screen calmly."],
    ["After the exam", "Your result shows on screen when you finish, and for an online exam the Credly badge usually arrives within minutes (verified). Note which domains felt weakest while it's fresh. The score report's per-domain percentages tell you where to focus if you need the retake, which is possible 14 days later. An appeal must be filed within 14 days (official)."]
  ] }
];
