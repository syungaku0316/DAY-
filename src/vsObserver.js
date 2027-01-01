// VSオブザーバー: 片方のチームをオブザーバータグ(player.observer)の付いた選手で固める編成(純関数)。
// 単体テスト: node src/vsObserver.test.mjs
// ・オブザーバーが5人以上: 参加回数の少ない順に5人。余りは出場せず、相手側は一般の選手だけになる
// ・5人未満: 全員をオブザーバー側に入れ、足りない枠は一般の選手で補う(誰を補充に回すかはバランスで決める)
// ・NGレーン・事前固定は通常の編成と同じく必ず守る。組めない時は理由を code で返す(文言は画面側)
import { ROLES } from "./rating.js";
import { isPinnedFor, pinIssues } from "./lobby.js";
import { statusRank, pickSeatsFairly, bestBalancedSplit } from "./balance.js";

const TEAM = 5;
const DIFF_TARGET = 12; // このpt差を超えたら、選手の入替での改善を試みる(通常の編成と同じ値)
const ROUND_COST = 600; // 入替の1巡で調べるチーム分けの数の上限(画面が固まらないように。全体で1秒程度)

export const isObserver = (p) => !!(p && p.observer);

// 1人ずつ席(チーム×ロール)を割り当てる。座っている人をずらしても全員座れる場合だけ true(二部マッチング)
function seatMatcher(slotsOf) {
  const seats = new Map();
  const place = (p, seen) => slotsOf(p).some((slot) => {
    if (seen.has(slot)) return false;
    seen.add(slot);
    if (seats.has(slot) && !place(seats.get(slot), seen)) return false;
    seats.set(slot, p);
    return true;
  });
  return (p) => place(p, new Set());
}

const ROLE_SETS = Array.from({ length: 2 ** ROLES.length }, (_, bits) => ROLES.filter((_r, i) => bits & (1 << i)))
  .sort((a, b) => a.length - b.length);
// 5ロールを埋められない原因になっているロールと、そのどれかを担当できる人数。
// 不足数(ロール数−人数)がいちばん大きい組を返す。同じなら少ないロール数で説明できる方
export function roleShortage(players, rolesOf) {
  let worst = null;
  for (const roles of ROLE_SETS) {
    const n = players.filter((p) => rolesOf(p).some((r) => roles.includes(r))).length;
    if (roles.length - n > (worst ? worst.roles.length - worst.n : 0)) worst = { roles, n };
  }
  return worst;
}
// 担当できるロールが重なっていて、全員を同じチームに置けない人たち(選び方は roleShortage と同じ)
export function roleOverlap(players, rolesOf) {
  let worst = null;
  for (const roles of ROLE_SETS) {
    const names = players.filter((p) => rolesOf(p).every((r) => roles.includes(r))).map((p) => p.name);
    if (names.length - roles.length > (worst ? worst.names.length - worst.roles.length : 0)) worst = { roles, names };
  }
  return worst;
}

