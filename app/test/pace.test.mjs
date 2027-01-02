import { test } from "node:test";
import assert from "node:assert/strict";
import { typicalTimes, rehearsalPace, forecast } from "../web/pace.js";

test("리허설이 없거나 일부 장만 연습한 경우 기존 진도 사용", () => {
  assert.equal(rehearsalPace([], 1, 3), undefined);
  assert.equal(rehearsalPace([5, 0, 15], 2, 3), undefined);
  assert.equal(rehearsalPace([5, 15], 2, 3), undefined);
});

test("현재 장에서 연습한 시간을 넘기면 초과분만 늘어나고 목표가 없으면 연습 기록과 비교", () => {
  const pace = rehearsalPace([5, 120, 15], 2, 3);
  assert.deepEqual(pace, [5, 120, 140]);
  assert.deepEqual(forecast(pace, 20, 10, 0), { finish: 145, gap: 5 });
  assert.deepEqual(forecast(pace, 140, 130, 180), { finish: 155, gap: -25 });
  assert.deepEqual(forecast([125, 15, 140], 150, 25, 140), { finish: 150, gap: 10 });
});

test("장별 중앙값으로 누락한 회차를 보완하고 극단값의 영향을 줄인다", () => {
  const runs = [[10, 0, 2], [12, 8, 0], [3500, 9, 6], [2]].map(secs => ({ secs }));
  assert.deepEqual(typicalTimes(runs, 3), [12, 9, 4]);
  assert.deepEqual(typicalTimes(runs.slice(0, 1), 3, [5, 15, 10]), [10, 15, 2]);
  assert.equal(rehearsalPace(typicalTimes(runs.slice(0, 1), 3), 1, 3), undefined);
  assert.deepEqual(typicalTimes([], 3, [10, 15, 20]), []);
});
