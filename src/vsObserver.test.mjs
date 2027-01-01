// Node単体テスト（実行: node src/vsObserver.test.mjs）
import { planVsObserver, roleShortage, roleOverlap, isObserver } from "./vsObserver.js";
import { bestBalancedSplit, pickSeatsFairly } from "./balance.js";
import { poolForMatch } from "./lobby.js";

let failed = 0;
function assert(cond, label) {
  if (!cond) { console.error(`FAIL: ${label}`); failed++; }
  else console.log(`ok: ${label}`);
}
const ROLES = ["TOP", "JG", "MID", "ADC", "SUP"];
const not = (...ok) => ROLES.filter((r) => !ok.includes(r)); // ok 以外を全部NG
const P = (id, observer, mu = 60, extra = {}) => ({
  id, name: id, status: "active", baseMu: mu, roles: Object.fromEntries(ROLES.map((r) => [r, { mu }])),
  ...(observer ? { observer: true } : {}), ...extra,
});
const many = (prefix, n, observer, mu, extra) => Array.from({ length: n }, (_, i) => P(`${prefix}${i}`, observer, mu, extra));
const plan = (pool, { pins = {}, side = "A", counts = {}, fill = false } = {}) =>
  planVsObserver({ pool, prefOf: (p) => pins[p.id] || {}, side, counts, gapTh: 15, laneLimit: 3, fill });
const ids = (list) => list.map((x) => x.id).sort().join();
const byId = (pool) => Object.fromEntries(pool.map((p) => [p.id, p]));
// 編成として正しいか: 10人・重複なし・各チーム5ロール1人ずつ・NGなし
const legal = (r, pool) => {
  const all = [...r.result.teamA, ...r.result.teamB], m = byId(pool);
  return new Set(all.map((x) => x.id)).size === 10 && ids(all) === ids(r.seated)
    && [r.result.teamA, r.result.teamB].every((tm) => tm.map((x) => x.role).join() === ROLES.join())
    && all.every((x) => !(m[x.id].ngRoles || []).includes(x.role));
};

// ---- 基本: 片方がオブザーバーだけ、もう片方が一般だけ ----
const base = [...many("o", 5, true), ...many("g", 5, false)];
for (const side of ["A", "B"]) {
  const r = plan(base, { side });
  const obs = side === "A" ? r.result.teamA : r.result.teamB, gen = side === "A" ? r.result.teamB : r.result.teamA;
  assert(r.ok && legal(r, base) && obs.every((x) => x.id[0] === "o") && gen.every((x) => x.id[0] === "g"), `オブザーバー側=${side}: 5人全員がオブザーバー、相手は一般だけ`);
  assert(r.result.vsObserver.side === side && r.observers === 5, `オブザーバー側=${side}: 結果に側を記録する`);
}
assert(isObserver({ observer: true }) && !isObserver({}) && !isObserver(undefined), "タグの判定(選手が消えていても落ちない)");

// ---- 6人以上: 参加回数の少ない順に5人。余りは相手側にも入らない ----
const eight = [...many("o", 8, true), ...many("g", 7, false)];
const counts = { o0: 2, o1: 1, o2: 1, g0: 3, g1: 1 };
const e = plan(eight, { counts });
assert(ids(e.result.teamA) === "o3,o4,o5,o6,o7", "6人以上: 参加回数の少ない5人が出る");
assert(ids(e.result.teamB) === "g2,g3,g4,g5,g6", "相手側も参加回数の少ない順で、余ったオブザーバーは入らない");
const short = plan([...many("o", 8, true), ...many("g", 4, false)]);
assert(!short.ok && short.code === "fewGeneral" && short.need === 5 && short.n === 4, "一般が4人なら、余ったオブザーバーで埋めずに人数不足を返す");

// ---- 5人未満: 全員がオブザーバー側に入り、足りない枠は一般で補う ----
for (const k of [1, 2, 3, 4]) {
  const pool = [...many("o", k, true, 70), ...many("g", 12 - k, false, 55)];
  const r = plan(pool, { side: "B" });
  assert(r.ok && legal(r, pool) && r.observers === k && r.result.teamB.filter((x) => x.id[0] === "o").length === k && r.result.teamA.every((x) => x.id[0] === "g"), `オブザーバー${k}人: 全員が同じ側に入り、残り${5 - k}枠は一般`);
}
assert(plan(many("g", 12, false)).code === "noObserver", "オブザーバーが0人なら組まない");
const few = plan([...many("o", 3, true), ...many("g", 6, false)]);
assert(few.code === "fewGeneral" && few.need === 7 && few.n === 6, "補充の人数も含めて一般が足りなければ、必要人数を返す");

// ---- 調整枠・休み・第2試合の固定 ----
const adj = [...many("o", 5, true), P("o9", true, 60, { adjust: true }), ...many("g", 5, false), P("g9", false, 60, { adjust: true })];
assert(!ids(plan(adj).seated).includes("9"), "人数が足りていれば調整枠は出ない");
const adj2 = [...many("o", 4, true), P("o9", true, 60, { adjust: true }), ...many("g", 5, false)];
assert(ids(plan(adj2).result.teamA) === "o0,o1,o2,o3,o9", "オブザーバーが足りない時は、一般で補う前に調整枠のオブザーバーが入る");
const roster = [...base, P("o8", true, 60, { status: "rest" }), P("o9", true)];
assert(ids(poolForMatch(roster, { o9: { team: "A", match: 2 } }, 1, [])) === ids(base), "休みの人と第2試合に固定した人は候補に入らない(poolForMatch)");

