// The six sections of a lesson, grouped into three rounds (core.ROUNDS) that are done in a fixed
// order; the weakest skill is only marked, it no longer jumps the queue.

import * as core from './core.js?v=0167a0022a';
import { store, library } from './state.js?v=0167a0022a';
import { pct } from './dom.js?v=0167a0022a';

const SECTION_INFO = {
  vocab: { zh: '單字', en: 'Vocabulary', min: 4, sub: (L) => `${L.vocab.slice(0, 4).map((v) => v.word).join('、')}…` },
  read: { zh: '閱讀', en: 'Reading', min: 5, sub: (L) => L.reading.title },
  grammar: { zh: '文法', en: 'Grammar', min: 4, sub: (L) => L.grammar.point_zh + (L.grammar.review ? '＋複習' : '') },
  listen: { zh: '聽力', en: 'Listening', min: 5, sub: (L) => L.listening.title },
  speak: { zh: '口說', en: 'Speaking', min: 4, sub: (L) => `跟讀 ${L.speaking.shadowing.length} 句＋回答 ${L.speaking.prompts.length} 題` },
  write: { zh: '寫作', en: 'Writing', min: 6, sub: (L) => `中翻英 ${L.translation.length} 句＋短文寫作` },
};
export const SECTION_IDS = core.SECTION_IDS;
export const SECTIONS = SECTION_IDS.map((id) => ({ id, ...SECTION_INFO[id] }));
export const sectionById = (id) => SECTIONS.find((s) => s.id === id) || null;

// skill -> the section that trains it, from the answer-key table.
const SKILL_SECTION = Object.fromEntries(Object.values(core.ITEMS).filter((i) => i.skill).map((i) => [i.skill, i.section]));

// The section of the weakest skill (from the coach notes, else from the learner's scores), marked
// 加強 on the home page; the order of the rounds does not change for it.
export function suggestedSection(coach, done, results) {
  let skill = coach?.weak_skill;
  let reason = skill ? coach.focus_zh?.find((f) => f.includes(core.SKILL_ZH[skill])) : '';
  if (!skill) {
    const weak = core.weakestSkill(core.skillStats(results).stats);
    if (!weak) return null;
    skill = weak.skill;
    reason = `最近${core.SKILL_ZH[skill]}的正確率 ${pct(weak.acc)}，先練最弱的最有效。`;
  }
  const section = sectionById(SKILL_SECTION[skill]);
  if (!section || section.id === SECTION_IDS[0]) return null; // vocabulary opens the day anyway
  return !done[section.id] ? { section, reason } : null;
}

// Today's suggestion (weakest skill), only for the current lesson.
export function suggestionFor(date) {
  if (date !== library.currentLessonDate()) return null;
  return suggestedSection(library.entryFor(date).coach, store.state.done[date] || {}, store.state.results);
}

// The section to go to after finishing `after`: the next unfinished one in its round, or null
// when that round is finished (its end screen comes next).
export function nextSectionOf(date, after) {
  return sectionById(core.nextInRound(core.roundOf(after), store.state.done[date] || {}, after));
}

// --- Rounds as the learner sees them ------------------------------------------------------------

export const WARMUP_MIN = 1;
export const roundHref = (date, round) => `#/l/${date}/round/${round.n}`;

// What a round contains (熱身＋單字＋閱讀) and how long it takes: its sections' minutes and the warm-up.
export const roundLabel = (round) => [round.warmup ? '熱身' : null, ...round.sections.map((id) => sectionById(id).zh)].filter(Boolean).join('＋');
export const roundMinutes = (round) => round.sections.reduce((n, id) => n + sectionById(id).min, round.warmup ? WARMUP_MIN : 0);

// Where a round continues: the warm-up once a day before round 1, else its next unfinished section;
// null when the round is finished.
export function roundEntry(date, round) {
  if (round.warmup && !store.warmedUp()) return `#/l/${date}/warmup`;
  const next = core.nextInRound(round, store.state.done[date] || {});
  return next ? `#/l/${date}/${next}` : null;
}
