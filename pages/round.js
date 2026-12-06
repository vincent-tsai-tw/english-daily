// The three rounds of a lesson (core.ROUNDS): the warm-up that opens round 1, and the screen at
// the end of each round, where stopping is as easy as going on. After the third round it becomes
// the day's summary, with a way to tell the other learner.

import * as core from '../core.js?v=0167a0022a';
import { store, library, clock } from '../state.js?v=0167a0022a';
import { today } from '../store.js?v=0167a0022a';
import { h, put, icon, stat, copyText, formatDate, randomItem } from '../dom.js?v=0167a0022a';
import { redirect } from '../nav.js?v=0167a0022a';
import { sectionById, roundLabel, roundMinutes, roundHref, roundEntry } from '../sections.js?v=0167a0022a';
import { sayBtn } from '../widgets/audio.js?v=0167a0022a';
import { recognizeCard, mistakeCard } from '../widgets/flashcard.js?v=0167a0022a';
import { reminderCard } from '../widgets/habit.js?v=0167a0022a';
import { updateBadge } from './shell.js?v=0167a0022a';

const forward = (hash) => { redirect(hash); return h('div', { class: 'page' }); };

export async function roundPage(date, n) {
  const round = core.roundByN(n);
  if (!round) throw new Error('找不到這一輪');
  const L = await library.lesson(date);
  const done = store.state.done[date] || {};
  if (!core.roundDone(round, done)) return forward(roundEntry(date, round));
  const rec = store.round(date, round.n) || store.round(date, round.n, core.addDays(today(), -1));
  const score = core.roundScore(store.state.results[date], round.sections);
  const after = core.nextRound(done);
  const minutes = typeof rec?.sec === 'number' ? Math.max(1, Math.round(rec.sec / 60)) : null;
  const choose = (next) => store.chooseAfterRound(date, round.n, next);
  return h('div', { class: 'page round-end' },
    h('p', { class: 'eyebrow' }, formatDate(date), `・第 ${round.n} 輪完成`),
    h('h1', { class: 'headline' }, after ? `第 ${round.n} 輪完成` : '今天三輪都完成了'),
    h('div', { class: 'stats three' },
      stat(minutes ? `${minutes}` : '—', '這一輪分鐘'),
      stat(score.total ? `${score.right}/${score.total}` : '—', '答對'),
      stat(`${clock.minutesToday()}`, '今天分鐘')),
    idiomCard(L),
    after ? null : daySummary(L),
    after
      ? h('div', { class: 'row two' },
        h('a', { class: 'btn primary', href: roundHref(date, after), onclick: () => choose('continue') }, `繼續第 ${after.n} 輪`, h('small', {}, `${roundLabel(after)}・約 ${roundMinutes(after)} 分`)),
        h('a', { class: 'btn', href: `#/l/${date}`, onclick: () => choose('later') }, '先到這裡', h('small', {}, '晚點再回來')))
      : h('div', { class: 'row two' },
        L.challenge ? h('a', { class: 'btn', href: `#/l/${date}/challenge` }, '挑戰加練', h('small', {}, `比今天高一級（${L.challenge.level}）`)) : null,
        h('a', { class: 'btn', href: `#/l/${date}` }, '回首頁', h('small', {}, '明天見'))),
    store.state.habit?.times?.length ? null : reminderCard());
}

// One idiom from the lesson's challenge glossary the learner has not saved yet, to keep.
function idiomCard(L) {
  const saved = (g) => Boolean(store.state.words[core.wkey(g.word)]);
  const pick = randomItem((L.challenge?.glossary || []).filter((g) => !saved(g)));
  if (!pick) return null;
  const add = h('button', {
    class: 'btn subtle', type: 'button',
    onclick: () => { store.addWord({ word: pick.word, zh: pick.zh, definition: pick.definition || '' }); add.disabled = true; add.textContent = '已加入單字本'; updateBadge(); },
  }, '加入我的單字本');
  return h('div', { class: 'card idiom' },
    h('p', { class: 'coach-head' }, '道地說法'),
    h('div', { class: 'vocab-head' }, h('h3', { class: 'word' }, pick.word), sayBtn(pick.word)),
    h('p', { class: 'zh' }, pick.zh),
    pick.definition ? h('p', { class: 'def' }, pick.definition) : null,
    add);
}

