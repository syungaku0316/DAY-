// Node単体テスト（実行: node src/pickRate.test.mjs）
import { computePickRates, sortPickRates, PICK_WR_MIN } from "./pickRate.js";

let failed = 0;
function assert(cond, label) {
  if (!cond) { console.error(`FAIL: ${label}`); failed++; }
  else console.log(`ok: ${label}`);
}
const e = (playerId, champion, role, team) => ({ playerId, champion, role, team });
const row = (res, name) => res.rows.find((r) => r.name === name);

const matches = [
  { timestamp: 200, winner: "A", entries: [e("p1", "アーリ", "MID", "A"), e("p2", "ジン", "ADC", "A"), e("p3", "ジン", "ADC", "B")] },
  { timestamp: 100, winner: "B", entries: [e("p1", "アーリ", "MID", "A"), e("p2", "ラックス", "SUP", "B")] },
  { timestamp: 300, winner: "B", entries: [e("p3", "アーリ", "TOP", "B"), e("p1", "Ahri2", "MID", "A")] },
  { timestamp: 400, winner: "A", entries: [e("p4", "", "TOP", "A"), e("p5", null, "TOP", "B")] },
];

const all = computePickRates(matches);
assert(all.total === 3, "チャンピオン未入力の試合は母数に入れない");
assert(all.from === 100 && all.to === 300, "期間は集計対象の最古と最新");
assert(row(all, "アーリ").rate === 1 && row(all, "アーリ").picks === 3, "ピック率 = 使われた試合 ÷ 全試合");
assert(row(all, "アーリ").wins === 2, "勝ち数は担当チームと勝者で判定");
const jhin = row(all, "ジン");
assert(jhin.picks === 2 && jhin.games === 1 && jhin.rate === 1 / 3 && jhin.wr === 0.5, "両チームが同じ体でもピック率は1試合分(100%を超えない)");
assert(row(all, "アーリ").users.map((u) => `${u.id}:${u.picks}`).join() === "p1:2,p3:1", "よく使う人は回数の多い順");
assert(all.rows.reduce((s, r) => s + r.picks, 0) === 7, "ピック数の合計 = 入力済みの枠の数");
assert(all.rows.every((r) => r.users.reduce((s, u) => s + u.picks, 0) === r.picks), "選手別の合計 = ピック数");

const mid = computePickRates(matches, "MID");
assert(mid.total === 3 && row(mid, "アーリ").picks === 2 && row(mid, "アーリ").rate === 2 / 3, "ロールで絞っても母数は全試合のまま");
assert(!row(mid, "ジン"), "そのロールで使われていない体は出ない");

const merged = computePickRates(matches, "ALL", (n) => (n === "Ahri2" ? "アーリ" : n));
assert(row(merged, "アーリ").picks === 4 && row(merged, "アーリ").games === 3 && !row(merged, "Ahri2"), "表記ゆれは正規名に合算");

const empty = computePickRates([]);
assert(empty.total === 0 && empty.rows.length === 0 && empty.from === null, "試合が無い");

const cmp = (a, b) => a.localeCompare(b, "ja");
const rs = [
  { name: "い", rate: 0.1, picks: 1, wr: 1 },
  { name: "あ", rate: 0.1, picks: 1, wr: 1 },
  { name: "う", rate: 0.5, picks: PICK_WR_MIN, wr: 0.4 },
  { name: "え", rate: 0.3, picks: PICK_WR_MIN + 1, wr: 0.6 },
];
assert(sortPickRates(rs, "rate", cmp).map((r) => r.name).join("") === "うえあい", "ピック率順。同率は名前順");
assert(sortPickRates(rs, "wr", cmp).map((r) => r.name).join("") === "えうあい", "勝率順では3戦未満を後ろに回す");
assert(rs[0].name === "い", "元の配列は並べ替えない");

console.log(failed === 0 ? "\nすべて成功" : `\n${failed}件失敗`);
process.exit(failed === 0 ? 0 : 1);
