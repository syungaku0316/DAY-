// 試合履歴の一覧(個別・全体で共用)に出す試合を決める純関数。
// 月を選ぶとその月は全件、全期間は limit 件まで(古い試合も月を選べば必ずたどり着ける)
export const HIST_PAGE = 50;

const monthOf = (m) => {
  const d = new Date(m.timestamp);
  return `${d.getFullYear()}-${d.getMonth()}`;
};

// 戻り値: months = 新しい月から順の {key, ts(表示用), n} / years = それを年ごとにまとめた {ts(表示用), months} / month = 実際に使った月 / list = 表示する試合 / rest = まだ出していない件数
export function historyView(matches, month, limit = HIST_PAGE) {
  const sorted = [...matches].sort((a, b) => b.timestamp - a.timestamp);
  const byMonth = new Map();
  sorted.forEach((m) => {
    const key = monthOf(m);
    if (!byMonth.has(key)) byMonth.set(key, { key, ts: m.timestamp, n: 0 });
    byMonth.get(key).n++;
  });
  // 選んだ月の試合が無くなった(削除・選手の切替)ら全期間に戻す
  const cur = byMonth.has(month) ? month : "ALL";
  const list = cur === "ALL" ? sorted.slice(0, limit) : sorted.filter((m) => monthOf(m) === cur);
  const months = [...byMonth.values()];
  const years = [];
  months.forEach((x) => {
    const last = years[years.length - 1];
    if (last && new Date(last.ts).getFullYear() === new Date(x.ts).getFullYear()) last.months.push(x);
    else years.push({ ts: x.ts, months: [x] });
  });
  return { months, years, month: cur, list, rest: cur === "ALL" ? sorted.length - list.length : 0, total: sorted.length };
}
