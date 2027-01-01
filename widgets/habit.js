// The day and the week at a glance on the home page: today's minutes against the goal as a ring,
// and the seven days of this week as dots (full: goal reached, half: some practice). The other
// learner's dots load after the page is drawn, only with sync on, and only dots: no words.
// Also the daily reminder: a calendar file per half hour, built by english_daily/reminders.py.

import * as core from '../core.js?v=0167a0022a';
import { store, library, syncer, clock } from '../state.js?v=0167a0022a';
import { today } from '../store.js?v=0167a0022a';
import { h, svg, put, copyText, WEEKDAYS } from '../dom.js?v=0167a0022a';

const RING_R = 26;
const RING_C = 2 * Math.PI * RING_R;

export function todayRing(minutes, goal) {
  const share = Math.min(1, minutes / goal);
  const full = minutes >= goal;
  return h('div', { class: `ring${full ? ' full' : ''}`, role: 'img', 'aria-label': `今天練了 ${minutes} 分鐘，目標 ${goal} 分鐘` },
    svg('svg', { viewBox: '0 0 64 64', 'aria-hidden': 'true' },
      svg('circle', { class: 'ring-track', cx: 32, cy: 32, r: RING_R }),
      share > 0 ? svg('circle', { class: 'ring-fill', cx: 32, cy: 32, r: RING_R, 'stroke-dasharray': `${share * RING_C} ${RING_C}`, transform: 'rotate(-90 32 32)' }) : null),
    h('div', { class: 'ring-text' }, h('strong', {}, `${minutes}`), h('span', {}, `/ ${goal} 分`)));
}

export function weekRow(dots, label) {
  return h('div', { class: 'week-row' },
    h('span', { class: 'week-label' }, label),
    h('ol', { class: 'week-dots', 'aria-label': `${label}這週` }, dots.map(({ day, state }) => h('li', { class: `dot ${state}${day === today() ? ' today' : ''}` },
      h('span', { class: 'dot-mark', 'aria-hidden': 'true' }),
      h('span', { class: 'dot-day' }, WEEKDAYS[new Date(`${day}T12:00:00`).getDay()])))));
}

// Ring, my week and (filled in later) the other learner's week.
export function habitCard() {
  const goal = core.goalMinutes(store.state.profile);
  const minutes = clock.minutesToday();
  const partner = h('div', { class: 'partner-row' });
  fillPartner(partner);
  return h('div', { class: 'card habit' },
    todayRing(minutes, goal),
    h('div', { class: 'habit-side' },
      h('p', { class: 'habit-line' }, minutes >= goal ? '今天的目標達成了' : minutes ? `再 ${goal - minutes} 分鐘達成今天的目標` : `今天的目標：${goal} 分鐘`),
      weekRow(core.weekDots(store.state, goal, today()), '我'),
      partner));
}

async function fillPartner(box) {
  if (store.settings.showPartner === false || !syncer.connected) return;
  const other = library.profiles.find((p) => p.slug !== store.slug);
  if (!other) return;
  try {
    const p = await library.personData(other.slug);
    if (!p.doc) return;
    put(box, weekRow(core.weekDots(p.doc, core.goalMinutes(p.doc.profile), today()), p.name));
  } catch { /* the other learner's week is a bonus: without it the card stays as it is */ }
}

// --- Daily reminder ------------------------------------------------------------------------------

const MAX_REMINDERS = 2;
const icsHref = (time) => `${core.REMINDER_DIR}/${core.reminderFile(time)}`;

// Pick a time (first offer: when the learner usually practises) and add a daily event to the
// calendar. The picked times are kept in the synced `habit` record (at most MAX_REMINDERS).
export function reminderPanel() {
  const saved = store.state.habit?.times || [];
  const select = h('select', { class: 'field', 'aria-label': '每天提醒的時間' }, core.REMINDER_TIMES.map((t) => h('option', { value: t }, t)));
  select.value = saved[0] || core.usualTime(store.state) || '21:00';
  const add = h('a', {
    class: 'btn primary', href: icsHref(select.value),
    onclick: () => store.setReminders([select.value, ...saved.filter((t) => t !== select.value)].slice(0, MAX_REMINDERS)),
  }, '加到行事曆');
  select.addEventListener('change', () => { add.href = icsHref(select.value); });
  const goal = core.goalMinutes(store.state.profile);
  const manual = () => copyText(`每天 ${select.value} 提醒自己：English Daily 練 ${goal} 分鐘 ${location.origin}${location.pathname}?${core.CALENDAR_MARK}`, '已複製，貼到行事曆或提醒事項的備註。');
  return h('div', { class: 'reminder' },
    h('div', { class: 'row' }, select, add),
    saved.length ? h('p', { class: 'muted' }, `選過的提醒時間：每天 ${saved.join('、')}`) : null,
    h('p', { class: 'muted' }, '會打開行事曆的「加入」畫面，之後每天這個時間提醒你。提醒裡的連結會用 Safari 打開；平常用主畫面的 English Daily 的話，看到提醒直接打開它就好。按了沒反應時，用 Safari 打開這個網站再按一次，或',
      h('button', { class: 'btn subtle inline', type: 'button', onclick: manual }, '複製提醒內容'), '自己加。'));
}

export function reminderCard() {
  return h('div', { class: 'card reminder-card' },
    h('p', { class: 'coach-head' }, '每天固定時間練，最容易持續'),
    h('p', { class: 'muted' }, '選一個你通常有空的時間，讓行事曆每天提醒你。'),
    reminderPanel());
}