// pool: 第1試合の候補(poolForMatch の結果) / prefOf(選手): 事前固定 / side: オブザーバー側(A/B) / counts: 本日の参加回数
// fill: オブザーバーが5人以上いても、NGレーンで埋められない枠を一般の選手で補ってよいか
// 戻り値: { ok:true, result, seated, observers(出場するオブザーバーの人数) } または { ok:false, code, ... }
export function planVsObserver({ pool, prefOf, side, counts, gapTh, laneLimit, fill = false }) {
  const other = side === "A" ? "B" : "A";
  const ng = (code, extra = {}) => ({ ok: false, code, ...extra });
  const names = (list) => list.map((p) => p.name);
  const observers = pool.filter(isObserver), generals = pool.filter((p) => !isObserver(p));
  if (!observers.length) return ng("noObserver");
  const target = Math.min(TEAM, observers.length);
  const mixed = fill || target < TEAM; // オブザーバー側に一般の選手が入ることがあるか
  const fewGeneral = (seatedObs) => (generals.length < TEAM * 2 - seatedObs ? ng("fewGeneral", { need: TEAM * 2 - seatedObs, n: generals.length }) : null);
  if (fewGeneral(target)) return fewGeneral(target);

  // ---- 事前固定との食い違い ----
  const pinned = (p) => isPinnedFor(prefOf(p), 1);
  const fixed = (v) => (v && v !== "AUTO" ? v : null);
  const lockedTeam = (p) => (pinned(p) ? fixed(prefOf(p).team) : null);
  const lockedRole = (p) => (pinned(p) ? fixed(prefOf(p).role) : null);
  const obsPinned = observers.filter(pinned), genPinned = generals.filter(pinned);
  const wrongObs = obsPinned.filter((p) => lockedTeam(p) === other);
  if (wrongObs.length) return ng("observerWrongSide", { names: names(wrongObs), team: other });
  const wrongGen = genPinned.filter((p) => lockedTeam(p) === side);
  if (wrongGen.length > TEAM - target) return ng("generalWrongSide", { names: names(wrongGen), team: side, max: TEAM - target });
  if (obsPinned.length > TEAM) return ng("observerPinOver", { n: obsPinned.length });
  if (genPinned.length > TEAM * 2 - target) return ng("generalPinOver", { n: genPinned.length, max: TEAM * 2 - target });
  // オブザーバーは必ず side、一般は(補充が無ければ)必ず反対側として、同じ枠の重なりなどを調べる
  const teamOf = (p) => (isObserver(p) ? side : mixed ? lockedTeam(p) : other);
  const issues = pinIssues(pool, (p) => (pinned(p) ? { ...prefOf(p), team: teamOf(p) || "AUTO" } : {}), 1);
  if (issues.length) return ng("pins", { issues });

  // ---- 出場する10人: 固定 → オブザーバー → 一般 の順に、参加回数の少ない人から座れる人を入れる ----
  const rolesOf = (p) => ROLES.filter((r) => !(p.ngRoles || []).includes(r) && (!lockedRole(p) || lockedRole(p) === r));
  const sit = seatMatcher((p) => (teamOf(p) ? [teamOf(p)] : [other, side]).flatMap((team) => rolesOf(p).map((r) => `${team}_${r}`)));
  const seated = [];
  const seat = (list, limit) => { for (const p of list) if (seated.length < limit && sit(p)) seated.push(p); };
  for (const p of [...obsPinned, ...genPinned]) {
    if (!sit(p)) return ng("pinBlocked", { names: [p.name] });
    seated.push(p);
  }
  // 通常の編成と同じ選び方の候補を先頭に、残りを参加回数の少ない順に続ける(先頭の人がNGで座れない時の代わり)
  const queue = (list, need, base) => {
    const free = list.filter((p) => !pinned(p));
    const first = pickSeatsFairly(free, need, counts, base);
    return [...first, ...pickSeatsFairly(free.filter((p) => !first.includes(p)), free.length, counts)];
  };
  seat(queue(observers, TEAM - obsPinned.length, obsPinned), genPinned.length + TEAM);
  const obsSeated = seated.filter(isObserver).length;
  if (obsSeated < target && !fill) {
    const why = target === TEAM ? roleShortage(observers, rolesOf) : null;
    return ng("observerRoles", { ...(why ? { shortage: why } : { overlap: roleOverlap(observers, rolesOf) }), n: TEAM - obsSeated });
  }
  if (fewGeneral(obsSeated)) return fewGeneral(obsSeated);
  seat(queue(generals, TEAM * 2 - obsSeated - genPinned.length, genPinned), TEAM * 2);
  if (seated.length < TEAM * 2) return ng("generalRoles", { shortage: roleShortage(generals, rolesOf) });

  // ---- チーム分け ----
  const split = (ps) => bestBalancedSplit(ps.map((p) => ({
    id: p.id, name: p.name, roles: p.roles, prefRoles: p.prefRoles || [], ngRoles: p.ngRoles || [],
    lockedTeam: teamOf(p), lockedRole: lockedRole(p),
  })), gapTh, laneLimit);
  let lineup = seated, result = split(lineup);
  if (!result) return ng("generalRoles", { shortage: null });

  // チームがほぼ固定されるぶんレート差が開きやすい。大きい時は、参加回数(と状態)が同じ人どうしの入替か、
  // 調整枠の投入(通常の編成と同じく、参加回数の多い3人のうち1人と交代)で縮める。固定した人は動かさない
  const count = (p) => counts[p.id] || 0;
  const power = (p) => ROLES.reduce((sum, r) => sum + p.roles[r].mu, 0);
  // 1回の編成で調べるチーム分けの数 = 一般の選手から補充に回る人の選び方。オブザーバーが5人そろえば1通り
  let ways = 1;
  for (let i = 1; i <= TEAM - obsSeated; i++) ways = (ways * (TEAM * 2 - obsSeated - i + 1)) / i;
  for (let round = 0; round < 5 && result.diff > DIFF_TARGET; round++) {
    const bench = pool.filter((p) => !pinned(p) && !lineup.includes(p));
    const swaps = [true, false].flatMap((group) => {
      const outs = lineup.filter((p) => !pinned(p) && isObserver(p) === group).sort((a, b) => count(b) - count(a));
      return bench.filter((p) => isObserver(p) === group).flatMap((inn) => outs
        .filter((out, i) => (statusRank(out) === statusRank(inn) && count(out) === count(inn)) || (inn.adjust && i < 3))
        .map((out) => ({ out, inn, gain: Math.abs(power(inn) - power(out)) })));
    }).sort((a, b) => b.gain - a.gain).slice(0, Math.max(1, Math.floor(ROUND_COST / ways))); // 強さの違いが大きい入替から
    let best = null;
    for (const { out, inn } of swaps) {
      const trial = lineup.map((p) => (p === out ? inn : p));
      const r = split(trial);
      if (!r || r.gapOver > result.gapOver) continue; // 組めない・組み直し推奨になる入替はしない
      if (!best || r.diff < best.r.diff) best = { r, trial };
    }
    if (!best || best.r.diff >= result.diff - 1) break;
    lineup = best.trial; result = best.r;
  }
  return { ok: true, result: { ...result, vsObserver: { side } }, seated: lineup, observers: obsSeated };
}
