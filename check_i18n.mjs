// i18n総合検証: 重複キー・3言語不一致・プレースホルダ不一致・未定義参照・未使用キー・用語の不統一・画面への直書きを機械チェック
// 実行: node check_i18n.mjs
// 注意: 重複キーはJSのオブジェクトリテラル仕様で「後勝ち」になり、
//       追加したはずの訳が既存定義に静かに上書きされる。目視では気付けないため必ずこれで検査する。
import fs from "fs";
import { parse } from "@babel/parser";
import { DICT } from "./src/i18n.js";

const raw = fs.readFileSync("./src/i18n.js", "utf8");
const jsx = fs.readFileSync("./src/CustomStats.jsx", "utf8");
const themeSrc = fs.readFileSync("./src/theme.js", "utf8"); // テーマ・書体の名前は theme.js の nameKey から引く
let failed = 0;
const fail = (msg) => { console.error("NG: " + msg); failed++; };

// 1. 重複キー(言語ブロックごと)
for (const lang of ["ja", "en", "ko"]) {
  const start = raw.indexOf(`  "${lang}": {`);
  const rest = raw.slice(start + 10);
  const nexts = ["ja", "en", "ko"].map((l) => rest.indexOf(`  "${l}": {`)).filter((i) => i >= 0);
  const block = rest.slice(0, nexts.length ? Math.min(...nexts) : rest.length);
  const keys = [...block.matchAll(/"([a-zA-Z]+\.\d+)":/g)].map((m) => m[1]);
  const seen = new Set(), dups = new Set();
  keys.forEach((k) => (seen.has(k) ? dups.add(k) : seen.add(k)));
  if (dups.size) fail(`${lang}に重複キー: ${[...dups].join(", ")}`);
}

// 2. 3言語のキー集合一致
const ja = Object.keys(DICT.ja), en = new Set(Object.keys(DICT.en)), ko = new Set(Object.keys(DICT.ko));
ja.filter((k) => !en.has(k)).forEach((k) => fail(`enに欠落: ${k}`));
ja.filter((k) => !ko.has(k)).forEach((k) => fail(`koに欠落: ${k}`));
Object.keys(DICT.en).filter((k) => !DICT.ja[k]).forEach((k) => fail(`jaに欠落(en側にあり): ${k}`));

// 3. プレースホルダ整合
const ph = (s) => (String(s).match(/\{(\w+)\}/g) || []).sort().join(",");
ja.forEach((k) => {
  if (ph(DICT.ja[k]) !== ph(DICT.en[k]) || ph(DICT.ja[k]) !== ph(DICT.ko[k])) {
    fail(`プレースホルダ不一致: ${k} ja[${ph(DICT.ja[k])}] en[${ph(DICT.en[k])}] ko[${ph(DICT.ko[k])}]`);
  }
});

// 4. リテラルエスケープ混入(\\nがそのまま表示されるバグ)
["ja", "en", "ko"].forEach((l) => ja.forEach((k) => {
  if (/\\[nt]/.test(DICT[l][k])) fail(`リテラルエスケープ残存: ${l}/${k}`);
}));

// 5. コードからの参照が定義されているか / 定義が使われているか
const usedT = new Set([...jsx.matchAll(/t\("([a-zA-Z]+\.\d+)"/g)].map((m) => m[1]));
const usedLit = new Set([...(jsx + themeSrc).matchAll(/"([a-zA-Z]+\.\d+)"/g)].map((m) => m[1])); // 定数経由参照も拾う
[...usedT, ...[...themeSrc.matchAll(/nameKey: "([^"]+)"/g)].map((m) => m[1])].filter((k) => !DICT.ja[k]).forEach((k) => fail(`コード参照だが未定義: ${k}`));
const unused = ja.filter((k) => !usedLit.has(k) && !k.startsWith("common."));
if (unused.length) console.warn("警告: 未使用キー -> " + unused.join(", "));

// 6. 値に改行を入れない(CLAUDE.md 絶対規則3。改行はJS側で join する)
["ja", "en", "ko"].forEach((l) => ja.forEach((k) => {
  if (/[\r\n]/.test(DICT[l][k])) fail(`値に改行: ${l}/${k}`);
}));

// 7. 用語の統一(同じものを別の言葉で呼ばない)。左=使わない言い方 / 右=使う言い方
const TERMS = {
  ja: [[/熟練度/, "習熟度"], [/戦闘数/, "参加回数"]],
  en: [[/banned[- ]lane/i, "NG lane"], [/(Preferred.*→ Banned|marked as banned)/, "NG"]],
  ko: [
    [/불가 라인|→ 불가|희망\/불가|불가로 지정/, "NG 라인 / NG"], [/참여/, "참가"], [/포지션/, "라인"],
    [/통상/, "보통"], [/대면|라인 대결/, "맞라인"], [/진영/, "사이드"], [/총합/, "합계 / 종합"],
    [/[（）・]/, "半角括弧・中黒は ·"],
  ],
};
Object.entries(TERMS).forEach(([l, rules]) => ja.forEach((k) => rules.forEach(([re, use]) => {
  if (re.test(DICT[l][k])) fail(`用語の不統一: ${l}/${k} → 「${use}」を使う`);
})));

// 8. 韓国語の助詞: 差し込む語の末尾で形が変わるので 을(를) のように両形で書く
ja.forEach((k) => {
  if (/\}\)?(을|를|이|가|은|는|와|과|로|으로)(?=[\s,.]|$)/.test(DICT.ko[k])) fail(`助詞が片方だけ: ko/${k}`);
});

