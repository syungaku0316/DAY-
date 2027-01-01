// 試合履歴の月分け・件数制限の単体テスト。実行: node src/matchHistory.test.mjs
import assert from "node:assert/strict";
import { historyView, HIST_PAGE } from "./matchHistory.js";

let n = 0;
const test = (name, fn) => { fn(); n++; console.log("ok - " + name); };
const at = (y, mo, d, i = 0) => new Date(y, mo - 1, d, 12, 0, i).getTime();
const make = (y, mo, count) => Array.from({ length: count }, (_, i) => ({ id: `${y}-${mo}-${i}`, timestamp: at(y, mo, 1 + (i % 28), i) }));

// 12月80試合 + 8月21試合。新しい50件だけを出していた時は8月に一切たどり着けず、編集できなかった
const many = [...make(2026, 8, 21), ...make(2026, 12, 80)];

test("新しい50件より古い月も、月を選べば全件出る", () => {
  const aug = historyView(many, "ALL").months.find((x) => new Date(x.ts).getMonth() === 7);
  assert.equal(aug.n, 21);
  const v = historyView(many, aug.key);
  assert.equal(v.list.length, 21);
  assert.ok(v.list.every((m) => m.id.startsWith("2026-8-")));
  assert.equal(v.rest, 0);
});
test("1か月が50件を超えても、月を選べば全件出る", () => {
  const dec = historyView(many, "ALL").months[0];
  assert.equal(historyView(many, dec.key).list.length, 80);
});
test("全期間は上限まで。残り件数と、広げた時に最後まで出ること", () => {
  const v = historyView(many, "ALL");
  assert.equal(v.list.length, HIST_PAGE);
  assert.equal(v.rest, 101 - HIST_PAGE);
  const all = historyView(many, "ALL", HIST_PAGE * 3);
  assert.equal(all.list.length, 101);
  assert.equal(all.rest, 0);
});
test("並びは新しい順。月も新しい順", () => {
  const v = historyView(many, "ALL", 999);
  for (let i = 1; i < v.list.length; i++) assert.ok(v.list[i - 1].timestamp >= v.list[i].timestamp);
  assert.deepEqual(v.months.map((x) => x.n), [80, 21]);
});
test("同じ月でも年が違えば別の月", () => {
  assert.equal(historyView([...make(2025, 8, 2), ...make(2026, 8, 3)], "ALL").months.length, 2);
});
test("月は年ごとにまとまり、年も月も新しい順", () => {
  const v = historyView([...make(2025, 11, 2), ...make(2026, 1, 3), ...make(2026, 8, 4), ...make(2025, 12, 1)], "ALL");
  assert.deepEqual(v.years.map((y) => [new Date(y.ts).getFullYear(), y.months.map((x) => x.n)]), [[2026, [4, 3]], [2025, [1, 2]]]);
  assert.deepEqual(v.years.flatMap((y) => y.months.map((x) => x.key)), v.months.map((x) => x.key));
});
test("月ごとの件数の合計は全試合数と一致し、どの試合もどこかの月で見られる", () => {
  const v = historyView(many, "ALL");
  const seen = new Set(v.months.flatMap((x) => historyView(many, x.key).list.map((m) => m.id)));
  assert.equal(v.months.reduce((s, x) => s + x.n, 0), many.length);
  assert.equal(seen.size, many.length);
});
test("選んでいた月の試合が無くなったら全期間に戻る", () => {
  const v = historyView(make(2026, 12, 3), "2026-7");
  assert.equal(v.month, "ALL");
  assert.equal(v.list.length, 3);
});
test("空でも落ちない。元の配列を並べ替えない", () => {
  assert.deepEqual(historyView([], "ALL"), { months: [], years: [], month: "ALL", list: [], rest: 0, total: 0 });
  const src = make(2026, 8, 3);
  const ids = src.map((m) => m.id);
  historyView(src, "ALL");
  assert.deepEqual(src.map((m) => m.id), ids);
});
console.log(`\n${n}件すべて成功`);
