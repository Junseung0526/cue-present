// @ts-check
// 한 장이라도 빠졌다고 회차 전체를 버리지 않는다. 관측값이 없는 장은 명시한 목표만 사용한다.
/** @param {{secs: number[]}[]} runs @param {number} count @param {number[]} [goals] */
export function typicalTimes(runs, count, goals = []) {
  const valid = runs.filter(r => Array.isArray(r?.secs) && r.secs.length === count).slice(-10);
  if (!valid.length) return [];
  return Array.from({ length: count }, (_, i) => {
    const samples = valid.map(r => r.secs[i]).filter(x => Number.isSafeInteger(x) && x > 0 && x <= 86400).sort((a, b) => a - b);
    const mid = Math.floor(samples.length / 2);
    if (!samples.length) return goals[i] || 0;
    return samples.length % 2 ? samples[mid] : Math.round((samples[mid - 1] + samples[mid]) / 2);
  });
}

// 리허설 원본은 PC에 두고 현재 장의 시작·길이·발표 전체 시간(초)만 폰에 전달한다.
/** @param {number[]} seconds @param {number} page @param {number} count
 * @returns {[number, number, number] | undefined} */
export function rehearsalPace(seconds, page, count) {
  if (seconds.length !== count || page < 1 || page > count) return;
  let before = 0, total = 0;
  for (const [index, value] of seconds.entries()) {
    if (!Number.isSafeInteger(value) || value <= 0) return;
    if (index < page - 1) before += value;
    total += value;
  }
  return [before, seconds[page - 1], total];
}

// 지난 장은 실제 소요 시간, 남은 장은 리허설 시간으로 계산한다. 현재 장의 남은 시간은 0 아래로 내려가지 않는다.
/** @param {[number, number, number]} pace @param {number} elapsed @param {number} onSlide @param {number} goal */
export function forecast([before, duration, total], elapsed, onSlide, goal) {
  const remaining = total - before - Math.min(duration, Math.max(0, onSlide));
  const finish = Math.round(elapsed + remaining);
  return { finish, gap: finish - (goal || total) };
}
