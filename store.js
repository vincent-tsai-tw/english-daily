// The learner's progress on this device. One Store owns the state document (answers, scores,
// word cards, notes, settings), persists it to localStorage under one key per learner and exposes
// the few named operations the pages use. Cross-device merging is in sync.js; the document's
// shape and merge rules are in core.js.

import * as core from './core.js?v=0167a0022a';

const ME_KEY = 'english-daily:me';
const DEVICE_KEY = 'english-daily:device';
const CAL_PENDING_KEY = 'english-daily:cal-pending'; // a reminder opened the app before a learner was chosen // a random id per device: its own cells in time/opens/shares
const LEGACY_KEY = 'english-daily:v1'; // progress from before profiles: it belonged to the first learner
export const DEFAULT_SETTINGS = { quiet: false, rate: 1, voice: '', newPerDay: 10, reviewMode: 'recognize', practiceMode: 'dict', showPartner: true };

export const now = () => Date.now();
export const today = () => core.localDate();
export const wkey = core.wkey;
export const isWeak = (card) => core.isWeakCard(card);
export const keyFor = (slug) => `english-daily:v1:${slug}`; // one progress document per learner

// localStorage can be missing or blocked (private mode): every access degrades to memory only.
export function readJSON(key, fallback = null) {
  try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; }
}
export function writeJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ }
}
export function readText(key) {
  try { return localStorage.getItem(key) || ''; } catch { return ''; }
}
export function writeText(key, value) {
  try { localStorage.setItem(key, value); } catch { /* storage blocked */ }
}
export function removeKey(key) {
  try { localStorage.removeItem(key); } catch { /* storage blocked */ }
}

// This device's id, made once. Several devices of one learner each count their own practice time.
export function deviceId() {
  let id = readText(DEVICE_KEY);
  if (!id) { id = Math.random().toString(36).slice(2, 10); writeText(DEVICE_KEY, id); }
  return id;
}

export const freshState = () => ({ ...core.migrateState({}), settings: { ...DEFAULT_SETTINGS } });
export const withSettings = (raw) => ({ ...core.migrateState(raw), settings: { ...DEFAULT_SETTINGS, ...(raw.settings || {}) } });

export class Store {
  constructor() {
    this.me = readJSON(ME_KEY);
    this.state = this.me ? this.loadState() : freshState();
    this.dirty = false; // changed since the last successful sync
    this.onSave = () => {}; // set by the app: schedule a sync
    this.onAnswer = () => {}; // set by the app: repaint the unanswered markers
  }

  get slug() { return this.me?.slug; }
  get settings() { return this.state.settings; }
  get key() { return keyFor(this.me.slug); }

  loadState() {
    const raw = readJSON(this.key);
    return raw && typeof raw === 'object' ? withSettings(raw) : freshState();
  }

  // Settings changes use persist(): they never sync. Learner progress uses save().
  persist() { if (this.me) writeJSON(this.key, this.state); }

  save() {
    this.saveLocal();
    this.onSave();
  }

  // Keep a change on the device and mark it for the next sync without asking for one now
  // (practice time and opens change every few seconds).
  saveLocal() {
    this.persist();
    this.dirty = true;
  }

  replaceState(state) {
    this.state = state;
  }

  // Apply a merged document from the gist without losing anything typed meanwhile.
  merge(doc) {
    Object.assign(this.state, doc);
    this.persist();
  }

  touch() { this.state.activity[today()] = true; }

  // Settings stay on this device: persisted, never synced.
  setSetting(key, value) {
    this.state.settings[key] = value;
    this.persist();
  }

  // Goals, interests and minutes a day: stamped so devices merge on the newest save.
  setProfile({ goals = [], interests = [], minutes }) {
    this.state.profile = { goals, interests, minutes, t: now() };
    this.touch();
    this.save();
  }

  // --- Profiles -------------------------------------------------------------------------------