// ---- NGレーン: 組める人に代える → それでも無理なら理由を返す ----
const noSup = [...many("o", 5, true, 60, { ngRoles: ["SUP"] }), P("o9", true), ...many("g", 5, false)];
const sub = plan(noSup, { counts: { o9: 5 } });
assert(sub.ok && legal(sub, noSup) && ids(sub.result.teamA).includes("o9"), "SUPができる人がいなければ、参加回数が多くてもSUPができるオブザーバーを入れる");
const allNoSup = [...many("o", 7, true, 60, { ngRoles: ["SUP"] }), ...many("g", 7, false)];
const ns = plan(allNoSup);
assert(!ns.ok && ns.code === "observerRoles" && ns.shortage.roles.join() === "SUP" && ns.shortage.n === 0 && ns.n === 1, "オブザーバー全員がSUPをNG: ロール名と人数を返す");
const nf = plan(allNoSup, { fill: true });
assert(nf.ok && legal(nf, allNoSup) && nf.observers === 4 && nf.result.teamA.find((x) => x.role === "SUP").id[0] === "g" && nf.result.teamB.every((x) => x.id[0] === "g"), "補充を許すと、埋められないSUPだけ一般が入る");
const noBot = [...many("o", 6, true, 60, { ngRoles: ["ADC", "SUP"] }), ...many("g", 8, false)];
const nb = plan(noBot);
assert(nb.shortage.roles.join() === "ADC,SUP" && nb.shortage.n === 0 && nb.n === 2 && plan(noBot, { fill: true }).observers === 3, "2つのロールが誰もできない場合は両方を返し、補充は2人");
const twoLanes = [...many("o", 3, true, 60, { ngRoles: ["ADC", "SUP"] }), ...many("x", 1, true), ...many("o1", 1, true, 60, { ngRoles: ["ADC", "SUP"] }), ...many("g", 5, false)];
const tl = plan(twoLanes);
assert(tl.code === "observerRoles" && tl.shortage.roles.join() === "ADC,SUP" && tl.shortage.n === 1, "ADCとSUPを1人しかできない場合は、2ロールの不足として返す");
const overlap = [P("o0", true, 60, { ngRoles: not("SUP"), rank: "初心者" }), P("o1", true, 60, { ngRoles: not("SUP"), rank: "初心者" }), ...many("g", 9, false)];
const ov = plan(overlap);
assert(ov.code === "observerRoles" && ov.overlap.roles.join() === "SUP" && ov.overlap.names.join() === "o0,o1", "5人未満で担当ロールが重なる時は、重なっている人を返す");
assert(plan(overlap, { fill: true }).observers === 1, "補充を許すと、重なった1人が控えになる");
const genNo = [...many("o", 5, true), ...many("g", 8, false, 60, { ngRoles: ["JG"] })];
const gn = plan(genNo);
assert(gn.code === "generalRoles" && gn.shortage.roles.join() === "JG" && gn.shortage.n === 0, "相手側(一般)でJGができる人がいない: ロール名を返す");

// ---- 事前固定 ----
const pin = (team, role, match) => ({ team: team || "AUTO", role: role || "AUTO", ...(match ? { match } : {}) });
const pr = plan(eight, { counts, pins: { o0: pin(null, "MID"), g0: pin("B", "TOP") } });
assert(pr.ok && pr.result.teamA.find((x) => x.role === "MID").id === "o0" && pr.result.teamB.find((x) => x.role === "TOP").id === "g0", "固定した人は参加回数が多くても、固定どおりのロールに入る");
const ws = plan(base, { pins: { o0: pin("B", "TOP") } });
assert(ws.code === "observerWrongSide" && ws.names.join() === "o0" && ws.team === "B", "オブザーバーが相手側に固定されている");
assert(plan(base, { side: "B", pins: { o0: pin("B", "TOP") } }).ok, "オブザーバー側を変えれば同じ固定で組める");
const gs = plan(base, { pins: { g0: pin("A") } });
assert(gs.code === "generalWrongSide" && gs.names.join() === "g0" && gs.max === 0, "一般がオブザーバー側に固定されている(空きなし)");
const four = [...many("o", 4, true), ...many("g", 7, false)];
const fp = plan(four, { pins: { g0: pin("A", "JG") } });
assert(fp.ok && fp.result.teamA.find((x) => x.role === "JG").id === "g0", "4人なら、オブザーバー側に固定した一般が補充の枠に入る");
assert(plan(four, { pins: { g0: pin("A"), g1: pin("A") } }).code === "generalWrongSide", "補充の枠より多く固定されている");
assert(plan(eight, { pins: Object.fromEntries(eight.slice(0, 6).map((p) => [p.id, pin(null, ROLES[0])])) }).code === "observerPinOver", "オブザーバーが6人固定されている");
assert(plan(eight, { pins: Object.fromEntries(["g0", "g1", "g2", "g3", "g4", "g5"].map((id, i) => [id, pin(null, ROLES[i % 5])])) }).code === "generalPinOver", "一般が6人固定されている");
const dup = plan(base, { pins: { o0: pin(null, "TOP"), o1: pin(null, "TOP") } });
assert(dup.code === "pins" && dup.issues.some((x) => x.code === "laneDup" && x.team === "A" && x.role === "TOP"), "チームを指定しない固定でも、オブザーバー2人の同じロールは重なりになる");
const pn = plan([P("o0", true, 60, { ngRoles: ["TOP"] }), ...many("x", 5, true), ...many("g", 5, false)], { pins: { o0: pin("A", "TOP") } });
assert(pn.code === "pinBlocked" && pn.names.join() === "o0", "固定したロールが後からNGになった人を返す");
assert(plan(base, { pins: { o0: pin("B", "TOP", 2) } }).ok, "第2試合の固定は第1試合の編成に影響しない");

