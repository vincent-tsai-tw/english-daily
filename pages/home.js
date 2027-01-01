// The home page of a lesson day: today's minutes and the week at a glance, one button to the next
// round, the three rounds with their sections, and smaller cards for everything else. Nothing here
// counts what the learner owes: no streak, no number of words due (docs/PRODUCT.md).

import * as core from '../core.js?v=0167a0022a';
import { store, library, clock } from '../state.js?v=0167a0022a';
import { today } from '../store.js?v=0167a0022a';
import { h, icon, formatDate, levelTag, showSheet } from '../dom.js?v=0167a0022a';
import { sectionById, suggestionFor, roundLabel, roundMinutes, roundHref } from '../sections.js?v=0167a0022a';
import { notesCard } from '../widgets/notes.js?v=0167a0022a';
import { weeklyCard } from '../widgets/weekly.js?v=0167a0022a';
import { habitCard } from '../widgets/habit.js?v=0167a0022a';

function coachCard(coach) {
  if (!coach?.focus_zh?.length) return null;
  return h('div', { class: 'card coach' },
    h('p', { class: 'coach-head' }, '今天的加強重點'),
    h('ul', {}, coach.focus_zh.map((f) => h('li', {}, f))));
}

function challengeCard(L, allDone) {
  const C = L.challenge;
  if (!C) return null;
  const sub = `${C.reading.title}・${C.listening.title}`;
  if (store.isDone(L.date, 'challenge')) {
    return h('a', { class: 'card challenge done', href: `#/l/${L.date}/challenge` },
      h('strong', {}, icon('check'), `挑戰加練完成（${C.level}）`), h('span', { class: 'muted' }, sub));
  }
  if (!allDone) {
    return h('div', { class: 'card challenge locked' },
      h('strong', {}, icon('lock'), `挑戰加練（${C.level}）`), h('span', { class: 'muted' }, '三輪都做完就會解鎖：比今天高一級的文章和聽力。'));
  }
  return h('a', { class: 'card challenge', href: `#/l/${L.date}/challenge` },
    h('strong', {}, icon('bolt'), `加碼輪：挑戰加練（${C.level}）`), h('span', { class: 'muted' }, `比今天高一級：${sub}`));
}

// One round: its sections with their state; the whole card is the way in, each section too.
function roundCard(L, round, done, suggested) {
  const finished = core.roundDone(round, done);
  const started = round.sections.some((id) => done[id]);
  return h('div', { class: `card round${finished ? ' done' : ''}` },
    h('a', { class: 'round-head', href: roundHref(L.date, round) },
      h('strong', {}, `第 ${round.n} 輪`), h('span', { class: 'round-label' }, roundLabel(round)),
      h('span', { class: 'round-meta' }, finished ? icon('check') : started ? '進行中' : `約 ${roundMinutes(round)} 分`)),
    h('ul', { class: 'section-list' }, round.sections.map((id) => {
      const s = sectionById(id);
      return h('li', {}, h('a', { href: `#/l/${L.date}/${id}`, class: done[id] ? 'done' : '' },
        h('span', { class: 'sec-name' }, s.zh, h('small', {}, s.en), s === suggested?.section ? h('span', { class: 'tag' }, '加強') : null),
        h('span', { class: 'sec-sub' }, s.sub(L)),
        h('span', { class: 'sec-meta' }, done[id] ? icon('check') : `${s.min} 分`)));
    })));
}

function qaBadge(entry) {
  if (!entry.qa) return null;
  return h('button', {
    class: 'qa-badge', type: 'button',
    onclick: (e) => { e.stopPropagation(); showSheet(h('p', { class: 'sheet-word' }, '母語老師審核'), h('div', { class: 'qa-notes' }, entry.qa.split('\n').map((ln) => h('p', {}, ln.replace(/^- /, ''))))); },
  }, icon('check'), '母語老師已審核', ' ›');
}

// With the three rounds done and the day's goal not reached yet: one more round of something else.
function bonusButton(L, isCurrent) {
  const done = h('p', { class: 'done-note' }, icon('check'), '這一課三輪都完成了！');
  const goal = core.goalMinutes(store.state.profile);
  if (!isCurrent || clock.minutesToday() >= goal) return done;
  const challenge = L.challenge && !store.isDone(L.date, 'challenge');
  return [done, h('a', { class: 'btn primary wide start', href: challenge ? `#/l/${L.date}/challenge` : '#/practice' },
    `加碼輪：${challenge ? '挑戰加練' : '自由練習'}`, h('small', {}, challenge ? `比今天高一級的文章和聽力（${L.challenge.level}）` : '聽寫、跟讀、單字、文法、翻譯，題數不限'))];
}

export async function homePage(date) {
  const L = await library.lesson(date);
  const entry = library.entryFor(date);
  const done = store.state.done[date] || {};
  const next = core.nextRound(done);
  const isCurrent = date === library.currentLessonDate();
  const notToday = isCurrent && date !== today();
  const away = core.daysAway(store.state, today());
  const back = isCurrent && away != null && away >= core.WELCOME_BACK_DAYS && !clock.minutesToday();
  const suggested = isCurrent ? suggestionFor(date) : null;
  const pending = store.pendingIds();
  return h('div', { class: 'page' },
    h('p', { class: 'eyebrow' }, levelTag(L.level, entry.coach?.level_change), formatDate(date),
      notToday ? '・今天的新課還沒產生，先練最近一課' : '', isCurrent ? '' : '・過去的課', qaBadge(entry)),
    back ? h('div', { class: 'card welcome' }, h('strong', {}, '歡迎回來！'), h('span', {}, '先做 10 分鐘就好：第 1 輪的熱身、單字和閱讀。')) : null,
    h('h1', { class: 'headline' }, L.theme_zh),
    h('p', { class: 'lede' }, h('strong', {}, `${L.theme}. `), L.summary_zh),
    isCurrent ? habitCard() : null,
    next
      ? h('a', { class: 'btn primary wide start', href: roundHref(date, next) },
        `${next.sections.some((id) => done[id]) ? '繼續' : '開始'}第 ${next.n} 輪`, h('small', {}, `${roundLabel(next)}・約 ${roundMinutes(next)} 分`))
      : bonusButton(L, isCurrent),
    h('p', { class: 'sync-line', id: 'sync-line' }),
    core.ROUNDS.map((r) => roundCard(L, r, done, suggested)),
    h('h2', { class: 'section-title' }, '其他'),
    isCurrent ? coachCard(entry.coach) : null,
    isCurrent ? weeklyCard() : null,
    challengeCard(L, !next),
    !store.state.profile?.t ? h('a', { class: 'card notice', href: '#/goals' },
      h('strong', {}, '告訴老師你的目標和興趣'), h('span', { class: 'muted' }, '花 30 秒選一選，之後的課會更貼近你想用英文的地方。')) : null,
    notesCard(),
    pending.length ? h('a', { class: 'card notice', href: `#/l/${pending[0].split('|')[0]}/speak` },
      h('strong', {}, `口說待補 ${pending.length} 題`), h('span', { class: 'muted' }, '在外面時先默念或打字的題目，方便說話時再用說的補完。')) : null,
    !next ? h('a', { class: 'card notice', href: '#/practice' },
      h('strong', {}, '還想練？自由練習'), h('span', { class: 'muted' }, '聽寫、跟讀、單字、文法、翻譯，從學過的課隨機出題，不限題數。')) : null);
}
