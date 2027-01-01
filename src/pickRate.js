// チャンピオンのピック率(純関数)。単体テスト: node src/pickRate.test.mjs
// DBには保存せず、承認済みの試合から毎回計算する(試合の編集・削除がそのまま反映される)

// 勝率をあてにできる最低ピック数。これ未満は勝率順で後ろに回す
export const PICK_WR_MIN = 3;

// matches: 承認済みの試合 / role: "ALL" かロール名 / canon: チャンピオン名の正規化(champCanonical)
// 戻り値 total = チャンピオンが記録されている試合数(ロールで絞っても変わらない)
// 行の picks = 使われた回数、games = 使われた試合数。両チームが同じ体を使った試合は picks 2・games 1
export function computePickRates(matches, role = "ALL", canon = (n) => n) {
  const rows = new Map();
  let total = 0, from = null, to = null;
  for (const m of matches) {
    const entries = (m.entries || []).map((e) => ({ ...e, name: canon(e.champion) })).filter((e) => e.name);
    if (!entries.length) continue;
    total++;
    if (m.timestamp) {
      if (from == null || m.timestamp < from) from = m.timestamp;
      if (to == null || m.timestamp > to) to = m.timestamp;
    }
    const seen = new Set();
    for (const e of entries) {
      if (role !== "ALL" && e.role !== role) continue;
      if (!rows.has(e.name)) rows.set(e.name, { name: e.name, picks: 0, games: 0, wins: 0, users: new Map() });
      const r = rows.get(e.name);
      const won = e.team === m.winner;
      r.picks++;
      if (won) r.wins++;
      if (!seen.has(e.name)) { seen.add(e.name); r.games++; }
      const u = r.users.get(e.playerId) || { id: e.playerId, picks: 0, wins: 0 };
      u.picks++;
      if (won) u.wins++;
      r.users.set(e.playerId, u);
    }
  }
  return {
    total, from, to,
    rows: [...rows.values()].map((r) => ({
      ...r,
      rate: r.games / total,
      wr: r.wins / r.picks,
      users: [...r.users.values()].sort((a, b) => b.picks - a.picks || b.wins - a.wins),
    })),
  };
}

// key: "rate" | "wr"(どちらも高い順)。同率はピック数が多い順、それも同じなら名前順
export function sortPickRates(rows, key, compareName) {
  return [...rows].sort((a, b) => {
    if (key === "wr") {
      const few = (a.picks < PICK_WR_MIN) - (b.picks < PICK_WR_MIN);
      if (few) return few;
    }
    return b[key] - a[key] || b.picks - a.picks || compareName(a.name, b.name);
  });
}
