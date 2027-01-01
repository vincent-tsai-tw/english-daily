// One word card of the spaced review (the word, then its meaning and the four grade buttons) and
// one mistake to answer again. Used by the review page and by the warm-up at the start of round 1.

import * as core from '../core.js?v=0167a0022a';
import { store } from '../state.js?v=0167a0022a';
import { today } from '../store.js?v=0167a0022a';
import { h, formatDate, toast } from '../dom.js?v=0167a0022a';
import { sayBtn } from './audio.js?v=0167a0022a';
import { exercise } from './questions.js?v=0167a0022a';

const GRADE_LABELS = ['忘了', '有點難', '記得', '太簡單'];

// The four grade buttons; each shows when the word comes back. `suggested` highlights one.
export function gradeButtons(item, onGrade, suggested = null) {
  const card = store.card(item.v.word);
  return h('div', { class: 'grades' }, GRADE_LABELS.map((label, g) => {
    const days = core.schedule(card, g, today()).interval;
    return h('button', {
      type: 'button', class: `grade g${g}${suggested === g ? ' suggested' : ''}`, onclick: () => onGrade(item, g),
    }, h('strong', {}, label), h('small', {}, days ? `${days} 天後` : '等等再看'));
  }));
}

// Look at the word, think of its meaning, reveal, grade. `head` goes above the word (progress).
export function recognizeCard(item, onGrade, head = null) {
  const v = item.v;
  const back = h('div', { class: 'back', hidden: true },
    h('p', { class: 'zh-big' }, v.zh), h('p', { class: 'def' }, v.definition),
    v.example ? h('p', { class: 'example' }, v.example, ' ', sayBtn(v.example)) : null,
    v.example_zh ? h('p', { class: 'zh-sub' }, v.example_zh) : null,
    gradeButtons(item, onGrade));
  const reveal = h('button', { class: 'btn primary wide', type: 'button', onclick: () => { back.hidden = false; reveal.hidden = true; } }, '顯示答案');
  return h('div', { class: 'flash' }, head, item.isNew ? h('span', { class: 'tag' }, '新字') : null,
    h('h2', { class: 'flash-word' }, v.word), v.pos || v.ipa ? h('p', { class: 'meta' }, `${v.pos || ''}　${v.ipa || ''}`) : null,
    h('div', { class: 'row center' }, sayBtn(v.word, '發音')), reveal, back);
}

// A question answered wrong before (`m` from the mistake list, `item` the question itself), asked
// again: right takes it off the list. `onAnswered(ok)` runs after each answer.
export function mistakeCard(m, item, onAnswered = () => {}) {
  let value = null;
  return h('div', { class: 'mistake' },
    h('p', { class: 'muted' }, `${formatDate(m.date)}・${core.ITEMS[m.kind]?.zh || m.kind}`),
    exercise(item, { get: () => value, set: (v) => { value = v; } }, (ok) => {
      store.recordMistake(m, ok);
      if (ok) toast('答對了，已從錯題移除。');
      onAnswered(ok);
    }));
}
