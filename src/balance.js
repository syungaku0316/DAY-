// 自動チーム分けの計算(純関数)。CustomStats.jsx から切り出したもの。通常の編成とVSオブザーバー(vsObserver.js)で共用する。
// 単体テスト: node src/vsObserver.test.mjs
import { ROLES } from "./rating.js";
import { toTenths } from "./fearless.js";

// 格差マッチアップの既定値(説明は CustomStats.jsx の clampMatchupWarn / clampMatchupLanes)
export const MATCHUP_WARN_DEFAULT = 15;
export const MATCHUP_LANES_DEFAULT = 3;

// status: active/rest(2値) + adjust: boolean(調整枠、休みと併存可)
export const statusRank = (p) => (p.status === "rest" ? 2 : p.adjust ? 1 : 0);

function combinations(arr, k) {
  const res = [];
  const rec = (start, combo) => {
    if (combo.length === k) { res.push([...combo]); return; }
    for (let i = start; i < arr.length; i++) {
      combo.push(arr[i]); rec(i + 1, combo); combo.pop();
    }
  };
  rec(0, []);
  return res;
}

function permutations(arr, k) {
  const res = [];
  const rec = (perm, used) => {
    if (perm.length === k) { res.push([...perm]); return; }
    for (let i = 0; i < arr.length; i++) {
      if (used.has(i)) continue;
      used.add(i); perm.push(arr[i]);
      rec(perm, used);
      perm.pop(); used.delete(i);
    }
  };
  rec([], new Set());
  return res;
}

// チーム分け最適化:
// 1. 両チーム合計レート差の最小化(最優先)
// 2. 同ロール対面のレート差合計の最小化
// 3. 得意ロール配置度(合計μ)の最大化
// を balanceScore = teamDiff + 0.5*laneDiff - 0.05*total で統合し全探索。
// 格差対策: 対面μ差が警告しきい値以上のレーンを「格差レーン」とし、
//   ① 格差レーン数が組み直し推奨ライン(laneLimit)に達する編成は希望ロールより優先して回避
//   ② それ未満は 格差1レーン=GAP_LANE_COST+しきい値超過分 と 希望1件=PREF_HIT_VALUE を天秤にかける
// (希望を絶対優先にすると格差が放置されやすく、1ロール申告が重なると格差マッチが常態化したため)
const GAP_LANE_COST = 10;
const PREF_HIT_VALUE = 30;
const ROLE_ORDER = { TOP: 0, JG: 1, MID: 2, ADC: 3, SUP: 4 };

function validPerms(team) {
  const k = team.length;
  const perms = permutations(ROLES, k);
  return perms.filter((perm) =>
    team.every((p, i) => (!p.lockedRole || p.lockedRole === perm[i]) && !(p.ngRoles && p.ngRoles.includes(perm[i])))
  );
}

// 参加回数(+状態)が同数のグループ内でのみ、希望ロールのカバレッジを優先して必要人数を選出する。
// (1試合目など全員が同数の場合、キュー順=登録順で機械的に切ると意味がないため、
//  同数タイの範囲でのみチーム構成の質(希望ロールの充足)を優先する。参加回数自体の優先順位は変えない)
function pickByRoleCoverage(tier, need, alreadySelected) {
  const coverage = {};
  ROLES.forEach((r) => { coverage[r] = 0; });
  alreadySelected.forEach((p) => (p.prefRoles || []).forEach((r) => { coverage[r] = (coverage[r] || 0) + 1; }));
  const remaining = [...tier];
  const picked = [];
  for (let k = 0; k < need && remaining.length; k++) {
    let bestIdx = 0, bestScore = Infinity;
    remaining.forEach((p, idx) => {
      // 希望ロールがあればその中で最もカバレッジが低いロールのスコアを採用(埋まっていない希望ロールを優先)
      // 希望ロールなし(フレキシブル)はNGロールを除いた全ロールを対象に評価(汎用性の高さを活かして穴埋めに使う)
      const flexRoles = ROLES.filter((r) => !(p.ngRoles || []).includes(r));
      const prefs = (p.prefRoles && p.prefRoles.length ? p.prefRoles : flexRoles.length ? flexRoles : ROLES);
      const score = Math.min(...prefs.map((r) => coverage[r] ?? 0));
      const cur = remaining[bestIdx];
      // 同点タイブレークはレートの低い人を優先(先に確定枠を確保させる)。
      // レートの高い人を先に処理すると、後回しになった低レート層の選択肢が
      // 相対的に狭まりやすく、ゲーム体験への影響が大きいため。
      if (score < bestScore || (score === bestScore && (p.baseMu ?? 0) < (cur.baseMu ?? 0))) {
        bestScore = score; bestIdx = idx;
      }
    });
    const chosen = remaining.splice(bestIdx, 1)[0];
    (chosen.prefRoles && chosen.prefRoles.length ? chosen.prefRoles : ROLES).forEach((r) => { coverage[r] = (coverage[r] || 0) + 1; });
    picked.push(chosen);
  }
  return picked;
}

