/**
 * hubApi.js — ProjectDaily 허브(/ProjectDaily/)가 이 게임 카드를 그릴 때 쓰는 모듈. DOM은 건드리지 않는다.
 * 허브는 이 게임의 저장 형식을 모른다 — 카드 정보 · 오늘 상태 · 달력 · 통계 · 공유 문구를 전부 여기서 받는다.
 * 계산은 게임 통계창과 같은 것(storage · share)을 그대로 쓴다.
 *
 * 모든 게임이 같은 모양: meta · statsKey · status · calendar · stats · calendarShareText · todayShareText
 */
import { dateStrKST } from './daily/dateUtil.js';
import { summarize, loadProgress, loadStats, STATS_KEY, distBuckets } from './daily/storage.js';
import { buildCalendarShareText, buildShareText, shareTitle } from './daily/share.js';
import { computeState, parsePuzzle } from './game/game.js';
import { MODES, MODE_IDS, modeOf } from './game/modes.js';

/**
 * 허브 카드 정보
 * - modes: 지난 퍼즐 · 통계 모드 탭 ([id, 이름])
 * - dailies: 오늘의 퍼즐 카드 — open = 이 게임 랜딩 버튼 id (허브가 ?open=<id>로 연다)
 * - free: 허브 카드 안에서 고르는 자유 연습 모드 (?free=<mode>)
 */
export const meta = {
  title: '데일리 워드십',
  icon: '🚢',
  firstDate: '2026-09-23',
  modes: MODE_IDS.map((id) => [id, MODES[id].label]),
  dailies: MODE_IDS.map((id) => ({
    mode: id,
    open: id === 'standard' ? 'btn-daily-play' : `btn-daily-play-${id}`,
    desc: MODES[id].desc,
  })),
  // 자유 연습 익스텐디드는 기믹을 매번 무작위로 고른다
  free: MODE_IDS.map((id) => ({
    mode: id,
    desc: id === 'extended' ? `무작위 기믹 2개 · 추측 ${MODES.extended.maxGuesses}번` : MODES[id].desc,
  })),
};

/** 모드별 통계 저장 키 — 값은 { results: { [날짜]: { status, … } } } (허브 홈 · 농장이 끝낸 판을 셀 때) */
export const statsKey = (mode) => STATS_KEY(mode);

/** 그날 그 모드의 상태 배지 — kind: 'new' | 'playing' | 'solved' | 'failed' */
export function status(date, modeId) {
  const r = loadStats(modeId).results[date];
  if (r?.status === 'solved') return { text: '성공', kind: 'solved' };
  if (r?.status === 'failed') return { text: '실패', kind: 'failed' };
  const p = loadProgress(date, modeId);
  // used = 벌점 포함 쓴 추측 수 (익스텐디드 '비싼 추측'). 예전 기록엔 없어서 추측 개수로
  if (p?.guesses?.length) return { text: `진행 중 · ${p.used ?? p.guesses.length}/${modeOf(modeId).maxGuesses}`, kind: 'playing' };
  return { text: '플레이 전', kind: 'new' };
}

/** 달력 칸 — (날짜) => { val, kind: 'solved'|'failed' } | null. 성공 = 맞힌 시도 번호, 실패 = ✕ */
export function calendar(modeId) {
  const { results } = loadStats(modeId);
  return (date) => {
    const r = results[date];
    if (!r) return null;
    return r.status === 'solved' ? { kind: 'solved', val: r.attempt ? `${r.attempt}번` : '✓' } : { kind: 'failed', val: '✕' };
  };
}

/** 숫자 4개 + 분포 막대 */
export function stats(mode) {
  const s = summarize(dateStrKST(), mode);
  const buckets = distBuckets(mode);
  return {
    played: s.played, winRate: s.winRate, curStreak: s.curStreak, maxStreak: s.maxStreak,
    distTitle: '사용한 추측 수',
    dist: buckets.map((label, i) => ({ label, count: s.distribution[i], fail: i === buckets.length - 1 })),
  };
}

/** 📋 달력 공유 문구 */
export function calendarShareText(modeId, year, month) {
  const mode = modeOf(modeId);
  const { results } = summarize(dateStrKST(), mode.id);
  return buildCalendarShareText({ results, year, month, label: mode.label });
}

/** 오늘 결과 공유 문구 — 오늘 그 모드를 아직 안 끝냈으면 null */
export async function todayShareText(modeId) {
  const mode = modeOf(modeId);
  const today = dateStrKST();
  const p = loadProgress(today, mode.id);
  if (!p || p.status === 'playing') return null;
  const res = await fetch(new URL(`../daily/${mode.fileName(today)}.json`, import.meta.url), { cache: 'no-store' });
  if (!res.ok) throw new Error(`${today} 퍼즐을 찾을 수 없음`);
  const puzzle = parsePuzzle(await res.json());
  const state = computeState(puzzle, p.guesses, { maxGuesses: mode.maxGuesses });
  return buildShareText({ title: shareTitle(mode, today), puzzle, state, maxGuesses: mode.maxGuesses });
}
