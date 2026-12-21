import { test } from "node:test";
import assert from "node:assert/strict";
import { rehearsalPace, forecast } from "../web/pace.js";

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