// pool から need 人を選出する。状態(アクティブ/調整枠/休み)→参加回数の順にtier分けし、
// tierを人数の少ない順に丸ごと採用。定員に収まらない境界tier(=同数タイ)だけ pickByRoleCoverage で選ぶ。
// baseline: 既に確定済みの選手(手動固定枠など)。役割カバレッジの計算に含めるが選出結果には含めない。
export function pickSeatsFairly(pool, need, todayCounts, baseline = []) {
  const tierKey = (p) => `${statusRank(p)}_${todayCounts[p.id] || 0}`;
  const sorted = [...pool].sort((a, b) =>
    statusRank(a) - statusRank(b) || (todayCounts[a.id] || 0) - (todayCounts[b.id] || 0));
  const selected = [];
  let i = 0;
  while (i < sorted.length && selected.length < need) {
    const key = tierKey(sorted[i]);
    let j = i;
    while (j < sorted.length && tierKey(sorted[j]) === key) j++;
    const tier = sorted.slice(i, j);
    const remain = need - selected.length;
    if (tier.length <= remain) {
      selected.push(...tier);
    } else {
      selected.push(...pickByRoleCoverage(tier, remain, [...baseline, ...selected]));
    }
    i = j;
  }
  return selected;
}

export function bestBalancedSplit(players, gapTh = MATCHUP_WARN_DEFAULT, laneLimit = MATCHUP_LANES_DEFAULT) {
  const n = players.length;
  if (n < 2 || n > 10) return null;
  const half = Math.floor(n / 2);
  let best = null;
  const idx = players.map((_, i) => i);

  // チームごとの割当候補を事前計算(sum/lane/prefHits)し、A×B結合を軽量化
  const evalTeam = (team) => {
    const perms = validPerms(team);
    const out = [];
    for (const perm of perms) {
      let sum = 0, hits = 0, ngHits = 0;
      const lane = [NaN, NaN, NaN, NaN, NaN];
      for (let i = 0; i < team.length; i++) {
        const p = team[i];
        const role = perm[i];
        const m = toTenths(p.roles[role].mu); // 表示値(0.1pt単位の整数)。表示の「計」「レート差」と一致させる
        sum += m;
        lane[ROLE_ORDER[role]] = m;
        if (p.prefRoles && p.prefRoles.length && p.prefRoles.includes(role)) hits++;
        if (p.ngRoles && p.ngRoles.length && p.ngRoles.includes(role)) ngHits++;
      }
      out.push({ perm, sum, lane, hits, ngHits });
    }
    return out;
  };

  combinations(idx, half).forEach((combo) => {
    const setA = new Set(combo);
    for (let i = 0; i < players.length; i++) {
      const lt = players[i].lockedTeam;
      if (lt === "A" && !setA.has(i)) return;
      if (lt === "B" && setA.has(i)) return;
    }
    const teamA = players.filter((_, i) => setA.has(i));
    const teamB = players.filter((_, i) => !setA.has(i));
    const evA = evalTeam(teamA);
    const evB = evalTeam(teamB);
    if (!evA.length || !evB.length) return;

    for (const a of evA) {
      for (const b of evB) {
        // sum / lane は0.1pt単位の整数。スコアは従来どおりpt単位に戻して計算する
        const teamDiff = Math.abs(a.sum - b.sum) / 10;
        const th10 = toTenths(gapTh);
        let laneDiff = 0, gapLanes = 0, gapExcess = 0;
        for (let r = 0; r < 5; r++) {
          const x = a.lane[r], y = b.lane[r];
          if (x !== x || y !== y) continue; // NaNチェック(片側欠員レーン)
          const g10 = Math.abs(x - y);
          laneDiff += g10 / 10;
          if (g10 >= th10) { gapLanes++; gapExcess += (g10 - th10) / 10; }
        }
        const balanceScore = teamDiff + 0.5 * laneDiff - 0.05 * (a.sum + b.sum) / 10;
        const gapOver = Math.max(0, gapLanes - (laneLimit - 1)); // 組み直し推奨ラインに達した分
        const hits = a.hits + b.hits;
        // 段階的優先順位: ①NGレーン回避 → ②組み直し推奨ラインの格差回避 → ③希望充足と格差・バランスの加重和
        const score = (a.ngHits + b.ngHits) * 1e9 + gapOver * 1e7
          + balanceScore + GAP_LANE_COST * gapLanes + gapExcess - PREF_HIT_VALUE * hits;
        if (!best || score < best.score) {
          best = { score, diff: teamDiff, laneDiff, gapLanes, gapOver, prefHits: hits, ngHits: a.ngHits + b.ngHits, _A: { team: teamA, perm: a.perm }, _B: { team: teamB, perm: b.perm } };
        }
      }
    }
  });

  if (!best) return null;
  const mk = ({ team, perm }) => team
    .map((p, i) => ({ id: p.id, name: p.name, role: perm[i], mu: p.roles[perm[i]].mu, wanted: !!(p.prefRoles && p.prefRoles.includes(perm[i])), isNg: !!(p.ngRoles && p.ngRoles.includes(perm[i])) }))
    .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role]);
  best.teamA = mk(best._A);
  best.teamB = mk(best._B);
  delete best._A; delete best._B;
  return best;
}