// The day in one card, and a message for the other learner.
function daySummary(L) {
  const words = L.vocab.map((v) => v.word);
  const share = async () => {
    const text = `我今天在 English Daily 練了 ${clock.minutesToday()} 分鐘，三輪都完成了：${L.theme_zh}（文法：${L.grammar.point_zh}；單字：${words.slice(0, 4).join('、')}…）`;
    if (navigator.share) {
      try { await navigator.share({ text }); store.logShare(); } catch { /* closed without sending */ }
      return;
    }
    await copyText(text, '已複製，貼給對方吧。');
    store.logShare();
  };
  return h('div', { class: 'card summary' },
    h('p', { class: 'coach-head' }, '今天學到的'),
    h('p', {}, h('strong', {}, '文法：'), L.grammar.point_zh),
    h('p', {}, h('strong', {}, '單字：'), words.join('、')),
    h('button', { class: 'btn primary wide', type: 'button', onclick: share }, icon('send'), '告訴夥伴'));
}

// The warm-up: up to four word cards due longest and the oldest open mistake, then round 1.
export async function warmupPage(date) {
  const round = core.ROUNDS[0];
  let practised = 0; // cards graded and the mistake answered
  const next = () => {
    store.finishWarmup(practised);
    updateBadge();
    redirect(roundEntry(date, round) || roundHref(date, round));
  };
  if (store.warmedUp()) return forward(roundEntry(date, round) || roundHref(date, round));
  const { cards, mistake } = core.warmupItems(library.reviewQueue(), store.activeMistakes());
  // The mistake's lesson may be gone from the offline copy: the warm-up then goes on without it.
  const mistakeItem = mistake
    ? await library.lesson(mistake.date).then((M) => core.itemOf(M, `${mistake.kind}.${mistake.i}`)).catch(() => null)
    : null;
  const total = cards.length + (mistakeItem ? 1 : 0);
  if (!total) { next(); return h('div', { class: 'page' }); }
  store.startRound(date, round.n, clock.secondsToday());
  const stage = h('div', { class: 'stage' });
  const skip = h('button', { class: 'btn subtle', type: 'button', onclick: next }, '跳過熱身');
  let pos = 0;
  const head = () => h('p', { class: 'muted' }, `熱身 ${pos + 1} / ${total}`);
  const show = () => {
    if (pos < cards.length) {
      put(stage, recognizeCard(cards[pos], (item, g) => { store.gradeWord(item.v.word, g); practised += 1; pos += 1; show(); }, head()));
      return;
    }
    if (pos === cards.length && mistakeItem) {
      const on = h('button', { class: 'btn primary wide', type: 'button', hidden: true, onclick: () => { pos += 1; show(); } }, '下一步');
      put(stage, h('div', { class: 'flash' }, head(), h('p', { class: 'eyebrow' }, '之前答錯的題目'),
        mistakeCard(mistake, mistakeItem, () => { if (on.hidden) practised += 1; on.hidden = false; }), on));
      return;
    }
    skip.hidden = true;
    const first = core.nextInRound(round, store.state.done[date] || {});
    put(stage, h('div', { class: 'flash' }, h('p', { class: 'done-note' }, icon('check'), '熱身完成'),
      h('button', { class: 'btn primary wide', type: 'button', onclick: next }, first ? `開始：${sectionById(first).zh}` : '繼續')));
  };
  show();
  return h('div', { class: 'page' },
    h('nav', { class: 'crumbs' }, h('a', { href: `#/l/${date}` }, `‹ ${formatDate(date)}`), h('span', {}, '第 1 輪・熱身')),
    h('p', { class: 'eyebrow' }, '熱身・Warm-up'),
    h('h1', { class: 'title' }, '先熱身一下'),
    h('p', { class: 'lede' }, '快到期的單字和一題之前答錯的題目，一兩分鐘就好。'),
    stage,
    h('p', { class: 'center' }, skip));
}