  choose(profile, firstSlug) {
    this.me = { slug: profile.slug, name: profile.name };
    writeJSON(ME_KEY, this.me);
    try {
      const legacy = localStorage.getItem(LEGACY_KEY);
      if (legacy && profile.slug === firstSlug && !localStorage.getItem(this.key)) {
        localStorage.setItem(this.key, legacy);
        localStorage.removeItem(LEGACY_KEY);
      }
    } catch { /* storage blocked */ }
    this.state = this.loadState();
    this.dirty = false;
  }

  signOut() {
    this.me = null;
    removeKey(ME_KEY);
    this.state = freshState();
    this.dirty = false;
  }

  // --- Answers and scores ---------------------------------------------------------------------

  ans(date, key) { return this.state.answers[date]?.[key]?.v; }

  answered(date, key) {
    const v = this.ans(date, key);
    return v != null && v !== '';
  }

  // The recorded score (0..1) of an answer, or undefined when it has none.
  score(date, key) { return this.state.results[date]?.[key]?.s; }

  // Store an answer; `score` (0..1) also records a result that progress analysis uses.
  setAns(date, key, value, score) {
    (this.state.answers[date] ||= {})[key] = { v: value, t: now() };
    if (typeof score === 'number' && Number.isFinite(score)) {
      (this.state.results[date] ||= {})[key] = { s: Math.round(score * 1000) / 1000, t: now() };
    }
    this.touch();
    this.save();
    this.onAnswer();
  }

  answerStore(date, key) {
    return {
      get: () => this.ans(date, key),
      set: (value, ok) => this.setAns(date, key, value, ok == null ? undefined : ok ? 1 : 0),
    };
  }

  // The same pair for answers that carry their own score (dictation, translation).
  scoredStore(date, key) {
    return { get: () => this.ans(date, key), set: (value, score) => this.setAns(date, key, value, score) };
  }

  activeMistakes() {
    return Object.values(this.state.mistakes).filter((m) => !m.fixed).sort((a, b) => a.t - b.t);
  }

  recordMistake(m, correct) {
    const id = `${m.date}|${m.kind}|${m.i}`;
    const cur = this.state.mistakes[id];
    if (!correct && (!cur || cur.fixed)) this.state.mistakes[id] = { date: m.date, kind: m.kind, i: m.i, t: now(), fixed: false };
    else if (correct && cur && !cur.fixed) this.state.mistakes[id] = { ...cur, t: now(), fixed: true };
    else return;
    this.save();
  }

  // --- Speaking left for later ----------------------------------------------------------------

  pendingIds() {
    return Object.entries(this.state.pending).filter(([, p]) => !p.done).map(([id]) => id).sort();
  }

  addPending(id) {
    if (this.state.pending[id] && !this.state.pending[id].done) return;
    this.state.pending[id] = { t: now(), done: false };
    this.save();
  }

  removePending(id) {
    if (!this.state.pending[id] || this.state.pending[id].done) return;
    this.state.pending[id] = { t: now(), done: true };
    this.save();
  }

  // --- Word cards, sections, practice ---------------------------------------------------------

  card(word) { return this.state.srs[wkey(word)]; }
  setCard(word, card) { this.state.srs[wkey(word)] = { ...card, t: now() }; }

  // A word saved from the dictionary joins the deck and tomorrow's review.
  addWord(entry) {
    const key = wkey(entry.word);
    this.state.words[key] = { ...entry, date: today(), t: now() };
    if (!this.state.srs[key]) this.setCard(entry.word, { ...core.newCard(today()), due: core.addDays(today(), 1) });
    this.touch();
    this.save();
  }

  // A word answered wrong outside the review comes back in today's review. With `create`, a
  // word that has no card yet (its lesson's word section was never finished) gets one.
  relearn(word, create = false) {
    const card = this.card(word);
    if (card ? card.due <= today() : !create) return false;
    this.setCard(word, { ...(card || core.newCard(today())), due: today() });
    this.save();
    return true;
  }

  // Scores computed later for answers that had none (see core.scoreAnswers).
  addResults(date, scores) {
    const res = (this.state.results[date] ||= {});
    const answers = this.state.answers[date] || {};
    let added = 0;
    for (const [key, s] of Object.entries(scores)) {
      if (res[key]) continue;
      res[key] = { s: Math.round(s * 1000) / 1000, t: answers[key]?.t || 0 };
      added += 1;
    }
    if (added) this.save();
    return added;
  }

