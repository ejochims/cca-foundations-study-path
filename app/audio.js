// Audio lessons: one two-host episode per chapter, played by a bottom player that stays put while you move
// between steps and pages. Two ways to hear it: Claude's own voices (where the page may speak) or a
// recorded file that keeps playing with the screen off.
(function () {
  // Off unless recordings are configured (see config.js). The device's built-in voices aren't offered.
  if (window.CCA_AUDIO_BASE === null || window.CCA_AUDIO_BASE === "") return;
  const EP = window.EPISODES || {};
  const MODS = window.MODULES || [];
  const HOSTS = { R: "Riley", J: "Jordan" };
  const QUIZ_PAUSE = 6; // seconds to answer out loud before the answer plays
  const RATES = [0.8, 1, 1.15, 1.3, 1.5];
  const CLAUDE_VOICES = ["buttery", "airy", "glassy", "rounded"];
  const PREF = "cca-audio-prefs-v1";
  let prefs = { rate: 1, source: "auto", devR: "", devJ: "", clR: "buttery", clJ: "rounded", next: true, pos: {} };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREF) || "{}")); } catch (e) {}
  if (!prefs.pos || typeof prefs.pos !== "object") prefs.pos = {};
  const savePrefs = () => { try { localStorage.setItem(PREF, JSON.stringify(prefs)); } catch (e) {} };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const mod = id => MODS.find(m => m.id === id) || { id, n: "", title: id };
  const label = id => { const m = mod(id); return /^\d+$/.test(String(m.n)) ? `Module ${m.n}` : m.id[0] === "l" ? `Lab ${String(m.n).slice(1)}` : `Foundations ${String(m.n).slice(1)}`; };
  const order = MODS.map(m => m.id).filter(id => EP[id]);

  // An episode as a list of things to say; a pause item is silence while you answer.
  function items(id) {
    const e = EP[id]; if (!e) return [];
    const out = e.lines.map(l => ({ s: l.s, t: l.t }));
    if (e.quiz && e.quiz.length) {
      if (e.quizIntro) out.push({ s: e.quizIntro.s || "J", t: e.quizIntro.t, quiz: 1 });
      e.quiz.forEach((q, n) => { out.push({ s: "R", t: `Question ${n + 1}. ${q.q}`, quiz: 1 }); out.push({ pause: QUIZ_PAUSE }); out.push({ s: "J", t: q.a, quiz: 1 }); });
    }
    if (e.outro) out.push({ s: e.outro.s || "R", t: e.outro.t });
    return out;
  }
  function minutes(id) {
    const e = EP[id]; if (!e) return 0;
    if (e.dur) return Math.max(1, Math.round(e.dur / 60));
    const w = items(id).reduce((n, x) => n + (x.t ? x.t.split(/\s+/).length : 0), 0);
    return Math.max(1, Math.round(w / 155 + (e.quiz ? e.quiz.length : 0) * QUIZ_PAUSE / 60));
  }

  // ---------- Capabilities ----------
  let tts = null, ttsState = "loading"; // loading | ready | none | off
  let downloads = null;
  const hasDevice = "speechSynthesis" in window && typeof SpeechSynthesisUtterance === "function";
  function initCaps() {
    if (!(window.claude && window.claude.use)) { ttsState = "none"; refresh(); return; }
    window.claude.use("tts").then(t => {
      tts = t; ttsState = t ? "ready" : "none";
      if (t) {
        t.setRate && t.setRate(prefs.rate).catch(() => {});
        t.onLine(({ id }) => { if (P.mode === "claude" && id != null && P.playing) setIdx(Number(id)); });
        // Endings (the viewer's stop, a time limit, an error) arrive as a rejected speak() call, handled in runClaude.
      }
      refresh();
    }).catch(() => { ttsState = "none"; refresh(); });
    window.claude.use("downloads").then(d => { downloads = d; refresh(); }).catch(() => {});
  }
  const reasonNote = r => ({
    not_granted: "Reading aloud is turned off for this page. Turn it back on in the page's Permissions menu, or play the recording.",
    unavailable: "Claude's voice isn't available right now. Pick another voice source below.",
    rate_limited: "Claude's voice has hit its limit for now. Try again later, or switch to your device's voice.",
    time_limit: "Paused too long, so the reading ended. Press play to pick up where you stopped.",
    interrupted: "Something else took over the audio. Press play to continue.",
    upstream_error: "The voice dropped out. Press play to continue from this line.",
    no_gesture: "Press play again to start.",
    busy: "Finish dictating, then press play."
  }[r] || "");

  // Which source plays: the viewer's pick if it still works here, else the best one available.
  function sources(id) {
    const s = [];
    if (ttsState === "ready") s.push(["claude", "Claude voices"]);
    if (EP[id] && EP[id].rec && recSrc(EP[id])) s.push(["recorded", "Recording (plays with screen off)"]);
    return s;
  }
  function pickSource(id) {
    const s = sources(id).map(x => x[0]);
    if (prefs.source !== "auto" && s.includes(prefs.source)) return prefs.source;
    return s[0] || null;
  }

  // ---------- Player state ----------
  const P = { id: null, seq: [], idx: 0, playing: false, paused: false, mode: null, tok: 0, note: "", open: false };
  const wait = (ms, tok) => new Promise(res => {
    let left = ms, last = Date.now();
    const tick = () => {
      if (tok !== P.tok) return res(false);
      const now = Date.now(); if (!P.paused) left -= now - last; last = now;
      if (left <= 0) return res(true);
      setTimeout(tick, 120);
    };
    tick();
  });

  function setIdx(i) {
    P.idx = Math.max(0, Math.min(i, P.seq.length - 1));
    if (P.id) { prefs.pos[P.id] = P.idx; clearTimeout(setIdx.t); setIdx.t = setTimeout(savePrefs, 800); }
    paintLine();
  }

  function load(id, from) {
    stopAll();
    P.id = id; P.seq = items(id); P.note = "";
    const saved = prefs.pos[id] || 0;
    P.idx = from != null ? from : saved > 0 && saved < P.seq.length - 1 ? saved : 0;
    P.mode = pickSource(id);
    build(); paintAll();
  }

  function play(id, from) {
    if (id && (id !== P.id || from != null)) load(id, from);
    if (!P.id) return;
    if (P.paused && P.playing) return resume();
    P.mode = pickSource(P.id);
    if (!P.mode) { P.note = "This browser can't read the episode aloud. Open the transcript to read it."; paintAll(); return; }
    const tok = ++P.tok; P.playing = true; P.paused = false; P.note = "";
    if (P.idx >= P.seq.length - 1 && prefs.pos[P.id] == null) P.idx = 0;
    paintAll();
    if (P.mode === "claude") runClaude(tok, P.idx);
    else if (P.mode === "device") runDevice(tok, P.idx);
    else runRecorded(tok, P.idx);
  }

  function pause() {
    if (!P.playing || P.paused) return;
    P.paused = true;
    if (P.mode === "claude") { try { tts.pause().catch(() => {}); } catch (e) {} }
    else if (P.mode === "device") { P.tok++; speechSynthesis.cancel(); }
    else audio().pause();
    paintAll();
  }
  function resume() {
    if (!P.paused) return;
    P.paused = false;
    if (P.mode === "claude") { try { tts.resume().catch(() => {}); } catch (e) {} paintAll(); }
    else if (P.mode === "device") { const tok = ++P.tok; paintAll(); runDevice(tok, P.idx); }
    else { audio().play().catch(() => {}); paintAll(); }
  }
  function stopAll() {
    P.tok++; P.playing = false; P.paused = false;
    if (P.mode === "claude" && tts) { try { tts.stop().catch(() => {}); } catch (e) {} }
    if (hasDevice) speechSynthesis.cancel();
    if (aud) aud.pause();
  }
  function halt(note) { // the reading ended on its own; keep the place so play continues from here
    P.tok++; P.playing = false; P.paused = false; P.note = note || ""; paintAll();
  }
  function jump(i) {
    const was = P.playing && !P.paused;
    stopAll(); setIdx(i);
    if (was) play(); else paintAll();
  }
  function finished(tok) {
    if (tok !== P.tok) return;
    P.playing = false; P.paused = false; prefs.pos[P.id] = 0; savePrefs();
    const nx = order[order.indexOf(P.id) + 1];
    if (prefs.next && nx) { load(nx, 0); play(); }
    else { P.idx = 0; paintAll(); }
  }

  // Claude's voices: each run of lines up to a quiz pause is one reading.
  const clVoice = s => s === "J" ? prefs.clJ : prefs.clR;
  async function runClaude(tok, from) {
    let i = from;
    while (i < P.seq.length) {
      if (tok !== P.tok) return;
      const it = P.seq[i];
      if (it.pause) { setIdx(i); if (!(await wait(it.pause * 1000, tok))) return; i++; continue; }
      const chunk = []; let j = i;
      while (j < P.seq.length && !P.seq[j].pause && chunk.length < 80) { chunk.push({ text: P.seq[j].t, voice: clVoice(P.seq[j].s), id: String(j) }); j++; }
      setIdx(i);
      try { await tts.speak(chunk, { rate: prefs.rate }); }
      catch (e) {
        if (tok !== P.tok) return;
        const c = e && e.code;
        if (c === "not_granted") ttsState = "off";
        if (c === "stopped") return halt(e.reason === "viewer_stopped" || e.reason === "hidden" ? "" : reasonNote(e.reason));
        return halt(reasonNote(c) || "The voice stopped. Press play to continue.");
      }
      i = j;
    }
    finished(tok);
  }

  // Device voices: one utterance per sentence (some browsers drop long ones).
  let voiceList = [];
  function loadVoices() {
    if (!hasDevice) return;
    const all = speechSynthesis.getVoices();
    const en = all.filter(v => /^en(-|_|$)/i.test(v.lang));
    voiceList = (en.length ? en : all).slice();
    const score = v => (/premium|enhanced|natural|neural|siri/i.test(v.name) ? 4 : 0) + (/google|microsoft/i.test(v.name) ? 2 : 0) + (/en-us/i.test(v.lang) ? 1 : 0) + (v.localService ? 0.5 : 0);
    voiceList.sort((a, b) => score(b) - score(a));
    refresh();
  }
  if (hasDevice) { loadVoices(); speechSynthesis.addEventListener ? speechSynthesis.addEventListener("voiceschanged", loadVoices) : (speechSynthesis.onvoiceschanged = loadVoices); }
  function devVoice(s) {
    const want = s === "J" ? prefs.devJ : prefs.devR;
    const v = voiceList.find(x => x.voiceURI === want);
    if (v) return v;
    if (!voiceList.length) return null;
    if (s === "R") return voiceList[0];
    const r = devVoice("R");
    return voiceList.find(x => x !== r && x.lang === (r && r.lang)) || voiceList.find(x => x !== r) || r;
  }
  const sentences = t => (t.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) || [t]).map(x => x.trim()).filter(Boolean);
  const keep = []; // holds utterances so they aren't collected mid-speech
  function runDevice(tok, from) {
    speechSynthesis.cancel();
    let i = from;
    const next = () => {
      if (tok !== P.tok) return;
      if (i >= P.seq.length) return finished(tok);
      const it = P.seq[i]; setIdx(i);
      if (it.pause) { wait(it.pause * 1000, tok).then(ok => { if (ok) { i++; next(); } }); return; }
      const parts = sentences(it.t); let k = 0;
      const v = devVoice(it.s), same = v && v === devVoice(it.s === "J" ? "R" : "J");
      const say = () => {
        if (tok !== P.tok) return;
        if (k >= parts.length) { i++; next(); return; }
        const u = new SpeechSynthesisUtterance(parts[k++]);
        if (v) { u.voice = v; u.lang = v.lang; }
        u.rate = prefs.rate; u.pitch = same && it.s === "J" ? 0.8 : 1;
        u.onend = () => { keep.length = 0; say(); };
        u.onerror = ev => { if (tok === P.tok && ev.error !== "interrupted" && ev.error !== "canceled") { if (ev.error === "not-allowed") return halt(reasonNote("no_gesture")); say(); } };
        keep.push(u); speechSynthesis.speak(u);
      };
      say();
    };
    next();
  }

  // Where the recordings live. Inside a Claude artifact they sit next to the page (audio/f01.mp3).
  // Elsewhere, config.js sets window.CCA_AUDIO_BASE to a folder or release URL; null hides the Recording option.
  const hasRec = () => window.CCA_AUDIO_BASE !== null && window.CCA_AUDIO_BASE !== "";
  function recSrc(e) {
    const base = window.CCA_AUDIO_BASE;
    if (base === undefined) return e.rec.src;
    if (!base) return null;
    return base.replace(/\/?$/, "/") + e.rec.src.split("/").pop();
  }
  // Recording: a real audio file, so it keeps playing when the screen locks.
  let aud = null;
  function audio() {
    if (aud) return aud;
    aud = new Audio(); aud.preload = "none";
    aud.addEventListener("timeupdate", () => {
      if (P.mode !== "recorded" || !P.id) return;
      const tm = EP[P.id].rec.t, ct = aud.currentTime;
      let i = 0; while (i + 1 < tm.length && tm[i + 1] <= ct + 0.05) i++;
      if (i !== P.idx) setIdx(i);
    });
    aud.addEventListener("ended", () => { if (P.mode === "recorded") finished(P.tok); });
    aud.addEventListener("pause", () => { if (P.mode === "recorded" && P.playing && !P.paused && !aud.ended) { P.paused = true; paintAll(); } });
    aud.addEventListener("play", () => { if (P.mode === "recorded" && P.paused) { P.paused = false; paintAll(); } });
    aud.addEventListener("error", () => { if (P.mode === "recorded" && P.playing) halt("The recording didn't load. Try another voice source."); });
    if ("mediaSession" in navigator) {
      const ms = navigator.mediaSession;
      const h = (a, f) => { try { ms.setActionHandler(a, f); } catch (e) {} };
      h("play", () => play()); h("pause", () => pause());
      h("seekbackward", () => { aud.currentTime = Math.max(0, aud.currentTime - 15); });
      h("seekforward", () => { aud.currentTime = Math.min(aud.duration || 1e9, aud.currentTime + 15); });
      h("previoustrack", () => step(-1)); h("nexttrack", () => step(1));
    }
    return aud;
  }
  function runRecorded(tok, from) {
    const a = audio(), e = EP[P.id], src = recSrc(e);
    if (!a.src || !a.src.endsWith(src)) { a.src = src; a.preload = "auto"; }
    a.playbackRate = prefs.rate;
    const start = () => { if (tok !== P.tok) return; try { a.currentTime = e.rec.t[from] || 0; } catch (x) {} a.play().catch(() => halt(reasonNote("no_gesture"))); };
    if (a.readyState >= 1) start(); else { a.addEventListener("loadedmetadata", start, { once: true }); a.load(); }
    if ("mediaSession" in navigator && window.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({ title: `${label(P.id)}: ${e.title}`, artist: "Riley and Jordan", album: "CCA Foundations audio" });
  }
  function step(d) { // previous or next turn; in a recording, previous or next episode
    if (!P.id) return;
    if (P.mode === "recorded" && P.playing) {
      const nx = order[order.indexOf(P.id) + d]; if (nx) { load(nx, 0); play(); }
      return;
    }
    let i = P.idx + d; while (P.seq[i] && P.seq[i].pause) i += d;
    if (i >= 0 && i < P.seq.length) jump(i);
  }
  function skip(d) { // one turn back or forward
    if (!P.id) return;
    let i = P.idx + d; while (P.seq[i] && P.seq[i].pause) i += d;
    i = Math.max(0, Math.min(i, P.seq.length - 1));
    if (P.mode === "recorded" && P.playing) { audio().currentTime = EP[P.id].rec.t[i] || 0; setIdx(i); return; }
    jump(i);
  }
  function setRate(r) {
    prefs.rate = r; savePrefs();
    if (tts && tts.setRate) tts.setRate(r).catch(() => {});
    if (aud) aud.playbackRate = r;
    if (P.mode === "device" && P.playing && !P.paused) { const tok = ++P.tok; speechSynthesis.cancel(); runDevice(tok, P.idx); }
    paintAll();
  }
  function setSource(s) {
    prefs.source = s; savePrefs();
    const was = P.playing && !P.paused;
    stopAll(); P.mode = pickSource(P.id);
    if (was) play(); else paintAll();
  }
  function setVoice(which, val) {
    prefs[which] = val; savePrefs();
    if (P.playing && !P.paused && (P.mode === "device" || P.mode === "claude")) jump(P.idx);
    else paintAll();
  }

  // ---------- Player view ----------
  const ICON = {
    play: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 4.5v11l9-5.5z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 4.5h3v11H6zM11 4.5h3v11h-3z" fill="currentColor"/></svg>',
    back: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4.5v11M15.5 4.5 7 10l8.5 5.5z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    fwd: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M16 4.5v11M4.5 4.5 13 10l-8.5 5.5z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    list: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 6h12M4 10h12M4 14h8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    close: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    phones: '<svg viewBox="0 0 20 20" aria-hidden="true" width="16" height="16"><path d="M3.5 12v-2a6.5 6.5 0 0 1 13 0v2" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="2.5" y="11" width="4" height="6" rx="1.5" fill="currentColor"/><rect x="13.5" y="11" width="4" height="6" rx="1.5" fill="currentColor"/></svg>'
  };
  let root = null;
  function build() {
    if (!root) {
      root = document.createElement("div");
      root.className = "player"; root.id = "player"; root.setAttribute("role", "region"); root.setAttribute("aria-label", "Audio lesson player");
      root.innerHTML = `<div class="wrap pl-in">
  <button type="button" class="pl-btn pl-play" data-a="play" aria-label="Play">${ICON.play}</button>
  <button type="button" class="pl-btn pl-back" data-a="back" aria-label="Back one turn" title="Back one turn">${ICON.back}</button>
  <button type="button" class="pl-btn" data-a="fwd" aria-label="Forward one turn" title="Forward one turn">${ICON.fwd}</button>
  <div class="pl-info"><div class="pl-title"></div><div class="pl-line" aria-live="off"></div><div class="pl-prog"><span></span></div></div>
  <button type="button" class="pl-chip" data-a="rate" aria-label="Playback speed" title="Playback speed"></button>
  <button type="button" class="pl-btn" data-a="more" aria-label="Transcript and voice settings" aria-expanded="false" title="Transcript and settings">${ICON.list}</button>
  <button type="button" class="pl-btn" data-a="close" aria-label="Stop and close the player" title="Stop and close">${ICON.close}</button>
</div>
<div class="pl-panel" hidden><div class="wrap"><div class="pl-set"></div><p class="pl-note" hidden></p><ol class="pl-tr"></ol></div></div>`;
      document.body.append(root);
      root.addEventListener("click", e => {
        const b = e.target.closest("[data-a]"); if (!b) return;
        const a = b.dataset.a;
        if (a === "play") P.playing && !P.paused ? pause() : play();
        else if (a === "back") skip(-1);
        else if (a === "fwd") skip(1);
        else if (a === "rate") setRate(RATES[(RATES.indexOf(prefs.rate) + 1) % RATES.length] || 1);
        else if (a === "more") { P.open = !P.open; paintAll(); if (P.open) scrollLine(); }
        else if (a === "close") { stopAll(); P.id = null; P.open = false; paintAll(); }
      });
      root.addEventListener("change", e => {
        const t = e.target;
        if (t.name === "src") setSource(t.value);
        else if (t.name === "next") { prefs.next = t.checked; savePrefs(); }
        else if (["devR", "devJ", "clR", "clJ"].includes(t.name)) setVoice(t.name, t.value);
      });
      root.querySelector(".pl-tr").addEventListener("click", e => { const li = e.target.closest("li[data-i]"); if (li) { const i = Number(li.dataset.i); if (P.playing) jump(i); else { setIdx(i); play(); } } });
      new ResizeObserver(layout).observe(root);
    }
    const tr = root.querySelector(".pl-tr");
    let qn = 0;
    tr.innerHTML = P.seq.map((x, i) => x.pause
      ? `<li class="pause" data-i="${i}"><span class="who"></span><span>Pause: answer out loud</span></li>`
      : `${x.quiz && /^Question 1\./.test(x.t) && !qn++ ? "" : ""}<li data-i="${i}" class="${x.quiz ? "q" : ""}"><span class="who ${x.s === "J" ? "j" : ""}">${HOSTS[x.s] || ""}</span><span>${esc(x.t)}</span></li>`).join("");
  }
  function paintLine() {
    if (!root || !P.id) return;
    const it = P.seq[P.idx] || {};
    root.querySelector(".pl-line").innerHTML = it.pause ? `<span class="pl-who">Your turn</span>Answer out loud…` : `<span class="pl-who ${it.s === "J" ? "j" : ""}">${HOSTS[it.s] || ""}</span>${esc(it.t || "")}`;
    root.querySelector(".pl-prog span").style.width = `${P.seq.length > 1 ? (P.idx / (P.seq.length - 1)) * 100 : 0}%`;
    const tr = root.querySelector(".pl-tr"), prev = tr.querySelector("li.on"), cur = tr.querySelector(`li[data-i="${P.idx}"]`);
    if (prev && prev !== cur) prev.classList.remove("on");
    if (cur) { cur.classList.add("on"); if (P.open && P.playing) scrollLine(); }
    document.querySelectorAll("[data-listen]").forEach(paintButton);
  }
  function scrollLine() {
    const panel = root.querySelector(".pl-panel"), cur = root.querySelector(`.pl-tr li[data-i="${P.idx}"]`);
    if (cur && !panel.hidden) panel.scrollTop = cur.offsetTop - panel.clientHeight / 3;
  }
  function paintAll() {
    document.documentElement.classList.toggle("has-player", !!P.id);
    document.querySelectorAll("[data-listen]").forEach(paintButton);
    document.querySelectorAll("[data-ep-row]").forEach(paintRow);
    if (!root) return;
    root.hidden = !P.id;
    if (!P.id) { layout(); return; }
    const e = EP[P.id], on = P.playing && !P.paused;
    const pb = root.querySelector(".pl-play");
    pb.innerHTML = on ? ICON.pause : ICON.play; pb.setAttribute("aria-label", on ? "Pause" : "Play");
    root.querySelector(".pl-title").textContent = `${label(P.id)} · ${e.title}`;
    root.querySelector(".pl-chip").textContent = `${prefs.rate}×`;
    const more = root.querySelector('[data-a="more"]'), panel = root.querySelector(".pl-panel");
    more.setAttribute("aria-expanded", String(P.open)); panel.hidden = !P.open;
    const src = sources(P.id), devOpts = s => voiceList.map(v => `<option value="${esc(v.voiceURI)}" ${devVoice(s) === v ? "selected" : ""}>${esc(v.name)}</option>`).join("");
    const clOpts = s => CLAUDE_VOICES.map(v => `<option value="${v}" ${clVoice(s) === v ? "selected" : ""}>${v[0].toUpperCase() + v.slice(1)}</option>`).join("");
    root.querySelector(".pl-set").innerHTML = `
<label>Voice source <select name="src">${src.map(([v, l]) => `<option value="${v}" ${P.mode === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
${P.mode === "claude" ? `<label>Riley <select name="clR">${clOpts("R")}</select></label><label>Jordan <select name="clJ">${clOpts("J")}</select></label>` : ""}
${P.mode === "device" && voiceList.length ? `<label>Riley <select name="devR">${devOpts("R")}</select></label><label>Jordan <select name="devJ">${devOpts("J")}</select></label>` : ""}
<label><input type="checkbox" name="next" ${prefs.next ? "checked" : ""}> Play the next episode after this one</label>`;
    const notes = [];
    if (P.note) notes.push(P.note);
    else if (P.mode === "device") notes.push("Your device's built-in voices read this, so how they sound depends on the device. They stop if the screen locks; for the car, pick Recording.");
    else if (P.mode === "recorded") notes.push("The recording uses a basic synthetic voice, but it keeps playing with the screen locked and works with your car's controls.");
    else if (P.mode === "claude") notes.push("Claude's voices stop if you leave the page or lock the screen; for the car, pick Recording.");
    const n = root.querySelector(".pl-note"); n.hidden = !notes.length; n.textContent = notes.join(" ");
    if (P.note && !P.open) { P.open = true; panel.hidden = false; more.setAttribute("aria-expanded", "true"); }
    paintLine(); layout();
  }
  function layout() {
    const tb = document.querySelector(".tabbar");
    const tbh = tb && getComputedStyle(tb).display !== "none" ? tb.offsetHeight : 0;
    if (root) { root.style.bottom = tbh + "px"; root.classList.toggle("over-tabs", tbh > 0); }
    const h = root && !root.hidden ? root.offsetHeight : 0;
    document.documentElement.style.setProperty("--player-h", h + "px");
  }
  window.addEventListener("resize", layout);
  window.addEventListener("hashchange", () => setTimeout(() => { paintAll(); }, 0));

  // ---------- Buttons on lesson pages and the Listen page ----------
  function paintButton(b) {
    const id = b.dataset.listen, on = P.id === id && P.playing && !P.paused;
    b.innerHTML = `${ICON.phones}<span>${on ? "Pause episode" : P.id === id && P.playing ? "Resume episode" : prefs.pos[id] > 0 ? "Resume episode" : "Listen"}</span><span class="listen-min">${minutes(id)} min</span>`;
    b.setAttribute("aria-pressed", String(on));
  }
  function paintRow(r) {
    const id = r.dataset.epRow, b = r.querySelector("[data-ep-play]");
    if (b) { const on = P.id === id && P.playing && !P.paused; b.innerHTML = on ? `${ICON.pause}<span>Pause</span>` : `${ICON.play}<span>${prefs.pos[id] > 0 || (P.id === id && P.playing) ? "Resume" : "Play"}</span>`; }
    r.classList.toggle("cur", P.id === id);
  }
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-listen], [data-ep-play]"); if (b) {
      const id = b.dataset.listen || b.dataset.epPlay;
      if (P.id === id && P.playing && !P.paused) pause(); else play(id);
      return;
    }
    const d = e.target.closest("[data-ep-dl]"); if (d) saveFile(d.dataset.epDl, d);
  });
  async function saveFile(id, btn) {
    const e = EP[id]; if (!e || !e.rec || !downloads) return;
    const old = btn.textContent; btn.disabled = true; btn.textContent = "Preparing…";
    try {
      const blob = await (await fetch(recSrc(e))).blob();
      await downloads.save({ filename: `CCA-F ${label(id)} - ${e.title}.mp3`.replace(/[\\/:*?"<>|]/g, ""), data: blob });
      btn.textContent = "Saved";
    } catch (x) {
      const c = x && x.code;
      btn.textContent = c === "declined" ? old : c === "rate_limited" ? "Try again in a moment" : "Couldn't save";
    }
    setTimeout(() => { btn.disabled = false; btn.textContent = old; }, 2500);
  }

  function button(id) {
    if (!EP[id]) return "";
    return `<button type="button" class="btn ghost small-btn listen-btn" data-listen="${id}" aria-pressed="false"></button>`;
  }
  function view(app) {
    const groups = [["f", "Foundations"], ["m", "Modules"], ["l", "Labs"]];
    const total = order.reduce((n, id) => n + minutes(id), 0);
    app.innerHTML = `<a class="crumb" href="#path">← Study path</a>
<div class="read page-head"><div class="eyebrow">Audio lessons</div><h1>Listen</h1><p>One conversation per chapter between two hosts, Riley and Jordan, ending with a spoken quiz: you get about ${QUIZ_PAUSE} seconds to answer out loud before the answer plays. ${order.length} episodes, about ${Math.round(total / 6) / 10} hours in all.</p></div>
<div class="read panel ep-how"><h3 style="margin:0 0 6px">How to listen</h3>
<ul class="ep-howl">
<li><strong>On a chapter:</strong> press <em>Listen</em> under the title. The player stays at the bottom while you move between steps, and the list button shows the transcript, voices and speed.</li>
${hasRec() ? `<li><strong>In the car or with the screen off:</strong> choose <em>Recording</em> as the voice source. It's a real audio file, so it keeps playing when the screen locks and answers your car's play, pause and skip controls.${downloads ? " You can also save any episode to your device below." : ""}</li>` : ""}
<li><strong>Voices:</strong> ${ttsState === "ready" ? "Claude's own voices read the episodes on this device." : ttsState === "none" ? "your device's built-in voices read the episodes." : "your device's built-in voices read the episodes here; Claude's own voices are used where this page can speak, such as Chrome on a computer."}${hasRec() ? " The recording uses a basic synthetic voice." : ""}</li>
</ul></div>
${groups.map(([k, name]) => { const ids = order.filter(id => id[0] === k); return ids.length ? `<section class="read ep-group"><h2>${name}</h2><div class="ep-list">${ids.map(id => { const m = mod(id), e = EP[id]; return `<div class="ep-row" data-ep-row="${id}">
  <span class="mod-n">${esc(m.n)}</span>
  <span><a class="ep-title" href="#${id}">${esc(e.title)}</a><span class="ep-sub">${esc(m.title)} · ${minutes(id)} min · ${e.quiz ? e.quiz.length : 0}-question quiz</span></span>
  <span class="ep-actions"><button type="button" class="btn small-btn ep-play" data-ep-play="${id}"></button>${downloads && e.rec ? `<button type="button" class="btn ghost small-btn" data-ep-dl="${id}">Save recording</button>` : ""}</span>
</div>`; }).join("")}</div></section>` : ""; }).join("")}`;
    paintAll();
  }
  function refresh() { if (P.id) paintAll(); else { document.querySelectorAll("[data-listen]").forEach(paintButton); document.querySelectorAll("[data-ep-row]").forEach(paintRow); } if (location.hash === "#listen" && document.querySelector(".ep-how")) view(document.getElementById("app")); }

  window.AUDIO = { button, view, minutes, episodes: order };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initCaps, { once: true }); else initCaps();
  // Buttons rendered by the app after this script loads are painted on the next frame.
  new MutationObserver(() => document.querySelectorAll("[data-listen]:empty, [data-ep-play]:empty").forEach(b => b.dataset.listen ? paintButton(b) : paintRow(b.closest("[data-ep-row]")))).observe(document.getElementById("app") || document.body, { childList: true, subtree: true });
})();
