// App engine: state + sync, derived progress, views (path, lessons, practice, drills, mock exam, flashcards, blueprint), router.
(function () {
  const B = window.BLUEPRINT, MODS = window.MODULES, L = window.LESSONS, TRAPS = window.TRAPS, BANK = window.BANK || [], TODAY = window.EXAM_VS_TODAY || [], GLOSS = window.GLOSSARY || [], PRINC = window.PRINCIPLES || [], PTHEMES = window.PRINCIPLE_THEMES || [];
  const app = document.getElementById("app");
  const KEY = "cca-study-progress-v1";
  const blank = () => ({ v: 1, updatedAt: 0, steps: {}, answers: {}, first: {}, lessonAns: {}, widgets: {}, last: null, cards: {}, mocks: [], mock: null, readiness: null, plan: null, removedMocks: [], notes: {}, resets: {} });

  // ---------- State and sync ----------
  let state = blank(), remoteRef = null, saveTimer = null, saving = false, dirty = false, echoPushes = [];
  try { const raw = localStorage.getItem(KEY); if (raw) state = Object.assign(blank(), JSON.parse(raw)); } catch (e) {}
  // First attempts drive readiness. Older saves only kept the latest answer, so seed from it once.
  const seedFirst = s => { if (!Object.keys(s.first || {}).length) s.first = Object.fromEntries(Object.entries(s.answers || {}).map(([id, a]) => [id, { ok: a.ok, at: a.at, seeded: true }])); return s; };
  seedFirst(state);

  const syncEl = document.getElementById("sync");
  const setSync = (cls, label) => { syncEl.className = `sync ${cls}`; syncEl.querySelector("span").textContent = label; };

  function touch() {
    state.updatedAt = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    if (remoteRef) { dirty = true; clearTimeout(saveTimer); saveTimer = setTimeout(flush, 1200); }
  }
  async function flush() {
    if (!remoteRef || saving || !dirty) return;
    saving = true; dirty = false; setSync("saving", "Saving…");
    try { await remoteRef.set(JSON.parse(JSON.stringify(state))); setSync("synced", "Synced"); }
    catch (e) { setSync("", "This browser"); }
    saving = false;
    if (dirty) flush();
  }
  // Compare states by content, not key order: the database stores keys alphabetically, so a plain
  // JSON.stringify comparison never matched and every save triggered another save.
  const sortKeys = v => Array.isArray(v) ? v.map(sortKeys) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sortKeys(v[k])])) : v;
  const canon = v => JSON.stringify(sortKeys(v));
  // merge() must give the same result whichever side is local, or two open devices push their
  // own values at each other forever. So every choice is by value, with ties broken by content.
  const later = (x, y, k = "at") => !x ? y : !y ? x : (x[k] || 0) !== (y[k] || 0) ? ((x[k] || 0) > (y[k] || 0) ? x : y) : canon(x) >= canon(y) ? x : y;
  const earlier = (x, y, k = "at") => !x ? y : !y ? x : (x[k] || 0) !== (y[k] || 0) ? ((x[k] || 0) < (y[k] || 0) ? x : y) : canon(x) <= canon(y) ? x : y;
  // Resets. Progress syncs by combining records from every device, so deleting records locally would let
  // another device add them straight back. A reset is instead a dated marker per scope, synced like any
  // record: every device drops the records in that scope that are older than the marker. Each marker
  // carries its own version (v), so restoring a backup can lift it everywhere.
  const RESET_SCOPES = ["course", "practice", "cards", "all"];
  const resetAt = (s, k) => Math.max((((s.resets || {})[k]) || {}).at || 0, (((s.resets || {}).all) || {}).at || 0);
  function prune(s) {
    const c = resetAt(s, "course"), p = resetAt(s, "practice"), k = resetAt(s, "cards"), a = (((s.resets || {}).all) || {}).at || 0;
    const dropT = (o, t) => { if (t && o) for (const id of Object.keys(o)) if ((o[id] || 0) <= t) delete o[id]; };
    const dropAt = (o, t) => { if (t && o) for (const id of Object.keys(o)) if (((o[id] || {}).at || 0) <= t) delete o[id]; };
    dropT(s.steps, c); dropT(s.widgets, c); dropAt(s.lessonAns, c);
    if (c && s.last && (s.last.at || 0) <= c) s.last = null;
    dropAt(s.answers, p);
    if (p) { s.mocks = (s.mocks || []).filter(r => (r.at || r.startedAt || 0) > p); if (s.mock && (s.mock.startedAt || 0) <= p) s.mock = null; }
    dropAt(s.cards, k);
    dropAt(s.first, a); dropAt(s.notes, a);
    if (a && s.readiness && (s.readiness.at || 0) <= a) s.readiness = null;
    if (a && s.plan && (s.plan.at || 0) <= a) s.plan = null;
    return s;
  }
  function merge(a, b) {
    const out = blank();
    for (const k of RESET_SCOPES) { const r = later((a.resets || {})[k], (b.resets || {})[k], "v"); if (r) out.resets[k] = r; }
    out.updatedAt = Math.max(a.updatedAt || 0, b.updatedAt || 0);
    for (const k of ["steps", "widgets"]) {
      const m = Object.assign({}, b[k] || {});
      for (const [id, t] of Object.entries(a[k] || {})) m[id] = Math.max(t || 0, m[id] || 0);
      out[k] = m;
    }
    for (const k of ["answers", "cards", "lessonAns", "notes"]) {
      const m = Object.assign({}, b[k] || {});
      for (const [id, v] of Object.entries(a[k] || {})) m[id] = later(v, m[id]);
      out[k] = m;
    }
    const fm = Object.assign({}, b.first || {});
    for (const [id, v] of Object.entries(a.first || {})) fm[id] = earlier(v, fm[id]);
    out.first = fm;
    // The Readiness Check counts once: keep the earliest attempt from either device.
    out.readiness = earlier(a.readiness, b.readiness) || null;
    out.last = later(a.last, b.last);
    out.plan = later(a.plan, b.plan);
    const seen = new Map();
    // Removed mocks stay removed on every device: keep the union of tombstones and drop those records.
    out.removedMocks = [...new Set([...(a.removedMocks || []), ...(b.removedMocks || [])])].sort((x, y) => x - y);
    for (const r of [...(a.mocks || []), ...(b.mocks || [])]) if (!out.removedMocks.includes(r.startedAt)) seen.set(r.startedAt, later(r, seen.get(r.startedAt)));
    out.mocks = [...seen.values()].sort((x, y) => (y.at - x.at) || (y.startedAt - x.startedAt)).slice(0, 10);
    const m = later(a.mock, b.mock, "startedAt");
    out.mock = m && !seen.has(m.startedAt) ? m : null;
    return prune(out);
  }
  prune(state);
  async function initSync() {
    if (!window.claude || !window.claude.use) return;
    try {
      const [db, user] = await Promise.all([window.claude.use("db"), window.claude.use("user")]);
      if (!db || !user) return;
      const uid = await user.id();
      if (!uid) return;
      remoteRef = db.doc(`data/users/${uid}/progress`);
      remoteRef.onSnapshot(snap => {
        const remote = snap.exists ? snap.data() : null;
        const merged = remote ? merge(state, remote) : state;
        const changedLocal = canon(merged) !== canon(state);
        const needsPush = !remote || canon(merged) !== canon(merge(blank(), remote));
        state = merged;
        try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
        // Loop breaker: answering the database with a push is fine now and then (another device was
        // behind), but a copy of an older version of this app can keep disagreeing forever. Answer at
        // most 3 times a minute; changes made on this device still sync through touch() as usual.
        const now = Date.now(); echoPushes = echoPushes.filter(t => now - t < 60000);
        if (needsPush && state.updatedAt && echoPushes.length < 3) { echoPushes.push(now); dirty = true; flush(); }
        else if (!saving) setSync("synced", "Synced");
        const r = route();
        if (changedLocal && !r.lesson && !r.drill && r.page !== "mock" && r.page !== "cards") render();
      }, () => { remoteRef = null; setSync("", "This browser"); });
    } catch (e) { remoteRef = null; }
  }

  // ---------- Content index ----------
  const ALLQ = [];
  for (const m of MODS) if (L[m.id]) L[m.id].steps.forEach(s => (s.questions || []).forEach(q => ALLQ.push(Object.assign({ module: m.id }, q))));
  for (const q of BANK) ALLQ.push(Object.assign({ module: (MODS.find(m => m.tasks.includes(q.ts)) || {}).id }, q));
  // Holdout items are sequestered from lessons, drills, mocks and readiness; they're for a one-time Readiness Check.
  const QUESTIONS = ALLQ.filter(q => !q.holdout), HOLDOUT = ALLQ.filter(q => q.holdout);
  const QBYID = Object.fromEntries(ALLQ.map(q => [q.id, q]));
  const CARDS = [];
  for (const m of MODS) if (L[m.id]) (L[m.id].cards || []).forEach((c, i) => CARDS.push({ id: `${m.id}:${i}`, module: m, f: c.f, b: c.b }));

  // ---------- Helpers ----------
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // Exam mode: hide "Real world today" notes, for final-week review in the exam's own terms.
  // It's a per-device preference, so it lives in localStorage and not in the synced progress.
  const EXKEY = "cca-exam-mode";
  let examMode = false; try { examMode = localStorage.getItem(EXKEY) === "1"; } catch (e) {}
  const applyExamMode = () => document.documentElement.classList.toggle("exam-mode", examMode);
  const setExamMode = on => { examMode = on; try { localStorage.setItem(EXKEY, on ? "1" : "0"); } catch (e) {} applyExamMode(); };
  applyExamMode();
  // Mark the today notes so CSS can hide them: the callouts, and parenthetical asides that mention "today".
  const T = html => String(html)
    .replace(/<div class="callout today">(?=<div class="callout-label">Real world today)/g, '<div class="callout today rw">')
    .replace(/\s*\((?:[^()]*\b[Tt]oday\b[^()]*)\)/g, m => `<span class="today-inline">${m}</span>`);
  const examToggle = () => `<button type="button" class="linkbtn exam-toggle" data-exam-mode aria-pressed="${examMode}">${examMode ? "Exam mode is on: “today” notes are hidden. Show them" : "Exam mode: hide the “today” notes"}</button>`;
  const wireExamToggle = () => app.querySelectorAll("[data-exam-mode]").forEach(b => b.addEventListener("click", () => { setExamMode(!examMode); render(); }));
  const domOfTask = t => B.domains.find(d => t.startsWith(d.n + "."));
  const taskChip = t => `<span class="chip dom-${domOfTask(t).id}" title="${esc(B.tasks[t])}">${t}</span>`;
  const daysLeft = () => Math.max(0, Math.ceil((new Date(examDate() + "T23:59:59") - new Date()) / 86400000));
  const ready = id => !!L[id];
  const hashStr = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const shuffle = (arr, rand = Math.random) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const optionOrder = q => shuffle(q.options.map((_, i) => i), rng(hashStr(q.id)));
  function toast(msg) {
    const t = document.createElement("div"); t.className = "toast"; t.textContent = msg;
    document.body.append(t); setTimeout(() => t.remove(), 2400);
  }
  const fmtDate = ts => new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  // Anthropic doesn't publish its raw-to-scaled mapping, so scores are shown as percentages with a 95% Wilson interval.
  const wilson = (k, n) => { if (!n) return [0, 0]; const z = 1.96, p = k / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d; return [Math.max(0, c - h), Math.min(1, c + h)]; };
  const BAR = 0.8; // the app's own practice bar (see docs/quality-checks.md), not an official cut score
  const recordFirst = (id, ok, sure = true) => { if (!state.first[id]) state.first[id] = { ok, at: Date.now(), sure }; };

  // ---------- Derived progress ----------
  function taskMastery() {
    const per = {};
    for (const q of QUESTIONS) {
      const t = (per[q.ts] = per[q.ts] || { total: 0, right: 0, tried: 0 });
      t.total++;
      const a = state.first[q.id];
      if (a) { t.tried++; if (a.ok) t.right++; }
    }
    return per;
  }
  function domainStats() {
    const tm = taskMastery();
    return B.domains.map(d => {
      const tasks = Object.keys(B.tasks).filter(t => t.startsWith(d.n + "."));
      const right = tasks.reduce((a, t) => a + (tm[t] ? tm[t].right : 0), 0), tried = tasks.reduce((a, t) => a + (tm[t] ? tm[t].tried : 0), 0);
      const started = tasks.filter(t => tm[t] && tm[t].tried).length;
      return { ...d, tasks, right, tried, mastery: tried ? right / tried : 0, started };
    });
  }
  // Domain-weighted first-attempt accuracy over the domains you've practiced.
  const readiness = () => { const ds = domainStats().filter(d => d.tried), w = ds.reduce((a, d) => a + d.weight, 0); return w ? ds.reduce((a, d) => a + d.weight * d.mastery, 0) / w : 0; };
  // A lesson can carry `revised: "YYYY-MM-DD"`: step completions and lesson-quiz answers from before that
  // date stop counting, so a rewritten module shows as not done. First-attempt records are untouched.
  const revAt = id => (L[id] && L[id].revised) ? Date.parse(L[id].revised + "T00:00:00Z") : 0;
  // A step's storage key. Steps added later carry their own `key`, so inserting one doesn't shift
  // the keys of existing steps (which stay numbered by their position among unkeyed steps).
  const skey = (id, i) => { const st = L[id].steps; if (st[i] && st[i].key) return `${id}:${st[i].key}`; let n = 0; for (let k = 0; k < i; k++) if (!st[k].key) n++; return `${id}:${n}`; };
  const stepDone = (id, i) => { const t = state.steps[skey(id, i)]; return !!t && t > revAt(id); };
  const modProgress = id => !L[id] ? 0 : L[id].steps.filter((_, i) => stepDone(id, i)).length / L[id].steps.length;
  function nextUp() {
    if (state.last && L[state.last.m] && modProgress(state.last.m) < 1) return { m: state.last.m, s: state.last.s };
    for (const m of MODS) if (L[m.id] && modProgress(m.id) < 1) {
      const s = L[m.id].steps.findIndex((_, i) => !stepDone(m.id, i));
      return { m: m.id, s: Math.max(0, s) };
    }
    return null;
  }
  function weakest(n) {
    const tm = taskMastery();
    return Object.keys(B.tasks).filter(t => tm[t] && tm[t].tried).map(t => {
      const d = domOfTask(t), s = tm[t];
      return { t, d, pct: s.right / s.tried, gap: d.weight * (1 - s.right / s.tried), mod: MODS.find(m => m.tasks.includes(t)) };
    }).sort((a, b) => b.gap - a.gap).slice(0, n);
  }
  const DAY = 86400000, BOX_DAYS = [0, 1, 3, 7, 14, 30];
  const isDue = c => { const s = state.cards[c.id]; return !s || s.d <= Date.now(); };
  const dueCount = () => CARDS.filter(isDue).length;

  // ---------- Coach: Claude grades an explanation, or writes a fresh variant (the `sample` capability) ----------
  // Runs on the viewer's own Claude account, only on a click. Where it's unavailable or declined, the coach
  // never appears and the rest of the app is unchanged. Nothing it returns is scored or saved.
  let askClaude = null, coachOff = false;
  // "Ask about this step": a short tutor chat grounded in the open lesson's own text. The page keeps the turns;
  // Claude remembers nothing between calls. Answers are not saved.
  function askBlock(mod, steps, i) {
    const box = document.createElement("section"); box.className = "ask";
    box.innerHTML = `<div class="coach-label">Ask about this step</div>
<p class="small">Stuck on something here? Ask, and Claude answers from this lesson's text. Answers aren't reviewed or saved.</p>
<div class="ask-log" aria-live="polite"></div>
<form class="ask-form"><input class="ask-in" type="text" maxlength="500" placeholder="e.g. Why can't a prompt guarantee the refund limit?" aria-label="Your question"><button class="btn ghost small-btn ask-go" type="submit" style="margin-left:0">Ask</button><button class="btn ghost small-btn ask-stop" type="button" hidden style="margin-left:0">Stop</button></form>`;
    const log = box.querySelector(".ask-log"), form = box.querySelector(".ask-form"), input = box.querySelector(".ask-in"), goBtn = box.querySelector(".ask-go"), stopBtn = box.querySelector(".ask-stop");
    const lesson = steps.map((st, k) => { const body = st.kind === "read" ? plainText(st.html) : st.kind === "recap" ? st.points.join(" ") : st.kind === "quiz" ? st.questions.map(q => plainText(q.stem)).join(" ") : st.intro || ""; return `${k === i ? ">>> THE STEP THE LEARNER IS ON <<<\n" : ""}Step ${k + 1}: ${st.title}\n${body}`; }).join("\n\n").slice(0, 60000);
    const RULES = `You are the tutor inside a self-study course for the Claude Certified Architect - Foundations exam. Answer the learner's question from the lesson text below, in the lesson's own terms. Rules: plain text only, no Markdown; at most 150 words; start with the direct answer; use one concrete example when it helps. If the lesson text doesn't cover the question, say so in one sentence, then give a short general answer that begins "Beyond this lesson:". Where the exam's expected answer differs from how current products behave, give the exam's answer first and say it's the exam's framing. Don't invent flags, settings or features.\n\nModule ${mod.n}: ${mod.title}\nPrinciple: ${mod.principle}\n\n${lesson}`;
    const turns = []; let ctl = null;
    stopBtn.addEventListener("click", () => ctl && ctl.abort());
    form.addEventListener("submit", async e => {
      e.preventDefault();
      const qn = input.value.trim(); if (qn.length < 3 || ctl) return;
      const item = document.createElement("div"); item.className = "ask-item";
      item.innerHTML = `<p class="ask-q">${esc(qn)}</p><p class="ask-a">Thinking…</p>`; log.append(item);
      const ans = item.querySelector(".ask-a");
      input.value = ""; goBtn.disabled = true; stopBtn.hidden = false; ctl = new AbortController();
      turns.push({ role: "user", content: qn });
      try {
        const r = await askClaude([{ role: "user", content: RULES }, ...turns.slice(-8)], { cache: false, signal: ctl.signal, onText: ({ text }) => { ans.textContent = text; } });
        ans.textContent = r.text; turns.push({ role: "assistant", content: r.text });
      } catch (err) {
        turns.pop();
        const msg = coachError(err);
        ans.textContent = (err && err.text ? err.text + " " : "") + (err && err.code === "cancelled" ? "(stopped)" : msg);
        if (coachOff) form.remove();
      }
      ctl = null; goBtn.disabled = false; stopBtn.hidden = true;
    });
    return box;
  }
  if (window.claude && window.claude.use) window.claude.use("sample").then(fn => { askClaude = fn || null; onClaudeReady && onClaudeReady(); }).catch(() => {});
  let onClaudeReady = null;
  const plainText = h => { const d = document.createElement("div"); d.innerHTML = h; return d.textContent.replace(/\s+/g, " ").trim(); };
  const coachError = e => { const c = e && e.code; if (["not_granted", "sampling_disabled", "not_declared", "capability_disabled", "capability_removed"].includes(c)) { coachOff = true; return "Claude isn't available for this page, so the coach is off."; } return c === "rate_limited" ? "Claude is rate-limited right now. Try again in a few minutes." : c === "session_expired" ? "Sign in again to use the coach." : c === "cancelled" ? "" : "That didn't go through. Try again."; };
  const refText = q => `Task statement ${q.ts}: ${B.tasks[q.ts]}\nQuestion: ${plainText(q.stem)}\nOptions:\n${q.options.map((o, i) => `${i + 1}. [${o.ok ? "CORRECT" : "wrong"}] ${plainText(o.t)}\n   Why: ${plainText(o.why)}`).join("\n")}`;
  function coachBlock(q, a) {
    const box = document.createElement("div"); box.className = "coach";
    box.innerHTML = `<div class="coach-label">Coach</div>
<label class="small" for="ex-${q.id}">Explain it back: in two sentences, why is the right answer right here, and why does the most tempting wrong one fail?</label>
<textarea id="ex-${q.id}" class="coach-in" rows="3" maxlength="1200"></textarea>
<div class="row-btns"><button type="button" class="btn ghost small-btn coach-go" style="margin-left:0">Check my reasoning</button>${a.ok ? "" : `<button type="button" class="btn ghost small-btn coach-var" style="margin-left:0">Try a fresh question on this idea</button>`}</div>
<div class="coach-out" aria-live="polite"></div><div class="coach-variant"></div>`;
    const out = box.querySelector(".coach-out"), go = box.querySelector(".coach-go"), ta = box.querySelector(".coach-in"), vbtn = box.querySelector(".coach-var"), vbox = box.querySelector(".coach-variant");
    const fail = (el, e) => { el.textContent = coachError(e); if (coachOff) box.querySelectorAll("button, textarea, label").forEach(n => n.remove()); };
    go.addEventListener("click", async () => {
      const mine = ta.value.trim();
      if (mine.length < 20) { out.textContent = "Write a sentence or two first."; return; }
      go.disabled = true; out.textContent = "Thinking…";
      try {
        const r = await askClaude.json(`You are grading a learner's explanation of a certification practice question. Judge it ONLY against the reference below, which gives the exam's expected answer and the reason each option is right or wrong. Do not bring in outside facts or newer product behavior.\n\n${refText(q)}\n\nThe learner's explanation:\n"""${mine}"""\n\nReply with only a JSON object: {"verdict": "solid" | "partly" | "off", "feedback": string, "missing": string}. "solid" means they gave the real reason the correct option works; "partly" means the idea is right but the reasoning is incomplete or vague; "off" means the reasoning is wrong even if they picked correctly. "feedback" is two or three direct sentences to the learner ("you"), naming what they got right and what they got wrong. "missing" is the one idea they left out, in one sentence, or "" if nothing. Example: {"verdict": "partly", "feedback": "You named the right fix. You didn't say why the prompt-only option fails.", "missing": "A prompt changes the odds; code changes what is possible."}`);
        const v = ["solid", "partly", "off"].includes(r && r.verdict) ? r.verdict : "partly";
        out.innerHTML = `<span class="coach-v v-${v}">${{ solid: "Solid reasoning", partly: "Partly there", off: "Reasoning is off" }[v]}</span><p>${esc(String((r && r.feedback) || ""))}</p>${r && r.missing ? `<p class="small"><strong>Missing:</strong> ${esc(String(r.missing))}</p>` : ""}`;
      } catch (e) { fail(out, e); }
      go.disabled = false;
    });
    vbtn && vbtn.addEventListener("click", async () => {
      vbtn.disabled = true; vbox.textContent = "Writing a new question…";
      try {
        const r = await askClaude.json(`Write one new multiple-choice practice question that tests the SAME idea as the reference question below, in a different concrete situation (different company, system and numbers). Keep to the reference's framing of what is correct; do not bring in outside facts or newer product behavior. Four options of similar length, exactly one correct, each wrong option a plausible mistake. The correct option must not be the longest.\n\n${refText(q)}\n\nReply with only a JSON object: {"stem": string, "options": [{"t": string, "ok": boolean, "why": string}, ...4 items]}. Plain text only, no Markdown or HTML.`, { cache: false });
        const opts = r && Array.isArray(r.options) ? r.options.filter(o => o && typeof o.t === "string") : [];
        if (!r || typeof r.stem !== "string" || opts.length !== 4 || opts.filter(o => o.ok === true).length !== 1) throw { code: "invalid_json" };
        vbox.innerHTML = `<div class="q variant"><div class="q-meta"><span class="eyebrow">Fresh variant</span><span class="chip">written by Claude just now · not reviewed · not scored</span></div><p class="q-stem">${esc(r.stem)}</p><div class="opts"></div></div>`;
        const list = vbox.querySelector(".opts"), btns = [];
        shuffle(opts).forEach((o, k) => {
          const bt = document.createElement("button"); bt.type = "button"; bt.className = "opt";
          bt.innerHTML = `<span class="letter">${"ABCD"[k]}</span><span class="opt-body">${esc(o.t)}</span>`;
          bt.addEventListener("click", () => btns.forEach(([x, xo]) => { x.disabled = true; if (xo.ok) x.classList.add("is-right"); else if (x === bt) x.classList.add("is-wrong"); if (!x.querySelector(".opt-why")) x.querySelector(".opt-body").insertAdjacentHTML("beforeend", `<span class="opt-why">${esc(String(xo.why || ""))}</span>`); }));
          btns.push([bt, o]); list.append(bt);
        });
      } catch (e) { fail(vbox, e); }
      vbtn.disabled = false;
    });
    return box;
  }

  // ---------- Question card ----------
  // Multiple-response items (type "multi") key several options and are scored all-or-nothing:
  // the answer is right only if the selected set equals the keyed set. Their choice is an array of option indices.
  const isMulti = q => q.type === "multi";
  const keyCount = q => q.options.filter(o => o.ok).length;
  const isRight = (q, c) => c == null ? false : isMulti(q)
    ? Array.isArray(c) && c.length === keyCount(q) && c.every(i => q.options[i] && q.options[i].ok)
    : !!(q.options[c] && q.options[c].ok);
  const chose = (a, k) => a && (Array.isArray(a.choice) ? a.choice.includes(k) : a.choice === k);
  // mode "learn": a lesson quiz; shows only answers given in lessons (state.lessonAns), so answers from drills,
  // mocks or the Readiness Check never pre-fill it. "drill": fresh each time. "exam": select only.
  // "review": shows the given `reveal` answer read-only.
  const lessonAnswer = id => { const la = state.lessonAns[id], q = QBYID[id]; return la && !la.cleared && la.at > revAt(q && q.module) ? la : null; };
  const clearLessonAnswer = id => { state.lessonAns[id] = { cleared: true, at: Date.now() }; };
  function questionCard(q, { n, total, mode = "learn", selected, onSelect, onAnswered, reveal } = {}) {
    const card = document.createElement("div"); card.className = "q";
    const scen = q.scenario ? B.scenarios.find(s => s.n === q.scenario) : null;
    const order = optionOrder(q);
    const multi = isMulti(q), need = keyCount(q);
    let local = null, unsure = false;
    let pick = multi ? (Array.isArray(selected) ? selected.slice() : []) : null;
    const answer = choice => {
      const rec = { ok: isRight(q, choice), choice, at: Date.now(), sure: !unsure };
      state.answers[q.id] = rec; recordFirst(q.id, rec.ok, !unsure); if (mode === "drill") local = rec;
      if (mode === "learn") state.lessonAns[q.id] = rec;
      touch(); draw(); onAnswered && onAnswered(rec);
    };
    const draw = () => {
      const a = mode === "learn" ? lessonAnswer(q.id) : mode === "drill" ? local : mode === "review" ? reveal : null;
      card.innerHTML = `<div class="q-meta"><span class="eyebrow">Question ${n} of ${total}</span>${multi ? `<span class="chip multi-chip">Select ${need}</span>` : ""}${mode !== "exam" ? taskChip(q.ts) : ""}${scen && mode !== "exam" ? `<span class="chip">${esc(scen.name)}</span>` : ""}${(mode === "learn" || mode === "drill") && !a ? `<button type="button" class="unsure-btn" aria-pressed="${unsure}" title="Mark this before you answer if you're guessing. Right answers you weren't sure of come back for review.">${unsure ? "Marked not sure" : "Not sure?"}</button>` : ""}</div>
        <p class="q-stem">${q.stem}</p><div class="opts" role="${multi ? "group" : mode === "exam" ? "radiogroup" : "group"}"></div>`;
      const opts = card.querySelector(".opts");
      card.querySelector(".unsure-btn")?.addEventListener("click", () => { unsure = !unsure; draw(); });
      order.forEach((k, pos) => {
        const o = q.options[k];
        const b = document.createElement("button"); b.type = "button"; b.className = "opt";
        const revealed = !!a;
        const on = multi ? pick.includes(k) : mode === "exam" && selected === k;
        if (multi && !revealed) { b.setAttribute("role", "checkbox"); b.setAttribute("aria-checked", String(on)); if (on) b.classList.add("is-sel"); }
        else if (mode === "exam") { b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(on)); if (on) b.classList.add("is-sel"); }
        if (revealed) { b.disabled = true; if (o.ok) b.classList.add("is-right"); else if (chose(a, k)) b.classList.add("is-wrong"); if (multi && o.ok && !chose(a, k)) b.classList.add("is-missed"); }
        b.innerHTML = `<span class="letter">${"ABCDEF"[pos]}</span><span class="opt-body">${o.t}${revealed ? `<span class="opt-why">${T(o.why)}</span>${o.trap && !o.ok ? `<span class="trap-badge">Trap: ${esc(TRAPS[o.trap].name)}</span>` : ""}` : ""}</span>`;
        b.addEventListener("click", () => {
          if (mode === "learn" && lessonAnswer(q.id)) return;
          if (mode === "review") return;
          if (mode === "drill" && local) return;
          if (multi) {
            pick = pick.includes(k) ? pick.filter(x => x !== k) : pick.length < need ? [...pick, k] : pick;
            if (mode === "exam") { onSelect && onSelect(pick.length ? pick.slice() : null); }
            draw(); return;
          }
          if (mode === "exam") { selected = k; onSelect && onSelect(k); draw(); return; }
          answer(k);
        });
        opts.append(b);
      });
      if (multi && !a) {
        const bar = document.createElement("div"); bar.className = "multi-bar";
        bar.innerHTML = `<span class="small">${pick.length} of ${need} selected</span>`;
        if (mode !== "exam") {
          const sub = document.createElement("button"); sub.type = "button"; sub.className = "btn"; sub.textContent = "Check answer";
          sub.disabled = pick.length !== need;
          sub.addEventListener("click", () => { if (pick.length === need) answer(pick.slice().sort((x, y) => x - y)); });
          bar.append(sub);
        }
        card.append(bar);
      }
      if (a) {
        const res = document.createElement("div"); res.className = `q-res ${a.ok ? "ok" : "no"}`;
        res.innerHTML = `<span>${a.ok ? "Correct" : multi ? "Not this time. Scoring is all-or-nothing: every keyed option, and only those. The explanations show why." : "Not this time. The explanations show why."}</span>`;
        if (mode === "learn") {
          const again = document.createElement("button"); again.className = "linkbtn"; again.type = "button"; again.textContent = "Try again";
          again.addEventListener("click", () => { clearLessonAnswer(q.id); pick = multi ? [] : null; unsure = false; touch(); draw(); });
          res.append(again);
        }
        // Route a miss back to the lesson that teaches it (unless that lesson is already open).
        const mod = !a.ok && MODS.find(x => x.id === q.module);
        if (mod && !location.hash.startsWith(`#${mod.id}`)) res.insertAdjacentHTML("beforeend", `<a class="linkbtn review-link" href="#${mod.id}">Review Module ${mod.n}: ${esc(mod.title)} →</a>`);
        card.append(res);
        if (!a.ok && mode !== "exam") {
          const note = document.createElement("div"); note.className = "miss-note";
          const had = (state.notes[q.id] || {}).t || "";
          note.innerHTML = `<label class="small" for="note-${q.id}">Why did you miss it? One line, for your cram sheet.</label><input id="note-${q.id}" class="note-in" type="text" maxlength="200" value="${esc(had)}" placeholder="e.g. I picked the prompt fix for a rule that needs a guarantee"><span class="small note-saved">${had ? `<a href="#cram">On your cram sheet →</a>` : ""}</span>`;
          const inp = note.querySelector(".note-in"), saved = note.querySelector(".note-saved");
          const save = () => { const t = inp.value.trim(); if (t === ((state.notes[q.id] || {}).t || "")) return; state.notes[q.id] = { t, at: Date.now() }; touch(); saved.innerHTML = t ? `Saved. <a href="#cram">Open your cram sheet →</a>` : "Note removed."; };
          inp.addEventListener("change", save);
          inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); save(); inp.blur(); } });
          card.append(note);
        }
        if (askClaude && !coachOff && mode !== "exam") card.append(coachBlock(q, a));
      }
    };
    draw();
    return card;
  }

  // ---------- Views ----------
  function viewPath() {
    const r = readiness(), pct = Math.round(r * 100), C = 2 * Math.PI * 40;
    const next = nextUp(), nm = next && MODS.find(m => m.id === next.m);
    const dstats = domainStats();
    const answered = QUESTIONS.filter(q => state.first[q.id]).length;
    const weak = weakest(1)[0];
    const lastMock = state.mocks[0];
    const plan = planModel(), ses = sessionModel();
    app.innerHTML = `
<section class="hero">
  <div>
    <div class="eyebrow">Claude Certified Architect – Foundations</div>
    <h1>Exam-ready by <em>${fmtLong(plan.ex)}</em></h1>
    <p>${MODS.filter(m => m.id[0] === "f").length} foundation lessons, ${MODS.filter(m => m.id[0] === "m").length} modules that build from first principles to exam judgment, and ${MODS.filter(m => m.id[0] === "l").length} hands-on labs, mapped to every task statement in the official blueprint. No other material needed.</p>
  </div>
  <div class="goal">
    <svg class="ring" viewBox="0 0 100 100" aria-label="Estimated readiness ${pct}%"><circle class="track" cx="50" cy="50" r="40"/><circle class="val" cx="50" cy="50" r="40" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - r)}"/><text x="50" y="58" text-anchor="middle">${pct}%</text></svg>
    <div>
      <div class="goal-v">${daysLeft()} days</div><div class="goal-k">${ownExamDate() ? `to your exam on ${fmtLong(plan.ex)}` : `to a suggested exam date six weeks out (set yours in the plan)`} · <a href="#plan">${plan.left < 1 ? "lessons done" : plan.behind ? "behind pace" : "on track"}: open your study plan →</a></div>
      <div class="goal-v">${pct}% ready</div><div class="goal-k">First-attempt accuracy on the ${answered} practice questions you've tried, weighted by domain. Retries don't count. Practice scores alone don't show readiness: wait for a cold Readiness Check at 80% or more.</div>
    </div>
  </div>
</section>
<section class="cont today-card">
  <div class="today-head"><div><div class="eyebrow">Today's session${ses.mins ? ` · about ${ses.mins} min` : ""}</div><h2>${ses.cur ? "Review first, then new material" : "Done for today"}</h2></div>
  <a class="btn" href="${ses.cur ? ses.cur.href : "#practice"}" ${ses.cur && ses.cur.id === "cards" ? "data-session-cards" : ""}>${ses.cur ? (ses.parts.some(x => x.done && !x.skip) ? "Continue" : "Begin") : "Extra practice"} →</a></div>
  <ol class="today-list">${ses.parts.map(x => `<li class="${x.done ? "done" : x === ses.cur ? "cur" : ""}"><span class="today-mark" aria-hidden="true">${x.done ? "✓" : ""}</span><a href="${x.href}" ${x.id === "cards" ? "data-session-cards" : ""}>${esc(x.label)}</a><span class="today-prog">${x.skip ? "" : x.done ? "done" : x.prog}</span></li>`).join("")}</ol>
</section>
<section class="quick">
  <a class="qk" href="#practice"><span class="qk-n">${answered}<small>/${QUESTIONS.length}</small></span><span class="qk-l">practice questions answered</span></a>
  <a class="qk" href="#cards"><span class="qk-n">${dueCount()}</span><span class="qk-l">flashcards due today</span></a>
  <a class="qk" href="${lastMock ? "#mock-result" : "#mock"}"><span class="qk-n">${lastMock ? Math.round((lastMock.wpct ?? lastMock.pct) * 100) + "%" : "–"}</span><span class="qk-l">${lastMock ? `last mock score (${fmtDate(lastMock.at)})` : "no mock exam yet"}</span></a>
  ${weak ? `<a class="qk" href="#${weak.mod.id}"><span class="qk-n">${weak.t}</span><span class="qk-l">weakest area: ${esc(B.tasks[weak.t])} (${Math.round(weak.pct * 100)}%)</span></a>` : `<a class="qk" href="#blueprint"><span class="qk-n">30</span><span class="qk-l">task statements on the blueprint</span></a>`}
</section>
<div class="sec-head"><h2>Domains</h2><span class="small">mastery across all task statements</span></div>
<section class="domains">
  ${dstats.map(d => `<div class="dom">
    <div class="dom-top"><span class="dom-n chip dom-${d.id}">D${d.n}</span><span class="dom-w">${d.weight}%</span></div>
    <div class="dom-name">${esc(d.short)}</div>
    <div class="bar"><span class="dom-bg-${d.id}" style="width:${Math.round(d.mastery * 100)}%"></span></div>
    <div class="dom-meta">${Math.round(d.mastery * 100)}% · ${d.started}/${d.tasks.length} tasks practiced</div>
  </div>`).join("")}
</section>
<div class="sec-head"><h2>Study path</h2><span class="small">${MODS.reduce((s, m) => s + m.minutes, 0) / 60 | 0}h ${MODS.reduce((s, m) => s + m.minutes, 0) % 60}m total</span></div>
<section class="path">
  ${MODS.map(m => {
    const p = modProgress(m.id), isReady = ready(m.id);
    const status = !isReady ? `<span class="status soon">Coming soon</span>` : p >= 1 ? `<span class="status done">Done</span>` : p > 0 ? `<span class="status prog">In progress</span>` : `<span class="status new">Start</span>`;
    const inner = `<span class="mod-n">${m.n}</span>
      <span><span class="mod-title">${esc(m.title)}</span><p class="mod-p">${esc(m.principle)}</p><span class="chips">${m.tasks.map(taskChip).join("") || `<span class="chip">${{ f: "foundations", l: "lab" }[m.id[0]] || "exam strategy"}</span>`}</span></span>
      <span class="mod-side">${status}<span>${m.minutes} min</span>${isReady && p > 0 && p < 1 ? `<span class="mini"><span style="width:${p * 100}%"></span></span>` : ""}</span>`;
    return isReady ? `<a class="mod ready" href="#${m.id}">${inner}</a>` : `<div class="mod soon">${inner}</div>`;
  }).join("")}
</section>`;
    // On a phone the session comes first: it's the thing to do, and the countdown can wait a scroll.
    if (window.matchMedia("(max-width: 760px)").matches) app.prepend(app.querySelector(".today-card"));
    app.querySelectorAll("[data-session-cards]").forEach(x => x.addEventListener("click", () => { sessionDeck = true; deck = null; }));
  }

  function pageHead(eyebrow, title, sub) {
    return `<a class="crumb" href="#path">← Study path</a>
<div class="read page-head"><div class="eyebrow">${eyebrow}</div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ""}</div>`;
  }

  function viewGlossary() {
    const modOf = id => MODS.find(m => m.id === id);
    app.innerHTML = `${pageHead("Glossary", "Every term in one place", "Each entry links to the lesson that explains it.")}
<input id="gq" class="sel" type="search" placeholder="Search terms" aria-label="Search terms" style="width:100%;margin-bottom:10px">${printBtn()}
<div class="bp-rows" id="gl"></div>`;
    const list = document.getElementById("gl");
    const draw = q => { const t = q.trim().toLowerCase(); list.innerHTML = GLOSS.filter(([k, , d]) => !t || (k + " " + d).toLowerCase().includes(t)).sort((a, b) => a[0].localeCompare(b[0])).map(([k, id, d]) => { const m = modOf(id); return `<div class="bp-row"><span><strong>${esc(k)}</strong><br><span class="small">${esc(d)}</span></span><span class="bp-mod">${m ? `<a href="#${m.id}">Module ${m.n} →</a>` : ""}</span></div>`; }).join("") || `<p class="small">No matching terms.</p>`; };
    document.getElementById("gq").addEventListener("input", e => draw(e.target.value));
    wirePrint();
    draw("");
  }
  // ---------- Print ----------
  const printBtn = () => `<button type="button" class="btn ghost print-btn" data-print>Print</button>`;
  const wirePrint = () => app.querySelectorAll("[data-print]").forEach(b => b.addEventListener("click", () => window.print()));

  // ---------- Study plan ----------
  // Counted back from the learner's exam date: lessons done 3 weeks out, mocks at -14 and -7 days,
  // and the Readiness Check at -5. (The official practice exam was retired in the move to Pearson.)
  // A plan still holding the original Dec 4 date (now past) follows the blueprint's current date.
  // A learner's own date wins. With none set, the plan aims six weeks out from today until they pick one.
  const ownExamDate = () => { const v = state.plan && state.plan.examDate; return v && v !== "2026-12-04" ? v : null; };
  const examDate = () => ownExamDate() || B.examDate || addDays(isoToday(), 42);
  const isoToday = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const dateAt = iso => new Date(iso + "T12:00:00");
  const fmtLong = iso => dateAt(iso).toLocaleDateString(undefined, { month: "long", day: "numeric" });
  const addDays = (iso, n) => { const d = dateAt(iso); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  // Right on the first try but marked "not sure": a lucky guess until it's answered right again without the mark.
  const shakyQs = () => QUESTIONS.filter(q => { const f = state.first[q.id], a = state.answers[q.id]; return f && f.ok && f.sure === false && !(a && a.ok && a.sure !== false && a.at > f.at); });
  const sureWrong = () => QUESTIONS.filter(q => { const f = state.first[q.id]; return f && !f.ok && f.sure === true; }).length;
  // ---------- Today's session: review first, then mixed questions, then new material ----------
  const dayStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const SESSION = { cards: 12, questions: 10, steps: 3 };
  // Ten mixed questions: misses and lucky guesses first, then unseen questions from finished modules,
  // spread across domains (weakest first), then the right answers you gave longest ago.
  function sessionQuestions() {
    const learned = new Set(MODS.filter(m => L[m.id] && modProgress(m.id) >= 1).map(m => m.id));
    const pool = QUESTIONS.filter(q => learned.has(q.module));
    const lead = [...shuffle(missedQs()).slice(0, 4), ...shuffle(shakyQs()).slice(0, 2)];
    const ds = domainStats().sort((a, b) => a.mastery - b.mastery).map(d => d.id);
    const byDom = Object.fromEntries(ds.map(d => [d, shuffle(pool.filter(q => !state.first[q.id] && domOfTask(q.ts).id === d))]));
    const fresh = [];
    for (let k = 0; fresh.length < SESSION.questions && ds.some(d => byDom[d].length); k++) { const d = ds[k % ds.length]; if (byDom[d].length) fresh.push(byDom[d].shift()); }
    const old = pool.filter(q => state.answers[q.id] && state.answers[q.id].ok).sort((a, b) => state.answers[a.id].at - state.answers[b.id].at);
    return [...new Set([...lead, ...fresh, ...old])].slice(0, SESSION.questions);
  }
  function sessionModel() {
    const t0 = dayStart(), next = nextUp(), nm = next && MODS.find(m => m.id === next.m);
    const cardsToday = Object.values(state.cards).filter(c => c && c.at >= t0).length, due = dueCount();
    const ansToday = Object.values(state.answers).filter(a => a && a.at >= t0).length, qs = sessionQuestions();
    const stepsToday = Object.values(state.steps).filter(t => t >= t0).length;
    const parts = [
      { id: "cards", label: due || cardsToday ? `Review ${Math.min(SESSION.cards, Math.max(due, cardsToday))} flashcards` : "No flashcards due", mins: 8, done: !due || cardsToday >= SESSION.cards, prog: `${Math.min(cardsToday, SESSION.cards)}/${SESSION.cards}`, href: "#cards", skip: !due && !cardsToday },
      { id: "questions", label: qs.length ? `Answer ${qs.length} mixed questions` : "Mixed questions unlock after your first finished module", mins: 15, done: !qs.length || ansToday >= SESSION.questions, prog: `${Math.min(ansToday, SESSION.questions)}/${SESSION.questions}`, href: "#drill-today", skip: !qs.length },
      { id: "lesson", label: nm ? `${modProgress(nm.id) > 0 ? "Continue" : "Start"} Module ${nm.n}: ${nm.title}` : "All modules complete", mins: 15, done: !nm || stepsToday >= SESSION.steps, prog: `${Math.min(stepsToday, SESSION.steps)}/${SESSION.steps} steps`, href: nm ? `#${nm.id}-${next.s + 1}` : "#practice", skip: !nm }
    ];
    return { parts, cur: parts.find(x => !x.done), mins: parts.filter(x => !x.skip && !x.done).reduce((a, x) => a + x.mins, 0) };
  }
  let sessionDeck = false;
  const missedQs = () => QUESTIONS.filter(q => state.first[q.id] && !state.first[q.id].ok && !(state.answers[q.id] && state.answers[q.id].ok));
  function planModel() {
    const lessons = MODS.filter(m => L[m.id]);
    const total = lessons.reduce((a, m) => a + (m.minutes || 0), 0);
    const left = lessons.reduce((a, m) => a + (m.minutes || 0) * (1 - modProgress(m.id)), 0);
    const ex = examDate(), today = isoToday(), D = daysLeft();
    const firstAt = Math.min(...Object.values(state.first).map(f => f.at || Infinity));
    const start = (state.plan && state.plan.start) || (isFinite(firstAt) ? new Date(firstAt).toISOString().slice(0, 10) : today);
    const learnBy = addDays(ex, -21);
    const mocks = state.mocks.filter(r => (r.kind || "mock") === "mock");
    const good = mocks.filter(r => (r.wpct ?? r.pct) >= BAR).sort((a, b) => a.at - b.at);
    const rc = state.readiness, rcPass = !!rc && rc.pct >= BAR && B.domains.every(d => !rc.dom[d.id] || rc.dom[d.id][0] / rc.dom[d.id][1] >= 0.7);
    const off = (state.plan && state.plan.official) || {};
    const steps = [
      { label: "Finish the lessons and labs", by: learnBy, done: left < 1, note: left < 1 ? "Done" : `About ${Math.round(left)} minutes of lessons left`, href: "#path" },
      { label: "First mock exam at 80% or more", by: addDays(ex, -14), done: good.length >= 1, note: mocks.length ? `Best so far: ${Math.round(Math.max(...mocks.map(r => r.wpct ?? r.pct)) * 100)}%` : "No mock yet", href: "#mock" },
      { label: "Second mock at 80% or more, about a week after the first", by: addDays(ex, -7), done: good.length >= 2 && good[good.length - 1].at - good[0].at >= 6 * DAY, note: `${good.length} mock${good.length === 1 ? "" : "s"} at 80% or more so far`, href: "#mock" },
      { label: "Readiness Check, once, at the booking bar", by: addDays(ex, -5), done: rcPass, note: rc ? `${Math.round(rc.pct * 100)}%${rcPass ? "" : ", below the bar (80% overall, every domain 70%)"}` : "Not taken", href: "#readiness" }
    ];
    // Pace: the share of lesson minutes done should keep up with the share of the learning window that has passed.
    const span = Math.max(1, (dateAt(learnBy) - dateAt(start)) / DAY);
    const gone = Math.min(1, Math.max(0, (dateAt(today) - dateAt(start)) / DAY / span));
    const daysToLearn = Math.max(0, Math.round((dateAt(learnBy) - dateAt(today)) / DAY));
    const behind = left >= 1 && (daysToLearn <= 0 || (total ? 1 - left / total : 1) + 0.05 < gone);
    return { ex, today, D, start, left, steps, behind, daysToLearn, learnBy, lessons, off, perDay: left < 1 ? 0 : Math.ceil(left / Math.max(1, daysToLearn)) };
  }
  function planWeeks(p) {
    const todo = p.lessons.filter(m => modProgress(m.id) < 1), weeks = [];
    const n = Math.max(1, Math.ceil(p.daysToLearn / 7)), per = p.left / n;
    let w = 0, acc = 0;
    for (const m of todo) {
      const mins = (m.minutes || 0) * (1 - modProgress(m.id));
      if (!weeks[w]) weeks[w] = { from: addDays(p.today, w * 7), items: [], mins: 0 };
      weeks[w].items.push(m); weeks[w].mins += mins; acc += mins;
      if (acc >= per * (w + 1) - 1 && w < n - 1) w++;
    }
    return weeks;
  }
  function viewPlan() {
    const p = planModel(), weeks = planWeeks(p), misses = missedQs().length, next = nextUp(), nm = next && MODS.find(m => m.id === next.m);
    const pace = p.left < 1 ? "<strong>Lessons done.</strong> Move on to mocks, misses and flashcards."
      : p.daysToLearn > 0 ? `<strong>${p.behind ? "Behind pace." : "On track."}</strong> About ${p.perDay} minutes a day finishes the lessons by ${fmtLong(p.learnBy)}, three weeks before the exam.`
      : `<strong>Behind pace.</strong> The three-week practice window has started with about ${Math.round(p.left)} minutes of lessons left. Finish the modules for your weakest domains first, or move the exam date.`;
    app.innerHTML = `${pageHead("Study plan", `${p.D} days to ${fmtLong(p.ex)}`, "Counted back from your exam date: lessons done three weeks out, then two mocks a week apart and the Readiness Check. It updates as you work.")}
<div class="read">
<div class="panel"><label class="small" for="exd">Your exam date</label>
<div class="row-btns" style="margin-top:6px"><input id="exd" class="sel" type="date" value="${p.ex}" style="max-width:200px;margin:0"><button class="btn" type="button" id="exsave">Save date</button></div>
<p class="${p.behind ? "plan-behind" : "plan-ok"}" style="margin-bottom:0">${pace}</p></div>
<div class="sec-head" style="margin-top:26px"><h2>Today</h2></div>
<ul class="rules">
${nm ? `<li><a href="#${nm.id}-${next.s + 1}">${modProgress(nm.id) > 0 ? "Continue" : "Start"} Module ${nm.n}: ${esc(nm.title)}</a></li>` : `<li>Lessons complete. <a href="#mock">Take a mock exam</a> or drill a scenario.</li>`}
<li><a href="#cards">${dueCount()} flashcard${dueCount() === 1 ? "" : "s"} due</a></li>
${misses ? `<li><a href="#drill-misses">Retry ${misses} missed question${misses === 1 ? "" : "s"}</a></li>` : ""}
</ul>
<div class="sec-head" style="margin-top:26px"><h2>Milestones</h2><span class="small">ready when all four are done</span></div>
<div class="plan-rows">${p.steps.map(st => `<div class="plan-row${st.done ? " done" : ""}"><span class="plan-mark" aria-label="${st.done ? "done" : "not done"}">${st.done ? "✓" : ""}</span><span>${st.href ? `<a href="${st.href}">${esc(st.label)}</a>` : esc(st.label)}<br><span class="small">${esc(st.note)}</span></span><span class="small mono">by ${fmtDate(dateAt(st.by))}</span></div>`).join("")}</div>
<div class="sec-head" style="margin-top:26px"><h2>Lesson schedule</h2><span class="small">remaining lessons, spread to finish three weeks out</span></div>
${weeks.length ? weeks.map(w => `<div class="plan-week"><div class="eyebrow">Week of ${fmtDate(dateAt(w.from))} · about ${Math.round(w.mins)} min</div><p>${w.items.map(m => `<a href="#${m.id}">${m.n}: ${esc(m.title)}</a>`).join(" · ")}</p></div>`).join("") : `<p class="small">All lessons done.</p>`}
<p class="small">The last three weeks: a mock, review its misses and weak modules, a second mock a week later, then the Readiness Check. Flashcards daily throughout.</p>
<div class="sec-head" style="margin-top:26px"><h2>Exam day</h2></div>
<p><a href="#exam-day">Read the exam-day playbook →</a></p>
<div class="sec-head" style="margin-top:26px"><h2>Back up your progress</h2></div>
<div class="panel"><p class="small" style="margin-top:0">Progress is saved in this browser${remoteRef ? " and synced to your account" : ""}. Download a copy before switching devices or clearing browser data. Importing merges a copy with what's here and keeps your earliest Readiness Check attempt.</p>
<div class="row-btns"><button class="btn ghost" type="button" id="pexport">Download progress</button><label class="btn ghost" for="pimport">Import progress</label><input type="file" id="pimport" accept="application/json,.json" hidden></div>
<p class="small" id="pmsg" role="status"></p></div>
</div>`;
    const savePlan = patch => { state.plan = Object.assign({ start: p.start }, state.plan || {}, patch, { at: Date.now() }); touch(); };
    document.getElementById("exsave").addEventListener("click", () => { const v = document.getElementById("exd").value; if (/^\d{4}-\d{2}-\d{2}$/.test(v)) { savePlan({ examDate: v }); toast("Exam date saved"); viewPlan(); } });
    const msg = document.getElementById("pmsg");
    document.getElementById("pexport").addEventListener("click", () => { downloadBackup(); msg.textContent = "Downloaded."; });
    document.getElementById("pimport").addEventListener("change", e => {
      const f = e.target.files[0]; if (!f) return;
      f.text().then(t => { const d = JSON.parse(t); if (!d || d.v !== 1 || typeof d.answers !== "object") throw new Error("format"); state.resets = Object.fromEntries(RESET_SCOPES.map(k => [k, { at: 0, v: Date.now() }])); state = merge(state, d); touch(); viewPlan(); toast("Progress imported"); })
        .catch(() => { msg.textContent = "That file isn't a progress backup from this app."; });
    });
  }

  // ---------- Exam-day playbook ----------
  function viewExamDay() {
    const ED = window.EXAM_DAY || [];
    app.innerHTML = `${pageHead("Exam day", "The exam-day playbook", "Pacing, reading and eliminating, multiple-response technique, and logistics. Proctoring details vary by delivery method: confirm them in your Pearson confirmation.")}
<div class="read">${printBtn()}${ED.map(sec => `<div class="panel ed-sec"><h2>${esc(sec.title)}</h2>${sec.kind === "facts"
      ? `<dl class="ed-facts">${sec.items.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`
      : `<${sec.kind === "steps" ? "ol" : "ul"} class="ed-list">${sec.items.map(([k, v]) => `<li><strong>${esc(k)}.</strong> ${esc(v)}</li>`).join("")}</${sec.kind === "steps" ? "ol" : "ul"}>`}</div>`).join("")}
<p class="small"><a href="#principles">Principles</a> · <a href="#plan">Study plan</a> · <a href="#mock">Mock exam</a></p></div>`;
    wirePrint();
  }

  // Principles: the design beliefs behind the right answers. Search, filter by theme, or collapse to rules only.
  let princState = { q: "", theme: "", compact: false };
  function viewPrinciples() {
    const modFor = ts => ts ? MODS.find(m => m.tasks.includes(ts)) : null;
    app.innerHTML = `${pageHead("Principles", "How the exam thinks", `${PRINC.length} design beliefs behind the right answers, in one place. Each says why it holds, the tempting wrong answer it beats, and where it's taught. Collapse to rules only for a quick pass before a mock.`)}
<div class="read"><div class="pr-tools">
<input id="pq" class="sel" type="search" placeholder="Search principles" aria-label="Search principles" value="${esc(princState.q)}">
<select id="pt" class="sel" aria-label="Theme" style="flex:0 1 240px"><option value="">All themes</option>${PTHEMES.map(t => `<option value="${t.id}"${princState.theme === t.id ? " selected" : ""}>${esc(t.name)}</option>`).join("")}</select>
<label><input type="checkbox" id="pc"${princState.compact ? " checked" : ""}> Rules only</label>${printBtn()}</div>
<div id="pl"></div></div>`;
    const list = document.getElementById("pl");
    const draw = () => {
      const t = princState.q.trim().toLowerCase();
      const hit = p => (!princState.theme || p.theme === princState.theme) && (!t || [p.rule, p.why, p.wrong, p.ts || "", p.trap ? TRAPS[p.trap].name : ""].join(" ").toLowerCase().includes(t));
      list.className = princState.compact ? "compact" : "";
      const html = PTHEMES.map(th => {
        const ps = PRINC.filter(p => p.theme === th.id && hit(p));
        if (!ps.length) return "";
        return `<div class="pr-theme"><h2>${esc(th.name)}</h2><p>${esc(th.blurb)}</p></div>` + ps.map(p => {
          const m = modFor(p.ts);
          return `<div class="pr-card" id="pr-${p.id}"><p class="pr-rule">${esc(p.rule)}</p><p class="pr-why">${esc(p.why)}</p>
<p class="pr-wrong"><span class="pr-label">Beats</span>${esc(p.wrong)}</p>
<div class="pr-meta">${p.ts ? taskChip(p.ts) : ""}${p.trap ? `<span class="trap-badge" title="${esc(TRAPS[p.trap].tell)}">Trap: ${esc(TRAPS[p.trap].name)}</span>` : ""}${m ? `<a href="#${m.id}">Module ${m.n} →</a>` : ""}</div></div>`;
        }).join("");
      }).join("");
      list.innerHTML = html || `<p class="small">No matching principles.</p>`;
    };
    document.getElementById("pq").addEventListener("input", e => { princState.q = e.target.value; draw(); });
    document.getElementById("pt").addEventListener("change", e => { princState.theme = e.target.value; draw(); });
    document.getElementById("pc").addEventListener("change", e => { princState.compact = e.target.checked; draw(); });
    wirePrint();
    draw();
  }
  // Cram sheet: every question you got wrong on the first try, reduced to what to remember.
  function viewCram() {
    const picks = {}; for (const [id, c] of allWrongPicks()) (picks[id] = picks[id] || []).push(...(Array.isArray(c) ? c : [c]));
    const qs = ALLQ.filter(q => (state.first[q.id] && !state.first[q.id].ok && (!q.holdout || state.readiness)) || (state.notes[q.id] || {}).t)
      .sort((x, y) => domOfTask(y.ts).weight - domOfTask(x.ts).weight || x.ts.localeCompare(y.ts));
    const noted = qs.filter(q => (state.notes[q.id] || {}).t).length;
    const item = q => {
      const traps = [...new Set((picks[q.id] || []).map(k => q.options[k] && !q.options[k].ok && q.options[k].trap).filter(Boolean))];
      const rule = PRINC.find(pr => pr.ts === q.ts), note = (state.notes[q.id] || {}).t, stem = plainText(q.stem);
      return `<div class="cram-item"><div class="q-meta">${taskChip(q.ts)}<span class="small">${esc(B.tasks[q.ts])}</span>${traps.map(t => `<span class="trap-badge" style="margin-top:0">Trap: ${esc(TRAPS[t].name)}</span>`).join("")}</div>
<p class="cram-stem">${esc(stem.length > 220 ? stem.slice(0, 217) + "…" : stem)}</p>
${q.options.filter(o => o.ok).map(o => `<p class="cram-right"><strong>Right:</strong> ${o.t} <span class="cram-why">${T(o.why)}</span></p>`).join("")}
${note ? `<p class="cram-note"><strong>Your note:</strong> ${esc(note)}</p>` : `<p class="small cram-nonote">No note yet. Retry it and write why you missed it.</p>`}
${rule ? `<p class="small cram-rule"><strong>Rule:</strong> ${esc(rule.rule)}</p>` : ""}</div>`;
    };
    app.innerHTML = `${pageHead("Cram sheet", "Your misses, reduced to what to remember", `${qs.length} question${qs.length === 1 ? "" : "s"} you got wrong on the first try, heaviest exam domains first. ${noted} carry your own note. Print it for the last few days.`)}
<div class="read">${qs.length ? `<div class="pr-tools"><label><input type="checkbox" id="cramnoted"> Only the ones with my note</label>${printBtn()}</div>${B.domains.slice().sort((x, y) => y.weight - x.weight).map(d => { const dq = qs.filter(q => domOfTask(q.ts).id === d.id); return dq.length ? `<section class="cram-dom"><h2><span class="chip dom-${d.id}">D${d.n}</span> ${esc(d.name)} <span class="small">${dq.length}</span></h2>${dq.map(item).join("")}</section>` : ""; }).join("")}` : `<div class="panel"><p>Nothing here yet. When you get a question wrong, it lands on this sheet with the right answer and the rule behind it. Add a one-line note on why you missed it and the sheet becomes your own review list.</p><div class="row-btns"><a class="btn" href="#practice">Go to practice</a></div></div>`}</div>`;
    wirePrint();
    document.getElementById("cramnoted")?.addEventListener("change", e => app.querySelectorAll(".cram-item").forEach(n => { n.hidden = e.target.checked && !n.querySelector(".cram-note"); }));
  }
  function downloadBackup() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(state)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = `cca-progress-${isoToday()}.json`; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function viewReset() {
    const n = o => Object.keys(o || {}).length, pl = (k, w) => `${k} ${w}${k === 1 ? "" : "s"}`;
    const stepsDone = MODS.reduce((t, m) => t + (L[m.id] ? L[m.id].steps.filter((_, i) => stepDone(m.id, i)).length : 0), 0);
    const firsts = Object.values(state.first || {}), fOk = firsts.filter(f => f.ok).length;
    const opts = [
      { k: "course", title: "Restart the course", rec: true, go: "#path",
        now: `${pl(stepsDone, "lesson step")} done, ${pl(n(state.lessonAns), "lesson-quiz answer")}`,
        clears: "Lesson steps, interactive exercises, lesson-quiz answers and your place in the course. Every module goes back to Start.",
        keeps: "Your first-attempt record and readiness signal, practice and mock history, flashcards and notes.",
        why: "Best for going through the expanded course again. Your readiness numbers stay honest, because they're still based on the first time you saw each question." },
      { k: "practice", title: "Clear practice history", go: "#practice",
        now: `${pl(n(state.answers), "practice answer")}, ${pl((state.mocks || []).length, "scored mock")}${state.mock ? ", 1 mock in progress" : ""}`,
        clears: "Drill and practice answers, mock history and any mock in progress.",
        keeps: "Your first-attempt record and readiness signal, the course, flashcards and notes.",
        why: "Use it to work through drills and mocks with a clean slate." },
      { k: "cards", title: "Reset flashcards", go: "#cards",
        now: `${pl(n(state.cards), "card")} in rotation`,
        clears: "Every card's schedule: all cards become new and due again.",
        keeps: "Everything else.", why: "" },
      { k: "all", title: "Erase everything", danger: true, go: "#path",
        now: `${pl(firsts.length, "first attempt")} (${firsts.length ? Math.round(fOk / firsts.length * 100) : 0}% correct), ${pl(n(state.notes), "note")}${state.readiness ? ", your Readiness Check result" : ""}`,
        clears: "All of the above, plus your first-attempt record, readiness signal, Readiness Check result, miss notes and study plan.",
        keeps: "Nothing but the exam-mode setting on this device.",
        why: "Caution: you've already seen these questions, so new “first attempts” will score higher than your real level, and readiness will look better than it is. Only use this for a true fresh start." }
    ];
    app.innerHTML = `${pageHead("Start over", "Reset your progress", remoteRef ? "Choose what to reset. Each reset applies to every device you study on." : "Choose what to reset. Progress lives in this browser, so a reset affects this browser only.")}
<div class="read">
<div class="panel reset-backup"><div><h3 style="margin:0 0 4px">Download a backup first</h3><p class="small" style="margin:0">If you change your mind, import it from the Plan page to bring everything back.</p></div><button class="btn ghost" type="button" id="rbackup">Download backup</button></div>
${opts.map(o => `<section class="panel reset-opt${o.danger ? " danger" : ""}">
  <h2>${o.title}${o.rec ? ` <span class="chip rec-chip">Recommended</span>` : ""}</h2>
  <p class="small reset-now">Now: ${esc(o.now)}</p>
  <p><strong>Resets:</strong> ${esc(o.clears)}</p>
  <p><strong>Keeps:</strong> ${esc(o.keeps)}</p>
  ${o.why ? `<p class="small">${esc(o.why)}</p>` : ""}
  <button class="btn ${o.danger ? "danger" : "ghost"}" type="button" data-reset="${o.k}" data-go="${o.go}">${o.title}</button>
</section>`).join("")}
</div>`;
    document.getElementById("rbackup").addEventListener("click", () => { downloadBackup(); toast("Backup downloaded"); });
    app.querySelectorAll("[data-reset]").forEach(btn => btn.addEventListener("click", () => {
      const k = btn.dataset.reset, label = btn.textContent;
      if (btn.dataset.armed !== "1") { btn.dataset.armed = "1"; btn.textContent = "Click again to confirm"; setTimeout(() => { if (btn.isConnected) { btn.dataset.armed = ""; btn.textContent = label; } }, 6000); return; }
      const now = Date.now();
      state.resets = Object.assign({}, state.resets, { [k]: { at: now, v: now } });
      prune(state); touch();
      toast({ course: "Course restarted", practice: "Practice history cleared", cards: "Flashcards reset", all: "Everything erased" }[k]);
      location.hash = btn.dataset.go;
    }));
  }
  function viewMore() {
    const links = [...(window.AUDIO ? [["#listen", "Listen", "Audio episodes, one per chapter, each ending in a spoken quiz"]] : []), ["#plan", "Study plan", "Your exam date and week-by-week pace"], ["#blueprint", "Blueprint", "All 30 task statements and your score on each"], ["#principles", "Principles", "The design rules behind the right answers"], ["#glossary", "Glossary", "Every term, linked to its lesson"], ["#today", "Exam vs. today", "Where the exam's answers differ from current products, and exam mode"], ["#exam-day", "Exam-day playbook", "What changed, pacing, technique and logistics"], ["#cram", "Cram sheet", "Your misses with the right answer, the rule and your own notes"], ["#reset", "Start over", "Restart the course, clear practice or flashcards, or erase everything"]];
    app.innerHTML = `${pageHead("More", "Reference and planning", "")}<div class="read more-list">${links.map(([h, t, d]) => `<a class="mock-card" href="${h}"><div><h2>${t}</h2><p>${d}</p></div><span aria-hidden="true">→</span></a>`).join("")}</div>`;
  }
  function viewToday() {
    app.innerHTML = `${pageHead("Exam vs. today", "Answer the exam in its own terms", "The exam blueprint was written before some product changes. On the exam, choose the blueprint's answer. At work, use what ships today. Every row links to the official source.")}
<div class="panel" style="margin-bottom:18px"><h3 style="margin:0 0 6px">Exam mode</h3><p>For final-week review, hide the “Real world today” notes in lessons, flashcards and answer explanations, so you rehearse only the answers the exam expects. This page stays available either way.</p><p style="margin-top:8px">${examToggle()}</p></div>
<div class="bp-rows">${TODAY.map(r => `<div class="panel" style="margin-bottom:14px">
  <h3 style="margin:0 0 6px">${esc(r.topic)} <span class="small mono">${esc(r.ts)}</span></h3>
  <p><strong>Exam:</strong> ${esc(r.exam)}</p>
  <p><strong>Today:</strong> ${esc(r.today)}</p>
  <p class="small"><a href="${esc(r.src)}" target="_blank" rel="noopener">Source</a></p></div>`).join("")}</div>`;
    app.querySelector(".page-head").insertAdjacentHTML("beforeend", printBtn()); wirePrint(); wireExamToggle();
  }
  function viewBlueprint() {
    const tm = taskMastery();
    const modFor = t => MODS.filter(m => m.tasks.includes(t));
    app.innerHTML = `${pageHead("Official exam blueprint", "30 task statements", "Everything the exam can ask about. Each percentage is your share of correct answers across that task's practice questions; a dash means you haven't practiced it yet.")}
<p class="small" style="margin-bottom:18px">Some blueprint terms predate current Claude products. See <a href="#today">Exam vs. today</a> for the differences and which answer the exam expects.</p>
${B.domains.map(d => `<section class="bp-dom">
  <h2><span class="chip dom-${d.id}">D${d.n}</span>${esc(d.name)} <span class="small">${d.weight}% of the exam</span></h2>
  <div class="bp-rows">
  ${Object.keys(B.tasks).filter(t => t.startsWith(d.n + ".")).map(t => {
    const s = tm[t], mods = modFor(t);
    const pct = s && s.tried ? Math.round(s.right / s.total * 100) + "%" : "–";
    return `<div class="bp-row"><span class="mono">${t}</span><span>${esc(B.tasks[t])} <span class="small">· ${s ? s.total : 0} questions</span></span>
      <span class="bp-mod">${mods.map(m => `<a href="#${m.id}">Module ${m.n} →</a>`).join("<br>")}</span>
      <span class="bp-pct">${pct}</span></div>`;
  }).join("")}
  </div></section>`).join("")}
<section class="read" style="margin-top:34px">
  <h2 style="font-size:19px;margin-bottom:8px">Out of scope</h2>
  <p class="small">The official guide says these will not appear. Don't spend study time on them.</p>
  <ul class="oos"><li>Fine-tuning or training models</li><li>API auth, billing, account management</li><li>Deploying or hosting MCP servers</li><li>Model internals, training, weights</li><li>Constitutional AI, RLHF, safety training</li><li>Embeddings and vector databases</li><li>Computer use</li><li>Vision</li><li>Streaming and server-sent events</li><li>Rate limits, quotas, pricing math</li><li>OAuth and key rotation</li><li>Cloud-provider configuration</li><li>Benchmarks and model comparisons</li><li>Prompt-caching details</li><li>Tokenization specifics</li></ul>
</section>`;
  }

  function viewLesson(id, stepIdx) {
    const mod = MODS.find(m => m.id === id), steps = L[id].steps;
    const i = Math.min(Math.max(stepIdx, 0), steps.length - 1), step = steps[i];
    state.last = { m: id, s: i, at: Date.now() }; touch();
    app.innerHTML = `
<div class="read">
  <a class="crumb" href="#path">← Study path</a>
  <header class="l-head${i > 0 ? " compact" : ""}">
    <div class="eyebrow">Module ${mod.n} · ${mod.minutes} min</div>
    <h1>${esc(mod.title)}</h1>
    <p class="l-principle">${esc(mod.principle)}</p>
    <div class="chips task-list">${mod.tasks.map(t => `<span class="task-pair">${taskChip(t)}<span class="small">${esc(B.tasks[t])}</span></span>`).join("")}</div>
    ${examToggle()}
    ${window.AUDIO ? window.AUDIO.button(id) : ""}
  </header>
  <div class="steps" role="tablist" aria-label="Lesson steps">${steps.map((s, k) => `<button type="button" role="tab" aria-selected="${k === i}" aria-label="Step ${k + 1}: ${esc(s.title)}" title="${esc(s.title)}" class="${k === i ? "cur" : stepDone(id, k) ? "done" : ""}" data-go="${k}"></button>`).join("")}</div>
  <div class="step-meta"><span>Step ${i + 1} of ${steps.length} · ${{ read: "Read", widget: "Interactive", quiz: "Practice", recap: "Recap" }[step.kind]}</span><span class="step-next">${i < steps.length - 1 ? `Next: ${esc(steps[i + 1].title)}` : "Last step"}</span></div>
  <article class="step" id="step"></article>
  <nav class="l-nav" aria-label="Step navigation">
    <button class="btn ghost" type="button" id="prev" ${i === 0 ? "disabled" : ""}>← Back</button>
    <button class="btn accent" type="button" id="next">${i === steps.length - 1 ? "Finish module" : "Continue →"}</button>
  </nav>
</div>`;
    const el = document.getElementById("step");
    el.append(Object.assign(document.createElement("h2"), { textContent: step.title }));
    if (step.kind === "read") {
      const p = document.createElement("div"); p.className = "prose"; p.innerHTML = T(step.html); el.append(p);
      // On a phone, a table of three or more columns reads as one small card per row (see .stack in the CSS).
      p.querySelectorAll("table").forEach(t => { const th = [...t.querySelectorAll("thead th")].map(x => x.textContent.trim()); if (th.length < 3) return; t.classList.add("stack"); t.querySelectorAll("tbody tr").forEach(tr => [...tr.children].forEach((td, k) => { td.dataset.th = th[k] || ""; })); });
      p.querySelectorAll("[data-embed]").forEach(n => window.EMBEDS[n.dataset.embed] && window.EMBEDS[n.dataset.embed](n));
    } else if (step.kind === "widget") {
      const intro = document.createElement("p"); intro.className = "widget-intro"; intro.textContent = step.intro;
      const panel = document.createElement("div"); panel.className = "panel";
      el.append(intro, panel);
      window.WIDGETS[step.widget](panel, { done: () => { const k = skey(id, i); if (!state.widgets[k]) { state.widgets[k] = Date.now(); touch(); } } }, step.config);
    } else if (step.kind === "quiz") {
      const wrap = document.createElement("div"); wrap.className = "qs";
      const drawQuiz = () => {
        wrap.innerHTML = "";
        if (step.questions.some(q => lessonAnswer(q.id))) {
          const reset = document.createElement("button"); reset.type = "button"; reset.className = "linkbtn quiz-reset"; reset.textContent = "Clear my answers and start this quiz over";
          reset.addEventListener("click", () => { step.questions.forEach(q => clearLessonAnswer(q.id)); touch(); drawQuiz(); });
          wrap.append(reset);
        }
        step.questions.forEach((q, n) => wrap.append(questionCard(q, { n: n + 1, total: step.questions.length, onAnswered: () => { if (!wrap.querySelector(".quiz-reset")) drawQuiz(); } })));
      };
      drawQuiz();
      el.append(wrap);
    } else if (step.kind === "recap") {
      const ol = document.createElement("ol"); ol.className = "recap";
      ol.innerHTML = step.points.map(p => `<li>${T(esc(p))}</li>`).join("");
      el.append(ol);
    }
    wireExamToggle();
    const mountAsk = () => { if (askClaude && !coachOff && (step.kind === "read" || step.kind === "recap") && el.isConnected && !el.querySelector(".ask")) el.append(askBlock(mod, steps, i)); };
    mountAsk(); onClaudeReady = mountAsk;
    const go = k => { location.hash = `#${id}-${k + 1}`; };
    app.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => go(Number(b.dataset.go))));
    document.getElementById("prev").addEventListener("click", () => go(i - 1));
    document.getElementById("next").addEventListener("click", () => {
      state.steps[skey(id, i)] = Date.now(); touch();
      if (i < steps.length - 1) go(i + 1);
      else {
        const nextMod = MODS.slice(MODS.indexOf(mod) + 1).find(m => ready(m.id));
        location.hash = nextMod ? `#${nextMod.id}` : "#practice";
        toast(`Module ${mod.n} complete`);
      }
    });
  }

  // ---------- Progress over time and trap profile ----------
  // Weekly first-attempt accuracy (overall and per domain) and per-domain mock scores, so you can see
  // whether each domain is improving before you book.
  const pctCell = (k, n) => n ? `<td class="${k / n >= BAR ? "t-good" : k / n >= 0.7 ? "t-mid" : "t-bad"}">${Math.round(k / n * 100)}%</td>` : `<td class="t-none">–</td>`;
  function weeklyTrend() {
    const wk = {};
    for (const q of QUESTIONS) {
      const f = state.first[q.id]; if (!f || !f.at || f.seeded) continue;
      const d = new Date(f.at); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      const k = d.toISOString().slice(0, 10), w = (wk[k] = wk[k] || { n: 0, k: 0, dom: {} });
      const dm = domOfTask(q.ts).id, x = (w.dom[dm] = w.dom[dm] || [0, 0]);
      w.n++; x[1]++; if (f.ok) { w.k++; x[0]++; }
    }
    return Object.entries(wk).sort((a, b) => a[0].localeCompare(b[0])).slice(-8);
  }
  function trendHtml() {
    const weeks = weeklyTrend(), mocks = [...state.mocks].filter(r => (r.kind || "mock") === "mock").reverse();
    if (!weeks.length && !mocks.length) return `<p class="small">Answer some questions and your weekly first-attempt accuracy by domain will appear here.</p>`;
    const head = label => `<tr><th>${label}</th><th>All</th>${B.domains.map(d => `<th><span class="chip dom-${d.id}">D${d.n}</span></th>`).join("")}</tr>`;
    return `${weeks.length ? `<div class="trend-wrap"><table class="trend-table"><caption>First attempts by week</caption>${head("Week of")}${weeks.map(([k, w]) => `<tr><td>${fmtDate(dateAt(k))} <span class="small">(${w.n})</span></td>${pctCell(w.k, w.n)}${B.domains.map(d => pctCell(...(w.dom[d.id] || [0, 0]))).join("")}</tr>`).join("")}</table></div>` : ""}
${mocks.length ? `<div class="trend-wrap"><table class="trend-table"><caption>Mock exams, oldest first</caption>${head("Mock")}${mocks.map(r => `<tr><td>${fmtDate(r.at)}</td><td class="${(r.wpct ?? r.pct) >= BAR ? "t-good" : "t-bad"}">${Math.round((r.wpct ?? r.pct) * 100)}%</td>${B.domains.map(d => pctCell(...(r.dom[d.id] || [0, 0]))).join("")}</tr>`).join("")}</table></div>` : ""}
<p class="small">Green is at the 80% bar, amber is 70–79%, red is below 70%. Weekly figures count only your first attempt at each question, so they show learning rather than retries.</p>`;
  }
  // Which distractor patterns you pick when you're wrong. Sources: every mock's and the Readiness Check's
  // wrong answers, plus current wrong answers from drills and lessons. Only some distractors carry a trap tag.
  function trapProfile(pairs) {
    const c = {}, seen = new Set(); let tagged = 0, wrong = 0;
    for (const [id, ch] of pairs) {
      const q = QBYID[id]; if (!q || ch == null || ch === -1) continue;
      for (const i of [].concat(ch)) {
        const o = q.options[i], key = `${id}:${i}`;
        if (!o || o.ok || seen.has(key)) continue;
        seen.add(key); wrong++;
        if (o.trap && TRAPS[o.trap]) { tagged++; c[o.trap] = (c[o.trap] || 0) + 1; }
      }
    }
    return { rows: Object.entries(c).sort((a, b) => b[1] - a[1]), tagged, wrong };
  }
  const allWrongPicks = () => [
    ...state.mocks.flatMap(r => r.wrong || []),
    ...((state.readiness && state.readiness.wrong) || []),
    ...Object.entries(state.answers).filter(([, a]) => a && !a.ok).map(([id, a]) => [id, a.choice])
  ];
  function trapHtml(prof, empty) {
    if (!prof.wrong) return `<p class="small">${empty}</p>`;
    if (!prof.rows.length) return `<p class="small">None of your ${prof.wrong} wrong picks so far were on a tagged trap, so there's no pattern to show yet.</p>`;
    const max = prof.rows[0][1];
    return `<div class="bp-rows">${prof.rows.map(([t, n]) => `<div class="trap-row"><span><strong>${esc(TRAPS[t].name)}</strong><br><span class="small">${esc(TRAPS[t].tell)}</span></span><span class="bar"><span style="width:${n / max * 100}%;background:var(--bad)"></span></span><span class="mono">${n}</span></div>`).join("")}</div>
<p class="small">${prof.tagged} of your ${prof.wrong} wrong picks were on a distractor tagged with a trap pattern; the rest aren't tagged, so treat this as a hint, not a full picture. <a href="#principles">Principles that beat each trap →</a></p>`;
  }

  function viewPractice() {
    const by = n => QUESTIONS.filter(q => q.scenario === n);
    const weak = weakest(5);
    const running = state.mock;
    app.innerHTML = `${pageHead("Practice", "Exam practice", `${QUESTIONS.length} original questions across all six scenarios. Drills give feedback after every answer; the mock exam doesn't, like the real one.`)}
<section class="mock-card">
  <div>
    <div class="eyebrow">Full mock exam</div>
    <h2>${running ? "Exam in progress" : "60 questions · 120 minutes · 4 random scenarios"}</h2>
    <p>${running ? `${Object.keys(running.ans).length} of ${running.qids.length} answered. The timer keeps running while you're away.` : "Questions are grouped by scenario as on the real exam. At the end you'll see a domain-weighted score with its 95% range, and every explanation."}</p>
  </div>
  <a class="btn" href="#mock">${running ? "Resume exam" : "Start mock exam"} →</a>
</section>
<section class="mock-card">
  <div>
    <div class="eyebrow">Retry my misses</div>
    <h2>${missedQs().length ? `${missedQs().length} question${missedQs().length === 1 ? "" : "s"} to retry` : "Nothing to retry yet"}</h2>
    <p>Questions you got wrong on the first try stay here until you answer them right. Each wrong answer links to the module that teaches it. <a href="#cram">Open your cram sheet →</a></p>
  </div>
  <a class="btn ghost" href="#drill-misses">Retry →</a>
</section>
<section class="mock-card">
  <div>
    <div class="eyebrow">Confidence check</div>
    <h2>${shakyQs().length ? `${shakyQs().length} lucky guess${shakyQs().length === 1 ? "" : "es"} to confirm` : "No lucky guesses waiting"}</h2>
    <p>Tap “Not sure?” on a question before you answer when you're guessing (in a mock, flag it). Right answers you weren't sure of come back here. ${sureWrong() ? `You've also been wrong ${sureWrong()} time${sureWrong() === 1 ? "" : "s"} without marking doubt: those are the ones to study hardest.` : ""}</p>
  </div>
  <a class="btn ghost" href="#drill-shaky">Confirm →</a>
</section>
${state.mocks.length ? `<div class="sec-head"><h2>Mock history</h2><a class="small" href="#mock-result">Latest review →</a></div>
<div class="hist">${state.mocks.map(m => `<div class="hist-row"><span>${fmtDate(m.at)}</span><span class="mono">${m.correct}/${m.total}</span><span class="bar"><span style="width:${(m.wpct ?? m.pct) * 100}%;background:${(m.wpct ?? m.pct) >= BAR ? "var(--good)" : "var(--bad)"}"></span></span><span class="hist-s ${(m.wpct ?? m.pct) >= BAR ? "pass" : "fail"}">${Math.round((m.wpct ?? m.pct) * 100)}%</span>${(m.kind || "mock") === "mock" ? `<button type="button" class="linkbtn hist-rm" data-rm="${m.startedAt}" aria-label="Remove the ${fmtDate(m.at)} mock from history">Remove</button>` : "<span></span>"}</div>`).join("")}</div>
<p class="small">Remove a mock you abandoned or started by mistake. Its answers still count as first attempts.</p>` : ""}
<div class="sec-head" style="margin-top:34px"><h2>Scenario drills</h2><span class="small">the exam draws 4 of these 6</span></div>
<section class="drills">
  ${B.scenarios.map(s => {
    const qs = by(s.n), tried = qs.filter(q => state.answers[q.id]), right = tried.filter(q => state.answers[q.id].ok);
    return `<a class="drill" href="#drill-${s.n}">
      <span class="drill-n">${s.n}</span>
      <span class="drill-name">${esc(s.name)}</span>
      <span class="chips">${s.domains.map(d => `<span class="chip dom-${d}">D${B.domains.find(x => x.id === d).n}</span>`).join("")}</span>
      <span class="bar"><span style="width:${qs.length ? right.length / qs.length * 100 : 0}%;background:var(--accent)"></span></span>
      <span class="small">${right.length}/${qs.length} correct · ${qs.length - tried.length} unanswered</span>
    </a>`;
  }).join("")}
</section>
<div class="sec-head" style="margin-top:34px"><h2>Before you book</h2><span class="small">once, near the end</span></div>
${HOLDOUT.length ? `<section class="mock-card once">
  <div>
    <div class="eyebrow">Readiness Check</div>
    <h2>${state.readiness ? `Taken ${fmtDate(state.readiness.at)}: ${Math.round(state.readiness.pct * 100)}%` : `${HOLDOUT.length} unseen questions · one attempt`}</h2>
    <p>${state.readiness ? "Your one cold attempt. Review it against the booking bar." : "Questions held back from every lesson, drill and mock. Take it once, when you think you're ready."}</p>
  </div>
  <a class="btn ghost" href="#readiness">${state.readiness ? "See result" : "About the check"} →</a>
</section>` : ""}
<section class="mock-card">
  <div>
    <div class="eyebrow">Exam-day playbook</div>
    <h2>Pacing, technique and logistics</h2>
    <p>How to split 120 minutes, read a scenario, eliminate options, handle multiple-response questions, and what to confirm before the day.</p>
  </div>
  <a class="btn ghost" href="#exam-day">Read →</a>
</section>
<div class="sec-head" style="margin-top:34px"><h2>Weakest areas</h2><span class="small">biggest weighted gaps among tasks you've practiced</span></div>
${weak.length ? `<div class="bp-rows">${weak.map(w => `<div class="bp-row"><span class="mono">${w.t}</span><span>${esc(B.tasks[w.t])}</span><span class="bp-mod"><a href="#${w.mod.id}">Module ${w.mod.n} →</a></span><span class="bp-pct">${Math.round(w.pct * 100)}%</span></div>`).join("")}</div>` : `<p class="small">Answer some questions first. Your weakest task statements will show up here.</p>`}
<div class="sec-head" style="margin-top:34px"><h2>Progress over time</h2><span class="small">is each domain improving?</span></div>
${trendHtml()}
<div class="sec-head" style="margin-top:34px"><h2>Your trap profile</h2><span class="small">the wrong-answer patterns you pick most</span></div>
${trapHtml(trapProfile(allWrongPicks()), "No wrong answers yet. Your most frequent trap patterns will show up here.")}`;
    app.querySelectorAll(".hist-rm").forEach(btn => btn.addEventListener("click", () => {
      if (btn.dataset.armed !== "1") { btn.dataset.armed = "1"; btn.textContent = "Click again to remove"; return; }
      const at = Number(btn.dataset.rm);
      state.removedMocks = [...new Set([...(state.removedMocks || []), at])];
      state.mocks = state.mocks.filter(r => r.startedAt !== at);
      touch(); toast("Mock removed from history"); viewPractice();
    }));
  }

  let drill = null;
  function viewDrill(n) {
    const special = { misses: ["Review", "Retry my misses", () => shuffle(missedQs())], shaky: ["Review", "Confirm your lucky guesses", () => shuffle(shakyQs())], today: ["Today's session", "Mixed questions", sessionQuestions] }[n];
    const misses = !!special;
    const s = special ? { name: special[1] } : B.scenarios.find(x => x.n === n);
    if (special && (!drill || drill.n !== n)) drill = { n, order: special[2]().map(q => q.id), i: 0, right: 0, answered: 0 };
    if (!drill || drill.n !== n) {
      const qs = QUESTIONS.filter(q => q.scenario === n);
      const un = shuffle(qs.filter(q => !state.answers[q.id])), wrong = shuffle(qs.filter(q => state.answers[q.id] && !state.answers[q.id].ok)), ok = shuffle(qs.filter(q => state.answers[q.id] && state.answers[q.id].ok));
      drill = { n, order: [...un, ...wrong, ...ok].map(q => q.id), i: 0, right: 0, answered: 0 };
    }
    const d = drill;
    if (d.i >= d.order.length) {
      app.innerHTML = `${pageHead(special ? special[0] : `Scenario ${n} drill`, esc(s.name), s.brief ? esc(s.brief) : "")}
<div class="read"><div class="panel">${misses && !d.order.length ? `<p>${n === "misses" ? "No misses to retry. Questions you get wrong on the first try collect here until you answer them right." : n === "shaky" ? "Nothing to confirm. Right answers you marked “not sure” collect here until you get them right without the mark." : "Finish a module first: mixed questions are drawn from the modules you've completed."}</p>` : `<div class="big-num">${d.right}/${d.answered} correct</div><p class="small">${n === "today" ? "That's today's mixed set. Anything you missed is now in Retry my misses." : misses ? "Questions you answered right have left the list. Readiness still counts first attempts only." : "Drill complete. Readiness counts your first attempt at each question."}</p>`}
<div class="row-btns">${n === "today" ? `<a class="btn" href="#path">Back to today's session</a>` : ""}<button class="btn${n === "today" ? " ghost" : ""}" type="button" id="again">${n === "today" ? "Ten more" : "Drill again"}</button><a class="btn ghost" href="#practice">Back to practice</a></div></div></div>`;
      document.getElementById("again").addEventListener("click", () => { drill = null; viewDrill(n); });
      return;
    }
    const q = QBYID[d.order[d.i]];
    app.innerHTML = `${pageHead(special ? special[0] : `Scenario ${n} drill`, esc(s.name), s.brief ? esc(s.brief) : "")}
<div class="read"><div class="drill-bar"><span class="bar"><span style="width:${d.i / d.order.length * 100}%;background:var(--accent)"></span></span><span class="small">${d.right} correct so far</span></div><div id="dq"></div>
<nav class="l-nav"><a class="btn ghost" href="#practice">End drill</a><button class="btn accent" type="button" id="dnext" disabled>Next →</button></nav></div>`;
    const nextBtn = document.getElementById("dnext");
    document.getElementById("dq").append(questionCard(q, { n: d.i + 1, total: d.order.length, mode: "drill", onAnswered: rec => { d.answered++; if (rec.ok) d.right++; nextBtn.disabled = false; nextBtn.focus(); } }));
    nextBtn.addEventListener("click", () => { d.i++; viewDrill(n); window.scrollTo(0, 0); });
  }

  let ticker = null;
  function startMock(kind = "mock") {
    if (kind === "readiness") {
      const scen = B.scenarios.map(s => s.n);
      state.mock = { kind, startedAt: Date.now(), qids: scen.flatMap(n => HOLDOUT.filter(q => q.scenario === n).map(q => q.id)), ans: {}, flags: {}, scen, cur: 0 };
      return touch();
    }
    const scen = shuffle(B.scenarios.map(s => s.n)).slice(0, 4).sort((a, b) => a - b);
    // Meet the blueprint's domain weights exactly (27/18/20/20/15% of 60). Draw from the 4 scenarios first;
    // if they can't fill a domain's quota, borrow that domain's items from the other scenarios.
    const inDraw = shuffle(QUESTIONS.filter(q => scen.includes(q.scenario)));
    const outside = shuffle(QUESTIONS.filter(q => q.scenario && !scen.includes(q.scenario)));
    // Never two members of one option family in a sitting: they share options and would cue each other.
    const picked = new Set(), fams = new Set();
    for (const d of B.domains) {
      const need = Math.round(d.weight * 0.6), ofD = q => domOfTask(q.ts).id === d.id;
      // The exam guide (v1.1) confirms multiple-response items but not how many. Seat about 10% per
      // domain (1-2 each, about 6 a sitting) so every mock practices the format.
      const multiCap = Math.max(1, Math.round(need * 0.1));
      const pool = [...inDraw.filter(ofD), ...outside.filter(ofD)];
      const first = pool.filter(isMulti).slice(0, multiCap);
      // Then give about half the domain's seats to option-family questions from the drawn scenarios. In those,
      // every option is a sound practice and one constraint in the stem decides, which is the harder skill;
      // the rest of the bank mostly tests recognizing the best practice and would let a mock read high.
      const judg = inDraw.filter(q => ofD(q) && q.family && !first.includes(q)).slice(0, Math.ceil(need * 0.5));
      const lead = [...first, ...judg];
      let n = 0;
      for (const q of [...lead, ...pool.filter(q => !lead.includes(q))]) {
        if (n === need) break;
        if (q.family && fams.has(q.family)) continue;
        picked.add(q); if (q.family) fams.add(q.family); n++;
      }
    }
    const order = [...scen, ...B.scenarios.map(s => s.n).filter(n => !scen.includes(n))];
    const qids = order.flatMap(n => [...picked].filter(q => q.scenario === n).map(q => q.id));
    const borrowed = [...new Set([...picked].filter(q => !scen.includes(q.scenario)).map(q => q.scenario))];
    state.mock = { startedAt: Date.now(), qids, ans: {}, flags: {}, scen, borrowed, cur: 0 };
    touch();
  }
  function submitMock() {
    const m = state.mock; if (!m) return;
    let correct = 0; const dom = {}, wrong = [], multi = [0, 0], judg = [0, 0], recog = [0, 0];
    for (const id of m.qids) {
      const q = QBYID[id]; if (!q) continue;
      const d = domOfTask(q.ts).id; dom[d] = dom[d] || [0, 0]; dom[d][1]++;
      const c = m.ans[id];
      const ok = isRight(q, c);
      const kindTally = isMulti(q) ? multi : q.family ? judg : recog;
      kindTally[1]++; if (ok) kindTally[0]++;
      if (ok) { correct++; dom[d][0]++; } else wrong.push([id, c == null ? -1 : c]);
      if (c != null) { const sure = !m.flags[id]; state.answers[id] = { ok, choice: c, at: Date.now(), sure }; recordFirst(id, ok, sure); }
    }
    const total = m.qids.length, pct = correct / total;
    // Weight each domain's accuracy by its blueprint share, so scores compare across scenario draws.
    const present = B.domains.filter(d => dom[d.id]), wsum = present.reduce((a, d) => a + d.weight, 0);
    const wpct = wsum ? present.reduce((a, d) => a + d.weight * dom[d.id][0] / dom[d.id][1], 0) / wsum : 0;
    const rec = { kind: m.kind || "mock", at: Date.now(), startedAt: m.startedAt, correct, total, pct, wpct, ci: wilson(correct, total), scen: m.scen, dom, wrong, multi, judg, recog, mins: Math.round((Date.now() - m.startedAt) / 60000) };
    if (rec.kind === "readiness") state.readiness = rec; else state.mocks = [rec, ...state.mocks].slice(0, 10);
    state.mock = null; touch();
    location.hash = rec.kind === "readiness" ? "#readiness" : "#mock-result";
  }
  function viewReadiness() {
    if (state.readiness) return viewMockResult(state.readiness);
    if (state.mock) { location.hash = "#mock"; return; }
    app.innerHTML = `${pageHead("Readiness Check", "One cold attempt", `${HOLDOUT.length} questions you've never seen, ${HOLDOUT.length / B.scenarios.length} from each scenario (${HOLDOUT.filter(isMulti).length} of them multiple-response), weighted like the exam. It's the app's best signal of exam readiness, so it only counts once.`)}
<div class="read"><div class="panel">
<ul class="rules"><li>Take it once, after you've finished the modules and practice. Your first attempt is the one that counts; it can't be reset.</li><li>${HOLDOUT.length * 2}-minute timer (two minutes a question, the exam's pace), no feedback until you submit, unanswered questions count as wrong.</li><li>The booking bar is 80% overall with every domain at 70% or more. At ${HOLDOUT.length} questions, a score of 80% has a 95% range of about 68–88%, so treat it as one signal alongside your mocks.</li></ul>
<button class="btn accent" type="button" id="rbegin">Begin the Readiness Check</button></div></div>`;
    document.getElementById("rbegin").addEventListener("click", () => { startMock("readiness"); location.hash = "#mock"; });
  }
  function viewMock() {
    if (!state.mock) {
      app.innerHTML = `${pageHead("Mock exam", "Full mock exam", "Modeled on the real exam: 60 questions, 120 minutes, 4 of the 6 scenarios chosen at random, no feedback until you submit. Most questions have one best answer; a few are multiple-response (\"Select 2\"), scored all-or-nothing, as on the real exam.")}
<div class="read"><div class="panel">
<ul class="rules"><li>The timer starts when you begin and keeps running if you leave the page.</li><li>The 60 questions always match the blueprint's domain weights. If the four drawn scenarios can't fill a domain's share, a few questions come from another scenario.</li><li>You can move between questions, change answers and flag questions to revisit.</li><li>Unanswered questions count as wrong. There's no penalty for guessing.</li><li>You get a domain-weighted percentage with a 95% range, not a scaled score. Anthropic doesn't publish how raw scores map to the 720 pass mark, and it varies by exam form. The practice bar is 80%.</li></ul>
<button class="btn accent" type="button" id="begin">Begin the exam</button></div></div>`;
      document.getElementById("begin").addEventListener("click", () => { startMock(); viewMock(); });
      return;
    }
    const m = state.mock, LIMIT = (m.kind === "readiness" ? m.qids.length * 2 : 120) * 60000;
    const i = Math.min(m.cur || 0, m.qids.length - 1), q = QBYID[m.qids[i]];
    const s = B.scenarios.find(x => x.n === q.scenario);
    app.innerHTML = `<div class="exam-bar"><span class="eyebrow">${m.kind === "readiness" ? "Readiness Check · " : ""}Scenario ${s.n} · ${esc(s.name)}</span><span class="exam-clock"><span class="pace" id="pace"></span><span class="timer" id="timer"></span></span></div>
<div class="read"><div id="mq"></div>
<div class="exam-nav"><button class="btn ghost" type="button" id="mprev" ${i === 0 ? "disabled" : ""}>← Previous</button>
<button class="btn ghost" type="button" id="mflag">${m.flags[q.id] ? "Unflag" : "Flag for review"}</button>
<button class="btn" type="button" id="mnext">${i === m.qids.length - 1 ? "Review and submit" : "Next →"}</button></div>
<div class="palette" aria-label="Question palette">${m.qids.map((id, k) => `<button type="button" data-k="${k}" class="${k === i ? "cur " : ""}${m.ans[id] != null ? "ans " : ""}${m.flags[id] ? "flag" : ""}" aria-label="Question ${k + 1}${m.ans[id] != null ? ", answered" : ""}${m.flags[id] ? ", flagged" : ""}">${k + 1}</button>`).join("")}</div>
<div class="submit-box" id="sbox"><p><strong>${Object.keys(m.ans).length} of ${m.qids.length}</strong> answered${Object.keys(m.flags).length ? `, ${Object.keys(m.flags).length} flagged` : ""}.</p><button class="btn accent" type="button" id="msubmit">Submit exam</button>${m.kind === "readiness" ? "" : `<button class="btn ghost" type="button" id="mleave">Leave without scoring</button>`}<span id="sconfirm"></span></div></div>`;
    document.getElementById("mq").append(questionCard(q, { n: i + 1, total: m.qids.length, mode: "exam", selected: m.ans[q.id], onSelect: k => { if (k == null) delete m.ans[q.id]; else m.ans[q.id] = k; touch(); const pb = app.querySelector(`.palette [data-k="${i}"]`); pb && pb.classList.toggle("ans", k != null); } }));
    const go = k => { m.cur = k; touch(); viewMock(); window.scrollTo(0, 0); };
    document.getElementById("mprev").addEventListener("click", () => go(i - 1));
    document.getElementById("mnext").addEventListener("click", () => i < m.qids.length - 1 ? go(i + 1) : document.getElementById("sbox").scrollIntoView({ behavior: "smooth" }));
    document.getElementById("mflag").addEventListener("click", () => { if (m.flags[q.id]) delete m.flags[q.id]; else m.flags[q.id] = 1; touch(); viewMock(); });
    app.querySelectorAll(".palette [data-k]").forEach(b => b.addEventListener("click", () => go(Number(b.dataset.k))));
    document.getElementById("msubmit").addEventListener("click", e => {
      const un = m.qids.length - Object.keys(m.ans).length;
      const c = document.getElementById("sconfirm");
      if (!c.dataset.armed && un > 0) { c.dataset.armed = "1"; c.innerHTML = ` <span class="small">${un} unanswered. Click submit again to finish anyway.</span>`; return; }
      submitMock();
    });
    document.getElementById("mleave")?.addEventListener("click", () => {
      const c = document.getElementById("sconfirm");
      if (c.dataset.leave !== "1") { c.dataset.leave = "1"; c.innerHTML = ` <span class="small">Nothing will be scored or saved to your history. Click again to leave.</span>`; return; }
      discardMock("Mock discarded. Nothing was scored.");
    });
    const timerEl = document.getElementById("timer");
    const tick = () => {
      if (!state.mock) return clearInterval(ticker);
      const left = LIMIT - (Date.now() - state.mock.startedAt);
      if (left <= 0) {
        clearInterval(ticker);
        // A practice mock that ran out of time with nothing answered was abandoned, not attempted.
        if (state.mock.kind !== "readiness" && !Object.keys(state.mock.ans).length) return discardMock("Time ran out on a mock with no answers, so it was discarded.");
        toast("Time's up. Exam submitted."); submitMock(); return;
      }
      const mm = Math.floor(left / 60000), ss = Math.floor(left % 60000 / 1000);
      timerEl.textContent = `${mm}:${String(ss).padStart(2, "0")} left`;
      timerEl.classList.toggle("low", left < 10 * 60000);
      // Pace: how many questions the clock says you should have answered by now, against how many you have.
      const behind = Math.floor((LIMIT - left) / (LIMIT / state.mock.qids.length)) - Object.keys(state.mock.ans).length, paceEl = document.getElementById("pace");
      if (paceEl) { paceEl.textContent = behind <= 0 ? "on pace" : `${behind} behind pace`; paceEl.classList.toggle("late", behind >= 3); }
    };
    clearInterval(ticker); tick(); ticker = setInterval(tick, 1000);
  }
  function discardMock(msg) {
    state.mock = null; touch(); toast(msg);
    if (location.hash === "#practice") render(); else location.hash = "#practice";
  }
  function viewMockResult(r = state.mocks[0]) {
    if (!r) { location.hash = "#mock"; return; }
    const w = r.wpct ?? r.pct, ci = r.ci || wilson(r.correct, r.total), pass = w >= BAR;
    const ready = r.kind === "readiness", domOk = B.domains.every(d => !r.dom[d.id] || r.dom[d.id][0] / r.dom[d.id][1] >= 0.7);
    const verdict = ready
      ? `<strong class="${r.pct >= BAR && domOk ? "pass" : "fail"}">${r.pct >= BAR && domOk ? "Meets" : "Doesn't yet meet"} the app's booking bar</strong> (80% overall and every domain at 70% or more). Also confirm two mocks at 80% a week apart.`
      : `<strong class="${pass ? "pass" : "fail"}">${pass ? "At or above" : "Below"} the 80% practice bar.</strong> Mock questions overlap with ones you've practiced, so treat this as an upper bound.`;
    app.innerHTML = `${pageHead(`${ready ? "Readiness Check" : "Mock exam"} · ${fmtDate(r.at)}`, `${Math.round((ready ? r.pct : w) * 100)}% <span class="score-of">${ready ? "first attempt" : "domain-weighted"}</span>`, `${r.correct} of ${r.total} correct (${Math.round(r.pct * 100)}% raw, 95% range ${Math.round(ci[0] * 100)}–${Math.round(ci[1] * 100)}%) in ${r.mins} minutes.${r.multi && r.multi[1] ? ` Multiple-response: ${r.multi[0]} of ${r.multi[1]} correct.` : ""} ${verdict}`)}
<div class="sec-head"><h2>By domain</h2></div>
<div class="bp-rows">${B.domains.map(d => { const v = r.dom[d.id]; if (!v) return ""; return `<div class="bp-row"><span class="chip dom-${d.id}">D${d.n}</span><span>${esc(d.name)}</span><span class="bar"><span class="dom-bg-${d.id}" style="width:${v[0] / v[1] * 100}%"></span></span><span class="bp-pct">${v[0]}/${v[1]}</span></div>`; }).join("")}</div>
${r.judg ? `<div class="sec-head" style="margin-top:30px"><h2>By question type</h2></div>
<p class="small" style="margin-bottom:10px">Scenario-judgment questions offer four sound practices and one detail in the question decides. Recognition questions have one best practice among weaker options. If judgment trails recognition by 10 points or more, drill reading the stem for the deciding constraint.</p>
<div class="bp-rows">${[["Scenario judgment", r.judg], ["Recognition", r.recog], ["Multiple response", r.multi]].map(([name, v]) => v && v[1] ? `<div class="bp-row qtype-row"><span class="chip">${v[1]}</span><span>${name}</span><span class="bar"><span style="width:${v[0] / v[1] * 100}%;background:var(--accent)"></span></span><span class="bp-pct">${v[0]}/${v[1]}</span></div>` : "").join("")}</div>` : ""}
<div class="sec-head" style="margin-top:30px"><h2>Trap patterns in this sitting</h2></div>
${trapHtml(trapProfile(r.wrong), "No wrong answers in this sitting.")}
<div class="sec-head" style="margin-top:30px"><h2>Review missed questions</h2><span class="small">${r.wrong.length} to review</span></div>
<div class="read qs" id="missed"></div>
<div class="row-btns" style="margin-top:24px"><a class="btn" href="#practice">Back to practice</a></div>`;
    const box = document.getElementById("missed");
    r.wrong.forEach(([id, c], k) => {
      const q = QBYID[id]; if (!q) return;
      const card = questionCard(q, { n: k + 1, total: r.wrong.length, mode: "review", reveal: { ok: false, choice: c } });
      card.querySelector(".q-res")?.remove();
      if (c === -1) card.querySelector(".q-meta").insertAdjacentHTML("beforeend", `<span class="chip">unanswered</span>`);
      box.append(card);
    });
  }

  let deck = null;
  function viewCards() {
    const filter = deck ? deck.filter : "all";
    if (!deck || deck.done) {
      const pool = CARDS.filter(c => (filter === "all" || c.module.id === filter) && isDue(c));
      deck = { filter, queue: shuffle(pool).map(c => c.id).slice(0, sessionDeck ? SESSION.cards : undefined), flipped: false, seen: 0, done: false, session: sessionDeck };
      sessionDeck = false;
    }
    const byId = Object.fromEntries(CARDS.map(c => [c.id, c]));
    const mastered = CARDS.filter(c => (state.cards[c.id] || {}).b >= 4).length;
    const cur = byId[deck.queue[0]];
    app.innerHTML = `${pageHead("Flashcards", "Spaced review", `${dueCount()} due · ${CARDS.length} cards · ${mastered} mastered. Cards you know come back after 1, 3, 7, 14 and 30 days; cards you miss come back this session.`)}
<div class="read">
<label class="small" for="deckf">Deck</label>
<select id="deckf" class="sel"><option value="all">All modules</option>${MODS.filter(m => (L[m.id] || {}).cards).map(m => `<option value="${m.id}" ${filter === m.id ? "selected" : ""}>Module ${m.n}: ${esc(m.title)}</option>`).join("")}</select>
${cur ? `<div class="flash ${deck.flipped ? "flipped" : ""}" id="flash" tabindex="0" role="button" aria-label="Flashcard. Press space to reveal.">
  <div class="flash-meta"><span class="eyebrow">Module ${cur.module.n} · ${esc(cur.module.title)}</span><span class="small">${deck.queue.length} left</span></div>
  <div class="flash-f">${T(esc(cur.f))}</div>
  ${deck.flipped ? `<div class="flash-b">${T(esc(cur.b))}</div>` : `<div class="flash-hint small">Tap or press space to reveal</div>`}
</div>
${deck.flipped ? `<div class="row-btns flash-btns"><button class="btn ghost" type="button" id="again">Again <kbd>1</kbd></button><button class="btn accent" type="button" id="got">Got it <kbd>2</kbd></button></div>` : ""}`
  : `<div class="panel" style="margin-top:16px"><div class="big-num">All caught up</div><p class="small">No cards due${filter === "all" ? "" : " in this deck"}. ${deck.seen ? `You reviewed ${deck.seen} cards.` : ""} ${deck.session ? "That's today's set." : "Come back tomorrow, or study ahead below."}</p>${deck.session ? `<a class="btn" href="#path" style="margin-right:10px">Back to today's session</a>${dueCount() ? `<button class="btn ghost" type="button" id="moredue" style="margin-right:10px">Keep going: ${dueCount()} more due</button>` : ""}` : ""}<button class="btn ghost" type="button" id="ahead">Study all cards in this deck now</button></div>`}
</div>`;
    document.getElementById("deckf").addEventListener("change", e => { deck = { filter: e.target.value, done: true }; viewCards(); });
    const flip = () => { if (!deck.flipped) { deck.flipped = true; viewCards(); } };
    const rate = ok => {
      const id = deck.queue.shift(), s = state.cards[id] || { b: 0 };
      const b = ok ? Math.min(5, (s.b || 0) + 1) : 1;
      state.cards[id] = { b, d: ok ? Date.now() + BOX_DAYS[b] * DAY : Date.now(), at: Date.now() };
      if (!ok) deck.queue.push(id);
      deck.seen++; deck.flipped = false; touch(); viewCards();
    };
    const f = document.getElementById("flash");
    if (f) { f.addEventListener("click", flip); f.focus({ preventScroll: true }); }
    document.getElementById("again")?.addEventListener("click", () => rate(false));
    document.getElementById("got")?.addEventListener("click", () => rate(true));
    document.getElementById("moredue")?.addEventListener("click", () => { deck = null; viewCards(); });
    document.getElementById("ahead")?.addEventListener("click", () => { deck = { filter, queue: shuffle(CARDS.filter(c => filter === "all" || c.module.id === filter)).map(c => c.id), flipped: false, seen: 0 }; viewCards(); });
    document.onkeydown = e => {
      if (route().page !== "cards" || !deck.queue.length || e.target.tagName === "SELECT") return;
      if (e.key === " " && !deck.flipped) { e.preventDefault(); flip(); }
      else if (deck.flipped && e.key === "1") rate(false);
      else if (deck.flipped && e.key === "2") rate(true);
    };
  }

  // ---------- Router ----------
  function route() {
    const h = location.hash.replace(/^#/, "");
    const m = h.match(/^([fml]\d\d)(?:-(\d+))?$/);
    if (m && L[m[1]]) {
      let s;
      if (m[2]) s = Number(m[2]) - 1;
      else { s = L[m[1]].steps.findIndex((_, i) => !stepDone(m[1], i)); if (s < 0) s = 0; }
      return { lesson: m[1], step: s };
    }
    const d = h.match(/^drill-([1-6]|misses|shaky|today)$/);
    if (d) return { drill: /^\d$/.test(d[1]) ? Number(d[1]) : d[1], page: "practice" };
    if (h === "more" || h === "reset") return { page: h };
    if (["blueprint", "today", "glossary", "principles", "plan", "exam-day", "practice", "mock", "mock-result", "readiness", "cards", "cram"].includes(h) || (h === "listen" && window.AUDIO)) return { page: h };
    return { page: "path" };
  }
  function render() {
    const r = route();
    clearInterval(ticker); document.onkeydown = null;
    const navKey = ["mock", "mock-result", "readiness", "exam-day"].includes(r.page) ? "practice" : r.page === "today" ? "blueprint" : r.page;
    document.querySelectorAll("[data-nav]").forEach(a => a.classList.toggle("on", !r.lesson && a.dataset.nav === navKey));
    // On narrow screens the nav scrolls sideways; keep the active link in view.
    const onLink = document.querySelector(".nav a.on"), navEl = onLink && onLink.parentElement;
    if (navEl && navEl.scrollWidth > navEl.clientWidth) navEl.scrollLeft = Math.max(0, onLink.offsetLeft - navEl.offsetLeft - (navEl.clientWidth - onLink.offsetWidth) / 2);
    const more = ["plan", "blueprint", "today", "glossary", "principles", "exam-day", "more", "cram", "reset", "listen"].includes(r.page);
    document.querySelectorAll("[data-tab]").forEach(a => a.classList.toggle("on", !r.lesson && (a.dataset.tab === "more" ? more : a.dataset.tab === navKey)));
    document.documentElement.classList.toggle("focus", !!r.lesson || !!r.drill || r.page === "mock");
    if (r.page === "more") return viewMore();
    if (r.page === "reset") return viewReset();
    if (r.page === "cram") return viewCram();
    if (r.lesson) viewLesson(r.lesson, r.step);
    else if (r.drill) viewDrill(r.drill);
    else if (r.page === "blueprint") viewBlueprint();
    else if (r.page === "today") viewToday();
    else if (r.page === "glossary") viewGlossary();
    else if (r.page === "listen" && window.AUDIO) window.AUDIO.view(app);
    else if (r.page === "principles") viewPrinciples();
    else if (r.page === "plan") viewPlan();
    else if (r.page === "exam-day") viewExamDay();
    else if (r.page === "practice") viewPractice();
    else if (r.page === "mock") viewMock();
    else if (r.page === "mock-result") viewMockResult();
    else if (r.page === "readiness") viewReadiness();
    else if (r.page === "cards") viewCards();
    else viewPath();
  }
  if (!window.AUDIO) document.querySelectorAll('[href="#listen"]').forEach(a => a.remove());
  window.addEventListener("hashchange", () => { if (!location.hash.startsWith("#drill-")) drill = null; render(); window.scrollTo(0, 0); });
  render();
  if (window.claude && window.claude.use) initSync(); else window.addEventListener("load", initSync, { once: true });
})();
