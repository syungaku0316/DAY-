// 入力されたチャンピオン名の確認(純関数)。単体テスト: node src/champCheck.test.mjs

// 一覧にない名前を重複なしで返す(空欄は未入力として許す)。names は正規化済み(champCanonical)であること
export function unknownChamps(names, official) {
  return [...new Set(names.filter((n) => n && !official.has(n)))];
}

// 比較用: ひらがな→カタカナ、英字は小文字、空白と記号は無視
const fold = (s) => s.toLowerCase().replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60)).replace(/[\s・･·＝=＆&'’.]/g, "");

function distance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

// 入力ミスの元の名前を推測する。決め手がなければ null(当てずっぽうの候補は出さない)
// labelsOf(name) = その名前の全言語の表記
export function suggestChamp(input, official, labelsOf) {
  const v = fold(input);
  if (v.length < 2) return null;
  const list = [...official].map((name) => ({ name, labels: labelsOf(name).map(fold).filter(Boolean) }));
  const only = (arr) => (arr.length === 1 ? arr[0].name : null);
  const within = (max) => {
    const scored = list.map((c) => ({ name: c.name, d: Math.min(...c.labels.map((l) => distance(v, l))) })).filter((c) => c.d <= max);
    const best = Math.min(...scored.map((c) => c.d));
    return only(scored.filter((c) => c.d === best));
  };
  // 1文字違い(短い名前は偶然似るので3文字以上)
  if (v.length >= 3) { const near = within(1); if (near) return near; }
  // 後ろに余分な文字が付いた: 「ケイトリンケイト」→ ケイトリン(最も長く一致するもの)
  const headLen = (c) => Math.max(0, ...c.labels.filter((l) => l.length >= 2 && v.startsWith(l)).map((l) => l.length));
  const longest = Math.max(0, ...list.map(headLen));
  if (longest) return only(list.filter((c) => headLen(c) === longest));
  // 途中まで入力した: 「レネク」→ レネクトン(1体に絞れる時だけ)
  const started = list.filter((c) => c.labels.some((l) => l.startsWith(v)));
  if (started.length) return only(started);
  return v.length >= 5 ? within(2) : null;
}
