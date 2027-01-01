// テーマ配色の検査: 文字の読みやすさ(WCAGのコントラスト比)・似すぎ・廃止テーマの移行
import assert from "node:assert/strict";
import { THEME_PRESETS, THEME_LIST, FONT_LIST, resolveThemeKey } from "./theme.js";

let n = 0;
const test = (name, fn) => { fn(); n++; console.log("ok -", name); };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lin = (v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
const lum = (h) => { const [r, g, b] = rgb(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const lab = (h) => {
  const [r, g, b] = rgb(h).map(lin);
  const f = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047), y = f(r * 0.2126 + g * 0.7152 + b * 0.0722), z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
const dist = (a, b) => { const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
const keys = Object.keys(THEME_PRESETS);
const WHITE = "#FFFFFF";

test("全テーマが同じ項目を持つ", () => {
  const want = Object.keys(THEME_PRESETS.sky).sort();
  keys.forEach((k) => assert.deepEqual(Object.keys(THEME_PRESETS[k]).sort(), want, k));
});

test("文字が背景に埋もれない", () => {
  // [文字, 背景, 下限]
  const rules = [
    ["text", "surface", 7], ["text", "bgTo", 7], ["textSub", "surface", 4.5], ["textSub", "bgTo", 4.5],
    ["textFaint", "surface", 4.5], ["textFaint", "bgTo", 3.4],
    ["accent", "surface", 4.5], ["accentBright", "surface", 4.5], ["teamB", "surface", 4.5], ["sideA", "surface", 4.5], ["sideB", "surface", 4.5],
    ["onAccent", "accent", 4.5], ["onAccent", "teamB", 4.5], ["onAccent", "sideA", 4.5], ["onAccent", "sideB", 4.5],
    ["onBtn", "btnFrom", 4.5], ["onBtn", "btnTo", 4.5], [WHITE, "headAFrom", 4.5], [WHITE, "headBFrom", 4.5], ["headNeutralText", "headNeutral", 4.5],
    ["profGreat", "surface", 4.5], ["profGood", "surface", 3.9], ["profFair", "surface", 3.5], ["profWeak", "surface", 2.4],
  ];
  const bad = [];
  keys.forEach((k) => rules.forEach(([a, b, min]) => {
    const p = THEME_PRESETS[k], v = ratio(p[a] || a, p[b]);
    if (v < min) bad.push(`${k}: ${a} / ${b} = ${v.toFixed(2)} (下限 ${min})`);
  }));
  assert.deepEqual(bad, []);
});

test("サイド色は青系と赤〜橙系のまま", () => {
  keys.forEach((k) => ["sideA", "headAFrom"].forEach((c) => { const [r, , b] = rgb(THEME_PRESETS[k][c]); assert.ok(b > r, `${k}.${c}`); }));
  keys.forEach((k) => ["sideB", "headBFrom"].forEach((c) => { const [r, , b] = rgb(THEME_PRESETS[k][c]); assert.ok(r > b, `${k}.${c}`); }));
});

test("似たテーマを増やさない", () => {
  const parts = ["bgVia", "surface", "accent", "btnFrom", "headNeutral"];
  keys.forEach((a, i) => keys.slice(i + 1).forEach((b) => {
    const d = parts.reduce((s, x) => s + dist(THEME_PRESETS[a][x], THEME_PRESETS[b][x]), 0) / parts.length;
    assert.ok(d >= 12, `${a} と ${b} が似すぎ (${d.toFixed(1)})`);
  }));
});

test("廃止したテーマは近い色へ移り、不明なキーは既定になる", () => {
  ["momiji", "nibi", "red", "green", "yellow", "deepblue", "mint", "sumi", "kinari", "susutake", "koke", "budou"].forEach((k) => {
    assert.ok(!THEME_PRESETS[k], k);
    assert.ok(THEME_PRESETS[resolveThemeKey(k)], k);
  });
  assert.equal(resolveThemeKey("momiji"), "sakura");
  assert.equal(resolveThemeKey("green"), "jade");
  assert.equal(resolveThemeKey("budou"), "midnight");
  keys.forEach((k) => assert.equal(resolveThemeKey(k), k));
  [null, undefined, "", "unknown", "constructor", "toString"].forEach((k) => assert.equal(resolveThemeKey(k), "sky"));
});

test("選択欄の並びと件数", () => {
  assert.deepEqual(THEME_LIST.map((x) => x.key), ["orange", "jade", "sky", "purple", "sakura", "shikkoku", "dark", "crimson", "kinkon", "midnight", "cud", "contrast"]);
  assert.equal(FONT_LIST.length, 9);
});

console.log(`${n} 件すべて成功`);