// 9. 画面(JSX)に日本語・全角括弧・中黒を直書きしない(英語/韓国語の画面にも出てしまう)。
//    Discordコピー文面は関数の中で組み立てるので対象外。言語名の「日本語」、DB保存値の「アンランク」、<style> は除く
const ast = parse(jsx, { sourceType: "module", plugins: ["jsx"] }).program;
const HARD = /[\u3040-\u30ff\u4e00-\u9fff（）]/;
(function walk(n, inJsx) {
  if (!n || typeof n !== "object") return;
  if (Array.isArray(n)) { n.forEach((x) => walk(x, inJsx)); return; }
  if (n.type === "JSXElement" && n.openingElement.name.name === "style") return;
  if (n.type === "JSXAttribute" && n.name.name === "copyTitle") return; // Discordコピーの題名(日本語固定)
  if (/Function/.test(n.type || "")) inJsx = false;
  if (n.type === "JSXText" || n.type === "JSXExpressionContainer") inJsx = true;
  const text = n.type === "JSXText" || n.type === "StringLiteral" ? n.value : n.type === "TemplateElement" ? n.value.cooked : "";
  if (inJsx && HARD.test(text) && !/言語|^\s*日本語\s*$|^アンランク$/.test(text)) fail(`画面に直書き: CustomStats.jsx:${n.loc.start.line} ${text.trim().slice(0, 40)}`);
  for (const k in n) if (!["loc", "leadingComments", "trailingComments", "innerComments", "comments", "tokens"].includes(k)) walk(n[k], inJsx);
})(ast, false);

// 9b. テーマ・書体の名前を theme.js に直書きしない(言語を切り替えても変わらない)。全プリセットが nameKey を持つこと
{
  const { THEME_LIST, FONT_LIST } = await import("./src/theme.js");
  [...THEME_LIST, ...FONT_LIST].filter((x) => !x.nameKey).forEach((x) => fail(`theme.js の ${x.key} に nameKey がない`));
  if (/\b(label|name): "/.test(themeSrc)) fail("theme.js に名前の直書きがある(nameKey を使う)");
}

// 10. DB保存値(日本語)をそのまま表示しない: champion は champLabel()、ランクは rankLabel() / rankShortLang() を通す
const RAW_FIELDS = new Set(["champion", "rank", "honorRank", "fromRank", "toRank"]);
(function walk(n, parent) {
  if (!n || typeof n !== "object") return;
  if (Array.isArray(n)) { n.forEach((x) => walk(x, parent)); return; }
  if (n.type === "JSXExpressionContainer" && parent?.type !== "JSXAttribute") {
    const shown = (x) => (x?.type === "LogicalExpression" ? [...(x.operator === "&&" ? [] : shown(x.left)), ...shown(x.right)]
      : x?.type === "ConditionalExpression" ? [...shown(x.consequent), ...shown(x.alternate)] : [x]);
    shown(n.expression).forEach((x) => {
      if (/MemberExpression$/.test(x?.type || "") && RAW_FIELDS.has(x.property?.name)) fail(`保存値をそのまま表示: CustomStats.jsx:${n.loc.start.line} .${x.property.name}`);
    });
  }
  for (const k in n) if (!["loc", "leadingComments", "trailingComments", "innerComments", "comments", "tokens"].includes(k)) walk(n[k], n.type ? n : parent);
})(ast, null);

console.log(failed === 0 ? "OK: i18n検証パス" : `${failed}件の問題`);
process.exit(failed === 0 ? 0 : 1);
