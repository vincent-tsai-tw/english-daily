// Real practice time and app opens, for the today ring on the home page and for the experiment
// log (docs/EXPERIMENTS.md). The clock runs while a practice page is in front and the learner
// did something (a tap, a key, sound playing) within IDLE_AFTER_MS; a pause longer than
// core.SESSION_GAP_MS starts a new sitting. The counts live in the synced `time` and `opens`
// fields, one cell per device (Store.addPracticeTime, Store.recordOpen).

import * as core from './core.js?v=0167a0022a';
import { today } from './store.js?v=0167a0022a';

export const TICK_MS = 5000;
export const IDLE_AFTER_MS = 90 * 1000; // no tap, key or sound for this long: the clock stops
export const REOPEN_AFTER_MS = 5 * 60 * 1000; // hidden this long: coming back counts as a new open
const FLUSH_EVERY = 6; // ticks between writes to the device (30 s)

export class PracticeClock {
  // `isPractice()`: the page in front is a practice page. `busy()`: sound or a recording is
  // running, which counts as doing something even without taps.
  constructor(store, { isPractice, busy = () => false }) {
    this.store = store;
    this.isPractice = isPractice;
    this.busy = busy;
    this.lastInput = 0;
    this.lastCounted = 0;
    this.pending = 0; // seconds counted since the last write
    this.slug = null; // whose seconds `pending` holds: never written into another learner's file
    this.newSitting = false;
    this.ticks = 0;
    this.hiddenAt = 0;
  }

  start({ fromCalendar = false } = {}) {
    const poke = () => { this.lastInput = Date.now(); };
    for (const type of ['pointerdown', 'keydown', 'input']) document.addEventListener(type, poke, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.hiddenAt = Date.now();
        this.flush();
      } else if (this.hiddenAt && Date.now() - this.hiddenAt >= REOPEN_AFTER_MS) {
        this.store.recordOpen();
      }
    });
    setInterval(() => this.tick(), TICK_MS);
    this.store.recordOpen({ fromCalendar });
  }

  tick() {
    const now = Date.now();
    if (this.busy()) this.lastInput = now;
    const active = document.visibilityState === 'visible' && this.store.me && this.isPractice() && now - this.lastInput <= IDLE_AFTER_MS;
    if (active && this.store.slug !== this.slug) this.drop(); // the profile was switched
    if (active) {
      this.slug = this.store.slug;
      if (!this.lastCounted || now - this.lastCounted > core.SESSION_GAP_MS) this.newSitting = true;
      this.pending += TICK_MS / 1000;
      this.lastCounted = now;
    }
    this.ticks += 1;
    if (this.ticks % FLUSH_EVERY === 0) this.flush();
  }

  flush() {
    if (!this.pending) return;
    if (!this.store.me || this.store.slug !== this.slug) { this.drop(); return; }
    this.store.addPracticeTime(this.pending, { newSitting: this.newSitting });
    this.pending = 0;
    this.newSitting = false;
  }

  drop() {
    this.pending = 0;
    this.lastCounted = 0;
    this.newSitting = false;
  }

  // Today's practice, including seconds counted but not written yet: the clock's seconds (round
  // lengths) and the minutes the home page and the day's summary show (core.minutesOn).
  secondsOn(day) { return core.measuredSeconds(this.store.state, day) + (day === today() ? this.pending : 0); }
  secondsToday() { return this.secondsOn(today()); }
  minutesToday() { return core.minutesOn(this.store.state, today(), this.pending); }
}