  // One word reviewed with a grade (core.GRADE): its next date, and today's review count.
  gradeWord(word, grade, { isNew = false } = {}) {
    const t = today();
    const introduced = isNew && !this.card(word) ? 1 : 0;
    this.setCard(word, core.schedule(this.card(word), grade, t));
    this.logReview(t, { reviewed: 1, introduced });
    this.save();
  }

  // Today's review counters, read fresh each time: a sync may replace the reviewLog object.
  reviewLog(date) { return this.state.reviewLog[date] || { reviewed: 0, introduced: 0 }; }

  logReview(date, { reviewed = 0, introduced = 0 }) {
    const cur = this.reviewLog(date);
    this.state.reviewLog[date] = { reviewed: cur.reviewed + reviewed, introduced: cur.introduced + introduced };
    this.touch();
  }

  isDone(date, id) { return Boolean(this.state.done[date]?.[id]); }

  markDone(date, id) {
    (this.state.done[date] ||= {})[id] = now();
    this.touch();
  }

  logPractice(mode, ok) {
    const day = (this.state.practice[today()] ||= {});
    const [right, total] = day[mode] || [0, 0];
    day[mode] = [right + (ok ? 1 : 0), total + 1];
    this.touch();
    this.save();
  }

  // --- Weekly review test (the record's shape is in core.js) -----------------------------------

  // Read fresh each time: a sync may replace the weekly object.
  weekly(week) { return this.state.weekly[week] || null; }

  // Fix the questions of a week's test; a test that already started keeps its own.
  startWeekly(week, plan) {
    if (this.state.weekly[week]) return;
    this.state.weekly[week] = { week, started: now(), t: now(), plan, items: {} };
    this.touch();
    this.save();
  }

  // A {get, set} pair for one question of a test. `score` is right/wrong or 0..1. An answer is
  // final once given and nothing changes after the test is handed in: `set` returns whether the
  // answer was taken. A taken answer to a question (`mistake`: {date, kind, i}) updates the
  // mistake list like a lesson answer does, and a word answered wrong (`word`) comes back in
  // today's review. The mistake is filed under the lesson's own answer key, so 錯題重練 asks the
  // lesson's form of a word and a right answer here clears a mistake made on the lesson day.
  weeklyStore(week, ref, { mistake, word } = {}) {
    return {
      get: () => this.weekly(week)?.items?.[ref]?.v,
      set: (value, score) => {
        const record = this.weekly(week);
        if (!record || record.done || record.items[ref]) return false;
        const s = typeof score === 'boolean' ? Number(score) : score;
        const scored = typeof s === 'number' && Number.isFinite(s);
        record.items[ref] = { v: value, t: now(), ...(scored ? { s: Math.round(s * 1000) / 1000 } : {}) };
        record.t = now();
        if (mistake && scored) this.recordMistake(mistake, s === 1);
        if (word && scored && s < 1) this.relearn(word, true);
        this.touch();
        this.save();
        return true;
      },
    };
  }

  finishWeekly(week) {
    const record = this.weekly(week);
    if (!record || record.done) return;
    record.done = now();
    record.t = record.done;
    this.touch();
    this.save();
  }

  // --- Notes to the teacher -------------------------------------------------------------------