// ---- レート差: 参加回数が同じ人どうしなら、差が縮まる人を選ぶ。回数の違う人とは入れ替えない ----
const weak = many("g", 5, false, 40), strong = many("h", 5, false, 70);
const close = plan([...many("o", 5, true, 70), ...weak, ...strong]);
assert(close.result.diff <= 12, `レート差が縮まる相手を選ぶ(実際 ${close.result.diff}pt)`);
const far = plan([...many("o", 5, true, 70), ...weak, ...strong], { counts: Object.fromEntries(strong.map((p) => [p.id, 1])) });
assert(ids(far.result.teamB) === ids(weak), "参加回数の多い人を、レート差のために先に出すことはしない");
const keep = plan([...many("o", 5, true, 70), ...weak, ...strong], { pins: { g0: pin("B") } });
assert(ids(keep.result.teamB).includes("g0"), "固定した人は入れ替えの対象にしない");

// ---- 総当たりとの照合: 組める組み合わせがあれば必ず見つけ、なければ必ず理由を返す ----
let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const choose = (arr, k) => (k === 0 ? [[]] : arr.flatMap((x, i) => choose(arr.slice(i + 1), k - 1).map((c) => [x, ...c])));
const canFill = (five) => { const rec = (i, used) => i === 5 || ROLES.some((r) => !used.includes(r) && !five[i].ngRoles.includes(r) && rec(i + 1, [...used, r])); return rec(0, []); };
let same = 0, okN = 0, bad = 0;
for (let z = 0; z < 300; z++) {
  const ngs = () => ({ ngRoles: ROLES.filter(() => rnd() < 0.5).slice(0, 4), prefRoles: [] });
  const pool = [...Array.from({ length: 5 + Math.floor(rnd() * 3) }, (_, i) => P(`o${i}`, true, 50 + rnd() * 20, ngs())), ...Array.from({ length: 5 + Math.floor(rnd() * 3) }, (_, i) => P(`g${i}`, false, 50 + rnd() * 20, ngs()))];
  const obsOk = choose(pool.filter(isObserver), 5).some(canFill), genOk = choose(pool.filter((p) => !isObserver(p)), 5).some(canFill);
  const r = plan(pool);
  const right = r.ok ? obsOk && genOk && legal(r, pool) && r.result.teamA.every((x) => x.id[0] === "o") && r.result.teamB.every((x) => x.id[0] === "g")
    : !obsOk ? r.code === "observerRoles" && !!r.shortage : !genOk && r.code === "generalRoles" && !!r.shortage;
  if (right) same++; else bad++;
  if (r.ok) okN++;
}
assert(bad === 0 && okN > 50 && okN < 250, `総当たりと一致: ${same}/300(組めた ${okN} 件)`);

// ---- 理由の説明 ----
const rolesOf = (p) => ROLES.filter((r) => !(p.ngRoles || []).includes(r));
assert(roleShortage(many("o", 5, true), rolesOf) === null && roleOverlap(many("o", 5, true), rolesOf) === null, "不足も重なりもなければ null");
assert(roleOverlap([P("z", true, 60, { ngRoles: ROLES })], rolesOf).roles.length === 0, "担当できるロールが無い人は、ロール0個の重なりとして返す");

// ---- 通常の編成はタグの影響を受けない ----
const mixed = Array.from({ length: 14 }, (_, i) => P(`m${i}`, false, 45 + i * 3, { prefRoles: [ROLES[i % 5]], ngRoles: [ROLES[(i + 2) % 5]] }));
const tagged = mixed.map((p, i) => (i % 2 ? { ...p, observer: true } : p));
const normal = (pool) => JSON.stringify(bestBalancedSplit(pickSeatsFairly(pool, 10, {})));
assert(normal(mixed) === normal(tagged), "タグが付いていても通常の編成の結果は同じ");

console.log(failed === 0 ? "\nすべて成功" : `\n${failed}件失敗`);
process.exit(failed === 0 ? 0 : 1);
