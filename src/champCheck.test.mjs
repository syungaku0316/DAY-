// Node単体テスト（実行: node src/champCheck.test.mjs）
import { unknownChamps, suggestChamp } from "./champCheck.js";
import { CHAMP_I18N, champCanonical } from "./champNames.js";

let failed = 0;
function assert(cond, label) {
  if (!cond) { console.error(`FAIL: ${label}`); failed++; }
  else console.log(`ok: ${label}`);
}
const official = new Set(Object.keys(CHAMP_I18N));
const labelsOf = (n) => [n, ...(CHAMP_I18N[n] || [])];
const sug = (v) => suggestChamp(v, official, labelsOf);

assert(unknownChamps(["アーリ", "", "ケイトリンケイト", "ケイトリンケイト", null], official).join() === "ケイトリンケイト", "一覧にない名前だけを重複なしで返す(空欄は対象外)");
assert(unknownChamps(["Ahri", "아리", "ヴィクター"].map(champCanonical), official).length === 0, "英語・韓国語・旧表記の入力は一覧にある名前として扱う");

// 実際に記録された誤入力
assert(sug("ケイトリンケイト") === "ケイトリン", "実例: ケイトリンケイト");
assert(sug("ツイステッド・フェイトフェ") === "ツイステッド・フェイト", "実例: ツイステッド・フェイトフェ");
assert(sug("レネク") === "レネクトン", "実例: レネク");

assert(sug("あーりー") === "アーリ", "ひらがな・余分な長音");
assert(sug("ツイステッドフェイト") === "ツイステッド・フェイト", "中黒の抜け");
assert(sug("ジンクル") === "ジンクス", "1文字違いは、短い名前(ジン)との前方一致より優先");
assert(sug("Caitlin") === "ケイトリン", "英語のつづり間違い");
assert(sug("カ") === null && sug("シン") === null, "1体に絞れない入力には候補を出さない");
assert(sug("テスト用の名前") === null, "似た名前がなければ候補を出さない");
assert([...official].every((n) => sug(n + "ア") === n), "どのチャンピオンも末尾の1文字余りから元の名前に戻せる");

console.log(failed === 0 ? "\nすべて成功" : `\n${failed}件失敗`);
process.exit(failed === 0 ? 0 : 1);