  addNote(text, skill) {
    const id = `${now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    this.state.notes[id] = { id, t: now(), text, ...(skill ? { skill } : {}) };
    this.touch();
    this.save();
  }

  setNoteClosed(id, closed) {
    const n = this.state.notes[id];
    if (!n) return;
    const { closed: _was, ...rest } = n;
    this.state.notes[id] = closed ? { ...rest, t: now(), closed: now() } : { ...rest, t: now() };
    this.save();
  }

  // --- Daily habit: practice time, opens, rounds, shares, reminders -----------------------------
  // The records' shapes are documented in core.js ("Daily habit"). Time and opens change every few
  // seconds: they are kept on the device at once and go to the gist with the next sync.

  addPracticeTime(seconds, { newSitting }) {
    if (!this.me) return;
    const day = today();
    const dev = deviceId();
    const cur = this.state.time[day]?.[dev] || { sec: 0, sittings: 0 };
    (this.state.time[day] ||= {})[dev] = { sec: cur.sec + seconds, sittings: cur.sittings + (newSitting || !cur.sittings ? 1 : 0), t: now() };
    this.touch(); // a day with clock time is an active day (ProgressDoc.last_active, context.py's skip rule)
    this.saveLocal();
  }

  recordOpen({ fromCalendar = false } = {}) {
    if (!this.me) {
      if (fromCalendar) writeText(CAL_PENDING_KEY, today());
      return;
    }
    if (readText(CAL_PENDING_KEY) === today()) fromCalendar = true; // counted for the learner chosen next
    removeKey(CAL_PENDING_KEY);
    const day = today();
    const dev = deviceId();
    const cur = this.state.opens[day]?.[dev] || { n: 0, cal: 0, first: now() };
    (this.state.opens[day] ||= {})[dev] = { ...cur, n: cur.n + 1, cal: cur.cal + (fromCalendar ? 1 : 0), last: now(), t: now() };
    this.saveLocal();
  }

  round(lessonDate, n, day = today()) { return this.state.rounds[day]?.[`${lessonDate}|r${n}`] || null; }

  // The day a round in progress started on: today, or yesterday for one begun before midnight
  // and not finished (Vincent often practises past midnight). Null if neither.
  roundDay(lessonDate, n, day = today()) {
    if (this.round(lessonDate, n, day)) return day;
    const before = core.addDays(day, -1);
    const r = this.round(lessonDate, n, before);
    return r && !r.end ? before : null;
  }

  // A round starts once: the first time one of its sections (or the warm-up) opens, unless it is
  // already under way since yesterday. `secondsNow` is the day's practice seconds so far.
  startRound(lessonDate, n, secondsNow, day = today()) {
    if (this.roundDay(lessonDate, n, day)) return;
    this.setRound(lessonDate, n, { start: now(), base: secondsNow }, day);
  }

  // A started round ends once, in the record of the day it started: its length is the practice
  // seconds since then. `secondsOn(day)` gives a day's practice seconds (PracticeClock.secondsOn).
  endRound(lessonDate, n, secondsOn, day = today()) {
    const from = this.roundDay(lessonDate, n, day);
    const r = from && this.round(lessonDate, n, from);
    if (!r || r.end) return;
    const spent = from === day ? secondsOn(day) - r.base : secondsOn(from) - r.base + secondsOn(day);
    this.setRound(lessonDate, n, { end: now(), ...(typeof r.base === 'number' ? { sec: Math.max(0, Math.round(spent)) } : {}) }, from);
  }

  // What the learner chose on a round's end screen: "continue" or "later". Only a round finished
  // today or since yesterday takes it; revisiting an old end screen records nothing.
  chooseAfterRound(lessonDate, n, next, day = today()) {
    const from = [day, core.addDays(day, -1)].find((d) => this.round(lessonDate, n, d)?.end);
    if (from) this.setRound(lessonDate, n, { next }, from);
  }

  setRound(lessonDate, n, fields, day = today()) {
    const key = `${lessonDate}|r${n}`;
    const cur = this.state.rounds[day]?.[key] || {};
    (this.state.rounds[day] ||= {})[key] = { ...cur, ...fields, t: now() };
    this.save();
  }

  warmedUp(day = today()) { return Boolean(this.state.rounds[day]?.warmup); }

  // `items`: cards graded plus the mistake answered (0 when skipped or there was nothing to do).
  finishWarmup(items = 0) {
    (this.state.rounds[today()] ||= {}).warmup = { end: now(), items, t: now() };
    this.touch();
    this.save();
  }

  logShare() {
    const day = today();
    const dev = deviceId();
    const n = this.state.shares[day]?.[dev]?.n || 0;
    (this.state.shares[day] ||= {})[dev] = { n: n + 1, t: now() };
    this.save();
  }

  setReminders(times) {
    this.state.habit = { ...this.state.habit, times, t: now() };
    this.save();
  }
}
