import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { theme, WIN_BADGE_IMG, LOSE_BADGE_IMG, THEME_LIST, FONT_LIST, applyTheme, resolveThemeKey } from "./theme.js";
import { fileToImage, analyzeKda, toThumbnailBase64 } from "./scoreboardOcr.js";
import { initializeApp } from "firebase/app";
import { getDatabase, ref, onValue, set as fbSet, update as fbUpdate, remove as fbRemove, runTransaction } from "firebase/database";
import {
  Trophy, Swords, CheckCircle2, History, Users, UserPlus,
  Scale, Trash2, Loader2, X, UserRound, Pencil, Medal, ExternalLink, ListOrdered, Palette, Coins, RefreshCw, TrendingUp, Sparkles,
  MessageSquare, ThumbsUp, Send, Ban, Play, Pause, Volume2, VolumeX, Flag, Shuffle, Crown, Lock, Crosshair, Handshake, Database, Eye
} from "lucide-react";
import { computeEfficiency, PERCENT_DISPLAY_KEYS } from "./itemEfficiency.js";
import { CHAMPSTATS, CHAMPSTATS_PATCH } from "./champStats.js";
import { computeAt, STAT_ROWS, COMPARE_LEVELS, MAX_LEVEL } from "./champGrowth.js";
import { BACKUP_FORMAT, buildBackup, backupToNodes } from "./backup.js";
import { clockView, isAutoDue } from "./draftTimer.js";
import { usableFirst } from "./draftList.js";
import { computePickRates, sortPickRates, PICK_WR_MIN } from "./pickRate.js";
import { unknownChamps, suggestChamp } from "./champCheck.js";
import { historyView, HIST_PAGE } from "./matchHistory.js";
import { FEARLESS_DATA_VER, isNewDeploy, oldClientWrote } from "./appVersion.js";
import { MATCHUP_WARN_DEFAULT, MATCHUP_LANES_DEFAULT, statusRank, pickSeatsFairly, bestBalancedSplit } from "./balance.js";
import { planVsObserver, isObserver } from "./vsObserver.js";
import { splitIntoLobbies, lobbySwapCandidates, remainingPool, pinMatchOf, isPinnedFor, poolForMatch, splitWithPins, pinChangeClears, pinIssues } from "./lobby.js";
import {
  MU0, SIGMA_RATED, SIGMA_UNRANKED, SIGMA_FLOOR, BETA, TAU, K_SCALE, STREAK_STEP, STREAK_MAX_MULT, STREAK_MIN_MULT,
  RATING_FLOOR, RATING_CEIL, clampRating, ROLES, RANKS, PROF_RATE, PROF_SIGMA_MULT,
  rankMu, effectiveBaseMu, initRoles, computeLaneUpdate, applyMatchToPlayers, recomputeAll,
  validateMatchEntries, patchPlayerById,
} from "./rating.js";
import {
  FX_ROLES, DEFAULT_RULES, STAGE_JA, toTenths, fmtTenths, sumTenths, slotLiveMu, bestRoleOf, normalizeRules, isMasterPlusAuto, snapshotMember, snapshotSub,
  teamSubs, teamPlayerIds, playerNameIn, starterLineup, validateTeam, validateLineup, orderTeams, buildSchedule, gameList,
  resolveBracket, hasAnyResult, finalPlacements, fearlessLocked, fearlessConflicts, sideChooser, subRoleUsage,
  tournamentStats, drawSeeds, drawSurvivors, gamePicks, fearlessBlocked, findDraftRecord, splitChampList, isEntryOpen,
} from "./fearless.js";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from "recharts";
import { t, setLang, getLang, rankLabel, rankShortLang, initialLang, dateLocale, DICT, brackets, paren, midDot } from "./i18n.js";
import { champLabel, champCanonical, CHAMP_I18N } from "./champNames.js";
import { PAGE_SOURCE } from "./pageSource.js";
import { matchExpectations, allyPairs, roleComboKey } from "./synergy.js";
import { BIG_GAP_PT, INSIGHT_MIN_N, matchLaneDiffs, roleImpact, pairMatrix, hasBigGap, rateWithMargin, pairInsights } from "./roleImpact.js";

/* 更新履歴。リリースのたびに先頭へ追記(手動管理)。Discordコピー文面と同様、UI言語に関わらず日本語固定 */
// 更新履歴パネルで最初に見せる件数(残りは「過去の更新も表示」で展開)
const CHANGELOG_SHOWN = 5;
const CHANGELOG = [
  { date: "2027-01-01", text: "マッチングに「VSオブザーバー」を追加。片方のチームをオブザーバー、もう片方を一般の選手で固めて自動で組める(オブザーバーが5人未満の時は一般の選手で補充)。オブザーバーのタグは「選手一覧」の目のマークで付け外し(管理者PASS)" },
  { date: "2027-01-01", text: "テーマカラーに緑系の「翡翠」と赤いダークテーマの「深紅」を追加し、ほかと似ていた紅葉と鈍色を廃止(使っていた端末は桜・空色に切り替わります)" },
  { date: "2027-01-01", text: "テーマカラーを22種から12種に整理して色の順に並べ替え、橙・紅葉・ダークなどの配色を見やすく調整。廃止したテーマを使っていた端末は近い色のテーマに切り替わります" },
  { date: "2027-01-01", text: "表示設定のテーマカラーと書体の名前が、英語・韓国語でも日本語のままだったのを修正" },
  { date: "2027-01-01", text: "全画面のレイアウトを調整。試合履歴が横にはみ出さず勝者まで見えるように、スマホでは試合報告のチャンピオン欄を広げ、見出しを短くし、選択中のタブが隠れないように。ほかに回数の枠のずれ、表の横あふれ、文字切れなどを修正" },
  { date: "2027-01-01", text: "「⑤ データベース」を「⑤ 成績データ」(順位表・個人成績・記録・ピック率・レート表)と「⑥ データベース」(ロール分析・相性ランキング・アイテム効率・ステータス成長)に分割。大会は⑦、要望は⑧に" },
  { date: "2027-01-01", text: "試合履歴の月の絞り込みと、ピック率の「よく使う人」の回数を見やすいレイアウトに変更" },
  { date: "2027-01-01", text: "試合を削除する前に、対象の試合を示して毎回確認するように" },
  { date: "2027-01-01", text: "管理者がダイアログを開いている間に別の端末で試合が承認されると、その試合のレートが反映されないことがある不具合を修正。英語・韓国語の翻訳と用語を見直し" },
  { date: "2027-01-01", text: "試合履歴(個別・全体)を月で絞り込めるように。直近50件より古い試合も表示・編集・削除が可能に" },
  { date: "2027-01-01", text: "試合報告・試合の編集で、チャンピオン一覧にない名前を保存前に確認するように(近い名前も提案)。誤入力が入力候補に自動追加されないように変更" },
  { date: "2027-01-01", text: "成績データに「ピック率」タブを追加(過去の全試合からチャンピオンごとのピック率・勝率・よく使う人を集計。ロール別の表示も可)" },
  { date: "2026-10-27", text: "個人成績で、参加率・KDA・勝率・サイド別勝率・スコア一覧・相性・直近の調子をロールごとに見られるように(「表示するロール」)。ロール別の勝率の平均にKDA未記録の試合が入っていなかったのを修正" },
  { date: "2026-10-27", text: "データベースに「相性ランキング」を追加(味方ペアごとに、試合前のレートから予想した勝率と実際の勝率の差。ロール別・選手別にも絞り込める)。個人成績の「相性のいい味方/苦手な相手」をロール別に分けて見られるように" },
  { date: "2026-10-27", text: "ロール分析の組み合わせ表に「分析コメント」を追加(対で逆転・勝ち寄り・負け寄り・傾向・偏りなし・データ不足を定型文で表示。Discord用コピーにも入る)" },
  { date: "2026-10-27", text: "更新履歴は最近の5件だけ表示し、それより前は「過去の更新も表示」で開くように" },
  { date: "2026-10-27", text: "データベースに「ロール分析」を追加。対面のレートが高い側の勝率をロールごとに集計し、「組み合わせ表」では「JGで高く、ADCで大きく離された試合」のような組み合わせ別の勝率も見られる(差の基準はボタンか数値で指定)。試合ごとのレーン差の一覧と、大差のレーンがある試合の絞り込みも追加" },
  { date: "2026-10-27", text: "表示設定にカラー6種(色覚配慮・高コントラスト・漆黒・金紺・紅葉・葡萄)と書体4種(BIZ UDPゴシック・角ゴシック・丸ゴシック・ドット)を追加。旧「丸文字」は「手書き風」に改名。書体は選んだものだけ読み込むようにして起動を軽く" },
  { date: "2026-10-27", text: "修正: 一部のカラー(紅・山吹・橙・桜など)でブルーサイドが赤系、レッドサイドが青系で表示されていたのを修正。スマホでデータベースなどのサブタブが重なって表示されるのを修正" },
  { date: "2026-10-24", text: "大会タブを追加(フィアレス大会のチーム登録・対戦表・大会用ドラフト・ピック記録・大会成績)。大会用ドラフトで確定した試合はピック記録へ自動反映。マッチングにチームビルダーを追加" },
  { date: "2026-10-22", text: "フィアレス: 手番が切り替わると音が鳴るように(自チームの番は高い2音、残り5秒からカウントダウン音、端末ごとにON/OFF)" },
  { date: "2026-10-19", text: "選手登録の入力欄を「ディスコード名」「Riot ID(ゲーム名)」「#タグ」の3つに分割(「名前#タグ」の貼り付けは自動で分割)" },
  { date: "2026-10-10", text: "フィアレス: ピック後のロール宣言を追加(両チーム確定まで相手には非公開)。「1つ戻す」で持ち時間が延びないように変更(キャプテンは相手が次の手を打つまで自分の手のみ)" },
  { date: "2026-10-08", text: "引継ぎ機能を追加(全データのバックアップ、引継ぎ用HTML、移転設定)" },
  { date: "2026-10-06", text: "フィアレスドラフト画面を追加(マッチング→フィアレス。BAN/PICK・使用済みチャンプの制限・30秒タイマー・キャプテン制限)" },
  { date: "2026-10-04", text: "NGレーンは3つまでに(初心者は除く)。チーム分けを格差の出にくい計算に変更" },
  { date: "2026-09-26", text: "要望掲示板を追加(要望の投稿・賛同と、運営からの回答)" },
  { date: "2026-09-08", text: "チャンピオン基礎ステータス成長タブを追加" },
  { date: "2026-08-22", text: "出欠管理の自分カードから、ランク・熟練度の変更申請ができるように" },
  { date: "2026-08-20", text: "個人成績「概要」タブのレイアウトを改善" },
  { date: "2026-08-18", text: "マッチング画面をリニューアル(結果を全幅表示、レート格差の警告しきい値を表示)" },
];

/* ---------------------------------------------------------
   Rating engine — Bayesian skill rating (TrueSkill/OpenSkill
   inspired simplified model). Per-role mu/sigma.
--------------------------------------------------------- */

const CHAMPIONS = [
  "アーゴット","アーリ","アイバーン","アカリ","アクシャン","アジール","アッシュ","アニー","アニビア","アフェリオス",
  "アムム","アリスター","アンベッサ","イラオイ","イレリア","イブリン","ヴァイ","ヴァルス","ヴィエゴ","ビクター",
  "ヴェイン","ヴェックス","ヴェル＝コズ","ウーコン","ウディア","エイトロックス","エコー","エズリアル","エリス","オラフ",
  "オリアナ","オレリオン・ソル","オーン","オーロラ","カ＝ジックス","カーサス","カイ＝サ","カシオペア","カタリナ","カミール",
  "カリスタ","カルマ","カサディン","ガリオ","ガレン","ガングプランク","キヤナ","キンドレッド","グウェン","クイン",
  "グラガス","グレイブス","クレッド","カ・サンテ","ケイトリン","ケイル","ケイン","ケネン","コーキ","コグ＝マウ",
  "サイオン","サイラス","ザック","ザーヘン","サミーラ","ザヤ","ザイラ","ジェイス","シェン","ジグス","ジャーヴァンⅣ",
  "ジャックス","ジャンナ","シャコ","シヴァーナ","シヴィア","シンジド","シンドラ","シン・ジャオ","ジン","ジンクス","ジリアン",
  "スウェイン","スカーナー","スモルダー","スレッシュ","セジュアニ","セト","セナ","セラフィーン","ゼド","ゼラス","ゼリ",
  "ソナ","ソラカ","ゾーイ","タム・ケンチ","タリック","タリヤ","タロン","ダイアナ","ダリウス","チョ＝ガス","ツイステッド・フェイト",
  "ティーモ","トゥイッチ","ドクター・ムンド","トランドル","トリスターナ","トリンダメア","ドレイヴン","ナー","ナサス","ナフィーリ",
  "ナミ","ニーコ","ニーラ","ニダリー","ヌヌ＆ウィルンプ","ノーチラス","ノクターン","バード","ハイマーディンガー","パイク",
  "パンテオン","ヘカリム","フィオラ","フィズ","フィドルスティックス","フェイ","ブライアー","ブラウム","ブラッドミア","ブランド","ブリッツクランク",
  "ベイガー","ベル＝ヴェス","ポッピー","ボリベア","マオカイ","マスター・イー","マルザハール","マルファイト","ミス・フォーチュン","ミリオ",
  "メル","モルガナ","モルデカイザー","ヤスオ","ユーミ","ユナラ","ヨネ","ヨリック","ラムス","ライズ",
  "ラカン","ラックス","ランブル","リー・シン","リヴェン","リサンドラ","リリア","ルシアン","ルブラン","ルル","レク＝サイ",
  "レナータ・グラスク","レネクトン","レル","レオナ","レンガー","ロック","ワーウィック"
];
const APP_CONF = (typeof window !== "undefined" && window.APP_CONFIG) || {};
const ADMIN_PASS = APP_CONF.adminPass || "37564";

// ---- テーマ準拠ダイアログ基盤 -------------------------------------------
// window.alert/confirm/promptの置き換え。コンポーネントがマウント時に_dialogSetを登録し、
// モジュールスコープの関数からPromiseベースでモーダルを起動する。
let _dialogSet = null; // コンポーネントのsetDialog
function pushDialog(d) {
  return new Promise((resolve) => { _dialogSet({ ...d, resolve }); });
}
// メッセージ内の指定語(選手名・ロール名等)をアクセント色で強調
function highlightNames(msg, names = []) {
  let parts = [msg];
  names.filter(Boolean).forEach((nm, ni) => {
    parts = parts.flatMap((seg) => {
      if (typeof seg !== "string" || !seg.includes(nm)) return [seg];
      const out = [];
      seg.split(nm).forEach((piece, i, arr) => {
        out.push(piece);
        if (i < arr.length - 1) out.push(<b key={`hl_${ni}_${i}`} style={{ color: theme.accent, fontWeight: 700 }}>{nm}</b>);
      });
      return out;
    });
  });
  return parts;
}
function themedAlert(msg, names = [], opts = {}) {
  if (!_dialogSet) { window.alert(msg); return Promise.resolve(); }
  return pushDialog({ type: "alert", content: highlightNames(msg, names), nowrap: !!opts.nowrap });
}
function themedConfirm(msg, names = []) {
  if (!_dialogSet) return Promise.resolve(window.confirm(msg));
  return pushDialog({ type: "confirm", content: highlightNames(msg, names) });
}
function themedPrompt(msg, { password = false, defaultValue = "" } = {}) {
  if (!_dialogSet) return Promise.resolve(window.prompt(msg, defaultValue));
  return pushDialog({ type: "prompt", content: highlightNames(msg), password, defaultValue });
}

// 管理者PASSをテーマモーダルで都度要求する共通ヘルパー。
// 一度正しく入力されたPASSはモジュールスコープにキャッシュし、以後の操作では再要求しない
// (連続操作の負担軽減。localStorage等の永続化はしないためリロードで消える)。
let adminPassCache = null;
async function requireAdminPass(label) {
  if (adminPassCache === ADMIN_PASS) return true;
  const v = await themedPrompt(`${label}\n${t("common.001")}`, { password: true });
  if (v === null) return false;
  if (v !== ADMIN_PASS) { await themedAlert(t("common.002")); return false; }
  adminPassCache = v;
  return true;
}
const VIEW_PASS = APP_CONF.viewPass || "";
// League Classic(2026/07/29, パッチ26.15〜)のチャンピオンはDDragonに別エントリとして
// 追加されており、id が "Jade_" 接頭辞・key が 60000+元key で、表示名は通常版と完全に同一。
// 記録は表示名(日本語)を正準値として保存しているため、そのまま取り込むと入力候補が二重化し、
// champImgMap も後勝ちでアイコンが上書きされてしまう。通常版のみを採用する。
const CLASSIC_ID_PREFIX = "Jade_";
const CLASSIC_KEY_BASE = 60000;
const isClassicChamp = (ch) =>
  String(ch.id || "").startsWith(CLASSIC_ID_PREFIX) || Number(ch.key) >= CLASSIC_KEY_BASE;


// 対面(同ロール)のμ差がこの値以上なら「格差マッチアップ」として警告する(pt)。
// 編成はブロックせず注意喚起のみ。管理者が設定画面から変更でき、全端末で共有される。
const MATCHUP_WARN_MIN = 5;
const MATCHUP_WARN_MAX = 60;
const clampMatchupWarn = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return MATCHUP_WARN_DEFAULT;
  return Math.min(MATCHUP_WARN_MAX, Math.max(MATCHUP_WARN_MIN, Math.round(n * 10) / 10));
};

// 格差マッチアップのレーン数がこの値以上なら「組み直し推奨」まで強めて警告する(レーン数)。
// 管理者が設定画面から変更でき、全端末で共有される。
const MATCHUP_LANES_MIN = 1;
const MATCHUP_LANES_MAX = 5;
const clampMatchupLanes = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return MATCHUP_LANES_DEFAULT;
  return Math.min(MATCHUP_LANES_MAX, Math.max(MATCHUP_LANES_MIN, Math.round(n)));
};

// NGレーンの上限。1ロール以外NGの申告が重なると同ロールが固定され格差マッチが避けられないため、
// 最低2レーンは担当可能にしてもらう。ランク「初心者」のみ対象外。
const NG_ROLE_MAX = 3;
const ngLimited = (p) => p.rank !== "初心者";

// 対面(同ロール)のレート差がしきい値以上のマッチアップを列挙する。
// μは編成時スナップショット(slot.mu)ではなく現在の選手データを優先する。
// 編成後に承認等でレートが動いた場合、対面比較タブの表示(statFor)とズレるのを防ぐため
// (liveWanted / liveNg と同じ「表示はライブ計算」方針に揃える)。
// チーム分け結果のレート差(表示)。両チームの「計」(表示値の合計)の差にして、画面の数字と必ず一致させる
// (保存済みの balanceResult.diff は旧方式で計算されている場合があるため使わない)
// 枠の値は現在のレート(slotLiveMu)。選手カード・計・対面格差の警告と同じ値を使う
const fxTeamSum10 = (list, players) => sumTenths(list.map((x) => slotLiveMu(x, players)));
const fxShownTeamDiff = (br, players) => fmtTenths(Math.abs(fxTeamSum10(br.teamA, players) - fxTeamSum10(br.teamB, players)));
const fxShownLaneDiff = (br, players) => fmtTenths(ROLES.reduce((s, r) => {
  const a = br.teamA.find((x) => x.role === r), b = br.teamB.find((x) => x.role === r);
  return a && b ? s + Math.abs(toTenths(slotLiveMu(a, players)) - toTenths(slotLiveMu(b, players))) : s;
}, 0));

function matchupGaps(balanceResult, players, threshold) {
  if (!balanceResult || !balanceResult.teamA || !balanceResult.teamB) return [];
  const th = clampMatchupWarn(threshold);
  // 判定・表示とも画面の表示値(小数第1位)で行う(生の値だと「表示上15.0差なのに警告が出ない」等のずれが出るため)
  const muOf = (slot) => {
    const p = players.find((x) => x.id === slot.id);
    const live = p?.roles?.[slot.role]?.mu;
    const v = slotLiveMu(slot, players);
    return v === v ? toTenths(v) / 10 : NaN;
  };
  const out = [];
  ROLES.forEach((role) => {
    const a = balanceResult.teamA.find((x) => x.role === role);
    const b = balanceResult.teamB.find((x) => x.role === role);
    if (!a || !b) return; // 片側欠員のレーンは判定しない
    const muA = muOf(a), muB = muOf(b);
    if (muA !== muA || muB !== muB) return; // NaNガード(既存 laneDiff と同方針)
    const diff = Math.abs(toTenths(muA) - toTenths(muB)) / 10;
    if (toTenths(diff) < toTenths(th)) return;
    out.push({
      role, diff,
      aId: a.id, bId: b.id, aName: a.name, bName: b.name, muA, muB,
      hiName: muA >= muB ? a.name : b.name,
      loName: muA >= muB ? b.name : a.name,
      hiMu: Math.max(muA, muB), loMu: Math.min(muA, muB),
      favor: muA > muB ? "A" : "B",
    });
  });
  return out; // ROLES順(TOP→SUP)
}

// ---- アイテム効率タブ: 統合statsキー→表示名i18nキー ----
const ITEM_STAT_LABEL_KEY = {
  FlatPhysicalDamageMod: "items.021", FlatMagicDamageMod: "items.022",
  FlatArmorMod: "items.023", FlatSpellBlockMod: "items.024",
  FlatHPPoolMod: "items.025", FlatMPPoolMod: "items.026",
  PercentAttackSpeedMod: "items.027", FlatCritChanceMod: "items.028",
  FlatMovementSpeedMod: "items.029", PercentMovementSpeedMod: "items.043",
  PercentLifeStealMod: "items.030", abilityHaste: "items.031",
  lethality: "items.032", magicPen: "items.033", percentMagicPen: "items.040",
  percentArmorPen: "items.034", tenacity: "items.035", omnivamp: "items.036",
  healShieldPower: "items.037", FlatHPRegenMod: "items.038", FlatMPRegenMod: "items.039",
};
// ---- 能力値名フィルタ(同一表示名のキーはグループ化: 移動速度の実数/%等) ----
const ITEM_STAT_FILTER_GROUPS = [
  { labelKey: "items.021", keys: ["FlatPhysicalDamageMod"] },
  { labelKey: "items.022", keys: ["FlatMagicDamageMod"] },
  { labelKey: "items.023", keys: ["FlatArmorMod"] },
  { labelKey: "items.024", keys: ["FlatSpellBlockMod"] },
  { labelKey: "items.025", keys: ["FlatHPPoolMod"] },
  { labelKey: "items.026", keys: ["FlatMPPoolMod"] },
  { labelKey: "items.027", keys: ["PercentAttackSpeedMod"] },
  { labelKey: "items.028", keys: ["FlatCritChanceMod"] },
  { labelKey: "items.029", keys: ["FlatMovementSpeedMod"] },
  { labelKey: "items.043", keys: ["PercentMovementSpeedMod"] },
  { labelKey: "items.030", keys: ["PercentLifeStealMod"] },
  { labelKey: "items.031", keys: ["abilityHaste"] },
  { labelKey: "items.032", keys: ["lethality"] },
  { labelKey: "items.033", keys: ["magicPen"] },
  { labelKey: "items.040", keys: ["percentMagicPen"] },
  { labelKey: "items.034", keys: ["percentArmorPen"] },
  { labelKey: "items.035", keys: ["tenacity"] },
  { labelKey: "items.037", keys: ["healShieldPower"] },
  { labelKey: "items.036", keys: ["omnivamp"] },
  { labelKey: "items.038", keys: ["FlatHPRegenMod"] },
  { labelKey: "items.039", keys: ["FlatMPRegenMod"] },
];
const ITEM_TIERS = [
  { key: "ALL", labelKey: "items.004" }, { key: "base", labelKey: "items.005" },
  { key: "epic", labelKey: "items.006" }, { key: "legendary", labelKey: "items.007" },
];
// チームA=ブルーサイド / チームB=レッドサイド
const sideLabel = (side) => (side === "A" ? t("report.011") : t("report.012"));
// 報告者名が空の時の保存値(DBは日本語)。表示だけ翻訳する
const ANON_REPORTER = "匿名";
const reporterLabel = (name) => (name === ANON_REPORTER ? t("shell.012") : name);
const PROFS = ["◎", "〇", "△", "×"];
// 選手カード表示用の短縮表記(登録プルダウンの選択肢名はそのまま)
const RANK_SHORT = { "マスター": "M", "グランドマスター": "GM", "チャレンジャー": "C", "アンランク": "U", "初心者": "初" };
const rankShort = (rank) => RANK_SHORT[rank] || rank;

// 実効習熟: 現在μ÷ランク基準値から実績ベースの習熟を逆算(表示専用、レート非干渉)
function effectiveProf(mu, baseMu) {
  const ratio = mu / Math.max(baseMu, 1);
  if (ratio >= 0.96) return "◎";
  if (ratio >= 0.885) return "〇";
  if (ratio >= 0.80) return "△";
  return "×";
}

// OTP(1人1体・ロール紐付け)。登録ロールに配置された時だけ有効になり、自チームのバン保護枠へ自動反映される
function otpChampFor(p, role) {
  return p && p.otp && p.otp.champion && p.otp.role === role ? p.otp.champion : null;
}


// 旧データ(単一mu/sigma)を移行
function migratePlayer(p) {
  // 承認順が時系列と食い違うと直近成績/レート推移が乱れるため、読み込み時に時系列へ正規化
  const kdaHistory = [...(p.kdaHistory || [])].sort((a, b) => (a.ts || 0) - (b.ts || 0));
  const rawStatus = p.status || (p.inactive ? "rest" : "active");
  const status = rawStatus === "adjust" ? "active" : rawStatus; // active/rest の2値
  const adjust = status === "rest" ? false : (rawStatus === "adjust" || !!p.adjust);
  const prefRoles = p.prefRoles || [];
  // 上限導入前にNG超過だった選手はリセットし、選び直してもらう(どれを残すか機械的に決められないため)
  const ngRaw = p.ngRoles || [];
  const ngRoles = ngLimited(p) && ngRaw.length > NG_ROLE_MAX ? [] : ngRaw;
  // 出欠ボード用: 自己申告の参加可能時間・ひとことメモ・最終応答時刻(未設定=未回答扱い)
  const availFrom = p.availFrom || "";
  const availTo = p.availTo || "";
  const memo = p.memo || "";
  const respondedAt = p.respondedAt || null;
  if (p.roles) {
    const roles = {};
    ROLES.forEach((r) => { roles[r] = { streak: 0, ...p.roles[r] }; });
    return { ...p, roles, kdaHistory, status, adjust, prefRoles, ngRoles, availFrom, availTo, memo, respondedAt };
  }
  const roles = {};
  ROLES.forEach((r) => {
    roles[r] = { mu: p.mu ?? MU0, sigma: p.sigma ?? SIGMA_RATED, prof: "〇", streak: 0 };
  });
  return { ...p, roles, kdaHistory, status, adjust, prefRoles, ngRoles, availFrom, availTo, memo, respondedAt };
}

// 順位基準: 保守的推定値 = μ − σ (信頼度込みの下限見積り)
// サモナー名#タグ からOP.GG(JPサーバー)のリンクを生成。タグが無い場合はnull。
function opggUrl(summonerName) {
  if (!summonerName || !summonerName.includes("#")) return null;
  const [name, tag] = summonerName.split("#");
  if (!name.trim() || !tag.trim()) return null;
  return `https://www.op.gg/summoners/jp/${encodeURIComponent(name.trim())}-${encodeURIComponent(tag.trim())}`;
}

function conservative(mu, sigma) {
  return mu - sigma;
}

// 代表レート = ◎ロール(複数なら最高μ)。◎が無ければ全ロール最高μ。
function mainRoleOf(p) {
  const best = ROLES.filter((r) => p.roles[r].prof === "◎");
  const pool = best.length ? best : ROLES;
  return pool.reduce((a, b) => (p.roles[a].mu >= p.roles[b].mu ? a : b));
}
function repRating(p) {
  const r = mainRoleOf(p);
  return p.roles[r];
}


// 選手1人分のプロフィール集計(参加/勝率/KDA/サイド別勝率/直近の調子/相性のいい味方・苦手な相手)。
// 「記録」タブの選手詳細パネルと「個人成績」タブで共通利用する(重複実装による乖離を避けるため)。
// roleFilter: "ALL" または ROLES の値。指定時は該当ロールの試合のみで再集計する。
function computePlayerProfile(p, roleFilter, players, matches, approvedMatches) {
  const roleFiltered = (h) => roleFilter === "ALL" || h.role === roleFilter;
  const sideOf = (h) => h.side || (() => {
    const m = matches.find((x) => x.id === h.matchId);
    return m?.entries.find((e) => e.playerId === p.id)?.team;
  })();
  const hist = [...p.kdaHistory].filter(roleFiltered).sort((a, b) => a.ts - b.ts)
    .map((h) => ({ ...h, side: sideOf(h) }));
  const wins = roleFilter === "ALL" ? p.wins : hist.filter((x) => x.won).length;
  const losses = roleFilter === "ALL" ? p.losses : hist.filter((x) => x.won === false).length;
  const games = wins + losses;
  const kdaHist = hist.filter((x) => x.k != null || x.d != null || x.a != null);
  const sum = (f) => kdaHist.reduce((s, x) => s + (x[f] || 0), 0);
  const avgK = kdaHist.length ? sum("k") / kdaHist.length : 0;
  const avgD = kdaHist.length ? sum("d") / kdaHist.length : 0;
  const avgA = kdaHist.length ? sum("a") / kdaHist.length : 0;
  const kdaRatio = kdaHist.length ? (sum("k") + sum("a")) / Math.max(sum("d"), 1) : 0;
  const wr = games ? wins / games : 0;

  // ロール内訳(選手の全体的な出場傾向。roleFilterに関係なく表示するため常に全履歴から集計)
  const roleCounts = {};
  p.kdaHistory.forEach((h) => { roleCounts[h.role] = (roleCounts[h.role] || 0) + 1; });
  const roleBadges = Object.entries(roleCounts).sort((x, y) => y[1] - x[1]).slice(0, 4);

  // サイド別勝率
  const sideStat = { A: { g: 0, w: 0 }, B: { g: 0, w: 0 } };
  hist.forEach((h) => {
    if (!sideStat[h.side]) return;
    sideStat[h.side].g++; if (h.won) sideStat[h.side].w++;
  });

  // 直近10試合(新しい順)と連勝/連敗
  const recent = [...hist].slice(-10).reverse();
  const recentWins = recent.filter((h) => h.won).length;
  let streak = 0, streakWon = null;
  for (const h of recent) {
    if (streakWon === null) { streakWon = h.won; streak = 1; }
    else if (h.won === streakWon) streak++;
    else break;
  }

  // 相性のいい味方・苦手な相手: 同じ試合で味方/敵になった際のこの選手視点の勝率(3戦以上)
  // synergyRole / counterRole は「自分のロール×相手(味方/敵)のロール」でも分けた版(個人成績の「ロール別に分ける」用)
  const synergy = {}, counter = {}, synergyRole = {}, counterRole = {};
  approvedMatches.forEach((m) => {
    const mine = m.entries.find((e) => e.playerId === p.id && roleFiltered({ role: e.role }));
    if (!mine) return;
    const won = m.winner === mine.team;
    m.entries.forEach((e) => {
      if (e.playerId === p.id) return;
      const p2 = players.find((pp) => pp.id === e.playerId);
      if (!p2) return;
      const bucket = e.team === mine.team ? synergy : counter;
      if (!bucket[e.playerId]) bucket[e.playerId] = { name: p2.name, games: 0, wins: 0 };
      bucket[e.playerId].games++;
      if (won) bucket[e.playerId].wins++;
      const roleBucket = e.team === mine.team ? synergyRole : counterRole;
      const rk = `${mine.role}|${e.playerId}|${e.role}`;
      if (!roleBucket[rk]) roleBucket[rk] = { name: p2.name, role: e.role, myRole: mine.role, games: 0, wins: 0 };
      roleBucket[rk].games++;
      if (won) roleBucket[rk].wins++;
    });
  });
  // 「相性のいい味方」は勝率50%超、「苦手な相手」は50%未満だけ(該当が少ない時に逆の人が並ばないように)
  const rankPairs = (obj, dir) => Object.values(obj)
    .filter((x) => x.games >= 3)
    .map((x) => ({ ...x, wr: x.wins / x.games }))
    .filter((x) => (dir === "desc" ? x.wr > 0.5 : x.wr < 0.5))
    .sort((x, y) => (dir === "desc" ? y.wr - x.wr : x.wr - y.wr) || y.games - x.games)
    .slice(0, 3);

  return {
    p, games, wins, losses, wr, kdaGames: kdaHist.length,
    avgK, avgD, avgA, kdaRatio,
    roleBadges, sideStat, history: hist, recent, recentWins, streak, streakWon,
    synergyList: rankPairs(synergy, "desc"),
    counterList: rankPairs(counter, "asc"),
    synergyRoleList: rankPairs(synergyRole, "desc"),
    counterRoleList: rankPairs(counterRole, "asc"),
  };
}

// 未回答判定: 3日以上respondedAtが更新されていない(または一度も応答していない)場合。
// 「出欠管理」タブと「選手一覧」タブの未回答フィルタで共用する。
const RESPONSE_STALE_MS = 3 * 24 * 60 * 60 * 1000;
const isStaleResponse = (p) => !p.respondedAt || (Date.now() - p.respondedAt > RESPONSE_STALE_MS);

// 相性のいい味方・苦手な相手の1行分の表示({name, games, wr}を受け取る)。「記録」「個人成績」両タブで共用。
// ロール別の行は {role(相手のロール), myRole(自分のロール)} も持つ
function pairRow(x, color) {
  return (
    <div key={`${x.name}|${x.role || ""}|${x.myRole || ""}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, fontSize: 13, marginBottom: 6 }}>
      <span style={{ minWidth: 0 }}>
        <span style={{ fontWeight: 700 }}>{x.name}</span>
        {x.role && <span style={{ marginLeft: 6, fontSize: 12, fontWeight: 700, color: theme.textSub }}>{x.role}</span>}
        {x.myRole && <span style={{ marginLeft: 6, fontSize: 11.5, color: theme.textFaint, whiteSpace: "nowrap" }}>{t("synergy.024", { role: x.myRole })}</span>}
      </span>
      <span>
        <span style={{ color: theme.textFaint, marginRight: 6 }}>{x.games} {t("scoutMulti.006")}</span>
        <b style={{ color, fontSize: 15 }}>{Math.round(x.wr * 100)}%</b>
      </span>
    </div>
  );
}

// 全選手ぶんの参加/勝率/平均KDAの軽量集計(順位表用)。roleFilter指定時はそのロールのみで再集計する。
// computePlayerProfileと違い相性/苦手や直近試合までは集計しない(全選手分を回すため軽量さを優先)。
function computePlayerAggList(players, roleFilter) {
  const roleFiltered = (h) => roleFilter === "ALL" || h.role === roleFilter;
  return players.map((p) => {
    const h = p.kdaHistory.filter((x) => (x.k != null || x.d != null || x.a != null) && roleFiltered(x));
    // 勝敗はKDA未記録の試合も含めて数える(KDAの平均だけ記録済みの試合で出す)
    const hr = p.kdaHistory.filter(roleFiltered);
    const roleWins = roleFilter === "ALL" ? p.wins : hr.filter((x) => x.won).length;
    const roleLosses = roleFilter === "ALL" ? p.losses : hr.filter((x) => x.won === false).length;
    const total = roleWins + roleLosses;
    const sum = (f) => h.reduce((s, x) => s + (x[f] || 0), 0);
    return {
      id: p.id, name: p.name, games: total, kdaGames: h.length,
      totalK: sum("k"), totalA: sum("a"), totalD: sum("d"),
      avgK: h.length ? sum("k") / h.length : 0,
      avgD: h.length ? sum("d") / h.length : 0,
      avgA: h.length ? sum("a") / h.length : 0,
      wr: total ? roleWins / total : 0,
      kdaRatio: h.length ? (sum("k") + sum("a")) / Math.max(sum("d"), 1) : 0,
    };
  });
}

// スコア一覧の比較対象平均: aggList(computePlayerAggListの返り値)から本人を除き3戦以上の他選手で平均する。
function computeCmpAvg(aggList, excludeId) {
  const pool = aggList.filter((a) => a.id !== excludeId);
  const poolKda = pool.filter((a) => a.kdaGames >= 3);
  const poolWr = pool.filter((a) => a.games >= 3);
  const meanOf = (arr, f) => (arr.length ? arr.reduce((s, a) => s + a[f], 0) / arr.length : null);
  return {
    avgK: meanOf(poolKda, "avgK"), avgA: meanOf(poolKda, "avgA"), avgD: meanOf(poolKda, "avgD"),
    kdaRatio: meanOf(poolKda, "kdaRatio"), wr: meanOf(poolWr, "wr"),
  };
}

// スコア一覧の1行分(バー+他選手平均マーカー)。「記録」「個人成績」両タブで共用。
function scoreBar(label, value, pct, color, cmpVal, cmpPct, cmpFmt) {
  return (
    <div key={label} style={{ marginBottom: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
        <span style={{ color: theme.textSub }}>{label}</span>
        <span>
          <span style={{ fontWeight: 700 }}>{value}</span>
          {cmpVal != null && (
            <span style={{ fontSize: 12, color: theme.textFaint, marginLeft: 6 }}>{t("records.035", { v: cmpFmt(cmpVal) })}</span>
          )}
        </span>
      </div>
      <div style={{ position: "relative", height: 6, borderRadius: 3, background: theme.borderTable, marginTop: 3 }}>
        <div style={{ position: "absolute", inset: 0, borderRadius: 3, overflow: "hidden" }}>
          <div style={{ width: `${Math.max(0, Math.min(100, pct))}%`, height: "100%", background: color }} />
        </div>
        {cmpVal != null && (
          <div title={t("records.035", { v: cmpFmt(cmpVal) })}
            style={{ position: "absolute", left: `${Math.max(0, Math.min(100, cmpPct))}%`, top: -2, bottom: -2, width: 2, background: theme.text, opacity: 0.55 }} />
        )}
      </div>
    </div>
  );
}
// 5指標分のscoreBarをまとめて描画({avgK,avgA,avgD,kdaRatio,wr}を持つprofileと、同形のcmpAvgを受け取る)
function scoreBarRows(profile, cmpAvg) {
  return (
    <>
      {scoreBar(t("records.011"), profile.avgK.toFixed(1), (profile.avgK / 15) * 100, theme.accentBright,
        cmpAvg.avgK, cmpAvg.avgK != null ? (cmpAvg.avgK / 15) * 100 : null, (v) => v.toFixed(1))}
      {scoreBar(t("records.013"), profile.avgA.toFixed(1), (profile.avgA / 15) * 100, theme.accentBright,
        cmpAvg.avgA, cmpAvg.avgA != null ? (cmpAvg.avgA / 15) * 100 : null, (v) => v.toFixed(1))}
      {scoreBar(t("records.014"), profile.avgD.toFixed(1), (profile.avgD / 10) * 100, theme.teamB,
        cmpAvg.avgD, cmpAvg.avgD != null ? (cmpAvg.avgD / 10) * 100 : null, (v) => v.toFixed(1))}
      {scoreBar(t("records.015"), profile.kdaRatio.toFixed(2), (profile.kdaRatio / 6) * 100, theme.accentBright,
        cmpAvg.kdaRatio, cmpAvg.kdaRatio != null ? (cmpAvg.kdaRatio / 6) * 100 : null, (v) => v.toFixed(2))}
      {scoreBar(t("board.006"), `${Math.round(profile.wr * 100)}%`, profile.wr * 100, theme.accentBright,
        cmpAvg.wr, cmpAvg.wr != null ? cmpAvg.wr * 100 : null, (v) => `${Math.round(v * 100)}%`)}
    </>
  );
}

// 勝率予測: computeLaneUpdate内のE計算式と完全に同一の式(新しい式は作らない)。
// レート更新に使われている「期待勝率」そのものを、対面カード表示用に再利用する。
function winProb(muA, sigmaA, muB, sigmaB) {
  const sA = Math.sqrt(sigmaA ** 2 + TAU ** 2);
  const sB = Math.sqrt(sigmaB ** 2 + TAU ** 2);
  const c = Math.sqrt(sA * sA + sB * sB + 2 * BETA * BETA);
  return 1 / (1 + Math.exp((muB - muA) / c));
}

// チーム合算版の勝率予測(①と同じ式をチームレベルに拡張)。
// V = ΣσA²(TAU込み) + ΣσB²(TAU込み) + 10·BETA²(5人×2チーム分のBETA項)
function teamWinProb(teamAPlayers, teamBPlayers) {
  const adjSigma2 = (arr) => arr.reduce((s, x) => s + (x.sigma ** 2 + TAU ** 2), 0);
  const MA = teamAPlayers.reduce((s, x) => s + x.mu, 0);
  const MB = teamBPlayers.reduce((s, x) => s + x.mu, 0);
  const V = adjSigma2(teamAPlayers) + adjSigma2(teamBPlayers) + 10 * BETA * BETA;
  return 1 / (1 + Math.exp((MB - MA) / Math.sqrt(V)));
}

/* --------------------------- storage (Firebase RTDB) --------------------------- */

const FB_CONFIG = typeof window !== "undefined" ? window.FIREBASE_CONFIG : null;
let _db = null;
function getDb() {
  if (_db) return _db;
  if (FB_CONFIG && FB_CONFIG.databaseURL) _db = getDatabase(initializeApp(FB_CONFIG));
  return _db;
}
// RTDBはundefinedを拒否し、疎配列をオブジェクト化するため正規化する
const clean = (v) => JSON.parse(JSON.stringify(v ?? null));
const asArray = (v) => (Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v) : []);
async function saveShared(key, value) {
  const db = getDb();
  if (!db) return;
  try { await fbSet(ref(db, "customstats/" + key), clean(value)); }
  catch (e) { console.error("storage error", e); }
}
// 選手データはサーバー上の最新の配列に変更を当てて書き込む(トランザクション)。
// 手元の配列で全員分を上書きすると、同時に操作した他の人の変更(出欠回答など)が消えるため。
// mutate が null を返したら中止。成功時は書き込んだ配列を返す
async function txPlayers(mutate) {
  const db = getDb();
  if (!db) return null;
  try {
    const res = await runTransaction(ref(db, "customstats/players"), (cur) => {
      if (cur == null) return cur; // 手元にまだ値が無い: サーバーの値で自動的にやり直される
      const next = mutate(asArray(cur).filter(Boolean).map(migratePlayer));
      return next == null ? undefined : clean(next);
    });
    return res.committed ? asArray(res.snapshot.val()) : null;
  } catch (e) { console.error("storage error", e); return null; }
}
// 試合はID単位で保存: 同時報告の上書き競合を根絶
async function saveMatch(match) {
  const db = getDb();
  if (!db) return;
  try { await fbSet(ref(db, "customstats/matches/" + match.id), clean(match)); }
  catch (e) { console.error("storage error", e); }
}
async function saveSession(session) {
  const db = getDb();
  if (!db) return;
  try { await fbSet(ref(db, "customstats/session"), clean(session)); }
  catch (e) { console.error("storage error", e); }
}
async function removeMatchDb(id) {
  const db = getDb();
  if (!db) return;
  try { await fbRemove(ref(db, "customstats/matches/" + id)); }
  catch (e) { console.error("storage error", e); }
}
// ランク変更申請: 試合と同じくID単位で保存(同時申請の上書き競合を根絶)
async function saveRankRequest(reqObj) {
  const db = getDb();
  if (!db) return;
  try { await fbSet(ref(db, "customstats/rankRequests/" + reqObj.id), clean(reqObj)); }
  catch (e) { console.error("storage error", e); }
}
async function removeRankRequestDb(id) {
  const db = getDb();
  if (!db) return;
  try { await fbRemove(ref(db, "customstats/rankRequests/" + id)); }
  catch (e) { console.error("storage error", e); }
}
// 要望掲示板: ID単位で保存。成否を返して投稿失敗を利用者に伝える(ルール未設定等で黙って消えないように)
async function saveRequestPost(post) {
  const db = getDb();
  if (!db) return false;
  try { await fbSet(ref(db, "customstats/requests/" + post.id), clean(post)); return true; }
  catch (e) { console.error("storage error", e); return false; }
}
// 部分更新: 回答中に他端末で付いた賛同(votes)を上書きしないため set ではなく update
async function updateRequestPost(id, fields) {
  const db = getDb();
  if (!db) return false;
  try { await fbUpdate(ref(db, "customstats/requests/" + id), clean(fields)); return true; }
  catch (e) { console.error("storage error", e); return false; }
}
async function removeRequestPost(id) {
  const db = getDb();
  if (!db) return;
  try { await fbRemove(ref(db, "customstats/requests/" + id)); }
  catch (e) { console.error("storage error", e); }
}
// 賛同は votes/{端末ID} 単位で書く: 同時押下でもカウントが競合しない
async function setRequestVote(id, voterId, on) {
  const db = getDb();
  if (!db) return;
  const r = ref(db, `customstats/requests/${id}/votes/${voterId}`);
  try { await (on ? fbSet(r, true) : fbRemove(r)); }
  catch (e) { console.error("storage error", e); }
}
// 承認をトランザクション化: 同時承認によるレート二重反映を防止
async function claimApproval(id) {
  const db = getDb();
  if (!db) return false;
  try {
    const res = await runTransaction(ref(db, "customstats/matches/" + id + "/status"),
      (cur) => (cur === "pending" ? "approved" : undefined));
    return res.committed;
  } catch (e) { console.error(e); return false; }
}

/* --------------------------- 引継ぎ(完全バックアップ / 引継ぎ用HTML) --------------------------- */


// 確認画面用の件数サマリ
function backupSummary(d) {
  const full = d.format === BACKUP_FORMAT && d.version >= 2;
  return {
    full,
    date: d.exportedAt || d.savedAt ? new Date(d.exportedAt || d.savedAt).toLocaleString(dateLocale()) : "-",
    players: d.players.length, matches: d.matches.length,
    requests: full && Array.isArray(d.requests) ? d.requests.length : 0,
    rankRequests: full && Array.isArray(d.rankRequests) ? d.rankRequests.length : 0,
  };
}

// 指定DBの customstats 配下へノードを書き込む。複数パス update なので session 等の他ノードは残る。
async function writeBackupNodes(db, nodes) {
  await fbUpdate(ref(db, "customstats"), clean(nodes));
}

// 起動時のHTML原本の設定ブロックを差し替え、別環境用の1ファイルHTMLを作る。
// 開発サーバー上など、バンドル済みの1ファイルでない場合は null。
const FB_CONFIG_RE = /window\.FIREBASE_CONFIG = \{[\s\S]*?\};/;
const APP_CONFIG_RE = /window\.APP_CONFIG = \{[\s\S]*?\};/;
function buildConfiguredHtml(fbConfig, appConfig) {
  const src = PAGE_SOURCE;
  if (!src || !FB_CONFIG_RE.test(src) || !APP_CONFIG_RE.test(src) || /src="\/src\/main\.jsx"/.test(src)) return null;
  // "<" をエスケープして、値に "</script>" が含まれてもスクリプトが途切れないようにする
  const lit = (v) => JSON.stringify(v, null, 2).replace(/</g, "\\u003c");
  return src
    .replace(FB_CONFIG_RE, () => `window.FIREBASE_CONFIG = ${lit(fbConfig)};`)
    .replace(APP_CONFIG_RE, () => `window.APP_CONFIG = ${lit(appConfig)};`);
}

function downloadText(text, filename, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Firebaseコンソールの firebaseConfig 表示(JSオブジェクト形式)またはJSONから設定値を取り出す
const FB_CONFIG_KEYS = ["apiKey", "authDomain", "databaseURL", "projectId", "storageBucket", "messagingSenderId", "appId", "measurementId"];
function parseFirebaseConfig(text) {
  const out = {};
  FB_CONFIG_KEYS.forEach((k) => {
    const m = String(text || "").match(new RegExp(`["']?${k}["']?\\s*:\\s*["']([^"']*)["']`));
    if (m) out[k] = m[1].trim();
  });
  return out;
}

/* --------------------------- UI atoms --------------------------- */
// 対面指定ショートカット: 選手X(ブルー) vs 選手Y(レッド) @ レーン を1操作で固定する
function LaneMatchupSetter({ players, onSet }) {
  const [xId, setXId] = useState("");
  const [yId, setYId] = useState("");
  const [role, setRole] = useState("MID");
  const okRole = (p, r) => p && !(p.ngRoles || []).includes(r);
  const px = players.find((p) => p.id === xId);
  const py = players.find((p) => p.id === yId);
  const valid = px && py && xId !== yId && okRole(px, role) && okRole(py, role);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <span style={{ fontSize: 13, fontWeight: 700, color: theme.textSub }}>{t("balance.067")}:</span>
      <select className="cs-input" style={{ padding: "4px 6px", fontSize: 13, borderColor: theme.accentBright }} value={xId} onChange={(e) => setXId(e.target.value)}>
        <option value="">{t("balance.069")}</option>
        {players.filter((p) => p.id !== yId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <span style={{ fontSize: 13, color: theme.textFaint }}>vs</span>
      <select className="cs-input" style={{ padding: "4px 6px", fontSize: 13, borderColor: theme.teamB }} value={yId} onChange={(e) => setYId(e.target.value)}>
        <option value="">{t("balance.069")}</option>
        {players.filter((p) => p.id !== xId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <select className="cs-input" style={{ padding: "4px 6px", fontSize: 13 }} value={role} onChange={(e) => setRole(e.target.value)}>
        {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
      </select>
      <button className="cs-btn" disabled={!valid} style={{ padding: "5px 14px", fontSize: 13, opacity: valid ? 1 : 0.5 }}
        onClick={() => { if (valid) { onSet(xId, yId, role); setXId(""); setYId(""); } }}>
        {t("balance.068")}
      </button>
      {px && py && xId !== yId && !valid && (
        <span style={{ fontSize: 13, color: theme.teamB, fontWeight: 700 }}>
          {t("shell.085", { name: !okRole(px, role) ? px.name : py.name, role })}
        </span>
      )}
    </div>
  );
}

// アイテム効率タブ: UI言語→DDragonロケールコード
const DD_LANG_MAP = { ja: "ja_JP", en: "en_US", ko: "ko_KR" };

// ステータス値の表示フォーマット(%系は%付与、小数は丸め)
function fmtStatValue(key, amount) {
  const v = Math.round(amount * 10) / 10;
  return PERCENT_DISPLAY_KEYS.has(key) ? `${v}%` : `${v}`;
}

function ItemEfficiencyBar({ value }) {
  const pct = Math.max(0, Math.min(150, value));
  const color = value > 100 ? theme.accent : value < 80 ? theme.textFaint : theme.textSub;
  return (
    <div style={{ position: "relative", width: 70, height: 6, background: theme.borderTable, borderRadius: 3, overflow: "hidden" }}>
      <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${(pct / 150) * 100}%`, background: color, borderRadius: 3 }} />
      <div style={{ position: "absolute", left: `${(100 / 150) * 100}%`, top: 0, bottom: 0, width: 1, background: theme.text, opacity: 0.4 }} />
    </div>
  );
}

function ItemEfficiencyTab() {
  const lang = getLang();
  const [state, setState] = useState({ status: "loading", items: [], skipped: [] });
  const [tier, setTier] = useState("ALL");
  const [abilityFilters, setAbilityFilters] = useState([]); // 複数選択OR
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState("efficiency");
  const [sortDir, setSortDir] = useState("desc");
  const [expandedId, setExpandedId] = useState(null); // モバイル: ステータス内訳のアコーディオン展開
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, status: "loading" }));
    (async () => {
      try {
        const versions = await (await fetch("https://ddragon.leagueoflegends.com/api/versions.json")).json();
        const ver = versions[0];
        const ddLang = DD_LANG_MAP[lang] || "ja_JP";
        // 統計抽出は常にen_US(descriptionラベルのパースが英語辞書ベースのため)。表示名のみロケール版
        const fetchItemJson = async (locale) => {
          const cacheKey = `crl-items-${ver}-${locale}`;
          try {
            const cached = localStorage.getItem(cacheKey);
            if (cached) return JSON.parse(cached);
          } catch { /* キャッシュ破損時は無視して再取得 */ }
          const res = await fetch(`https://ddragon.leagueoflegends.com/cdn/${ver}/data/${locale}/item.json`);
          if (!res.ok) throw new Error("fetch failed");
          const json = await res.json();
          try {
            // 旧バージョンのキャッシュを掃除してから保存(1件500KB超のためパッチ毎の残留で肥大化する)
            Object.keys(localStorage)
              .filter((k) => k.startsWith("crl-items-") && !k.startsWith(`crl-items-${ver}-`))
              .forEach((k) => localStorage.removeItem(k));
            localStorage.setItem(cacheKey, JSON.stringify(json));
          } catch { /* 容量超過等は無視 */ }
          return json;
        };
        const statsData = await fetchItemJson("en_US");
        const namesData = ddLang === "en_US" ? statsData : await fetchItemJson(ddLang);
        const { results, skippedStats, rateInfo } = computeEfficiency(statsData, namesData);
        if (!cancelled) setState({ status: "ready", items: results, skipped: skippedStats, rateInfo, ver });
      } catch (e) {
        if (!cancelled) setState({ status: "error", items: [], skipped: [] });
      }
    })();
    return () => { cancelled = true; };
  }, [lang, reloadTick]);

  const filtered = useMemo(() => {
    let arr = state.items;
    if (tier !== "ALL") arr = arr.filter((it) => it.tier === tier);
    if (abilityFilters.length) {
      // 選択された能力値名グループのいずれかのキーを持つアイテムのみ(OR)
      arr = arr.filter((it) => abilityFilters.some((labelKey) => {
        const grp = ITEM_STAT_FILTER_GROUPS.find((g) => g.labelKey === labelKey);
        return grp && grp.keys.some((k) => it.stats[k] != null);
      }));
    }
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      arr = arr.filter((it) => (it.name || "").toLowerCase().includes(q));
    }
    const dir = sortDir === "asc" ? 1 : -1;
    arr = [...arr].sort((a, b) => {
      if (sortKey === "efficiency") return (a.efficiency - b.efficiency) * dir;
      if (sortKey === "gold") return (a.gold - b.gold) * dir;
      return String(a.name).localeCompare(String(b.name)) * dir;
    });
    return arr;
  }, [state.items, tier, abilityFilters, query, sortKey, sortDir]);

  const toggleSort = (key) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir(key === "name" ? "asc" : "desc"); }
  };
  const toggleAbility = (key) => {
    setAbilityFilters((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]));
  };

  if (state.status === "loading") {
    return (
      <div style={{ ...cardStyle, textAlign: "center", padding: 40, color: theme.textSub }}>
        <Loader2 size={22} className="spin" style={{ marginBottom: 8 }} />
        <div>{t("items.017")}</div>
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <div style={{ ...cardStyle, textAlign: "center", padding: 40 }}>
        <div style={{ color: theme.teamB, fontWeight: 700, marginBottom: 12 }}>{t("items.018")}</div>
        <button className="cs-btn" style={{ padding: "8px 20px" }} onClick={() => setReloadTick((n) => n + 1)}>
          <RefreshCw size={14} style={{ marginRight: 4 }} />{t("items.019")}
        </button>
      </div>
    );
  }

  return (
    <div>
      <div style={{ ...cardStyle, marginBottom: 12, fontSize: 13, color: theme.textSub, lineHeight: 1.7 }}>
        {t("items.002")}
        {state.skipped.length > 0 && (
          <div style={{ marginTop: 4 }}>
            {t("items.003")} {state.skipped.map((k) => t(ITEM_STAT_LABEL_KEY[k] || k)).join(" / ")}
          </div>
        )}
        {state.rateInfo && state.rateInfo.length > 0 && (
          <details style={{ marginTop: 8 }}>
            <summary style={{ cursor: "pointer", fontWeight: 700, color: theme.accent, fontSize: 13 }}>{t("items.041")}</summary>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(310px, 1fr))", gap: "6px 18px", marginTop: 8 }}>
              {state.rateInfo.map((ri) => (
                <div key={ri.key} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden" }}>
                  {ri.sourceImage && (
                    <img src={`https://ddragon.leagueoflegends.com/cdn/${state.ver}/img/item/${ri.sourceImage}`}
                      alt="" style={{ width: 18, height: 18, borderRadius: 3, flexShrink: 0 }} />
                  )}
                  <span style={{ fontWeight: 700, flexShrink: 0 }}>{t(ITEM_STAT_LABEL_KEY[ri.key] || ri.key)}</span>
                  <span style={{ color: theme.textFaint, overflow: "hidden", textOverflow: "ellipsis" }}>
                    {Math.round(ri.rate * 10) / 10}G/{PERCENT_DISPLAY_KEYS.has(ri.key) ? "1%" : t("items.042")}{ri.sourceName ? paren(ri.sourceName) : ""}
                  </span>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>

      <div className="cs-scroll" style={{ display: "flex", gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
        {ITEM_TIERS.map((tr) => (
          <button key={tr.key} className="cs-btn-ghost"
            style={{ padding: "5px 14px", fontSize: 13, whiteSpace: "nowrap",
              borderColor: tier === tr.key ? theme.accent : theme.borderInput,
              color: tier === tr.key ? theme.accent : theme.textSub,
              fontWeight: tier === tr.key ? 700 : 400 }}
            onClick={() => setTier(tr.key)}>
            {t(tr.labelKey)}
          </button>
        ))}
      </div>

      <div className="cs-scroll" style={{ display: "flex", gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
        {ITEM_STAT_FILTER_GROUPS.map((f) => {
          const on = abilityFilters.includes(f.labelKey);
          return (
            <button key={f.labelKey} className="cs-btn-ghost"
              style={{ padding: "4px 10px", fontSize: 13, whiteSpace: "nowrap",
                background: on ? theme.accent : "transparent",
                color: on ? theme.onAccent : theme.textSub,
                borderColor: on ? theme.accent : theme.borderInput, fontWeight: on ? 700 : 400 }}
              onClick={() => toggleAbility(f.labelKey)}>
              {t(f.labelKey)}
            </button>
          );
        })}
      </div>

      <input className="cs-input" placeholder={t("items.014")} value={query} onChange={(e) => setQuery(e.target.value)}
        style={{ width: "100%", maxWidth: 320, padding: "7px 10px", fontSize: 14, marginBottom: 12, boxSizing: "border-box" }} />

      {filtered.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: "center", padding: 30, color: theme.textFaint }}>{t("items.020")}</div>
      ) : (
        <div className="cs-scroll" style={{ ...cardStyle, padding: "6px 12px" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${theme.borderTable}`, color: theme.textSub }}>
                <th style={{ textAlign: "left", padding: "6px 8px" }}></th>
                <th style={{ textAlign: "left", padding: "6px 8px" }}></th>
                <th style={{ textAlign: "right", padding: "6px 8px", cursor: "pointer", whiteSpace: "nowrap" }} onClick={() => toggleSort("gold")}>
                  {t("items.015")}{sortKey === "gold" ? (sortDir === "asc" ? " ▲" : " ▼") : ""}
                </th>
                <th className="cs-hide-mobile" style={{ textAlign: "left", padding: "6px 8px" }}></th>
                <th style={{ textAlign: "right", padding: "6px 8px", cursor: "pointer", whiteSpace: "nowrap" }} onClick={() => toggleSort("efficiency")}>
                  {t("items.016")}{sortKey === "efficiency" ? (sortDir === "asc" ? " ▲" : " ▼") : ""}
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((it) => {
                const expanded = expandedId === it.id;
                return (
                  <React.Fragment key={it.id}>
                    <tr style={{ borderBottom: `1px solid ${theme.borderTable}`, cursor: "pointer" }}
                      onClick={() => setExpandedId(expanded ? null : it.id)}>
                      <td style={{ padding: "6px 4px", width: 30 }}>
                        {it.image && (
                          <img src={`https://ddragon.leagueoflegends.com/cdn/${state.ver}/img/item/${it.image}`}
                            alt="" style={{ width: 26, height: 26, borderRadius: 4 }} />
                        )}
                      </td>
                      <td style={{ padding: "6px 8px", fontWeight: 700 }}>{it.name}</td>
                      <td style={{ padding: "6px 8px", textAlign: "right", whiteSpace: "nowrap" }}>{it.gold.toLocaleString()}</td>
                      <td className="cs-hide-mobile" style={{ padding: "6px 8px", fontSize: 12, color: theme.textSub }}>
                        {it.breakdown.map((b) => `${t(ITEM_STAT_LABEL_KEY[b.key] || b.key)} ${fmtStatValue(b.key, b.amount)}`).join(" / ")}
                      </td>
                      <td style={{ padding: "6px 8px", textAlign: "right" }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8 }}>
                          <span style={{ fontWeight: 700, color: it.efficiency > 100 ? theme.accent : it.efficiency < 80 ? theme.textFaint : theme.text }}>
                            {it.efficiency.toFixed(1)}%
                          </span>
                          <ItemEfficiencyBar value={it.efficiency} />
                        </div>
                      </td>
                    </tr>
                    {expanded && (
                      <tr>
                        <td colSpan={5} style={{ padding: "4px 8px 10px 40px", fontSize: 12, color: theme.textSub, borderBottom: `1px solid ${theme.borderTable}` }}>
                          {it.breakdown.map((b) => `${t(ITEM_STAT_LABEL_KEY[b.key] || b.key)} +${fmtStatValue(b.key, b.amount)} (${Math.round(b.goldValue).toLocaleString()}G)`).join(midDot())}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// セグメンテッドコントロール1個分。variant: "solid"(主タブ) / "soft"(絞り込み)
function SegBtn({ active, onClick, children, variant = "soft" }) {
  const solid = variant === "solid";
  return (
    <button onClick={onClick} style={{
      padding: solid ? "6px 18px" : "4px clamp(7px, 1.2vw, 13px)", // スマホでは詰めて6個並びが収まるように
      flexShrink: 0,
      fontSize: solid ? 14 : 13,
      lineHeight: 1.5,
      border: "none", borderRadius: 6, cursor: "pointer",
      fontFamily: "inherit", whiteSpace: "nowrap",
      background: active
        ? (solid ? "linear-gradient(135deg, var(--cs-btnFrom), var(--cs-btnTo))" : theme.accent)
        : "transparent",
      color: active ? (solid ? theme.onBtn : theme.onAccent) : theme.textSub,
      fontWeight: active ? 700 : 500,
      transition: "background .12s",
    }}>{children}</button>
  );
}

function SegGroup({ label, children }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      {label && <span style={{ fontSize: 12, color: theme.textFaint, whiteSpace: "nowrap" }}>{label}</span>}
      <div className="cs-scroll" style={{
        display: "flex", gap: 2, padding: 3, borderRadius: 8,
        background: theme.surfaceAlt, border: `1px solid ${theme.borderTable}`,
        overflowX: "auto", maxWidth: "100%",
      }}>{children}</div>
    </div>
  );
}

// 成長倍率の相対バー。同一表内の最小〜最大を 8〜100% に写像する
// (0起点だと倍率が僅差のとき全部同じ長さに見えて比較にならないため)
function GrowthBar({ value, min, max }) {
  const pct = max > min ? 8 + 92 * ((value - min) / (max - min)) : 60;
  return (
    <div style={{ width: 46, height: 5, background: theme.borderTable, borderRadius: 3, overflow: "hidden", flexShrink: 0 }}>
      <div style={{ width: `${Math.max(0, Math.min(100, pct))}%`, height: "100%", background: theme.accent, borderRadius: 3 }} />
    </div>
  );
}

// ---- ロール分析(対面レート差と勝敗の関係) ----------------------------------
// 集計本体は roleImpact.js(純粋関数)。ここは表示とDiscordコピーのみ
// Discordコピー用: UI言語に関係なく日本語の辞書で文面を組み立てる(Discordコピー文面は日本語固定)
const tJa = (key, vars = {}) => String(DICT.ja[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));
// 組み合わせ表の自動コメント1行分(tr = t か tJa)
const insightLine = (it, tr) => {
  const pc = (x) => Math.round(x * 100);
  if (it.type === "A") return tr("roleImpact.040", { x: it.x, y: it.y, a: pc(it.a), b: pc(it.b) });
  const key = { B: "roleImpact.041", C: "roleImpact.042", D: "roleImpact.043" }[it.type];
  return tr(key, { hi: it.hi, lo: it.lo, p: pc(it.p), n: it.n });
};
const INSIGHT_TAG = { A: "roleImpact.047", B: "roleImpact.048", C: "roleImpact.049", D: "roleImpact.050" };
const RI_SIDE_COLOR = (side) => (side === "A" ? theme.sideA : theme.sideB);
// 差の基準(pt)の数値入力。入力途中の空欄や不正値は確定させず、0.1pt単位に丸めて min〜60 に収める
function PtInput({ value, min, onChange }) {
  const [text, setText] = useState(String(value));
  useEffect(() => { setText((cur) => (Number(cur) === value ? cur : String(value))); }, [value]);
  const commit = (raw) => {
    const n = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(n)) return;
    onChange(Math.min(60, Math.max(min, Math.round(n * 10) / 10)));
  };
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 13, color: theme.textSub }}>
      <input className="cs-input" type="number" inputMode="decimal" min={min} max={60} step={1} value={text}
        title={t("roleImpact.038")} aria-label={t("roleImpact.038")}
        onChange={(ev) => { setText(ev.target.value); commit(ev.target.value); }}
        onBlur={() => setText(String(value))}
        style={{ width: 64, padding: "3px 6px", fontSize: 13, boxSizing: "border-box" }} />
      pt
    </span>
  );
}

function RoleImpactTab({ players, matches }) {
  const [view, setView] = useState("roles"); // roles: ロール別 / pairs: 組み合わせ表
  const [showAll, setShowAll] = useState(false);
  const [bigOnly, setBigOnly] = useState(false);
  const [pairGap, setPairGap] = useState(BIG_GAP_PT);
  const [pairLead, setPairLead] = useState(0); // 行(高かったロール)側の差の基準。0 = 少しでも高ければ対象
  const { rows, skipped } = useMemo(() => matchLaneDiffs(players, matches), [players, matches]);
  const imp = useMemo(() => roleImpact(rows), [rows]);
  const pairs = useMemo(() => pairMatrix(rows, pairGap, pairLead), [rows, pairGap, pairLead]);
  const insights = useMemo(() => pairInsights(pairs), [pairs]);
  // 自動コメント(データ不足 / 偏りなし の時は1行の総評)
  const insightSummary = (tr) => (insights.status === "insufficient" ? tr("roleImpact.045", { k: insights.judged })
    : insights.status === "none" ? tr("roleImpact.044") : null);
  const keys = [...ROLES, "TOTAL"];
  const keyLabel = (k) => (k === "TOTAL" ? t("roleImpact.011") : k);
  const pct = (x) => `${Math.round(x * 100)}%`;
  // 勝率セル: 大きく勝率、下に目安幅と試合数。10試合未満は薄く表示(偶然の影響が大きい)
  const rateCell = (tl, big) => {
    const r = rateWithMargin(tl);
    if (!r) return <span style={{ color: theme.textFaint }}>—</span>;
    return (
      <div style={{ opacity: r.n < 10 ? 0.5 : 1, lineHeight: 1.3 }}>
        <div style={{ fontSize: big ? 18 : 15, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{pct(r.p)}</div>
        <div style={{ fontSize: 11.5, color: theme.textFaint, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
          ±{Math.round(r.margin * 100)} · {t("roleImpact.020", { n: r.n })}
        </div>
      </div>
    );
  };
  const copy = async (txt) => {
    try { await navigator.clipboard.writeText(txt); themedAlert(t("balance.047")); }
    catch { await themedPrompt(t("balance.048"), { defaultValue: txt }); }
  };
  // Discord用文面は日本語固定
  const copyRoles = () => {
    const rate = (tl) => { const r = rateWithMargin(tl); return r ? `${pct(r.p)}（${r.n}試合）` : "データなし"; };
    const line = (k) => {
      const s = imp[k];
      const name = k === "TOTAL" ? "チーム合計" : k;
      if (!s.all.n) return `${name}: データなし`;
      if (k === "TOTAL") return `${name}: ${rate(s.all)}`;
      return `${name}: ${rate(s.all)}` + (s.against.n
        ? ` ／ 他4レーンの合計は低かった試合 ${rate(s.against)}（うち${BIG_GAP_PT}pt以上低いレーンあり ${rate(s.againstConc)}・差が分散 ${rate(s.againstSpread)}）`
        : "");
    };
    copy([
      `【ロール分析（集計 ${rows.length}試合）】`,
      "対面より試合前のレートが高かった側の勝率",
      ...keys.map(line),
      "※50%より高いロールほど、そのレーンのレート差で勝敗が決まりやすい",
    ].join("\n"));
  };
  const copyPairs = () => {
    const lines = [];
    ROLES.forEach((r) => ROLES.forEach((o) => {
      if (o === r) return;
      const x = rateWithMargin(pairs[r][o]);
      if (x) lines.push(`${r}で${pairLead ? `${pairLead}pt以上` : ""}高く ${o}で${pairGap}pt以上低い: ${r}側の勝率 ${pct(x.p)}（${x.n}試合）`);
    }));
    copy([
      `【ロール組み合わせ（集計 ${rows.length}試合）】`,
      ...(lines.length ? lines : ["該当する試合なし"]),
      "",
      "── 分析コメント ──",
      ...(insightSummary(tJa) ? [insightSummary(tJa)] : insights.items.map((it) => `・${insightLine(it, tJa)}`)),
    ].join("\n"));
  };
  const diffCell = (d, winner) => {
    const side = d > 0 ? "A" : d < 0 ? "B" : null;
    if (!side) return <span style={{ color: theme.textFaint }}>0.0</span>;
    const big = Math.abs(d) >= BIG_GAP_PT * 10;
    return (
      <span style={{ color: RI_SIDE_COLOR(side), fontWeight: side === winner ? 700 : 400, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap",
        borderBottom: big ? `2px solid ${RI_SIDE_COLOR(side)}` : "none" }}>
        {(Math.abs(d) / 10).toFixed(1)}{side === winner ? " ✓" : ""}
      </span>
    );
  };
  const wrapTh = { whiteSpace: "normal", minWidth: 96, lineHeight: 1.35 }; // 長い列名は折り返して表の横幅を抑える
  const listRows = bigOnly ? rows.filter((row) => hasBigGap(row)) : rows;
  const shownRows = showAll ? listRows : listRows.slice(0, 30);
  const hdr = (label, copyFn) => (
    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
      <span style={{ fontSize: 16, fontWeight: 700 }}>{label}</span>
      <span style={{ fontSize: 13, color: theme.textFaint }}>{t("roleImpact.004")}: {rows.length}</span>
      <button className="cs-btn-ghost" style={{ marginLeft: "auto", padding: "4px 12px", fontSize: 13 }} onClick={copyFn}>{t("balance.049")}</button>
    </div>
  );
  const note = (
    <div style={{ fontSize: 12, color: theme.textFaint, marginTop: 8, lineHeight: 1.6 }}>
      {t("roleImpact.012")}{skipped > 0 && <> {t("roleImpact.013", { n: skipped })}</>}
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ ...cardStyle, fontSize: 13, color: theme.textSub, lineHeight: 1.7 }}>
        <div>{t("roleImpact.002")}</div>
        <div style={{ marginTop: 6 }}>{t(view === "roles" ? "roleImpact.021" : "roleImpact.027", { n: pairGap })}</div>
        {view === "roles" && <div style={{ marginTop: 6 }}>{t("roleImpact.024", { n: BIG_GAP_PT })}</div>}
      </div>
      <SegGroup>
        <SegBtn variant="solid" active={view === "roles"} onClick={() => setView("roles")}>{t("roleImpact.025")}</SegBtn>
        <SegBtn variant="solid" active={view === "pairs"} onClick={() => setView("pairs")}>{t("roleImpact.026")}</SegBtn>
      </SegGroup>
      {!rows.length ? <EmptyState text={t("roleImpact.019")} /> : view === "pairs" ? (
        <div style={cardStyle}>
          {hdr(t("roleImpact.026"), copyPairs)}
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 10 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <SegGroup label={t("roleImpact.035")}>
                {[0, 5, 10, 15].map((g) => (
                  <SegBtn key={g} active={pairLead === g} onClick={() => setPairLead(g)}>{g ? t("roleImpact.029", { n: g }) : t("roleImpact.036")}</SegBtn>
                ))}
              </SegGroup>
              <PtInput value={pairLead} min={0} onChange={setPairLead} />
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <SegGroup label={t("roleImpact.030")}>
                {[5, 10, 15, 20].map((g) => (
                  <SegBtn key={g} active={pairGap === g} onClick={() => setPairGap(g)}>{t("roleImpact.029", { n: g })}</SegBtn>
                ))}
              </SegGroup>
              <PtInput value={pairGap} min={1} onChange={setPairGap} />
            </div>
          </div>
          <div className="cs-scroll" style={{ overflowX: "auto" }}>
            <table className="cs-table" style={{ minWidth: 560 }}>
              <thead>
                <tr>
                  <th style={{ whiteSpace: "nowrap" }}>{pairLead ? t("roleImpact.037", { n: pairLead }) : t("roleImpact.028")} ＼ {t("roleImpact.031", { n: pairGap })}</th>
                  {ROLES.map((o) => <th key={o}>{o}</th>)}
                </tr>
              </thead>
              <tbody>
                {ROLES.map((r) => (
                  <tr key={r}>
                    <td style={{ fontWeight: 700 }}>{r}</td>
                    {ROLES.map((o) => (
                      <td key={o} style={o === r ? { background: theme.surfaceAlt } : undefined}>
                        {o === r ? <span style={{ color: theme.textFaint }}>—</span> : rateCell(pairs[r][o])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {note}
          <div style={{ marginTop: 14, padding: "12px 14px", borderRadius: 8, background: theme.surfaceAlt, border: `1px solid ${theme.borderTable}` }}>
            <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>{t("roleImpact.039")}</div>
            {insightSummary(t) ? (
              <div style={{ fontSize: 14, color: theme.textSub, lineHeight: 1.7 }}>{insightSummary(t)}</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {insights.items.map((it, i) => {
                  const tagColor = it.type === "C" ? theme.teamB : it.type === "D" ? theme.textFaint : theme.accent;
                  return (
                    <div key={i} style={{ display: "flex", gap: 8, alignItems: "baseline", fontSize: 14, lineHeight: 1.7 }}>
                      <span style={{ flexShrink: 0, fontSize: 12, fontWeight: 700, padding: "1px 8px", borderRadius: 999,
                        border: `1px solid ${tagColor}`, color: tagColor, whiteSpace: "nowrap" }}>{t(INSIGHT_TAG[it.type])}</span>
                      <span style={{ minWidth: 0, color: it.type === "D" ? theme.textSub : theme.text }}>{insightLine(it, t)}</span>
                    </div>
                  );
                })}
              </div>
            )}
            <div style={{ fontSize: 12, color: theme.textFaint, marginTop: 10, lineHeight: 1.6 }}>{t("roleImpact.046", { n: INSIGHT_MIN_N })}</div>
          </div>
        </div>
      ) : (
        <>
          <div style={cardStyle}>
            {hdr(t("roleImpact.006"), copyRoles)}
            <div className="cs-scroll" style={{ overflowX: "auto" }}>
              <table className="cs-table" style={{ minWidth: 720 }}>
                <thead>
                  <tr>
                    <th>{t("roleImpact.003")}</th>
                    <th>{t("roleImpact.005")}</th>
                    <th>{t("roleImpact.006")}</th>
                    <th>{t("roleImpact.007")}</th>
                    <th>{t("roleImpact.008")}</th>
                    <th>{t("roleImpact.009")}</th>
                    <th style={wrapTh}>{t("roleImpact.010")}</th>
                    <th style={wrapTh}>{t("roleImpact.022", { n: BIG_GAP_PT })}</th>
                    <th style={wrapTh}>{t("roleImpact.023")}</th>
                  </tr>
                </thead>
                <tbody>
                  {keys.map((k) => {
                    const s = imp[k];
                    const none = <span style={{ color: theme.textFaint }}>—</span>;
                    return (
                      <tr key={k} style={k === "TOTAL" ? { borderTop: `2px solid ${theme.borderTable}` } : undefined}>
                        <td style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{keyLabel(k)}</td>
                        <td style={{ fontVariantNumeric: "tabular-nums" }}>{s.all.n ? s.avgAbs.toFixed(1) : "—"}</td>
                        <td>{rateCell(s.all, true)}</td>
                        <td>{rateCell(s.bins.small)}</td>
                        <td>{rateCell(s.bins.mid)}</td>
                        <td>{rateCell(s.bins.large)}</td>
                        <td>{k === "TOTAL" ? none : rateCell(s.against)}</td>
                        <td>{k === "TOTAL" ? none : rateCell(s.againstConc)}</td>
                        <td>{k === "TOTAL" ? none : rateCell(s.againstSpread)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {note}
          </div>

          <div style={cardStyle}>
            <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>{t("roleImpact.014")}</div>
            <div style={{ fontSize: 12, color: theme.textFaint, marginBottom: 8, lineHeight: 1.6 }}>{t("roleImpact.015")} {t("roleImpact.032", { n: BIG_GAP_PT })}</div>
            <label style={{ fontSize: 14, color: theme.textSub, display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer", marginBottom: 10, whiteSpace: "normal" }}>
              <input type="checkbox" checked={bigOnly} onChange={(ev) => setBigOnly(ev.target.checked)} />
              {t("roleImpact.033", { n: BIG_GAP_PT, count: rows.filter((row) => hasBigGap(row)).length })}
            </label>
            {!listRows.length ? <EmptyState text={t("roleImpact.034")} /> : (
              <div className="cs-scroll" style={{ overflowX: "auto" }}>
                <table className="cs-table" style={{ minWidth: 560 }}>
                  <thead>
                    <tr>
                      <th>{t("roleImpact.016")}</th>
                      {ROLES.map((r) => <th key={r}>{r}</th>)}
                      <th>{t("roleImpact.011")}</th>
                      <th>{t("roleImpact.017")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shownRows.map((row) => (
                      <tr key={row.id}>
                        <td style={{ whiteSpace: "nowrap", fontSize: 13, color: theme.textSub }}>{row.ts ? new Date(row.ts).toLocaleDateString(dateLocale()) : "-"}</td>
                        {ROLES.map((r) => <td key={r}>{diffCell(row.diffs[r], row.winner)}</td>)}
                        <td>{diffCell(row.total, row.winner)}</td>
                        <td style={{ fontWeight: 700, color: RI_SIDE_COLOR(row.winner), whiteSpace: "nowrap" }}>{sideLabel(row.winner)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {listRows.length > shownRows.length && (
              <button className="cs-btn-ghost" style={{ marginTop: 10, padding: "4px 12px", fontSize: 13 }} onClick={() => setShowAll(true)}>
                {t("roleImpact.018", { n: listRows.length })}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ---- 相性ランキング(味方ペア) ------------------------------------------------
// 集計本体は synergy.js(純粋関数)。予想勝率はチーム分けの勝率予想と同じ式で、試合前のレートから求める
const SYNERGY_MIN_CHOICES = [3, 5, 10];
const SYNERGY_TOP = 10; // 各一覧の初期表示件数
const ROLE_COMBOS = ROLES.flatMap((r, i) => ROLES.slice(i + 1).map((o) => `${r}×${o}`));
function PairSynergyTab({ players, matches }) {
  const [minGames, setMinGames] = useState(5); // 既定5試合(3試合だと該当する組が多すぎて偶然の数字が目立つため)
  const [byRole, setByRole] = useState(false);
  const [combo, setCombo] = useState("ALL");
  const [focus, setFocus] = useState("ALL");
  const [showAll, setShowAll] = useState(false);
  const { exps, skipped } = useMemo(() => matchExpectations(players, matches), [players, matches]);
  const rows = useMemo(() => allyPairs(exps, { byRole, minGames }), [exps, byRole, minGames]);
  const nameOf = (id) => players.find((p) => p.id === id)?.name || "?";
  const filtered = rows.filter((r) => (focus === "ALL" || r.a === focus || r.b === focus)
    && (!byRole || combo === "ALL" || roleComboKey(r.ra, r.rb) === combo));
  // 表示上 ±0pt になる組(予想どおり)はどちらの一覧にも入れない
  const shownDiff = (r) => Math.round(r.diff * 100);
  const good = filtered.filter((r) => shownDiff(r) > 0).sort((x, y) => y.diff - x.diff || y.n - x.n);
  const bad = filtered.filter((r) => shownDiff(r) < 0).sort((x, y) => x.diff - y.diff || y.n - x.n);
  const pct = (x) => `${Math.round(x * 100)}%`;
  const signedPt = (x) => `${x > 0 ? "+" : ""}${Math.round(x * 100)}`;
  // ロール表示: 区別する時はその組のロール、区別しない時は多かったロールの組み合わせ上位2つ
  const roleText = (r) => (byRole ? `${r.ra}×${r.rb}`
    : Object.entries(r.roleMix).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([k, v]) => `${k} ${v}`).join(" / "));
  const pairName = (r) => `${nameOf(r.a)} × ${nameOf(r.b)}`;

  // Discord用文面は日本語固定
  const copyText = async () => {
    const line = (r, i) => `${i + 1}. ${pairName(r)}（${roleText(r)}）予想との差 ${signedPt(r.diff)}pt／勝率${pct(r.wr)}（${r.n}試合）`;
    const txt = [
      `【相性ランキング（味方ペア・${minGames}試合以上・集計${exps.length}試合）】`,
      "▼ 予想より勝っている組み合わせ",
      ...(good.length ? good.slice(0, 5).map(line) : ["該当なし"]),
      "▼ 予想より負けている組み合わせ",
      ...(bad.length ? bad.slice(0, 5).map(line) : ["該当なし"]),
      "※予想勝率は試合前のレートから計算。試合数が少ない組は偶然の影響が大きい",
    ].join("\n");
    try { await navigator.clipboard.writeText(txt); themedAlert(t("balance.047")); }
    catch { await themedPrompt(t("balance.048"), { defaultValue: txt }); }
  };

  const table = (list, label, color) => (
    <div style={cardStyle}>
      <div style={{ fontSize: 16, fontWeight: 700, color, marginBottom: 10 }}>{label}</div>
      {!list.length ? <EmptyState text={t("synergy.017", { n: minGames })} /> : (
        <div className="cs-scroll" style={{ overflowX: "auto" }}>
          <table className="cs-table" style={{ minWidth: 560 }}>
            <thead>
              <tr>
                <th>{t("synergy.010")}</th><th>{t("synergy.011")}</th><th>{t("synergy.012")}</th>
                <th>{t("synergy.013")}</th><th>{t("synergy.014")}</th><th>{t("synergy.015")}</th>
              </tr>
            </thead>
            <tbody>
              {(showAll ? list : list.slice(0, SYNERGY_TOP)).map((r) => (
                <tr key={`${r.a}|${r.b}|${r.ra}|${r.rb}`}>
                  <td style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{pairName(r)}</td>
                  <td style={{ fontSize: 13, color: theme.textSub, whiteSpace: "nowrap" }}>{roleText(r)}</td>
                  <td style={{ fontVariantNumeric: "tabular-nums" }}>{r.n}</td>
                  <td style={{ fontVariantNumeric: "tabular-nums" }}>{pct(r.wr)}</td>
                  <td style={{ fontVariantNumeric: "tabular-nums", color: theme.textSub }}>{pct(r.exp)}</td>
                  <td style={{ fontVariantNumeric: "tabular-nums", fontWeight: 700, fontSize: 16, color }}>{signedPt(r.diff)}pt</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ ...cardStyle, fontSize: 13, color: theme.textSub, lineHeight: 1.7 }}>{t("synergy.002")}</div>
      <div style={{ ...cardStyle, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <SegGroup label={t("synergy.021")}>
            {SYNERGY_MIN_CHOICES.map((g) => (
              <SegBtn key={g} active={minGames === g} onClick={() => setMinGames(g)}>{t("synergy.022", { n: g })}</SegBtn>
            ))}
          </SegGroup>
          <label style={{ fontSize: 14, color: theme.textSub, display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
            <input type="checkbox" checked={byRole} onChange={(ev) => { setByRole(ev.target.checked); setCombo("ALL"); }} /> {t("synergy.003")}
          </label>
          {byRole && (
            <select className="cs-input" value={combo} onChange={(ev) => setCombo(ev.target.value)} style={{ fontSize: 14, padding: "4px 8px" }}
              aria-label={t("synergy.004")}>
              <option value="ALL">{t("synergy.004")}: {t("synergy.005")}</option>
              {ROLE_COMBOS.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          )}
          <select className="cs-input" value={focus} onChange={(ev) => setFocus(ev.target.value)} style={{ fontSize: 14, padding: "4px 8px" }}
            aria-label={t("synergy.006")}>
            <option value="ALL">{t("synergy.006")}: {t("synergy.007")}</option>
            {[...players].sort((x, y) => x.name.localeCompare(y.name, "ja")).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button className="cs-btn-ghost" style={{ marginLeft: "auto", padding: "4px 12px", fontSize: 13 }} onClick={copyText}>{t("balance.049")}</button>
        </div>
        <div style={{ fontSize: 13, color: theme.textFaint }}>
          {t("synergy.018", { pairs: filtered.length, games: exps.length })}{skipped > 0 && <> · {t("synergy.020", { n: skipped })}</>}
        </div>
      </div>
      {!exps.length ? <EmptyState text={t("roleImpact.019")} /> : (
        <>
          {table(good, t("synergy.008"), theme.accent)}
          {table(bad, t("synergy.009"), theme.teamB)}
          {(good.length > SYNERGY_TOP || bad.length > SYNERGY_TOP) && (
            <button className="cs-btn-ghost" style={{ alignSelf: "flex-start", padding: "4px 12px", fontSize: 13 }} onClick={() => setShowAll(!showAll)}>
              {showAll ? t("synergy.023", { n: SYNERGY_TOP }) : t("synergy.019", { n: good.length + bad.length })}
            </button>
          )}
          <div style={{ fontSize: 12, color: theme.textFaint, lineHeight: 1.6 }}>{t("synergy.016", { n: minGames })}</div>
        </>
      )}
    </div>
  );
}

function ChampGrowthTab() {
  const lang = getLang();
  const [sub, setSub] = useState("detail"); // detail | compare
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("Aatrox");
  const [simLv, setSimLv] = useState(11);
  const [cmpStat, setCmpStat] = useState("hp");
  const [cmpLv, setCmpLv] = useState(11);
  const [cmpSort, setCmpSort] = useState({ key: "cur", dir: "desc" });

  const names = useMemo(() => Object.keys(CHAMPSTATS), []);
  const labelOf = useCallback((en) => {
    const st = CHAMPSTATS[en];
    if (!st) return en;
    return lang === "ja" ? (st.nameJa || en) : lang === "ko" ? (st.nameKo || en) : en;
  }, [lang]);
  const collator = useMemo(
    () => new Intl.Collator(lang === "ko" ? "ko" : lang === "en" ? "en" : "ja"),
    [lang]
  );

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    let arr = names.map((en) => ({ en, label: labelOf(en) }));
    if (q) arr = arr.filter((x) => x.label.toLowerCase().includes(q) || x.en.toLowerCase().includes(q));
    return arr.sort((a, b) => collator.compare(a.label, b.label));
  }, [names, query, labelOf, collator]);

  const s = CHAMPSTATS[selected];
  const isMana = s && s.resource === "MANA";
  const rows = useMemo(() => STAT_ROWS.filter((r) => !r.manaOnly || isMana), [isMana]);

  const fmt = (v, dec) => {
    if (v == null || Number.isNaN(v)) return "—";
    return dec > 0 ? v.toFixed(dec) : Math.round(v).toString();
  };
  const ratioOf = (v1, v18) => (!v1 || Number.isNaN(v1) ? "—" : `${(v18 / v1).toFixed(2)}×`);

  const cmpRows = useMemo(() => {
    const row = STAT_ROWS.find((r) => r.key === cmpStat) || STAT_ROWS[0];
    const arr = names.map((en) => {
      const st = CHAMPSTATS[en];
      const at = (lv) => computeAt(st, lv)[row.key];
      return { en, label: labelOf(en), l1: at(1), cur: at(cmpLv), l18: at(18), row };
    });
    const dir = cmpSort.dir === "asc" ? 1 : -1;
    arr.sort((a, b) => {
      if (cmpSort.key === "label") return collator.compare(a.label, b.label) * dir;
      if (cmpSort.key === "ratio") return ((a.l18 / (a.l1 || 1)) - (b.l18 / (b.l1 || 1))) * dir;
      return (a[cmpSort.key] - b[cmpSort.key]) * dir;
    });
    return arr;
  }, [names, cmpStat, cmpLv, cmpSort, labelOf, collator]);

  const toggleCmpSort = (key) =>
    setCmpSort((c) => (c.key === key ? { key, dir: c.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "label" ? "asc" : "desc" }));

  const span = (arr) => (arr.length ? { min: Math.min(...arr), max: Math.max(...arr) } : { min: 0, max: 0 });
  const cmpSpan = useMemo(
    () => span(cmpRows.filter((r) => r.l1).map((r) => r.l18 / r.l1)),
    [cmpRows]
  );
  const detailSpan = useMemo(() => {
    if (!s) return { min: 0, max: 0 };
    const vals = rows.filter((r) => !r.flat).map((r) => {
      const v1 = computeAt(s, 1)[r.key], v18 = computeAt(s, 18)[r.key];
      return v1 ? v18 / v1 : 0;
    }).filter(Boolean);
    return span(vals);
  }, [s, rows]);

  const th = { padding: "7px 10px", textAlign: "right", whiteSpace: "nowrap", color: theme.textSub, cursor: "pointer", fontWeight: 600 };
  const td = { padding: "7px 10px", textAlign: "right", whiteSpace: "nowrap", borderBottom: `1px solid ${theme.borderTable}` };
  // 注目列の帯。ヘッダ〜全セルに同じ背景と左右罫を敷いて1本の帯に見せる
  const band = { background: theme.surfaceAlt, borderLeft: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}` };
  // ヘッダ〜本体の境目は borderTable だと地色に溶けるため border(濃いめ)を使う
  const headRow = { borderBottom: `2px solid ${theme.border}` };
  const arrow = (k, st) => (st.key === k ? (st.dir === "asc" ? " ▲" : " ▼") : "");

  return (
    <div>
      <div style={{ ...cardStyle, marginBottom: 12, fontSize: 13, color: theme.textSub, lineHeight: 1.7 }}>
        {t("growth.002")}
        <div style={{ marginTop: 4, color: theme.textFaint }}>{t("growth.003").replace("{ver}", CHAMPSTATS_PATCH)}</div>
        <div style={{ marginTop: 2, color: theme.textFaint }}>{t("growth.015")}</div>
      </div>

      <div style={{ marginBottom: 14 }}>
        <SegGroup>
          {[["detail", t("growth.005")], ["compare", t("growth.006")]].map(([k, lb]) => (
            <SegBtn key={k} variant="solid" active={sub === k} onClick={() => setSub(k)}>{lb}</SegBtn>
          ))}
        </SegGroup>
      </div>

      {sub === "detail" && (
        <>
          <input className="cs-input" placeholder={t("growth.004")} value={query} onChange={(e) => setQuery(e.target.value)}
            style={{ width: "100%", maxWidth: 320, padding: "7px 10px", fontSize: 14, marginBottom: 8, boxSizing: "border-box" }} />
          <div className="cs-scroll" style={{ display: "flex", flexWrap: "wrap", gap: 4, maxHeight: 132, overflowY: "auto", marginBottom: 14 }}>
            {list.map((c) => (
              <button key={c.en} className="cs-btn-ghost" onClick={() => { setSelected(c.en); setQuery(""); }}
                style={{ padding: "3px 9px", fontSize: 12, whiteSpace: "nowrap",
                  borderColor: selected === c.en ? theme.accent : theme.borderInput,
                  background: selected === c.en ? theme.accent : "transparent",
                  color: selected === c.en ? theme.onAccent : theme.textSub, fontWeight: selected === c.en ? 700 : 400 }}>
                {c.label}
              </button>
            ))}
          </div>

          {!s && <div style={{ ...cardStyle, textAlign: "center", padding: 24, color: theme.textFaint }}>{t("growth.012")}</div>}

          {s && (
            <>
              <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: 18, fontWeight: 700 }}>{labelOf(selected)}</span>
                {!isMana && <span style={{ fontSize: 12, color: theme.textFaint }}>{t("growth.011")}</span>}
              </div>

              <div className="cs-scroll" style={{ ...cardStyle, padding: "6px 12px", marginBottom: 16 }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                  <thead>
                    <tr style={headRow}>
                      <th style={{ ...th, textAlign: "left", cursor: "default" }}>{t("growth.007")}</th>
                      {COMPARE_LEVELS.map((lv) => (
                        <th key={lv} style={{ ...th, cursor: "default", ...(lv === 18 ? band : null), color: lv === 18 ? theme.accent : theme.textSub }}>
                          Lv{lv}
                        </th>
                      ))}
                      <th style={{ ...th, cursor: "default", paddingLeft: 18 }}>{t("growth.008")}</th>
                      <th style={{ ...th, cursor: "default" }}>{t("growth.009")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, ri) => {
                      const vals = COMPARE_LEVELS.map((lv) => computeAt(s, lv)[r.key]);
                      const v1 = vals[0], v18 = vals[vals.length - 1];
                      const ratio = v1 ? v18 / v1 : 0;
                      return (
                        <tr key={r.key} style={{ background: ri % 2 ? theme.surfaceAlt + "55" : "transparent" }}>
                          <td style={{ ...td, textAlign: "left", fontWeight: 700 }}>{t(r.labelKey)}</td>
                          {vals.map((v, i) => {
                            const isLast = i === vals.length - 1;
                            return (
                              <td key={i} style={{
                                ...td, ...(isLast ? band : null),
                                color: isLast ? theme.accent : theme.text,
                                fontWeight: isLast ? 700 : 400,
                                fontVariantNumeric: "tabular-nums",
                              }}>{fmt(v, r.dec)}</td>
                            );
                          })}
                          <td style={{ ...td, color: theme.textSub, paddingLeft: 18, fontVariantNumeric: "tabular-nums" }}>
                            {r.flat ? "—" : `+${fmt(r.isAS ? s.asPerLv / 100 : s[r.raw], r.dec)}`}
                          </td>
                          <td style={{ ...td, color: theme.textSub }}>
                            {r.flat ? "—" : (
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 7 }}>
                                <GrowthBar value={ratio} min={detailSpan.min} max={detailSpan.max} />
                                <span style={{ fontVariantNumeric: "tabular-nums", minWidth: 40, textAlign: "right" }}>{ratioOf(v1, v18)}</span>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div style={{ ...cardStyle, marginBottom: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10, flexWrap: "wrap" }}>
                  <span style={{ fontWeight: 700, fontSize: 14, whiteSpace: "nowrap" }}>{t("growth.010").replace("{n}", simLv)}</span>
                  <input type="range" min={1} max={MAX_LEVEL} value={simLv} onChange={(e) => setSimLv(Number(e.target.value))}
                    style={{ flex: 1, minWidth: 160, accentColor: theme.accent }} />
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: "6px 14px" }}>
                  {rows.map((r) => (
                    <div key={r.key} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, borderBottom: `1px solid ${theme.borderTable}`, padding: "3px 0" }}>
                      <span style={{ color: theme.textSub }}>{t(r.labelKey)}</span>
                      <span style={{ fontWeight: 700 }}>{fmt(computeAt(s, simLv)[r.key], r.dec)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </>
      )}

      {sub === "compare" && (
        <>
          <div style={{ display: "flex", gap: 14, marginBottom: 14, flexWrap: "wrap", alignItems: "center" }}>
            <SegGroup label={t("growth.013")}>
              {STAT_ROWS.filter((r) => !r.flat).map((r) => (
                <SegBtn key={r.key} active={cmpStat === r.key} onClick={() => setCmpStat(r.key)}>{t(r.labelKey)}</SegBtn>
              ))}
            </SegGroup>
            <SegGroup label={t("growth.014")}>
              {COMPARE_LEVELS.map((lv) => (
                <SegBtn key={lv} active={cmpLv === lv} onClick={() => setCmpLv(lv)}>Lv{lv}</SegBtn>
              ))}
            </SegGroup>
          </div>
          <div className="cs-scroll" style={{ ...cardStyle, padding: "6px 12px" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={headRow}>
                  <th style={{ ...th, textAlign: "right", cursor: "default", color: theme.textFaint, width: 34, padding: "7px 4px" }}>#</th>
                  <th style={{ ...th, textAlign: "left" }} onClick={() => toggleCmpSort("label")}>
                    {t("growth.016")}{arrow("label", cmpSort)}
                  </th>
                  <th style={th} onClick={() => toggleCmpSort("l1")}>Lv1{arrow("l1", cmpSort)}</th>
                  <th style={{ ...th, ...band, color: theme.accent }} onClick={() => toggleCmpSort("cur")}>Lv{cmpLv}{arrow("cur", cmpSort)}</th>
                  <th style={th} onClick={() => toggleCmpSort("l18")}>Lv18{arrow("l18", cmpSort)}</th>
                  <th style={{ ...th, paddingLeft: 18 }} onClick={() => toggleCmpSort("ratio")}>{t("growth.009")}{arrow("ratio", cmpSort)}</th>
                </tr>
              </thead>
              <tbody>
                {cmpRows.map(({ en, label, l1, cur, l18, row }, i) => {
                  const on = en === selected;
                  return (
                    <tr key={en} className="cs-growth-row" style={{ cursor: "pointer", background: on ? theme.surfaceAlt : i % 2 ? theme.surfaceAlt + "55" : "transparent" }}
                      onClick={() => { setSelected(en); setSub("detail"); }}>
                      <td style={{ ...td, color: theme.textFaint, padding: "7px 4px", fontVariantNumeric: "tabular-nums" }}>{i + 1}</td>
                      <td style={{ ...td, textAlign: "left", fontWeight: 700 }}>{label}</td>
                      <td style={{ ...td, color: theme.textSub, fontVariantNumeric: "tabular-nums" }}>{fmt(l1, row.dec)}</td>
                      <td style={{ ...td, ...band, color: theme.accent, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{fmt(cur, row.dec)}</td>
                      <td style={{ ...td, fontVariantNumeric: "tabular-nums" }}>{fmt(l18, row.dec)}</td>
                      <td style={{ ...td, color: theme.textSub, paddingLeft: 18 }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 7 }}>
                          <GrowthBar value={l1 ? l18 / l1 : 0} min={cmpSpan.min} max={cmpSpan.max} />
                          <span style={{ fontVariantNumeric: "tabular-nums", minWidth: 40, textAlign: "right" }}>{ratioOf(l1, l18)}</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

/* --------------------------- 要望掲示板 --------------------------- */
// 投稿・賛同は誰でもPASS不要。回答・削除は管理者PASS。投稿者本人は未回答のうちは取り消せる。
// 対応済み/見送りの投稿は最終回答から30日で削除する(RTDBにTTLが無いため閲覧端末側で掃除)。
// 未回答・進行中の投稿は期限で消さない(「無視された」と受け取られないように)。
const REQ_MAX_LEN = 500;
const REQ_NAME_MAX = 20;
const REQ_POST_COOLDOWN_MS = 60 * 1000; // 連投抑止(端末単位の抑止力であって厳密な制限ではない)
const REQ_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const REQ_STATUS_META = {
  open: { labelKey: "reqBoard.010", color: theme.textFaint },
  considering: { labelKey: "reqBoard.011", color: theme.profFair },
  planned: { labelKey: "reqBoard.012", color: theme.accentBright },
  done: { labelKey: "reqBoard.013", color: theme.profGood },
  declined: { labelKey: "reqBoard.014", color: theme.profWeak },
};
const REQ_REPLY_STATUSES = ["considering", "planned", "done", "declined"];
const REQ_FILTERS = [
  { key: "all", labelKey: "reqBoard.015", match: () => true },
  { key: "open", labelKey: "reqBoard.010", match: (st) => st === "open" },
  { key: "active", labelKey: "reqBoard.016", match: (st) => st === "considering" || st === "planned" },
  { key: "closed", labelKey: "reqBoard.017", match: (st) => st === "done" || st === "declined" },
];
const reqStatusOf = (r) => (REQ_STATUS_META[r.status] ? r.status : "open");
const reqExpireAt = (r) =>
  (reqStatusOf(r) === "done" || reqStatusOf(r) === "declined") && r.repliedAt ? r.repliedAt + REQ_RETENTION_MS : null;
// 本文の無いノードは、削除済み投稿への賛同・回答の書き込みで生じた残骸なので掃除対象
const isReqGarbage = (r, now) => {
  if (!r.text) return true;
  const exp = reqExpireAt(r);
  return exp != null && exp <= now;
};
const reqVoteCount = (r) => Object.keys(r.votes || {}).length;

// 端末識別子(賛同の重複抑止・自分の投稿判定用)。自己申告の「自分」と同じく本人確認ではない
let _deviceId = null;
function getDeviceId() {
  if (_deviceId) return _deviceId;
  try { _deviceId = localStorage.getItem("crl-device-id"); } catch {}
  if (!_deviceId) {
    _deviceId = crypto.randomUUID();
    try { localStorage.setItem("crl-device-id", _deviceId); } catch {}
  }
  return _deviceId;
}

function RequestBoardTab({ requests }) {
  const deviceId = getDeviceId();
  const [text, setText] = useState("");
  const [author, setAuthor] = useState("");
  const [posting, setPosting] = useState(false);
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("new"); // new | votes
  const [replyFor, setReplyFor] = useState(null); // 回答フォームを開いている投稿ID
  const [replyForm, setReplyForm] = useState({ status: "considering", reply: "" });
  const lastPostRef = useRef(0);
  const now = Date.now();

  const live = requests.filter((r) => !isReqGarbage(r, now));
  const countOf = (f) => live.filter((r) => f.match(reqStatusOf(r))).length;
  const curFilter = REQ_FILTERS.find((f) => f.key === filter) || REQ_FILTERS[0];
  const shown = live
    .filter((r) => curFilter.match(reqStatusOf(r)))
    .sort((a, b) => (sort === "votes" ? reqVoteCount(b) - reqVoteCount(a) : 0) || (b.ts || 0) - (a.ts || 0));

  const submit = async () => {
    const body = text.trim();
    if (!body) { await themedAlert(t("reqBoard.008")); return; }
    let last = lastPostRef.current;
    try { last = Math.max(last, Number(localStorage.getItem("crl-req-last")) || 0); } catch {}
    const wait = last + REQ_POST_COOLDOWN_MS - Date.now();
    if (wait > 0) { await themedAlert(t("reqBoard.009", { n: Math.ceil(wait / 1000) })); return; }
    const post = {
      id: crypto.randomUUID(), text: body.slice(0, REQ_MAX_LEN),
      author: author.trim().slice(0, REQ_NAME_MAX), authorId: deviceId,
      ts: Date.now(), status: "open",
    };
    setPosting(true);
    const ok = await saveRequestPost(post);
    setPosting(false);
    if (!ok) { await themedAlert(t("reqBoard.036")); return; }
    lastPostRef.current = post.ts;
    try { localStorage.setItem("crl-req-last", String(post.ts)); } catch {}
    setText("");
  };

  const openReply = (r) => {
    const st = reqStatusOf(r);
    setReplyFor(r.id);
    setReplyForm({ status: st === "open" ? "considering" : st, reply: r.reply || "" });
  };
  const saveReply = async (r) => {
    if (!(await requireAdminPass(t("reqBoard.027")))) return;
    const ok = await updateRequestPost(r.id, {
      status: replyForm.status, reply: replyForm.reply.trim().slice(0, REQ_MAX_LEN), repliedAt: Date.now(),
    });
    if (!ok) { await themedAlert(t("reqBoard.036")); return; }
    setReplyFor(null);
  };
  const adminDelete = async (r) => {
    if (!(await themedConfirm(t("reqBoard.028")))) return;
    if (!(await requireAdminPass(t("reqBoard.029")))) return;
    await removeRequestPost(r.id);
  };
  const selfDelete = async (r) => {
    if (!(await themedConfirm(t("reqBoard.031")))) return;
    await removeRequestPost(r.id);
  };

  const chipStyle = (on, color = theme.accent) => ({
    padding: "4px 12px", fontSize: 13, whiteSpace: "nowrap",
    borderColor: on ? color : theme.borderInput, color: on ? color : theme.textSub, fontWeight: on ? 700 : 400,
  });
  const smallBtn = { padding: "3px 12px", fontSize: 13, display: "inline-flex", alignItems: "center", gap: 4 };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={cardStyle}>
        <div style={{ fontSize: 13, color: theme.textFaint, marginBottom: 8, lineHeight: 1.6 }}>{t("reqBoard.003")}</div>
        <textarea className="cs-input" value={text} maxLength={REQ_MAX_LEN}
          placeholder={t("reqBoard.004", { n: REQ_MAX_LEN })}
          onChange={(ev) => setText(ev.target.value)}
          style={{ width: "100%", minHeight: 84, boxSizing: "border-box", fontSize: 15, resize: "vertical" }} />
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
          <input className="cs-input" value={author} maxLength={REQ_NAME_MAX} placeholder={t("reqBoard.005")}
            onChange={(ev) => setAuthor(ev.target.value)}
            style={{ flex: "1 1 180px", minWidth: 0, fontSize: 15, padding: "6px 10px" }} />
          <span style={{ fontSize: 12, color: theme.textFaint }}>{text.length}/{REQ_MAX_LEN}</span>
          <button className="cs-btn" disabled={posting || !text.trim()} onClick={submit}
            style={{ padding: "6px 16px", fontSize: 15, display: "inline-flex", alignItems: "center", gap: 6 }}>
            {posting ? <Loader2 size={14} className="spin" /> : <Send size={14} />} {t("reqBoard.006")}
          </button>
        </div>
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {REQ_FILTERS.map((f) => (
          <button key={f.key} className="cs-btn-ghost" style={chipStyle(filter === f.key)} onClick={() => setFilter(f.key)}>
            {t(f.labelKey)} {countOf(f)}
          </button>
        ))}
        <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
          {[["new", "reqBoard.018"], ["votes", "reqBoard.019"]].map(([key, labelKey]) => (
            <button key={key} className="cs-btn-ghost" style={chipStyle(sort === key)} onClick={() => setSort(key)}>
              {t(labelKey)}
            </button>
          ))}
        </span>
      </div>

      {live.length === 0 ? (
        <EmptyState text={t("reqBoard.032")} />
      ) : shown.length === 0 ? (
        <EmptyState text={t("reqBoard.033")} />
      ) : shown.map((r) => {
        const st = reqStatusOf(r);
        const meta = REQ_STATUS_META[st];
        const voted = !!(r.votes && r.votes[deviceId]);
        const mine = r.authorId === deviceId;
        const exp = reqExpireAt(r);
        return (
          <div key={r.id} style={cardStyle}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 700, padding: "2px 10px", borderRadius: 999, border: `1px solid ${meta.color}`, color: meta.color, whiteSpace: "nowrap" }}>
                {t(meta.labelKey)}
              </span>
              <span style={{ fontWeight: 700 }}>{r.author || t("reqBoard.007")}</span>
              {mine && <span style={{ fontSize: 12, color: theme.accent }}>{t("players.065")}</span>}
              <span style={{ fontSize: 13, color: theme.textFaint }}>{new Date(r.ts).toLocaleString(dateLocale())}</span>
              <button className="cs-btn-ghost" title={t("reqBoard.020")} onClick={() => setRequestVote(r.id, deviceId, !voted)}
                style={{ ...smallBtn, ...chipStyle(voted), marginLeft: "auto" }}>
                <ThumbsUp size={14} /> {reqVoteCount(r)}
              </button>
            </div>
            <div style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", fontSize: 15, lineHeight: 1.6 }}>{r.text}</div>

            {st !== "open" && (
              <div style={{ marginTop: 10, padding: "8px 12px", borderLeft: `3px solid ${meta.color}`, background: theme.surfaceAlt, borderRadius: 6 }}>
                <div style={{ fontSize: 13, color: theme.textSub, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <b>{t("reqBoard.021")}</b>
                  {r.repliedAt && <span style={{ color: theme.textFaint }}>{new Date(r.repliedAt).toLocaleString(dateLocale())}</span>}
                  {exp != null && <span style={{ color: theme.textFaint }}>{t("reqBoard.035", { n: Math.max(1, Math.ceil((exp - now) / 86400000)) })}</span>}
                </div>
                {r.reply && <div style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", fontSize: 15, marginTop: 4, lineHeight: 1.6 }}>{r.reply}</div>}
              </div>
            )}

            {replyFor === r.id ? (
              <div style={{ marginTop: 10, padding: 10, background: theme.surfaceAlt, borderRadius: 8 }}>
                <div style={{ fontSize: 13, color: theme.textSub, marginBottom: 6 }}>{t("reqBoard.026")}</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                  {REQ_REPLY_STATUSES.map((s) => (
                    <button key={s} className="cs-btn-ghost" style={chipStyle(replyForm.status === s, REQ_STATUS_META[s].color)}
                      onClick={() => setReplyForm({ ...replyForm, status: s })}>
                      {t(REQ_STATUS_META[s].labelKey)}
                    </button>
                  ))}
                </div>
                <textarea className="cs-input" value={replyForm.reply} maxLength={REQ_MAX_LEN} placeholder={t("reqBoard.024")}
                  onChange={(ev) => setReplyForm({ ...replyForm, reply: ev.target.value })}
                  style={{ width: "100%", minHeight: 64, boxSizing: "border-box", fontSize: 15, resize: "vertical" }} />
                <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                  <button className="cs-btn" style={{ padding: "5px 14px", fontSize: 14 }} onClick={() => saveReply(r)}>{t("reqBoard.025")}</button>
                  <button className="cs-btn-ghost" style={{ padding: "5px 14px", fontSize: 14 }} onClick={() => setReplyFor(null)}>{t("players.044")}</button>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", flexWrap: "wrap", marginTop: 10 }}>
                {mine && st === "open" && (
                  <button className="cs-btn-ghost" style={smallBtn} onClick={() => selfDelete(r)}>{t("reqBoard.030")}</button>
                )}
                <button className="cs-btn-ghost" style={smallBtn} onClick={() => openReply(r)}>
                  <Pencil size={13} /> {t(st === "open" ? "reqBoard.022" : "reqBoard.023")}
                </button>
                <button className="cs-btn-ghost" style={smallBtn} title={t("reqBoard.034")} onClick={() => adminDelete(r)}>
                  <Trash2 size={13} /> {t("reqBoard.034")}
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---- フィアレスドラフト ----------------------------------------------------
// ハードフィアレス: 確定済みの試合でピックされたチャンピオンは、以降の試合で両チームとも使用不可。
// BANは試合ごとにリセット。試合記録・レートとは無関係の一時データ(customstats/fearless)で、リセットで全消去する。
// 保存形: { games: [[手×20], ...], draft: [手...], starts: {手番: 開始時刻}, timer, roles, rolesLocked, captains }
//   1手 = チャンピオン正規名(日本語) / BANなしは DRAFT_SKIP
//   timer = {turnAt}(稼働中: 現手番の時計の開始時刻) | {remain, pausedAt}(一時停止中) | null(未開始)
//   20手後はロール宣言フェーズ: roles = {A:{ピック枠0-4: ロール}, B:{...}}, rolesLocked = {A, B}
const DRAFT_SKIP = "-";
const DRAFT_TURN_MS = 30 * 1000;
const ROLE_PHASE_MS = 30 * 1000;
// キャプテン制限: 管理者がサイド別の4桁コードを発行し、コードを入力した端末(端末ID)だけがそのサイドの手番を操作できる。
// 未設定(null)なら誰でも操作可。PASS同様クライアント側の抑止力であり秘匿性はない
const normCaptains = (c) => (c && c.A && c.B && c.A.code && c.B.code
  ? { A: { code: String(c.A.code), device: c.A.device || "" }, B: { code: String(c.B.code), device: c.B.device || "" } } : null);
// トーナメントドラフト順(A=ブルー / B=レッド)
const DRAFT_ORDER = [
  ["A", "ban"], ["B", "ban"], ["A", "ban"], ["B", "ban"], ["A", "ban"], ["B", "ban"],
  ["A", "pick"], ["B", "pick"], ["B", "pick"], ["A", "pick"], ["A", "pick"], ["B", "pick"],
  ["B", "ban"], ["A", "ban"], ["B", "ban"], ["A", "ban"],
  ["B", "pick"], ["A", "pick"], ["A", "pick"], ["B", "pick"],
];
const DRAFT_LEN = DRAFT_ORDER.length;
// 手番(またはロール宣言フェーズ)の持ち時間
const phaseMs = (step) => (step >= DRAFT_LEN ? ROLE_PHASE_MS : DRAFT_TURN_MS);
// 指定サイド・種別の枠を手番順で返す: [{idx(手番), champ}]
const draftSlots = (actions, side, kind) =>
  DRAFT_ORDER.map(([s, k], i) => (s === side && k === kind ? { idx: i, champ: actions[i] } : null)).filter(Boolean);
// RTDBは空文字や疎配列を剪定・配列化するため、索引アクセスで読み、未設定の枠は保存しない
const normRoles = (r) => Object.fromEntries(["A", "B"].map((sd) => [sd, [0, 1, 2, 3, 4].map((i) => (r && r[sd] && r[sd][i]) || "")]));
const packRoles = (arr) => Object.fromEntries(arr.map((role, i) => [i, role]).filter(([, role]) => role));
const keepStarts = (starts, maxIdx) =>
  Object.fromEntries(Object.entries(starts || {}).filter(([k, v]) => Number(k) <= maxIdx && v != null).map(([k, v]) => [k, Number(v)]));
const normTimer = (tm) => (!tm ? null
  : tm.turnAt ? { turnAt: Number(tm.turnAt) }
  : tm.pausedAt ? { remain: Math.max(0, Number(tm.remain) || 0), pausedAt: Number(tm.pausedAt) } : null);
const normFearless = (v) => ({
  games: asArray(v && v.games).map(asArray), draft: asArray(v && v.draft),
  starts: keepStarts(v && v.starts, DRAFT_LEN),
  timer: normTimer(v && v.timer),
  roles: normRoles(v && v.roles),
  rolesLocked: { A: !!(v && v.rolesLocked && v.rolesLocked.A), B: !!(v && v.rolesLocked && v.rolesLocked.B) },
  captains: normCaptains(v && v.captains),
  blue: (v && v.blue) || null, // 大会シリーズのドラフトのみ: ブルーサイドのチームID
  ver: (v && v.ver) || null, // データ形式の版(古い画面の書き込み検出用)
});
// 正規化した盤面を保存形へ。ロール関連はロール宣言フェーズ中だけ保存する
const packFearless = (st) => {
  const inRoles = st.draft.length >= DRAFT_LEN;
  return {
    games: st.games, draft: st.draft, starts: keepStarts(st.starts, st.draft.length), timer: st.timer, captains: st.captains, blue: st.blue || null,
    ver: FEARLESS_DATA_VER,
    roles: inRoles ? { A: packRoles(st.roles.A), B: packRoles(st.roles.B) } : null,
    rolesLocked: inRoles ? st.rolesLocked : null,
  };
};
// 端末時計のずれを吸収するためサーバー時刻オフセットで補正する
let _fearlessOffset = 0;
const fearlessNow = () => Date.now() + _fearlessOffset;
const timerRunning = (st) => !!(st.timer && st.timer.turnAt);
// 1手進める: 次の手番(20手後はロール宣言)の時計を開始。一時停止中なら満タンのまま一時停止を維持
const advance = (st, move) => {
  const draft = [...st.draft, move];
  const i = draft.length;
  const now = fearlessNow();
  const patch = { draft, starts: { ...keepStarts(st.starts, i - 1), [i]: now } };
  if (timerRunning(st)) patch.timer = { turnAt: now };
  else if (st.timer) patch.timer = { remain: phaseMs(i), pausedAt: now };
  if (i === DRAFT_LEN) { patch.roles = normRoles(null); patch.rolesLocked = { A: false, B: false }; }
  return patch;
};
// 直前の1手を取り消す。fresh=false なら戻した手番の時計はその手番の開始時刻から継続し、持ち時間を延ばさない
// (管理者の訂正は fresh=true で持ち時間を満タンに戻す)
const undoMove = (st, fresh) => {
  const draft = st.draft.slice(0, -1);
  const i = draft.length;
  const began = st.starts[i];
  const starts = keepStarts(st.starts, i - 1);
  if (timerRunning(st)) {
    const turnAt = fresh || !began ? fearlessNow() : began;
    return { draft, starts: { ...starts, [i]: turnAt }, timer: { turnAt } };
  }
  if (st.timer) {
    const begin = fresh || !began ? st.timer.pausedAt : began;
    return { draft, starts: { ...starts, [i]: begin }, timer: { remain: Math.max(0, phaseMs(i) - (st.timer.pausedAt - begin)), pausedAt: st.timer.pausedAt } };
  }
  return { draft, starts };
};
const pauseTimer = (st) => (timerRunning(st)
  ? { timer: { remain: Math.max(0, st.timer.turnAt + phaseMs(st.draft.length) - fearlessNow()), pausedAt: fearlessNow() } } : null);
// 開始/再開。再開時は止まっていた時間だけ各手番の開始時刻をずらし、戻す時の残り時間計算を保つ
const resumeTimer = (st) => {
  const i = st.draft.length;
  const now = fearlessNow();
  if (timerRunning(st)) return null;
  if (!st.timer) return { timer: { turnAt: now }, starts: { [i]: now } };
  const shift = now - st.timer.pausedAt;
  const starts = Object.fromEntries(Object.entries(keepStarts(st.starts, i)).map(([k, v]) => [k, v + shift]));
  return { timer: { turnAt: now - (phaseMs(i) - st.timer.remain) }, starts };
};
// 未選択のロールを残りのロールで枠順に埋める(時間切れ時)
const fillRoles = (arr) => {
  const rest = ROLES.filter((role) => !arr.includes(role));
  return arr.map((role) => role || rest.shift());
};
// 複数端末が同じ盤面を操作するため、画面で見ていた盤面(手数・試合数)から変わっていたら中止する
async function updateFearless(expect, mutate, path = "customstats/fearless") {
  const db = getDb();
  if (!db) return "error";
  try {
    const res = await runTransaction(ref(db, path), (cur) => {
      const st = normFearless(cur);
      if (st.draft.length !== expect.draft || st.games.length !== expect.games) return undefined;
      const patch = mutate(st);
      if (patch == null) return undefined; // mutate側の中止(サーバー上の最新状態で条件不成立)
      return clean(packFearless({ ...st, ...patch })); // 変更しないフィールド(captains等)は引き継ぐ
    });
    return res.committed ? "ok" : "stale";
  } catch (e) { console.error("storage error", e); return "error"; }
}
// ひらがな入力でもカタカナ名に当たるようにする
// 手番切替の通知音(Web Audio で合成、音声ファイル不要)。ブラウザの自動再生制限により、
// その端末で一度クリック/キー操作するまでは鳴らない(操作時に resume する)
let _fearlessAudio = null;
const fearlessAudio = () => {
  try {
    if (!_fearlessAudio) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      _fearlessAudio = new AC();
    }
    return _fearlessAudio;
  } catch { return null; }
};
// freqs を gap 秒間隔で順に鳴らす
function playTones(freqs, { gap = 0.13, len = 0.2, vol = 0.3, type = "sine" } = {}) {
  const ctx = fearlessAudio();
  if (!ctx || ctx.state !== "running") return;
  freqs.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const at = ctx.currentTime + i * gap;
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(vol, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + len);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + len + 0.02);
  });
}
// mine=true(自チームの番)は高めの2音、それ以外は短い1音
const playTurnSound = (mine) => playTones(mine ? [880, 1320] : [660]);
// 残り5秒からのカウントダウン。残り1秒は高く長めに
const playCountdownTick = (sec) => playTones([sec === 1 ? 1568 : 1046], { len: sec === 1 ? 0.25 : 0.08, vol: 0.25, type: "square" });
const toKatakana = (s) => s.replace(/[ぁ-ゖ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0x60));

// path: 保存先。大会タブではシリーズごとに customstats/cup/.../drafts/<シリーズ> を使う。
// cup(大会シリーズ連携、省略時は単独ドラフト): { teamA, teamB, names:{id:名前}, lockedMap: Map(チャンピオン→大会の試合番号),
//   nextNo, defaultBlue, chooser, done, onConfirmed(盤面), onUndoGame(ドラフト上の試合index) }
function FearlessDraftTab({ champList, ddVer, champImgMap, path = "customstats/fearless", cup = null }) {
  const [state, setState] = useState(() => normFearless(null));
  const deviceId = getDeviceId();
  const [isAdmin, setIsAdmin] = useState(() => adminPassCache === ADMIN_PASS);
  // 古いバージョンの画面がこの盤面を書き換えたか(全端末が同じ盤面を操作するため、1台でも古いと新しい動きが効かない)
  const [oldClientWarn, setOldClientWarn] = useState(false);
  const prevVerRef = useRef(null);
  const [nowTs, setNowTs] = useState(() => fearlessNow());
  const [query, setQuery] = useState("");
  const [hideUsed, setHideUsed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [soundOn, setSoundOn] = useState(() => { try { return localStorage.getItem("crl-fearless-sound") !== "off"; } catch { return true; } });
  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    try { localStorage.setItem("crl-fearless-sound", next ? "on" : "off"); } catch {}
    if (next) { const ctx = fearlessAudio(); if (ctx) ctx.resume().then(() => playTurnSound(false)).catch(() => {}); }
  };
  // 自動再生制限の解除: この画面での最初の操作で音声を有効化
  useEffect(() => {
    const unlock = () => { const ctx = fearlessAudio(); if (ctx && ctx.state !== "running") ctx.resume().catch(() => {}); };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => { window.removeEventListener("pointerdown", unlock); window.removeEventListener("keydown", unlock); };
  }, []);
  useEffect(() => {
    const db = getDb();
    if (!db) return undefined;
    prevVerRef.current = null;
    const un1 = onValue(ref(db, path), (snap) => {
      const v = snap.val();
      if (oldClientWrote(prevVerRef.current, v)) setOldClientWarn(true);
      prevVerRef.current = v ? v.ver ?? null : null;
      setState(normFearless(v)); setLoaded(true);
    }, (e) => console.error(e));
    const un2 = onValue(ref(db, ".info/serverTimeOffset"), (snap) => { _fearlessOffset = Number(snap.val()) || 0; }, (e) => console.error(e));
    return () => { un1(); un2(); };
  }, [path]);

  const { games, draft, timer, captains, roles, rolesLocked } = state;
  const gameNo = cup ? cup.nextNo : games.length + 1;
  const blueTeam = cup ? state.blue || cup.defaultBlue : null;
  const teamOfSide = (side) => (!cup ? null : side === "A" ? blueTeam : blueTeam === cup.teamA ? cup.teamB : cup.teamA);
  const sideName = (side) => (cup ? `${sideLabel(side)}${midDot()}${cup.names[teamOfSide(side)] || ""}` : sideLabel(side));
  const step = draft.length;
  const done = step >= DRAFT_LEN; // BAN/PICK 20手完了(以降はロール宣言)
  const complete = done && rolesLocked.A && rolesLocked.B; // ロールも確定
  const [curSide, curKind] = done ? [null, null] : DRAFT_ORDER[step];
  // 使用不可: チャンピオン → 使用された試合番号
  const lockedBy = useMemo(() => {
    // 大会シリーズでは正本はピック記録。記録の編集・削除がそのままドラフトの使用不可に効くよう、盤面側の履歴は使わない
    if (cup) return new Map(cup.lockedMap);
    const m = new Map();
    games.forEach((g, gi) => DRAFT_ORDER.forEach(([, k], i) => {
      if (k === "pick" && g[i] && g[i] !== DRAFT_SKIP && !m.has(g[i])) m.set(g[i], gi + 1);
    }));
    return m;
  }, [games, cup && cup.lockedMap]);
  const inDraft = new Set(draft.filter((c) => c !== DRAFT_SKIP));
  const sideColor = (side) => (side === "A" ? theme.sideA : theme.sideB);
  const imgSrc = (name) => (name && ddVer && champImgMap[name]
    ? `https://ddragon.leagueoflegends.com/cdn/${ddVer}/img/champion/${champImgMap[name]}` : null);

  // silent: 時間切れの自動処理。複数端末が同時に発火し、先着1台以外は stale になるので通知しない
  const run = async (mutate, silent = false) => {
    if (busy) return "busy";
    setBusy(true);
    const res = await updateFearless({ draft: draft.length, games: games.length }, mutate, path);
    setBusy(false);
    if (res === "stale") { if (!silent) await themedAlert(t("fearless.020")); }
    else if (res === "error") await themedAlert(t("fearless.021"));
    return res;
  };
  // 操作権限: 制限中は自サイドの手番・ロールはキャプテン端末、開始/再開・試合確定はどちらかのキャプテン。管理者は全て可
  const restricted = !!captains;
  const mySide = captains ? ["A", "B"].find((side) => captains[side].device === deviceId) || null : null;
  const canAct = (side) => !restricted || isAdmin || mySide === side;
  const canControl = !restricted || isAdmin || !!mySide;
  const cupBlocked = !!(cup && (cup.done || cup.pendingNo)); // シリーズ終了 or 前の試合の勝者未記録
  const myTurn = !done && canAct(curSide) && !cupBlocked;
  // 戻す: 管理者以外は「直前の1手が自サイドの手」の間だけ(相手が次の手を打ったら戻せない)。ロール宣言中・試合確定の取り消しは管理者のみ
  const lastSide = step > 0 && !done ? DRAFT_ORDER[step - 1][0] : null;
  const canUndo = isAdmin ? (step > 0 || games.length > 0) : !!lastSide && (!restricted || mySide === lastSide);
  const canPause = !restricted || isAdmin; // 一時停止は持ち時間を止めるため、制限中は管理者のみ
  const canRedo = !restricted || isAdmin;
  // ロール宣言は両チーム確定まで相手に非公開。見えるのは自サイドのキャプテンと、キャプテンでない管理者(代理操作用)。
  // 制限なしでは全員が両サイドを操作できるため非公開にできない
  const roleVisible = (side) => complete || !restricted || mySide === side || (isAdmin && !mySide);
  // 手番(ロール宣言開始・完了を含む)が切り替わったら音を鳴らす。初回読み込み時は鳴らさない
  const turnKey = `${games.length}-${step}-${complete ? 1 : 0}`;
  const prevTurnRef = useRef(null);
  useEffect(() => {
    if (!loaded) return;
    const prev = prevTurnRef.current;
    prevTurnRef.current = turnKey;
    if (prev === null || prev === turnKey || !soundOn) return;
    playTurnSound(complete ? false : done ? !!mySide : !!mySide && mySide === curSide);
  }, [loaded, turnKey]);
  const usable = (name) => !lockedBy.has(name) && !inDraft.has(name);
  const choose = (name) => {
    if (!myTurn || !usable(name)) return;
    setQuery("");
    run((st) => advance(st, name));
  };
  const skipBan = () => { if (curKind === "ban" && myTurn) run((st) => advance(st, DRAFT_SKIP)); };
  const undo = async () => {
    if (!canUndo) return;
    if (draft.length) { run((st) => undoMove(st, isAdmin)); return; }
    if (!(await themedConfirm(t("fearless.019", { n: games.length })))) return;
    const last = games[games.length - 1];
    const rec = cup ? cup.findRecord(last) : null; // 大会: この試合から反映した記録(サイドを戻すのに使う)
    const res = await run((st) => ({ games: st.games.slice(0, -1), draft: st.games[st.games.length - 1], starts: {}, timer: null,
      rolesLocked: { A: false, B: false }, roles: normRoles(null), ...(cup ? { blue: rec ? rec.blue : null } : {}) })); // ロールは保存していないため宣言し直し
    if (res === "ok" && rec) cup.onUndoGame(rec);
  };
  const redoDraft = async () => {
    if (!(await themedConfirm(t("fearless.018")))) return;
    run(() => ({ draft: [], starts: {}, timer: null }));
  };
  const confirmGame = async () => {
    // 大会シリーズでは確定時の盤面(ピック・ロール・サイド)をピック記録へ自動反映する。次の試合のサイドは選び直し
    if (cup && cupBlocked) return;
    const snap = { draft, roles, blue: blueTeam, red: teamOfSide("B"), idx: games.length };
    const res = await run((st) => ({ games: [...st.games, st.draft], draft: [], starts: {}, timer: null, ...(cup ? { blue: null } : {}) }));
    if (res === "ok" && cup) await cup.onConfirmed(snap); // 管理者の強制確定(ロール未確定)でも反映。未選択ロールは枠順に埋める
  };
  const chooseBlue = (teamId) => run((st) => (st.draft.length ? null : { blue: teamId }));
  const startTimer = () => run(resumeTimer);
  const stopTimer = () => run(pauseTimer);
  // ロール宣言: 同じチーム内で既に使われているロールを選ぶと、その枠と入れ替える
  const setRole = (side, k, role) => run((st) => {
    if (st.draft.length < DRAFT_LEN || st.rolesLocked[side]) return null;
    const arr = [...st.roles[side]];
    const j = arr.indexOf(role);
    if (role && j >= 0 && j !== k) arr[j] = arr[k];
    arr[k] = role;
    return { roles: { ...st.roles, [side]: arr } };
  });
  const lockRoles = (side) => run((st) => {
    if (st.draft.length < DRAFT_LEN || st.rolesLocked[side] || st.roles[side].some((role) => !role)) return null;
    const rolesLockedNext = { ...st.rolesLocked, [side]: true };
    return { rolesLocked: rolesLockedNext, timer: rolesLockedNext.A && rolesLockedNext.B ? null : st.timer };
  });

  const becomeAdmin = async () => { if (await requireAdminPass(t("fearless.040"))) setIsAdmin(true); };
  const genCode = (avoid) => {
    let code;
    do { code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000).padStart(4, "0"); } while (code === avoid);
    return code;
  };
  const setupCaptains = async () => {
    if (!(await requireAdminPass(t("fearless.029")))) return;
    setIsAdmin(true);
    const codeA = genCode("");
    run((st) => ({ ...st, captains: { A: { code: codeA, device: "" }, B: { code: genCode(codeA), device: "" } } }));
  };
  const clearCaptains = async () => {
    if (!(await themedConfirm(t("fearless.031")))) return;
    if (!(await requireAdminPass(t("fearless.029")))) return;
    run((st) => ({ ...st, captains: null }));
  };
  const joinCaptain = async () => {
    const input = await themedPrompt(t("fearless.033"));
    if (input == null) return;
    const side = ["A", "B"].find((sd) => captains && captains[sd].code === input.trim());
    if (!side) { await themedAlert(t("fearless.034")); return; }
    // 乗っ取り禁止: 登録済みサイドは管理者が登録解除するまで他端末から登録できない
    const taken = (c) => c[side].device && c[side].device !== deviceId;
    if (taken(captains)) { await themedAlert(t("fearless.044", { side: sideLabel(side) }), [sideLabel(side)]); return; }
    const res = await run((st) => {
      if (!st.captains || taken(st.captains)) return null;
      const next = { A: { ...st.captains.A }, B: { ...st.captains.B } };
      ["A", "B"].forEach((sd) => { if (next[sd].device === deviceId) next[sd].device = ""; });
      next[side].device = deviceId;
      return { captains: next };
    });
    if (res === "ok") await themedAlert(t("fearless.035", { side: sideLabel(side) }), [sideLabel(side)]);
  };
  const releaseCaptain = async (side) => {
    if (!(await themedConfirm(t("fearless.046", { side: sideLabel(side) }), [sideLabel(side)]))) return;
    run((st) => (st.captains ? { captains: { ...st.captains, [side]: { ...st.captains[side], device: "" } } } : null));
  };
  // コードはキャプテン本人へ個別に送る想定。文面は日本語固定
  const copyCode = async (side) => {
    const txt = `【フィアレス】${side === "A" ? "ブルー" : "レッド"}サイドのキャプテンコード: ${captains[side].code}`;
    try { await navigator.clipboard.writeText(txt); themedAlert(t("balance.047")); }
    catch { await themedPrompt(t("balance.048"), { defaultValue: txt }); }
  };

  // タイマー: 稼働中のみ時計を進め、締切を過ぎたら自動処理(同じ手番では1回だけ)
  // 手番: BAN→BANなし / PICK→ランダム、ロール宣言: 未選択を自動で埋めて両チーム確定
  const phaseLen = phaseMs(step);
  const running = !!(timer && timer.turnAt) && !complete;
  const paused = !!(timer && !timer.turnAt) && !complete;
  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => setNowTs(fearlessNow()), 250);
    return () => clearInterval(id);
  }, [running]);
  const remainMs = running ? timer.turnAt + phaseLen - nowTs : paused ? timer.remain : null;
  // カウントダウン音: 稼働中の残り5〜1秒で1秒ごとに1回(同じ手番・同じ秒では1回だけ)
  const secLeft = running ? Math.ceil(remainMs / 1000) : null;
  const clock = remainMs == null ? null : clockView(remainMs, phaseLen);
  const tickRef = useRef("");
  useEffect(() => {
    if (!soundOn || secLeft == null || secLeft < 1 || secLeft > 5) return;
    const key = `${turnKey}-${timer.turnAt}-${secLeft}`;
    if (tickRef.current === key) return;
    tickRef.current = key;
    playCountdownTick(secLeft);
  }, [secLeft, soundOn]);
  const autoKeyRef = useRef("");
  useEffect(() => {
    if (!running || !isAutoDue(remainMs) || busy) return; // 時間切れから猶予(3秒)を過ぎたら自動処理
    const key = `${games.length}-${step}-${timer.turnAt}`;
    if (autoKeyRef.current === key) return;
    autoKeyRef.current = key;
    // サーバー上の最新状態でも期限切れの時だけ実行(直前に一時停止・戻すが入った場合は中止)
    const expired = (st) => timerRunning(st) && isAutoDue(st.timer.turnAt + phaseMs(st.draft.length) - fearlessNow(), 500);
    if (done) {
      run((st) => (expired(st) ? { roles: { A: fillRoles(st.roles.A), B: fillRoles(st.roles.B) }, rolesLocked: { A: true, B: true }, timer: null } : null), true);
      return;
    }
    if (curKind === "ban") { run((st) => (expired(st) ? advance(st, DRAFT_SKIP) : null), true); return; }
    const cands = champList.filter(usable);
    if (!cands.length) return;
    const pick = cands[Math.floor(Math.random() * cands.length)];
    run((st) => (expired(st) ? advance(st, pick) : null), true);
  });
  const resetAll = async () => {
    if (!(await themedConfirm(t("fearless.016")))) return;
    if (!(await requireAdminPass(t("fearless.017")))) return;
    const db = getDb();
    try { await fbRemove(ref(db, path)); }
    catch (e) { console.error("storage error", e); await themedAlert(t("fearless.021")); }
  };
  // Discord用文面は日本語固定
  const copyText = async () => {
    const names = (side, kind) => draftSlots(draft, side, kind).map((s) => (s.champ && s.champ !== DRAFT_SKIP ? s.champ : "なし")).join(" / ");
    // ピックはロール順(TOP→SUP)に並べてロール名を付ける
    const picks = (side) => {
      const ps = draftSlots(draft, side, "pick");
      return ROLES.map((role) => { const k = roles[side].indexOf(role); return k >= 0 ? `${role} ${ps[k].champ}` : null; }).filter(Boolean).join(" / ");
    };
    const used = [...lockedBy.keys()];
    const txt = [
      `【フィアレス 第${gameNo}試合】`,
      `■ ブルー: ${picks("A")}`,
      `■ レッド: ${picks("B")}`,
      `BAN ブルー: ${names("A", "ban")}`,
      `BAN レッド: ${names("B", "ban")}`,
      ...(used.length ? ["", `── 前試合までの使用不可（${used.length}体）──`, used.join("、")] : []),
    ].join("\n");
    try { await navigator.clipboard.writeText(txt); themedAlert(t("balance.047")); }
    catch { await themedPrompt(t("balance.048"), { defaultValue: txt }); }
  };

  const q = toKatakana(query.trim().toLowerCase());
  const lang = getLang();
  const shown = useMemo(() => champList
    .filter((name) => !q || [name, champLabel(name), ...(CHAMP_I18N[name] || [])].some((s) => s && toKatakana(s.toLowerCase()).includes(q)))
    .sort((a, b) => champLabel(a).localeCompare(champLabel(b), lang)),
  [champList, q, lang]);
  // 使えないチャンピオン(グレー表示)は一覧の下にまとめる
  const visible = hideUsed ? shown.filter(usable) : usableFirst(shown, usable);
  const onSearchKey = (ev) => {
    if (ev.key !== "Enter") return;
    const cands = shown.filter(usable);
    if (cands.length === 1) choose(cands[0]);
  };

  const icon = (name, size, gray) => {
    const src = imgSrc(name);
    return src
      ? <img src={src} alt="" width={size} height={size} style={{ borderRadius: 6, display: "block", filter: gray ? "grayscale(1)" : "none" }} />
      : <div style={{ width: size, height: size, borderRadius: 6, background: theme.borderTable }} />;
  };
  const banSlot = (s, side) => {
    const active = !done && s.idx === step;
    const skipped = s.champ === DRAFT_SKIP;
    return (
      <div key={s.idx} title={s.champ && !skipped ? champLabel(s.champ) : ""}
        style={{ width: 34, height: 34, borderRadius: 7, display: "flex", alignItems: "center", justifyContent: "center",
          border: `2px solid ${active ? sideColor(side) : theme.borderTable}`, background: theme.surfaceAlt, color: theme.textFaint, fontSize: 13 }}>
        {s.champ ? (skipped ? "—" : icon(s.champ, 28, true)) : null}
      </div>
    );
  };
  // k = そのサイドのピック枠番号(0-4)。操作できるのは当該サイドのみ、相手には両チーム確定まで「?」
  const pickSlot = (s, side, k) => {
    const active = !done && s.idx === step;
    const hidden = !roleVisible(side);
    const role = hidden ? "" : roles[side][k];
    return (
      <div key={s.idx} style={{ display: "flex", alignItems: "center", gap: 8, padding: 4, borderRadius: 8,
        border: `2px solid ${active ? sideColor(side) : "transparent"}`, background: active ? theme.surfaceAlt : "transparent" }}>
        {s.champ ? icon(s.champ, 40) : <div style={{ width: 40, height: 40, borderRadius: 6, border: `1px dashed ${theme.borderInput}` }} />}
        <span style={{ fontSize: 15, fontWeight: s.champ ? 700 : 400, color: s.champ ? theme.text : theme.textFaint, minWidth: 0, flex: 1 }}>
          {s.champ ? champLabel(s.champ) : "PICK"}
        </span>
        {done && (hidden || rolesLocked[side] || !canAct(side) ? (
          <span title={hidden ? t("fearless.055") : undefined}
            style={{ fontSize: 14, fontWeight: 700, minWidth: 44, textAlign: "center", padding: "2px 8px", borderRadius: 6,
            border: `1px solid ${role ? sideColor(side) : theme.borderInput}`, color: role ? sideColor(side) : theme.textFaint }}>
            {hidden ? "?" : role || "—"}
          </span>
        ) : (
          <select className="cs-input" value={role} disabled={busy} onChange={(ev) => setRole(side, k, ev.target.value)}
            style={{ fontSize: 14, padding: "3px 6px" }}>
            <option value="">{t("fearless.049")}</option>
            {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        ))}
      </div>
    );
  };
  const smallBtn = { padding: "5px 14px", fontSize: 14, display: "inline-flex", alignItems: "center", gap: 6 };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={cardStyle}>
        <div style={{ fontSize: 13, color: theme.textFaint, marginBottom: 10, lineHeight: 1.6 }}>{t("fearless.002")}</div>
        {oldClientWarn && (
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "8px 12px", marginBottom: 12, borderRadius: 8, border: `2px solid ${theme.teamB}`, color: theme.teamB, fontSize: 14, fontWeight: 700 }}>
            ⚠ {t("fearless.060")}
            <button className="cs-btn" style={{ padding: "3px 12px", fontSize: 13, marginLeft: "auto" }} onClick={() => window.location.reload()}>{t("shell.087")}</button>
          </div>
        )}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", padding: "8px 12px", background: theme.surfaceAlt, borderRadius: 8, marginBottom: 12, fontSize: 14 }}>
          <b>{t("fearless.026")}</b>
          {!restricted ? <span style={{ color: theme.textFaint }}>{t("fearless.027")}</span> : ["A", "B"].map((side) => (
            <span key={side} style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
              <span style={{ color: sideColor(side), fontWeight: 700 }}>{sideLabel(side)}</span>
              <span style={{ color: captains[side].device ? theme.text : theme.textFaint }}>
                {t(captains[side].device ? "fearless.036" : "fearless.037")}{mySide === side ? ` ${t("fearless.038")}` : ""}
              </span>
              {/* 配信・画面共有で漏れないよう、管理者端末でも数字は画面に出さずコピーのみ */}
              {isAdmin && (
                <button className="cs-btn-ghost" style={{ padding: "1px 8px", fontSize: 13 }}
                  title={t("fearless.042")} onClick={() => copyCode(side)}>
                  {t("fearless.041")}
                </button>
              )}
              {isAdmin && captains[side].device && (
                <button className="cs-btn-ghost" style={{ padding: "1px 8px", fontSize: 13 }} disabled={busy} onClick={() => releaseCaptain(side)}>
                  {t("fearless.045")}
                </button>
              )}
            </span>
          ))}
          <span style={{ marginLeft: "auto", display: "flex", gap: 6, flexWrap: "wrap" }}>
            {restricted && !mySide && <button className="cs-btn" style={{ padding: "3px 12px", fontSize: 13 }} disabled={busy} onClick={joinCaptain}>{t("fearless.032")}</button>}
            {restricted && !isAdmin && <button className="cs-btn-ghost" style={{ padding: "3px 12px", fontSize: 13 }} onClick={becomeAdmin}>{t("fearless.040")}</button>}
            {!restricted
              ? <button className="cs-btn-ghost" style={{ padding: "3px 12px", fontSize: 13 }} disabled={busy} onClick={setupCaptains}>{t("fearless.028")}</button>
              : isAdmin && <button className="cs-btn-ghost" style={{ padding: "3px 12px", fontSize: 13 }} disabled={busy} onClick={clearCaptains}>{t("fearless.030")}</button>}
          </span>
        </div>
        {cup && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12, fontSize: 14 }}>
            {cup.done ? <b style={{ color: theme.accent }}>{t("cup.149")}</b> : cup.pendingNo ? <b style={{ color: theme.teamB }}>{t("cup.156", { n: cup.pendingNo })}</b> : (
              <>
                <b>{t("cup.150")}</b>
                {[cup.teamA, cup.teamB].map((id) => (
                  <button key={id} className="cs-btn-ghost" disabled={busy || draft.length > 0 || !canControl} onClick={() => chooseBlue(id)}
                    style={{ padding: "3px 12px", fontSize: 14, borderColor: blueTeam === id ? theme.accentBright : theme.borderInput,
                      color: blueTeam === id ? theme.accentBright : theme.textSub, fontWeight: blueTeam === id ? 700 : 400 }}>
                    {cup.names[id]}
                  </button>
                ))}
                <span style={{ color: theme.textFaint }}>
                  {gameNo === 1 ? t("cup.096") : cup.chooser ? t("cup.095", { n: gameNo, team: cup.names[cup.chooser] }) : t("cup.154")}
                </span>
              </>
            )}
          </div>
        )}
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
          <span style={{ fontSize: 18, fontWeight: 700 }}>{t("fearless.003", { n: gameNo })}</span>
          {complete ? (
            <span style={{ fontSize: 15, fontWeight: 700, color: theme.accent }}>{t("fearless.005")}</span>
          ) : done ? (
            <span style={{ fontSize: 15, fontWeight: 700, color: theme.onAccent, background: theme.accent, padding: "3px 12px", borderRadius: 999 }}>
              {t("fearless.050")}
            </span>
          ) : (
            <span style={{ fontSize: 15, fontWeight: 700, color: theme.onAccent, background: sideColor(curSide), padding: "3px 12px", borderRadius: 999 }}>
              {sideLabel(curSide)} {curKind === "ban" ? "BAN" : "PICK"} · {t("fearless.004", { step: step + 1, total: DRAFT_ORDER.length })}
            </span>
          )}
          {(running || paused) && (
            <span style={{ fontSize: 22, fontWeight: 800, fontVariantNumeric: "tabular-nums", color: paused ? theme.textFaint : remainMs <= 10000 ? theme.teamB : theme.text }}>
              {running && clock.inGrace ? t("fearless.059", { n: clock.graceSec }) : t(paused ? "fearless.051" : "fearless.025", { n: clock.sec })}
            </span>
          )}
          {busy && <Loader2 size={16} className="spin" />}
          <button className="cs-btn-ghost" title={t("fearless.057")} onClick={toggleSound}
            style={{ marginLeft: "auto", padding: "3px 10px", fontSize: 13, display: "inline-flex", alignItems: "center", gap: 4,
              color: soundOn ? theme.accent : theme.textFaint }}>
            {soundOn ? <Volume2 size={14} /> : <VolumeX size={14} />} {t(soundOn ? "fearless.056" : "fearless.058")}
          </button>
        </div>
        {done && !complete && (
          <div style={{ fontSize: 13, color: theme.textSub, marginBottom: 10, lineHeight: 1.6 }}>{t("fearless.053")}</div>
        )}
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          {["A", "B"].map((side) => (
            <div key={side} style={{ flex: "1 1 240px", minWidth: 0, borderTop: `3px solid ${sideColor(side)}`, paddingTop: 8 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: sideColor(side), marginBottom: 6 }}>{sideName(side)}</div>
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 8 }}>
                {draftSlots(draft, side, "ban").map((s) => banSlot(s, side))}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                {draftSlots(draft, side, "pick").map((s, k) => pickSlot(s, side, k))}
              </div>
              {done && (
                <div style={{ marginTop: 8 }}>
                  {rolesLocked[side] ? (
                    <span style={{ fontSize: 14, fontWeight: 700, color: sideColor(side) }}>✓ {t("fearless.048")}</span>
                  ) : (
                    <button className="cs-btn" style={smallBtn} disabled={busy || !canAct(side) || roles[side].some((role) => !role)}
                      onClick={() => lockRoles(side)}>{t("fearless.047")}</button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          {!complete && (running ? (
            <button className="cs-btn-ghost" style={smallBtn} disabled={busy || !canPause} onClick={stopTimer}><Pause size={14} /> {t("fearless.024")}</button>
          ) : paused ? (
            <button className="cs-btn" style={smallBtn} disabled={busy || !canControl} onClick={startTimer}><Play size={14} /> {t("fearless.052")}</button>
          ) : (
            <button className="cs-btn" style={smallBtn} disabled={busy || !canControl} onClick={startTimer}><Play size={14} /> {t("fearless.023", { n: DRAFT_TURN_MS / 1000 })}</button>
          ))}
          {!done && curKind === "ban" && (
            <button className="cs-btn-ghost" style={smallBtn} disabled={busy || !myTurn} onClick={skipBan}>{t("fearless.007")}</button>
          )}
          {done && (
            <button className="cs-btn" style={smallBtn} disabled={busy || !(complete ? canControl : isAdmin)} onClick={confirmGame}>{t("fearless.009")}</button>
          )}
          {complete && <button className="cs-btn-ghost" style={smallBtn} onClick={copyText}>{t("balance.049")}</button>}
          <button className="cs-btn-ghost" style={smallBtn} disabled={busy || !canUndo} onClick={undo}>{t("fearless.006")}</button>
          <button className="cs-btn-ghost" style={smallBtn} disabled={busy || !canRedo || !draft.length} onClick={redoDraft}>{t("fearless.008")}</button>
        </div>
        <div style={{ fontSize: 12, color: theme.textFaint, marginTop: 8, lineHeight: 1.6 }}>{t("fearless.054")}</div>
      </div>

      {!done && (
        <div style={cardStyle}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
            <input className="cs-input" value={query} placeholder={t("fearless.012")}
              onChange={(ev) => setQuery(ev.target.value)} onKeyDown={onSearchKey}
              style={{ flex: "1 1 200px", minWidth: 0, fontSize: 15, padding: "6px 10px" }} />
            <label style={{ fontSize: 14, color: theme.textSub, display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input type="checkbox" checked={hideUsed} onChange={(ev) => setHideUsed(ev.target.checked)} /> {t("fearless.013")}
            </label>
          </div>
          {!myTurn && (
            <div style={{ fontSize: 14, fontWeight: 700, color: theme.textSub, padding: "6px 10px", marginBottom: 10, borderRadius: 6, background: theme.surfaceAlt }}>
              {mySide ? t("fearless.043", { side: sideLabel(curSide) }) : t("fearless.039")}
            </div>
          )}
          {visible.length === 0 ? <EmptyState text={t("fearless.022")} /> : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(80px, 1fr))", gap: 6 }}>
              {visible.map((name) => {
                const usedIn = lockedBy.get(name);
                const dis = !usable(name);
                return (
                  <button key={name} disabled={dis || busy || !myTurn} onClick={() => choose(name)} title={champLabel(name)}
                    style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, padding: "6px 2px", minWidth: 0,
                      border: `1px solid ${theme.borderTable}`, borderRadius: 8, background: theme.surfaceAlt, color: theme.text,
                      fontFamily: "inherit", opacity: dis ? 0.35 : 1, cursor: dis || !myTurn ? "not-allowed" : "pointer" }}>
                    {icon(name, 48, dis)}
                    <span style={{ fontSize: 11, lineHeight: 1.25, maxWidth: "100%", overflow: "hidden", display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, whiteSpace: "normal", overflowWrap: "anywhere" }}>
                      {champLabel(name)}
                    </span>
                    {usedIn && <span style={{ fontSize: 10, color: theme.teamB, fontWeight: 700 }}>{t("fearless.014", { n: usedIn })}</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div style={cardStyle}>
        <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 10 }}>{t("fearless.010", { n: lockedBy.size })}</div>
        {cup ? (
          lockedBy.size === 0 ? <div style={{ fontSize: 14, color: theme.textFaint }}>{t("fearless.011")}</div> : (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {[...lockedBy.entries()].map(([c, no]) => (
                <span key={c} title={t("fearless.014", { n: no })} style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 13, padding: "2px 8px 2px 2px", borderRadius: 999, border: `1px solid ${theme.borderTable}`, background: theme.surfaceAlt }}>
                  {icon(c, 20, true)} {champLabel(c)}
                </span>
              ))}
            </div>
          )
        ) : !games.length ? <div style={{ fontSize: 14, color: theme.textFaint }}>{t("fearless.011")}</div> : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {games.map((g, gi) => (
              <div key={gi}>
                <div style={{ fontSize: 13, fontWeight: 700, color: theme.textSub, marginBottom: 4 }}>{t("fearless.003", { n: gi + 1 })}</div>
                {["A", "B"].map((side) => (
                  <div key={side} style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 4 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: sideColor(side), minWidth: 56 }}>{sideLabel(side)}</span>
                    {draftSlots(g, side, "pick").filter((s) => s.champ && s.champ !== DRAFT_SKIP).map((s) => (
                      <span key={s.idx} style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 13, padding: "2px 8px 2px 2px",
                        borderRadius: 999, border: `1px solid ${sideColor(side)}`, background: theme.surfaceAlt }}>
                        {icon(s.champ, 20)} {champLabel(s.champ)}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
          <button className="cs-btn-ghost" style={smallBtn} disabled={busy || (!games.length && !draft.length)} onClick={resetAll}>
            <Trash2 size={13} /> {t("fearless.015")}
          </button>
        </div>
      </div>
    </div>
  );
}

// Riot ID は「ゲーム名#タグ」の1文字列で保存する(既存データ互換)。入力ミス防止のため入力欄はゲーム名とタグに分割し、
// ゲーム名欄に「名前#タグ」が貼られた場合はタグ欄へ振り分ける
const splitRiotId = (v) => {
  const s0 = v || "";
  const i = s0.lastIndexOf("#");
  return i < 0 ? [s0, ""] : [s0.slice(0, i), s0.slice(i + 1)];
};
const cleanRiotTag = (v) => (v || "").replace(/[#\s]/g, "");
// どちらか片方だけの入力はミスとして null を返す(両方空なら未登録 "")
const joinRiotId = (name, tag) => {
  const n = (name || "").trim();
  const tg = cleanRiotTag(tag);
  if (!n && !tg) return "";
  return n && tg ? `${n}#${tg}` : null;
};
function RiotIdInputs({ name, tag, onChange, nameWidth }) {
  const onName = (v) => {
    if (!v.includes("#")) { onChange(v, tag); return; }
    const [n, tg] = splitRiotId(v);
    onChange(n, cleanRiotTag(tg) || tag);
  };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
      <input className="cs-input" style={{ flex: nameWidth ? `0 0 ${nameWidth}px` : "1 1 auto", minWidth: 0, boxSizing: "border-box" }}
        placeholder={t("players.076")} value={name} onChange={(e) => onName(e.target.value)} />
      <span style={{ fontWeight: 700, color: theme.textSub }}>#</span>
      <input className="cs-input" style={{ flex: "0 0 84px", width: 84, boxSizing: "border-box" }}
        placeholder={t("players.077")} value={tag} onChange={(e) => onChange(name, cleanRiotTag(e.target.value))} />
    </div>
  );
}

// 選手スロットカード(ロール・名前・レート・★/NG・OTP・Riot IDコピー・勝率・OP.GG・ロール別得意チャンピオン)。
// マッチング結果と大会タブで共用する(重複実装による乖離を避けるため)。
// 希望/NG/OTP は保存済みスナップショットではなく現在の選手データからライブ計算する
// (編成後に本人が設定を変更した場合、古い判定のまま表示され続けるのを防ぐため)。
function PlayerSlotCard({ p, role, name, mu, muNote = null, ChampIcon, onClick, selected = false, warnLeft = false, badges = null }) {
  const [copied, setCopied] = useState(false);
  const total = p ? p.wins + p.losses : 0;
  const wr = total ? Math.round((p.wins / total) * 100) : null;

  // このロールでのチャンピオン別勝率を集計し、最高勝率(同率は試合数が多い方)を採用
  const roleHist = (p?.kdaHistory || []).filter((h) => h.role === role && h.champion);
  const byChamp = {};
  roleHist.forEach((h) => {
    if (!byChamp[h.champion]) byChamp[h.champion] = { games: 0, wins: 0, k: 0, d: 0, a: 0, kn: 0 };
    const b = byChamp[h.champion];
    b.games++; if (h.won) b.wins++;
    if (h.k != null || h.d != null || h.a != null) { b.k += h.k || 0; b.d += h.d || 0; b.a += h.a || 0; b.kn++; }
  });
  const bestChamp = Object.entries(byChamp)
    .sort((x, y) => (y[1].wins / y[1].games) - (x[1].wins / x[1].games) || y[1].games - x[1].games)[0];

  const link = opggUrl(p?.summonerName);
  const liveWanted = !!(p?.prefRoles || []).includes(role);
  const liveNg = !!(p?.ngRoles || []).includes(role);
  const liveOtp = otpChampFor(p, role);
  return (
    <div onClick={onClick} style={{
      padding: "8px 8px", borderBottom: `1px solid ${theme.borderTable}`, cursor: onClick ? "pointer" : "default", borderRadius: 6,
      background: selected ? theme.surfaceAlt : "transparent",
      outline: selected ? `2px solid ${theme.accent}` : liveNg ? `1px solid ${theme.teamB}` : "none",
      borderLeft: warnLeft ? `3px solid ${theme.teamB}` : "3px solid transparent",
    }}>
      <div>
        <b style={{ color: theme.accent }}>{role}</b> <b style={{ color: theme.text }}>{name}</b>
        <span style={{ color: theme.textFaint, fontSize: 14 }}> ({Number(mu).toFixed(1)})</span>
        {muNote}
        {liveWanted && <span title={t("balance.034")} style={{ color: theme.accent, marginLeft: 4 }}>★</span>}
        {liveNg && <span title={t("balance.035")} style={{ color: theme.teamB, marginLeft: 4, fontWeight: 700 }}>⚠ NG</span>}
        {liveOtp && (
          <span title={t("otp.009")} style={{ display: "inline-flex", alignItems: "center", gap: 3, verticalAlign: "middle", marginLeft: 6, fontSize: 12, fontWeight: 700, color: theme.accent, border: `1px solid ${theme.accent}`, borderRadius: 10, padding: "0 6px" }}>
            OTP <ChampIcon name={liveOtp} size={14} />{champLabel(liveOtp)}
          </span>
        )}
        {badges}
        {p?.summonerName && (
          // カスタム招待でそのまま貼れるよう、Riot IDをタップでクリップボードにコピーできるようにする
          <span onClick={(ev) => {
            ev.stopPropagation();
            try {
              navigator.clipboard.writeText(p.summonerName);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            } catch { /* クリップボード非対応環境では何もしない */ }
          }}
            title={p.summonerName}
            style={{ color: theme.textSub, fontSize: 13, marginLeft: 8, cursor: "pointer", textDecoration: "underline dotted", fontWeight: 400 }}>
            {p.summonerName}
          </span>
        )}
        {copied && (
          <span style={{ color: theme.accentBright, fontSize: 12, marginLeft: 6, fontWeight: 700 }}>{t("scoutMulti.020")}</span>
        )}
      </div>
      <div style={{ fontSize: 14, color: theme.text, marginTop: 3, fontWeight: 700 }}>
        {t("balance.036")} <b style={{ color: wr == null ? theme.textFaint : wr >= 50 ? theme.accentBright : theme.teamB }}>
          {wr == null ? t("stats.015") : `${wr}%`}
        </b>
        {total > 0 && <span style={{ color: theme.textSub, fontWeight: 400 }}>{t("balance.054", { total, w: p.wins, l: p.losses })}</span>}
        {link && (
          <a href={link} target="_blank" rel="noopener noreferrer" onClick={(ev) => ev.stopPropagation()} style={{ display: "inline-flex", alignItems: "center", gap: 3, color: theme.accentBright, marginLeft: 10, fontWeight: 700 }}>
            <ExternalLink size={14} />{t("scoutMulti.002")}
          </a>
        )}
      </div>
      <div style={{ fontSize: 14, color: theme.text, marginTop: 3, fontWeight: 700 }}>
        {role} {t("balance.038")}{" "}
        {bestChamp ? (
          <>
            <ChampIcon name={bestChamp[0]} size={16} />
            <b style={{ color: theme.text }}>{champLabel(bestChamp[0])}</b>
            <span style={{ color: theme.textSub, fontWeight: 400 }}>
              {t("balance.039")}{" "}
              <b style={{ color: theme.accentBright, fontWeight: 700 }}>{Math.round((bestChamp[1].wins / bestChamp[1].games) * 100)}%</b>
              {bestChamp[1].kn > 0 && ` KDA: ${(bestChamp[1].k / bestChamp[1].kn).toFixed(1)}/${(bestChamp[1].d / bestChamp[1].kn).toFixed(1)}/${(bestChamp[1].a / bestChamp[1].kn).toFixed(1)}`}{brackets()[1]}
            </span>
          </>
        ) : <span style={{ color: theme.textFaint, fontWeight: 400 }}>{t("stats.015")}</span>}
      </div>
    </div>
  );
}

/* --------------------------- フィアレス大会 --------------------------- */
// customstats/cup 配下(フィアレスドラフトの customstats/fearless とは別ノード。向こうのリセットで消えないように)。session / settings とは別ノード(session クリアで消さないため)。
// 大会の試合は customstats/matches や選手のレート・戦績には一切書き込まない。
async function fxSet(path, value) {
  const db = getDb();
  if (!db) return false;
  try { await fbSet(ref(db, "customstats/cup/" + path), clean(value)); return true; }
  catch (e) { console.error("storage error", e); return false; }
}
// 複数パスの同時更新(キーは customstats/cup からの相対パス。値 null は削除)
async function fxUpdate(fields) {
  const db = getDb();
  if (!db) return false;
  try { await fbUpdate(ref(db, "customstats/cup"), clean(fields)); return true; }
  catch (e) { console.error("storage error", e); return false; }
}
async function fxRemove(path) {
  const db = getDb();
  if (!db) return false;
  try { await fbRemove(ref(db, "customstats/cup/" + path)); return true; }
  catch (e) { console.error("storage error", e); return false; }
}
async function fxCopy(txt) {
  try { await navigator.clipboard.writeText(txt); themedAlert(t("balance.047")); }
  catch { await themedPrompt(t("balance.048"), { defaultValue: txt }); }
}
const fxRng = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;

// fearless.js が返すエラーコード → 表示文言
const FX_ISSUE_KEYS = {
  slotEmpty: "cup.040", overCap: "cup.041", mplusOver: "cup.042", dupInTeam: "cup.043",
  dupOtherTeam: "cup.044", tooManySubs: "cup.045", dupInLineup: "cup.046", notInTeam: "cup.047",
  subRoleLocked: "cup.048", subOverRisk: "cup.049", subMplusRisk: "cup.050",
};
const FX_STAGE_KEYS = { scrim: "cup.083", main: "cup.084", sf1: "cup.085", sf2: "cup.086", final: "cup.087", third: "cup.088" };
const fxIssueText = (e, nameOf, teamNameOf) => t(FX_ISSUE_KEYS[e.code], {
  role: e.role || "", name: e.playerId ? nameOf(e.playerId) : "", team: e.teamId ? teamNameOf(e.teamId) : "",
  total: e.total10 != null ? fmtTenths(e.total10) : "", cap: e.cap10 != null ? fmtTenths(e.cap10) : "",
  count: e.count ?? "", max: e.max ?? "", roles: (e.roles || []).join("/"), locked: e.lockedRole || "",
});
const fxSignedTenths = (n) => (n > 0 ? "+" : n < 0 ? "−" : "±") + fmtTenths(Math.abs(n));
const fxChip = (color, filled = false) => ({
  display: "inline-block", fontSize: 12, fontWeight: 700, padding: "1px 8px", borderRadius: 999, whiteSpace: "nowrap",
  border: `1px solid ${color}`, color: filled ? theme.onAccent : color, background: filled ? color : "transparent",
});
const fxSmallBtn = { padding: "3px 12px", fontSize: 13 };

// 締切日時の表示(月日 時:分)と、datetime-local 入力との相互変換(端末のローカル時刻)
const fxDateLabel = (ts) => new Date(ts).toLocaleString(dateLocale(), { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
const fxToLocalInput = (ts) => {
  if (!ts) return "";
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fxFromLocalInput = (v) => { const n = v ? new Date(v).getTime() : NaN; return Number.isFinite(n) ? n : null; };

function FearlessTab({ view, data, players, champOptions, draftChamps, ChampIcon, ddVer, champImgMap, selTid, setSelTid, seriesKey, setSeriesKey, setTab, onOpenPlayer }) {
  const tours = Object.values(data?.tournaments || {}).filter((x) => x && x.meta && x.meta.id)
    .sort((a, b) => (b.meta.createdAt || 0) - (a.meta.createdAt || 0));
  const activeId = data?.activeId || null;
  const tour = tours.find((x) => x.meta.id === selTid) || tours.find((x) => x.meta.id === activeId) || tours[0] || null;
  const tid = tour ? tour.meta.id : null;
  const readOnly = !tour || tour.meta.status === "finished";
  const rules = normalizeRules(tour?.rules);
  const teamsObj = tour?.teams || {};
  const teamList = Object.values(teamsObj).filter((x) => x && x.id).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const ordered = orderTeams(teamsObj, tour?.seedOrder);
  const sched = buildSchedule(ordered, rules);
  const seriesMap = tour?.series || {};
  const resolved = resolveBracket(sched.series, seriesMap);
  const ctx = {
    tours, activeId, tour, tid, readOnly, rules, teamsObj, teamList, ordered, sched, seriesMap, resolved,
    locked: hasAnyResult(seriesMap), entryOpen: isEntryOpen(tour?.meta), teamName: (id) => teamsObj[id]?.name || t("cup.091"),
    players, champOptions, draftChamps, ChampIcon, ddVer, champImgMap, setSelTid, seriesKey, setSeriesKey, setTab, onOpenPlayer,
  };
  // 受付中 → 受付締切 → 開催中(最初の試合を記録) → 終了
  const statusKey = !tour ? null : tour.meta.status === "finished" ? "cup.006" : tour.meta.status === "running" ? "cup.008"
    : ctx.entryOpen ? "cup.009" : "cup.161";

  return (
    <div>
      <div style={{ ...cardStyle, marginBottom: 12, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <Flag size={16} color={theme.accent} />
        {tours.length ? (
          <select className="cs-input" value={tid || ""} onChange={(e) => setSelTid(e.target.value)} style={{ fontSize: 15, padding: "4px 8px", maxWidth: "100%" }}>
            {tours.map((x) => (
              <option key={x.meta.id} value={x.meta.id}>{x.meta.name}{x.meta.status === "finished" ? ` (${t("cup.006")})` : ""}</option>
            ))}
          </select>
        ) : <span style={{ color: theme.textFaint }}>{t("cup.007")}</span>}
        {statusKey && <span style={fxChip(tour.meta.status === "finished" ? theme.textSub : theme.accentBright)}>{t(statusKey)}</span>}
        {ctx.entryOpen && tour.meta.entryDeadline && (
          <span style={{ fontSize: 13, color: theme.textSub }}>{t("cup.162", { date: fxDateLabel(tour.meta.entryDeadline) })}</span>
        )}
      </div>
      {view === "fxTeams" && <FxTeamsView ctx={ctx} />}
      {view === "fxBracket" && (tour ? <FxBracketView ctx={ctx} /> : <EmptyState text={t("cup.007")} />)}
      {view === "fxDraft" && (tour ? <FxDraftView ctx={ctx} /> : <EmptyState text={t("cup.007")} />)}
      {view === "fxPicks" && (tour ? <FxPicksView ctx={ctx} /> : <EmptyState text={t("cup.007")} />)}
      {view === "fxStats" && (tour ? <FxStatsView ctx={ctx} /> : <EmptyState text={t("cup.007")} />)}
    </div>
  );
}

const FX_EMPTY_DRAFT = { editingId: null, name: "", members: {}, subs: [], mplus: {} };

// 登録時ポイントと現在のレートの差(差が無ければ何も出さない)
function fxLiveDiffNote(p, role, pts) {
  if (!p) return null;
  const diff = toTenths(p.roles[role].mu) - toTenths(pts);
  if (diff === 0) return null;
  return <span title={t("cup.052")} style={{ color: theme.textFaint, fontSize: 12, marginLeft: 4 }}>{t("cup.144", { diff: fxSignedTenths(diff) })}</span>;
}

// チームビルダー本体。大会タブ(onSave あり=登録可)と単独のチームビルダータブ(onSave なし=お試しのみ)で共用する。
// draft は親が持つ(大会タブでは登録済みチームの「編集」から流し込むため)。
function TeamBuilderCard({ players, ChampIcon, rules, teamsObj = {}, others = [], draft, setDraft, onSave = null, teamNameOf, title, note, copyTitle, headerExtra = null }) {
  const [slot, setSlot] = useState("TOP"); // FX_ROLES のいずれか | "SUB"
  const [search, setSearch] = useState("");
  useEffect(() => { setSlot("TOP"); }, [draft.editingId]);
  const pById = (id) => players.find((p) => p.id === id);
  const orig = draft.editingId ? teamsObj[draft.editingId] : null;
  const mplusOf = (pid) => (pid in draft.mplus ? draft.mplus[pid] : isMasterPlusAuto(pById(pid)));

  // 編集中は既存メンバーのスナップショット(登録時ポイント)を維持し、新しく入れた選手だけ現在値で取る
  const buildTeam = () => {
    const members = {};
    FX_ROLES.forEach((r) => {
      const pid = draft.members[r];
      if (!pid) return;
      if (orig?.members?.[r]?.playerId === pid) { members[r] = orig.members[r]; return; }
      const p = pById(pid);
      if (p) members[r] = snapshotMember(p, r);
    });
    const subs = {};
    draft.subs.forEach((pid) => {
      const prev = teamSubs(orig).find((s) => s.playerId === pid);
      const p = pById(pid);
      if (prev) subs[pid] = prev; else if (p) subs[pid] = snapshotSub(p);
    });
    const mplus = {};
    [...Object.values(members).map((m) => m.playerId), ...Object.keys(subs)].forEach((pid) => { if (mplusOf(pid)) mplus[pid] = true; });
    return { id: draft.editingId || "draft", name: draft.name.trim(), createdAt: orig?.createdAt || Date.now(), members, subs, mplus };
  };
  const team = buildTeam();
  const v = validateTeam(team, rules, others);
  const otherTeamOf = (pid) => others.find((x) => !x.eliminated && teamPlayerIds(x).includes(pid));
  const nameOf = (pid) => pById(pid)?.name || playerNameIn(team, pid) || "?";

  const assign = (pid) => {
    if (slot === "SUB" && !draft.subs.includes(pid) && draft.subs.length >= rules.maxSubs) return;
    setDraft((d) => {
      const members = { ...d.members };
      FX_ROLES.forEach((r) => { if (members[r] === pid) delete members[r]; });
      let subs = d.subs.filter((x) => x !== pid);
      if (slot === "SUB") subs = [...subs, pid];
      else members[slot] = pid;
      return { ...d, members, subs };
    });
    if (slot === "SUB" && !draft.subs.includes(pid) && draft.subs.length + 1 >= rules.maxSubs) {
      setSlot(FX_ROLES.find((r) => !draft.members[r] || draft.members[r] === pid) || "TOP");
    }
    // 次の空きロールへ自動で進める
    if (slot !== "SUB") {
      const next = FX_ROLES.find((r) => r !== slot && !draft.members[r]);
      if (next) setSlot(next);
    }
  };
  const unassign = (pid) => setDraft((d) => ({
    ...d,
    members: Object.fromEntries(Object.entries(d.members).filter(([, id]) => id !== pid)),
    subs: d.subs.filter((x) => x !== pid),
  }));
  const toggleMplus = (pid) => setDraft((d) => ({ ...d, mplus: { ...d.mplus, [pid]: !mplusOf(pid) } }));

  const copyTeam = () => {
    const lines = [`【${copyTitle}】${team.name || "(未定)"}`];
    FX_ROLES.forEach((r) => {
      const m = team.members[r];
      lines.push(`${r.padEnd(4)} ${m ? `${m.name}（${Number(m.pts).toFixed(1)}）` : "未定"}`);
    });
    const subs = teamSubs(team);
    if (subs.length) lines.push(`補欠: ${subs.map((s) => s.name).join("、")}`);
    lines.push(`合計 ${fmtTenths(v.total10)} / ${rules.pointCap}pt（マスター以上 ${v.mplusCount}名）`);
    fxCopy(lines.join("\n"));
  };
  const save = async () => {
    if (!team.name) { await themedAlert(t("cup.030")); return; }
    if (!v.ok) {
      await themedAlert([t("cup.031"), ...v.errors.map((e) => midDot().trim() + " " + fxIssueText(e, nameOf, teamNameOf))].join("\n"));
      return;
    }
    await onSave(team);
  };

  // 候補一覧: 選択中ロールのμ降順。ロール枠では「枠内/超過」を残りポイントで判定する
  const curSlotTenths = slot !== "SUB" && team.members[slot] ? toTenths(team.members[slot].pts) : 0;
  const room10 = v.cap10 - (v.total10 - curSlotTenths);
  const q = search.trim().toLowerCase();
  const cands = players
    .filter((p) => !q || p.name.toLowerCase().includes(q) || (p.summonerName || "").toLowerCase().includes(q))
    .map((p) => { const best = bestRoleOf(p); return { p, val: slot === "SUB" ? best.tenths : toTenths(p.roles[slot].mu), bestRole: best.role }; })
    .sort((a, b) => b.val - a.val);
  const inDraft = new Set([...Object.values(draft.members), ...draft.subs]);
  const slotIssues = v.errors.filter((e) => e.code !== "slotEmpty");
  const emptyRoles = v.errors.filter((e) => e.code === "slotEmpty").map((e) => e.role);
  const pct = Math.min(100, (v.total10 / Math.max(v.cap10, 1)) * 100);

  const mplusBadge = (pid) => (
    <span onClick={(ev) => { ev.stopPropagation(); toggleMplus(pid); }} title={t("cup.051")}
      style={{ ...fxChip(theme.teamB, mplusOf(pid)), marginLeft: 6, cursor: "pointer", opacity: mplusOf(pid) ? 1 : 0.45 }}>M+</span>
  );
  // 外すボタン: 選手名の横で埋もれないよう、枠付きの丸ボタンにする
  const removeBtn = (pid) => (
    <button type="button" onClick={(ev) => { ev.stopPropagation(); unassign(pid); }} title={t("cup.146")} aria-label={t("cup.146")}
      style={{
        marginLeft: 8, width: 24, height: 24, padding: 0, borderRadius: 999, cursor: "pointer", verticalAlign: "middle",
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        border: `1.5px solid ${theme.teamB}`, background: theme.surfaceWhite, color: theme.teamB,
      }}><X size={15} strokeWidth={3} /></button>
  );

  return (
    <div style={cardStyle}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div style={{ fontWeight: 700, fontSize: 16, color: theme.accent }}>{title}</div>
        {headerExtra}
      </div>
      <div style={{ fontSize: 13, color: theme.textFaint, margin: "4px 0 10px", lineHeight: 1.6 }}>{note}</div>
      <input className="cs-input" value={draft.name} maxLength={30} placeholder={t("cup.012")}
        onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        style={{ width: "100%", boxSizing: "border-box", fontSize: 15, marginBottom: 10 }} />

      <div style={{ marginBottom: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 6, fontSize: 15, fontWeight: 700 }}>
          <span style={{ color: v.total10 > v.cap10 ? theme.teamB : theme.text }}>
            {t("cup.016", { total: fmtTenths(v.total10), cap: rules.pointCap, remain: fmtTenths(v.remain10) })}
          </span>
          <span style={{ color: v.mplusCount > rules.maxMasterPlus ? theme.teamB : theme.textSub }}>
            {t("cup.017", { n: v.mplusCount, max: rules.maxMasterPlus })}
          </span>
        </div>
        <div style={{ height: 8, borderRadius: 4, background: theme.surfaceAlt, marginTop: 6, overflow: "hidden" }}>
          <div style={{ width: `${pct}%`, height: "100%", background: v.total10 > v.cap10 ? theme.teamB : theme.accentBright }} />
        </div>
      </div>

      <div className="cs-cols2" style={{ alignItems: "start" }}>
        <div>
          {FX_ROLES.map((r) => {
            const m = team.members[r];
            if (!m) {
              return (
                <div key={r} onClick={() => setSlot(r)} style={{
                  padding: "10px 8px", borderRadius: 6, cursor: "pointer", marginBottom: 4, color: theme.textFaint,
                  border: `1px dashed ${slot === r ? theme.accent : theme.borderInput}`, background: slot === r ? theme.surfaceAlt : "transparent",
                }}>
                  <b style={{ color: theme.accent }}>{r}</b> {t("cup.013")}
                </div>
              );
            }
            return (
              <PlayerSlotCard key={r} p={pById(m.playerId)} role={r} name={m.name} mu={m.pts} ChampIcon={ChampIcon}
                muNote={fxLiveDiffNote(pById(m.playerId), r, m.pts)} onClick={() => setSlot(r)} selected={slot === r}
                badges={<>{mplusBadge(m.playerId)}{removeBtn(m.playerId)}</>} />
            );
          })}
          <div style={{ marginTop: 8, fontSize: 14, fontWeight: 700, color: theme.textSub }}>{t("cup.014")} ({teamSubs(team).length}/{rules.maxSubs})</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
            {teamSubs(team).map((s) => (
              <span key={s.playerId} style={{ ...fxChip(theme.accent), fontSize: 13, padding: "3px 4px 3px 10px", display: "inline-flex", alignItems: "center" }}>
                {s.name}{mplusBadge(s.playerId)}{removeBtn(s.playerId)}
              </span>
            ))}
            {teamSubs(team).length < rules.maxSubs && (
              <button className="cs-btn-ghost" style={{ ...fxSmallBtn, borderColor: slot === "SUB" ? theme.accent : theme.borderInput }} onClick={() => setSlot("SUB")}>
                + {t("cup.015")}
              </button>
            )}
          </div>
        </div>

        <div>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>
            {t("cup.019", { role: slot === "SUB" ? t("cup.014") : slot })}
            {slot !== "SUB" && <span style={{ color: theme.textFaint, fontWeight: 400, marginLeft: 8 }}>{t("cup.145", { room: fmtTenths(room10) })}</span>}
          </div>
          <input className="cs-input" value={search} placeholder={t("cup.020")} onChange={(e) => setSearch(e.target.value)}
            style={{ width: "100%", boxSizing: "border-box", fontSize: 14, marginBottom: 6 }} />
          <div className="cs-scroll" style={{ maxHeight: 360, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
            {cands.map(({ p, val, bestRole }) => {
              const other = otherTeamOf(p.id);
              const mine = inDraft.has(p.id);
              const fits = val <= room10;
              return (
                <div key={p.id} onClick={() => { if (!other) assign(p.id); }} style={{
                  display: "flex", alignItems: "center", gap: 8, padding: "6px 8px", borderRadius: 6,
                  border: `1px solid ${mine ? theme.accent : theme.borderInput}`, background: theme.surfaceWhite,
                  cursor: other ? "not-allowed" : "pointer", opacity: other ? 0.45 : 1,
                }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {p.name}
                      {isMasterPlusAuto(p) && <span style={{ ...fxChip(theme.teamB), marginLeft: 6 }}>M+</span>}
                    </div>
                    <div style={{ fontSize: 12, color: theme.textFaint }}>
                      {rankLabel(p.rank)}
                      {other ? midDot() + t("cup.023", { team: other.name }) : mine ? midDot() + t("cup.024") : ""}
                    </div>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 15, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                    {slot === "SUB" && <span title={t("cup.167")} style={{ fontSize: 12, color: theme.accent, marginRight: 4 }}>{bestRole}</span>}
                    {fmtTenths(val)}
                  </div>
                  {slot !== "SUB" && !other && (
                    <span style={fxChip(fits ? theme.accentBright : theme.teamB)}>{t(fits ? "cup.021" : "cup.022")}</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {(emptyRoles.length > 0 || slotIssues.length > 0 || v.warnings.length > 0) && (
        <div style={{ marginTop: 10, fontSize: 13, lineHeight: 1.7 }}>
          {emptyRoles.length > 0 && <div style={{ color: theme.textSub }}>{t("cup.018", { roles: emptyRoles.join(" / ") })}</div>}
          {slotIssues.map((e, i) => <div key={"e" + i} style={{ color: theme.teamB, fontWeight: 700 }}>⚠ {fxIssueText(e, nameOf, teamNameOf)}</div>)}
          {v.warnings.map((e, i) => <div key={"w" + i} style={{ color: theme.accent }}>△ {fxIssueText(e, nameOf, teamNameOf)}</div>)}
        </div>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
        <button className="cs-btn-ghost" style={{ padding: "6px 14px" }} onClick={copyTeam}>{t("cup.025")}</button>
        {onSave && <button className="cs-btn" style={{ padding: "6px 16px" }} onClick={save}>{t(draft.editingId ? "cup.027" : "cup.026")}</button>}
        <button className="cs-btn-ghost" style={{ padding: "6px 14px", marginLeft: "auto" }} onClick={() => { setDraft(FX_EMPTY_DRAFT); setSlot("TOP"); }}>
          {t(draft.editingId ? "cup.029" : "cup.028")}
        </button>
      </div>
    </div>
  );
}

// 大会と関係なく遊べる単独のチームビルダー。保存はせず、組んだ内容はこの端末にだけ残す
const TB_STORE_KEY = "crl-team-builder";
function TeamBuilderTab({ players, ChampIcon }) {
  const [state, setState] = useState(() => {
    try {
      const v = JSON.parse(localStorage.getItem(TB_STORE_KEY) || "null");
      if (v && v.draft) return { draft: { ...FX_EMPTY_DRAFT, ...v.draft, editingId: null }, pointCap: v.pointCap ?? DEFAULT_RULES.pointCap, maxMasterPlus: v.maxMasterPlus ?? DEFAULT_RULES.maxMasterPlus };
    } catch {}
    return { draft: FX_EMPTY_DRAFT, pointCap: DEFAULT_RULES.pointCap, maxMasterPlus: DEFAULT_RULES.maxMasterPlus };
  });
  useEffect(() => {
    try { localStorage.setItem(TB_STORE_KEY, JSON.stringify(state)); } catch {}
  }, [state]);
  const setDraft = (upd) => setState((s) => ({ ...s, draft: typeof upd === "function" ? upd(s.draft) : upd }));
  const rules = normalizeRules({ pointCap: state.pointCap, maxMasterPlus: state.maxMasterPlus });
  const numInput = (key, width) => (
    <input className="cs-input" type="number" value={state[key]} onChange={(e) => setState((s) => ({ ...s, [key]: e.target.value }))}
      style={{ width, fontSize: 13, padding: "3px 6px" }} />
  );
  return (
    <TeamBuilderCard players={players} ChampIcon={ChampIcon} rules={rules} draft={state.draft} setDraft={setDraft}
      teamNameOf={() => ""} title={t("cup.010")} note={t("cup.147")} copyTitle="チームビルダー"
      headerExtra={(
        <span style={{ marginLeft: "auto", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", fontSize: 13, color: theme.textSub }}>
          <label>{t("cup.062")} {numInput("pointCap", 72)}</label>
          <label>{t("cup.063")} {numInput("maxMasterPlus", 52)}</label>
        </span>
      )} />
  );
}

function FxTeamsView({ ctx }) {
  const { tid, tour, readOnly, rules, teamsObj, teamList, players, ChampIcon, locked, entryOpen, teamName } = ctx;
  const [draft, setDraft] = useState(FX_EMPTY_DRAFT);
  const pById = (id) => players.find((p) => p.id === id);
  const orig = draft.editingId ? teamsObj[draft.editingId] : null;

  const saveTeam = async (team) => {
    if (readOnly) return;
    // 締切後の新規追加は対戦表が組み変わるため不可(画面を開いたまま締切時刻を過ぎた場合もここで止める)
    if (!draft.editingId && !isEntryOpen(tour.meta)) { await themedAlert(t("cup.163")); return; }
    const activeCount = teamList.filter((x) => !x.eliminated).length;
    if (!draft.editingId && activeCount >= 4 && !(await themedConfirm(t("cup.033")))) return;
    if (draft.editingId && locked && !(await themedConfirm(t("cup.034")))) return;
    if (!(await requireAdminPass(t("cup.032")))) return;
    const id = draft.editingId || crypto.randomUUID();
    const ok = await fxSet(`tournaments/${tid}/teams/${id}`, { ...team, id, ...(orig?.eliminated ? { eliminated: true } : {}) });
    if (!ok) { await themedAlert(t("shell.001")); return; }
    setDraft(FX_EMPTY_DRAFT);
  };

  const editTeam = (tm) => {
    setDraft({
      editingId: tm.id, name: tm.name || "",
      members: Object.fromEntries(FX_ROLES.filter((r) => tm.members?.[r]).map((r) => [r, tm.members[r].playerId])),
      subs: teamSubs(tm).map((s) => s.playerId),
      mplus: Object.fromEntries(teamPlayerIds(tm).map((pid) => [pid, !!tm.mplus?.[pid]])),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const refreshTeam = async (tm) => {
    const members = {};
    FX_ROLES.forEach((r) => {
      const m = tm.members?.[r];
      if (!m) return;
      const p = pById(m.playerId);
      members[r] = p ? snapshotMember(p, r) : m;
    });
    const subs = {};
    teamSubs(tm).forEach((s) => { const p = pById(s.playerId); subs[s.playerId] = p ? snapshotSub(p) : s; });
    const next = { ...tm, members, subs };
    const before = validateTeam(tm, rules, []).total10;
    const after = validateTeam(next, rules, []);
    const msg = [t("cup.053", { name: tm.name, before: fmtTenths(before), after: fmtTenths(after.total10) })];
    if (after.total10 > after.cap10) msg.push(t("cup.054"));
    if (!(await themedConfirm(msg.join("\n")))) return;
    if (!(await requireAdminPass(t("cup.038")))) return;
    await fxSet(`tournaments/${tid}/teams/${tm.id}`, next);
  };
  const deleteTeam = async (tm) => {
    if (locked) { await themedAlert(t("cup.055")); return; }
    if (!isEntryOpen(tour.meta)) { await themedAlert(t("cup.163")); return; }
    if (!(await themedConfirm(t("cup.056", { name: tm.name }), [tm.name]))) return;
    if (!(await requireAdminPass(t("cup.039")))) return;
    await fxRemove(`tournaments/${tid}/teams/${tm.id}`);
    if (draft.editingId === tm.id) setDraft(FX_EMPTY_DRAFT);
  };
  const liveDiffNote = (pid, role, pts) => fxLiveDiffNote(pById(pid), role, pts);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {tour && !readOnly && (
        <TeamBuilderCard players={players} ChampIcon={ChampIcon} rules={rules} teamsObj={teamsObj}
          others={teamList.filter((x) => x.id !== draft.editingId)} draft={draft} setDraft={setDraft}
          onSave={entryOpen || draft.editingId ? saveTeam : null}
          teamNameOf={teamName} title={draft.editingId ? t("cup.027") : t("cup.010")} note={entryOpen ? t("cup.011") : t("cup.163")} copyTitle="Fearless チーム" />
      )}

      {tour && (
        <div>
          <div style={{ fontWeight: 700, fontSize: 16, margin: "4px 0 8px" }}>{t("cup.035", { n: teamList.length })}</div>
          {teamList.length === 0 ? <EmptyState text={t("cup.036")} /> : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 12 }}>
              {teamList.map((tm) => {
                const tv = validateTeam(tm, rules, teamList.filter((x) => x.id !== tm.id));
                return (
                  <div key={tm.id} style={{ ...cardStyle, opacity: tm.eliminated ? 0.55 : 1, borderColor: draft.editingId === tm.id ? theme.accent : theme.borderTable }}>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
                      <b style={{ fontSize: 16 }}>{tm.name}</b>
                      {tm.eliminated && <span style={fxChip(theme.textSub)}>{t("cup.057")}</span>}
                      <span style={{ marginLeft: "auto", fontWeight: 700, color: tv.total10 > tv.cap10 ? theme.teamB : theme.textSub }}>
                        {fmtTenths(tv.total10)} / {rules.pointCap}pt
                      </span>
                    </div>
                    {FX_ROLES.map((r) => {
                      const m = tm.members?.[r];
                      return (
                        <div key={r} style={{ fontSize: 14, padding: "2px 0" }}>
                          <b style={{ color: theme.accent, display: "inline-block", width: 40 }}>{r}</b>
                          {m ? (
                            <>
                              <span style={{ cursor: pById(m.playerId) ? "pointer" : "default" }} onClick={() => pById(m.playerId) && ctx.onOpenPlayer(m.playerId)}>{m.name}</span>
                              <span style={{ color: theme.textFaint }}> ({Number(m.pts).toFixed(1)})</span>
                              {liveDiffNote(m.playerId, r, m.pts)}
                              {tm.mplus?.[m.playerId] && <span style={{ ...fxChip(theme.teamB, true), marginLeft: 6 }}>M+</span>}
                            </>
                          ) : <span style={{ color: theme.textFaint }}>-</span>}
                        </div>
                      );
                    })}
                    {teamSubs(tm).length > 0 && (
                      <div style={{ fontSize: 13, color: theme.textSub, marginTop: 4 }}>
                        {t("cup.014")}: {teamSubs(tm).map((s) => s.name + (tm.mplus?.[s.playerId] ? "(M+)" : "")).join("、")}
                      </div>
                    )}
                    {tv.errors.filter((e) => e.code !== "slotEmpty").map((e, i) => (
                      <div key={i} style={{ fontSize: 12, color: theme.teamB, fontWeight: 700, marginTop: 2 }}>⚠ {fxIssueText(e, (pid) => playerNameIn(tm, pid) || "?", teamName)}</div>
                    ))}
                    {!readOnly && (
                      <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", flexWrap: "wrap", marginTop: 8 }}>
                        <button className="cs-btn-ghost" style={fxSmallBtn} onClick={() => editTeam(tm)}><Pencil size={12} /> {t("cup.037")}</button>
                        <button className="cs-btn-ghost" style={fxSmallBtn} onClick={() => refreshTeam(tm)}><RefreshCw size={12} /> {t("cup.038")}</button>
                        {entryOpen && <button className="cs-btn-ghost" style={fxSmallBtn} onClick={() => deleteTeam(tm)}><Trash2 size={12} /> {t("cup.039")}</button>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <FxAdminPanel ctx={ctx} />
    </div>
  );
}

function FxAdminPanel({ ctx }) {
  const { tours, activeId, tour, tid, setSelTid, entryOpen, locked } = ctx;
  const [form, setForm] = useState(null); // 設定編集中の値
  const cur = tour ? normalizeRules(tour.rules) : null;
  const f = form && form.tid === tid ? form : (tour ? {
    tid, name: tour.meta.name, pointCap: cur.pointCap, maxMasterPlus: cur.maxMasterPlus, maxSubs: cur.maxSubs, bestOf: { ...cur.bestOf },
    deadline: fxToLocalInput(tour.meta.entryDeadline),
  } : null);
  const setF = (patch) => setForm({ ...f, ...patch });

  const create = async () => {
    const name = await themedPrompt(t("cup.060"), { defaultValue: `第${tours.length + 1}回 Fearless.G` });
    if (name === null || !name.trim()) return;
    const active = tours.find((x) => x.meta.id === activeId && x.meta.status !== "finished");
    if (active && !(await themedConfirm(t("cup.061", { name: active.meta.name }), [active.meta.name]))) return;
    if (!(await requireAdminPass(t("cup.059")))) return;
    const id = crypto.randomUUID();
    const ok = await fxUpdate({
      [`tournaments/${id}`]: { meta: { id, name: name.trim().slice(0, 40), createdAt: Date.now(), status: "entry" }, rules: DEFAULT_RULES },
      activeId: id,
    });
    if (!ok) { await themedAlert(t("shell.001")); return; }
    setSelTid(id);
  };
  const saveRules = async () => {
    if (!(await requireAdminPass(t("cup.066")))) return;
    const rl = normalizeRules({ pointCap: f.pointCap, maxMasterPlus: f.maxMasterPlus, maxSubs: f.maxSubs, bestOf: f.bestOf });
    await fxUpdate({
      [`tournaments/${tid}/rules`]: rl,
      [`tournaments/${tid}/meta/name`]: (f.name || "").trim().slice(0, 40) || tour.meta.name,
      [`tournaments/${tid}/meta/entryDeadline`]: fxFromLocalInput(f.deadline),
    });
    setForm(null);
  };
  const closeEntry = async () => {
    if (!(await themedConfirm(t("cup.165", { name: tour.meta.name }), [tour.meta.name]))) return;
    if (!(await requireAdminPass(t("cup.159")))) return;
    await fxUpdate({ [`tournaments/${tid}/meta/entryClosed`]: true });
  };
  // 再開は試合結果が無い間だけ(結果があると対戦表の組み変わりで結果が宙に浮くため)。過ぎた締切日時は消す
  const reopenEntry = async () => {
    if (locked) { await themedAlert(t("cup.080")); return; }
    if (!(await requireAdminPass(t("cup.160")))) return;
    const passed = tour.meta.entryDeadline && Date.now() >= tour.meta.entryDeadline;
    await fxUpdate({
      [`tournaments/${tid}/meta/entryClosed`]: null, [`tournaments/${tid}/meta/status`]: "entry",
      ...(passed ? { [`tournaments/${tid}/meta/entryDeadline`]: null } : {}),
    });
    setForm(null);
  };
  const finish = async () => {
    if (!(await themedConfirm(t("cup.068", { name: tour.meta.name }), [tour.meta.name]))) return;
    if (!(await requireAdminPass(t("cup.067")))) return;
    await fxUpdate({
      [`tournaments/${tid}/meta/status`]: "finished", [`tournaments/${tid}/meta/finishedAt`]: Date.now(),
      ...(activeId === tid ? { activeId: null } : {}),
    });
  };
  const reopen = async () => {
    if (!(await requireAdminPass(t("cup.069")))) return;
    await fxUpdate({ [`tournaments/${tid}/meta/status`]: tour.series ? "running" : "entry", [`tournaments/${tid}/meta/finishedAt`]: null, activeId: tid });
  };
  const remove = async () => {
    if (!(await themedConfirm(t("cup.071", { name: tour.meta.name }), [tour.meta.name]))) return;
    if (!(await themedConfirm(t("cup.072")))) return;
    if (!(await requireAdminPass(t("cup.070")))) return;
    await fxUpdate({ [`tournaments/${tid}`]: null, ...(activeId === tid ? { activeId: null } : {}) });
    setSelTid(null);
  };

  const num = (val, onChange, width = 70) => (
    <input className="cs-input" type="number" value={val} onChange={(e) => onChange(e.target.value)}
      style={{ width, fontSize: 14, padding: "4px 6px" }} />
  );
  const boKeys = ["scrim", "main", "sf", "final", "third"];
  return (
    <details style={cardStyle}>
      <summary style={{ cursor: "pointer", fontWeight: 700, color: theme.textSub }}>{t("cup.058")}</summary>
      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }}>
        <div><button className="cs-btn" style={{ padding: "6px 14px" }} onClick={create}>+ {t("cup.059")}</button></div>
        {tour && tour.meta.status !== "finished" && f && (
          <>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 14, padding: "8px 10px", background: theme.surfaceAlt, borderRadius: 8 }}>
              <b>{t("cup.166")}</b>
              <span style={fxChip(entryOpen ? theme.accentBright : theme.textSub)}>{t(entryOpen ? "cup.009" : "cup.161")}</span>
              {entryOpen
                ? <button className="cs-btn" style={{ padding: "4px 12px", fontSize: 13 }} onClick={closeEntry}>{t("cup.159")}</button>
                : !locked && <button className="cs-btn-ghost" style={{ padding: "4px 12px", fontSize: 13 }} onClick={reopenEntry}>{t("cup.160")}</button>}
            </div>
            <label style={{ fontSize: 14 }}>{t("cup.158")}<br />
              <input className="cs-input" type="datetime-local" value={f.deadline} onChange={(e) => setF({ deadline: e.target.value })}
                style={{ fontSize: 14, padding: "4px 6px" }} />
            </label>
            <label style={{ fontSize: 14 }}>{t("cup.060")}<br />
              <input className="cs-input" value={f.name} maxLength={40} onChange={(e) => setF({ name: e.target.value })} style={{ width: "100%", maxWidth: 360, boxSizing: "border-box", fontSize: 14 }} />
            </label>
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 14 }}>
              <label>{t("cup.062")}<br />{num(f.pointCap, (x) => setF({ pointCap: x }), 80)}</label>
              <label>{t("cup.063")}<br />{num(f.maxMasterPlus, (x) => setF({ maxMasterPlus: x }))}</label>
              <label>{t("cup.064")}<br />{num(f.maxSubs, (x) => setF({ maxSubs: x }))}</label>
            </div>
            <div style={{ fontSize: 14 }}>{t("cup.065")}
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                {boKeys.map((k) => (
                  <select key={k} className="cs-input" value={f.bestOf[k]} onChange={(e) => setF({ bestOf: { ...f.bestOf, [k]: Number(e.target.value) } })}
                    style={{ fontSize: 14, padding: "4px 6px" }}>
                    {[1, 3, 5].map((n) => <option key={n} value={n}>BO{n}</option>)}
                  </select>
                ))}
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="cs-btn-ghost" style={{ padding: "6px 14px" }} onClick={saveRules}>{t("cup.066")}</button>
              <button className="cs-btn-ghost" style={{ padding: "6px 14px" }} onClick={finish}>{t("cup.067")}</button>
            </div>
          </>
        )}
        {tour && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {tour.meta.status === "finished" && <button className="cs-btn-ghost" style={{ padding: "6px 14px" }} onClick={reopen}>{t("cup.069")}</button>}
            <button className="cs-btn-ghost" style={{ padding: "6px 14px", color: theme.teamB, borderColor: theme.teamB }} onClick={remove}>
              <Trash2 size={13} /> {t("cup.070")}
            </button>
          </div>
        )}
      </div>
    </details>
  );
}

// シリーズ表示名(未定チームは「準決勝1の勝者」等)
function fxSlotName(ctx, s, side) {
  const id = s[side];
  if (id) return ctx.teamName(id);
  const src = s.from?.[side];
  if (!src) return t("cup.091");
  return t(src.take === "winner" ? "cup.089" : "cup.090", { from: t(FX_STAGE_KEYS[src.key]) });
}
// 試合記録のチームと対戦カードが一致しているか(準決勝の結果を後から修正した場合に崩れる)
function fxSeriesMismatch(s, gamesObj) {
  return gameList(gamesObj).some((g) => {
    const ids = [g.blue, g.red].sort().join();
    return ids !== [s.a, s.b].sort().join();
  });
}

function FxBracketView({ ctx }) {
  const { tid, readOnly, sched, resolved, ordered, teamList, teamName, locked, entryOpen, seriesMap, setSeriesKey, setTab, tour } = ctx;
  const placements = finalPlacements(sched.mode, resolved);
  const eliminated = teamList.filter((x) => x.eliminated);

  const doDraw = async () => {
    if (!(await requireAdminPass(t("cup.075")))) return;
    const keep = new Set(drawSurvivors(ordered.map((x) => x.id), sched.drawTo, fxRng));
    const fields = {};
    ordered.forEach((x) => { fields[`tournaments/${tid}/teams/${x.id}/eliminated`] = keep.has(x.id) ? null : true; });
    await fxUpdate(fields);
  };
  const undoDraw = async () => {
    if (locked) { await themedAlert(t("cup.080")); return; }
    if (!(await requireAdminPass(t("cup.076")))) return;
    const fields = {};
    eliminated.forEach((x) => { fields[`tournaments/${tid}/teams/${x.id}/eliminated`] = null; });
    await fxUpdate(fields);
  };
  const doSeed = async () => {
    if (locked) { await themedAlert(t("cup.080")); return; }
    if (tour.seedOrder && !(await themedConfirm(t("cup.079")))) return;
    if (!(await requireAdminPass(t("cup.078")))) return;
    await fxSet(`tournaments/${tid}/seedOrder`, drawSeeds(ordered.map((x) => x.id), fxRng));
  };

  const card = (s) => {
    const ready = !!(s.a && s.b);
    const st = s.state;
    const chooser = ready && st.nextNo ? sideChooser(seriesMap[s.key]?.games, st.nextNo) : null;
    const status = st.done ? ["cup.006", theme.textSub] : st.games.length ? ["cup.093", theme.accentBright] : ["cup.092", theme.textFaint];
    const nameStyle = (id) => ({ fontWeight: st.winner === id ? 800 : 600, color: st.done && st.winner !== id ? theme.textFaint : theme.text });
    return (
      <div key={s.key} onClick={() => { if (ready) { setSeriesKey(s.key); setTab("fxPicks"); } }}
        style={{ ...cardStyle, cursor: ready ? "pointer" : "default", borderColor: st.games.length && !st.done ? theme.accentBright : theme.borderTable }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
          <b style={{ color: theme.accent }}>{t(FX_STAGE_KEYS[s.key])}</b>
          <span style={{ fontSize: 13, color: theme.textFaint }}>BO{s.bestOf}</span>
          {s.key === "scrim" && <span style={{ fontSize: 12, color: theme.textFaint }}>{t("cup.094")}</span>}
          <span style={{ ...fxChip(status[1]), marginLeft: "auto" }}>{t(status[0])}</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 4, fontSize: 16 }}>
          <span style={nameStyle(s.a)}>{fxSlotName(ctx, s, "a")}</span><b style={{ fontVariantNumeric: "tabular-nums" }}>{ready ? st.winsA : "-"}</b>
          <span style={nameStyle(s.b)}>{fxSlotName(ctx, s, "b")}</span><b style={{ fontVariantNumeric: "tabular-nums" }}>{ready ? st.winsB : "-"}</b>
        </div>
        {ready && st.pendingNo && <div style={{ fontSize: 13, color: theme.teamB, fontWeight: 700, marginTop: 6 }}>{t("cup.156", { n: st.pendingNo })}</div>}
        {ready && st.nextNo && (
          <div style={{ fontSize: 13, color: theme.textSub, marginTop: 6 }}>
            {st.nextNo === 1 ? t("cup.096") : chooser ? t("cup.095", { n: st.nextNo, team: teamName(chooser) }) : t("cup.101", { n: st.nextNo })}
          </div>
        )}
        {ready && fxSeriesMismatch(s, seriesMap[s.key]?.games) && (
          <div style={{ fontSize: 12, color: theme.teamB, fontWeight: 700, marginTop: 6 }}>⚠ {t("cup.097")}</div>
        )}
      </div>
    );
  };

  const placed = Object.entries(placements).sort((a, b) => a[1] - b[1]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {entryOpen && <div style={{ ...cardStyle, fontSize: 14, color: theme.textSub }}>{t("cup.164")}</div>}
      {sched.mode === "none" && <EmptyState text={t("cup.073", { n: ordered.length })} />}
      {sched.mode === "draw" && (
        <div style={{ ...cardStyle, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <Shuffle size={18} color={theme.accent} />
          <span style={{ fontWeight: 700 }}>{t("cup.074", { n: ordered.length, m: sched.drawTo })}</span>
          {!readOnly && !entryOpen && <button className="cs-btn" style={{ padding: "6px 14px", marginLeft: "auto" }} onClick={doDraw}>{t("cup.075")}</button>}
        </div>
      )}
      {eliminated.length > 0 && (
        <div style={{ ...cardStyle, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 14 }}>
          <span style={fxChip(theme.textSub)}>{t("cup.057")}</span>
          {eliminated.map((x) => x.name).join("、")}
          {!readOnly && !locked && <button className="cs-btn-ghost" style={{ ...fxSmallBtn, marginLeft: "auto" }} onClick={undoDraw}>{t("cup.076")}</button>}
        </div>
      )}
      {sched.mode === "se4" && (
        <div style={{ ...cardStyle, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 14 }}>
          <b>{t("cup.077")}</b>
          {ordered.map((x, i) => <span key={x.id}>{i + 1}. {x.name}</span>)}
          {!readOnly && !locked && !entryOpen && <button className="cs-btn-ghost" style={{ ...fxSmallBtn, marginLeft: "auto" }} onClick={doSeed}><Shuffle size={12} /> {t("cup.078")}</button>}
        </div>
      )}
      {placed.length > 0 && (
        <div style={{ ...cardStyle, borderColor: theme.accent }}>
          <div style={{ fontWeight: 700, marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}><Crown size={16} color={theme.accent} />{t("cup.081")}</div>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 15 }}>
            {placed.map(([id, rank]) => (
              <span key={id}><b style={{ color: rank === 1 ? theme.accent : theme.textSub }}>{rank === 1 ? t("cup.139") : t("cup.138", { n: rank })}</b> {teamName(id)}</span>
            ))}
          </div>
        </div>
      )}
      {[1, 2].map((day) => {
        const list = resolved.filter((s) => s.day === day);
        if (!list.length) return null;
        return (
          <div key={day}>
            <div style={{ fontWeight: 700, color: theme.textSub, margin: "4px 0 6px" }}>{t("cup.082", { n: day })}</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 12 }}>{list.map(card)}</div>
          </div>
        );
      })}
    </div>
  );
}

// 勝者が未記録の試合に、勝者をワンタップで記録する(管理者PASS)
function FxWinnerQuick({ ctx, cur }) {
  const { tid, seriesMap, teamName } = ctx;
  const pending = gameList(seriesMap[cur.key]?.games).filter((g) => !g.winner);
  if (!pending.length) return null;
  const setWinner = async (g, id) => {
    if (!(await requireAdminPass(t("cup.152")))) return;
    await fxSet(`tournaments/${tid}/series/${cur.key}/games/g${g.no}/winner`, id);
  };
  return (
    <div style={{ ...cardStyle, borderColor: theme.accent }}>
      {pending.map((g) => (
        <div key={g.no} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 14, marginBottom: 4 }}>
          <b>{t("cup.155", { n: g.no })}</b>
          {[g.blue, g.red].map((id) => (
            <button key={id} className="cs-btn-ghost" style={fxSmallBtn} onClick={() => setWinner(g, id)}>
              {sideLabel(id === g.blue ? "A" : "B")}{midDot()}{teamName(id)}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

// 大会シリーズ用のフィアレスドラフト。シリーズごとに別の盤面を持ち、試合を確定するとピック記録へ自動で反映する
function FxDraftView({ ctx }) {
  const { tid, tour, readOnly, entryOpen, resolved, seriesMap, teamsObj, teamName, draftChamps, ddVer, champImgMap, seriesKey, setSeriesKey } = ctx;
  const playable = resolved.filter((s) => s.a && s.b);
  const cur = playable.find((s) => s.key === seriesKey) || playable.find((s) => !s.state.done) || playable[0] || null;
  if (!cur) return <EmptyState text={t("cup.098")} />;
  if (readOnly) return <EmptyState text={t("cup.157")} />; // 終了した大会(過去大会)ではドラフトしない
  if (entryOpen) return <EmptyState text={t("cup.164")} />; // 対戦表が確定するまで試合を始めない

  const gamesObj = seriesMap[cur.key]?.games || {};
  const games = gameList(gamesObj);
  const lastNo = games.reduce((m, g) => Math.max(m, g.no || 0), 0);
  const nextNo = cur.state.nextNo ?? (cur.state.pendingNo ? cur.state.pendingNo + 1 : lastNo + 1);
  const lockedMap = new Map();
  games.forEach((g) => gamePicks(g).forEach((x) => { if (!lockedMap.has(x.champ)) lockedMap.set(x.champ, g.no); }));

  const onConfirmed = async (snap) => {
    const picks = { [snap.blue]: {}, [snap.red]: {} };
    const bans = {};
    ["A", "B"].forEach((side) => {
      const id = side === "A" ? snap.blue : snap.red;
      const rl = fillRoles(snap.roles[side]);
      draftSlots(snap.draft, side, "pick").forEach((sl, k) => { if (sl.champ && sl.champ !== DRAFT_SKIP) picks[id][rl[k]] = sl.champ; });
      const bs = draftSlots(snap.draft, side, "ban").map((sl) => sl.champ).filter((c) => c && c !== DRAFT_SKIP);
      if (bs.length) bans[id] = bs;
    });
    const game = {
      no: lastNo + 1, blue: snap.blue, red: snap.red, winner: null,
      lineup: { [cur.a]: starterLineup(teamsObj[cur.a]), [cur.b]: starterLineup(teamsObj[cur.b]) },
      picks, bans, kda: {}, ts: Date.now(), draftIdx: snap.idx,
    };
    const ok = await fxSet(`tournaments/${tid}/series/${cur.key}/games/g${game.no}`, game);
    if (!ok) { await themedAlert(t("shell.001")); return; }
    if (tour.meta.status === "entry") await fxSet(`tournaments/${tid}/meta/status`, "running");
  };
  // 管理者がドラフト上で確定済みの試合を取り消した場合、ドラフトから反映した記録も消す。
  // 盤面の試合番号はドラフトのリセットで振り直されるため、ピックの組(10体)で照合する。記録側を編集済みなら消さない
  const findRecord = (moves) => findDraftRecord(gamesObj, DRAFT_ORDER.map(([, k], i) => (k === "pick" ? moves[i] : null)).filter((c) => c && c !== DRAFT_SKIP));
  const onUndoGame = async (rec) => { await fxRemove(`tournaments/${tid}/series/${cur.key}/games/g${rec.no}`); };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="cs-scroll" style={{ display: "flex", gap: 6, overflowX: "auto" }}>
        {playable.map((s) => (
          <button key={s.key} className="cs-btn-ghost" onClick={() => setSeriesKey(s.key)}
            style={{ padding: "5px 12px", fontSize: 14, whiteSpace: "nowrap", borderColor: s.key === cur.key ? theme.accent : theme.borderInput, color: s.key === cur.key ? theme.accent : theme.textSub, fontWeight: s.key === cur.key ? 700 : 400 }}>
            {t(FX_STAGE_KEYS[s.key])} {s.state.winsA}-{s.state.winsB}
          </button>
        ))}
      </div>
      <div style={{ fontSize: 13, color: theme.textFaint, lineHeight: 1.6 }}>
        <b style={{ color: theme.text }}>{t(FX_STAGE_KEYS[cur.key])}{midDot()}{teamName(cur.a)} {cur.state.winsA} - {cur.state.winsB} {teamName(cur.b)}</b>
        <span style={{ marginLeft: 8 }}>{t("cup.151")}</span>
      </div>
      <FxWinnerQuick ctx={ctx} cur={cur} />
      <FearlessDraftTab key={`${tid}-${cur.key}`} path={`customstats/cup/tournaments/${tid}/drafts/${cur.key}`}
        champList={draftChamps} ddVer={ddVer} champImgMap={champImgMap}
        cup={{
          teamA: cur.a, teamB: cur.b, names: { [cur.a]: teamName(cur.a), [cur.b]: teamName(cur.b) },
          lockedMap, nextNo, defaultBlue: cur.a, chooser: sideChooser(gamesObj, nextNo), done: cur.state.done, pendingNo: cur.state.pendingNo,
          onConfirmed, onUndoGame, findRecord,
        }} />
    </div>
  );
}

function FxPicksView({ ctx }) {
  const { tid, tour, readOnly, entryOpen, resolved, seriesMap, teamsObj, teamName, rules, champOptions, ChampIcon, seriesKey, setSeriesKey } = ctx;
  const [form, setForm] = useState(null); // 入力中の試合
  const playable = resolved.filter((s) => s.a && s.b);
  const cur = playable.find((s) => s.key === seriesKey) || playable.find((s) => !s.state.done) || playable[0] || null;
  if (!cur) return <EmptyState text={t("cup.098")} />;

  const gamesObj = seriesMap[cur.key]?.games || {};
  const games = cur.state.games;
  const nextNo = cur.state.nextNo;
  const lockedNow = fearlessLocked(gamesObj, nextNo ?? Infinity);
  const conflicts = fearlessConflicts(gamesObj);
  const chooser = nextNo ? sideChooser(gamesObj, nextNo) : null;
  const champSet = new Set(champOptions);
  // 編集時は前後どちらの試合のピックも選べない(後の試合で使ったチャンピオンに変えると後の試合が違反になる)
  const formLocked = form ? fearlessBlocked(gamesObj, form.no) : new Set();
  const pendingNo = cur.state.pendingNo;
  const lastNo = games.reduce((m, g) => Math.max(m, g.no || 0), 0);

  const openForm = (g) => {
    const ids = [cur.a, cur.b];
    if (g) {
      setForm({
        no: g.no, editing: true, blue: g.blue, red: g.red, winner: g.winner || null,
        lineup: Object.fromEntries(ids.map((id) => [id, { ...(g.lineup?.[id] || starterLineup(teamsObj[id])) }])),
        picks: Object.fromEntries(ids.map((id) => [id, Object.fromEntries(FX_ROLES.map((r) => [r, g.picks?.[id]?.[r] ? champLabel(g.picks[id][r]) : ""]))])),
        bans: Object.fromEntries(ids.map((id) => [id, (g.bans?.[id] ? Object.values(g.bans[id]) : []).map(champLabel).join("、")])),
        kda: Object.fromEntries(Object.entries(g.kda || {}).map(([pid, x]) => [pid, { k: String(x.k ?? ""), d: String(x.d ?? ""), a: String(x.a ?? "") }])),
        showKda: !!g.kda,
      });
    } else {
      setForm({
        no: nextNo, editing: false, blue: cur.a, red: cur.b, winner: null,
        lineup: Object.fromEntries(ids.map((id) => [id, starterLineup(teamsObj[id])])),
        picks: Object.fromEntries(ids.map((id) => [id, {}])), bans: Object.fromEntries(ids.map((id) => [id, ""])), kda: {}, showKda: false,
      });
    }
  };
  const lineupCheck = (id) => validateLineup(teamsObj[id], form.lineup[id], rules,
    subRoleUsage(teamsObj[id], resolved, seriesMap, cur.day, { key: cur.key, no: form.no }));

  const save = async () => {
    const ids = [cur.a, cur.b];
    const picks = {};
    const all = [];
    let missing = false;
    ids.forEach((id) => {
      picks[id] = {};
      FX_ROLES.forEach((r) => {
        const raw = (form.picks[id]?.[r] || "").trim();
        if (!raw) { missing = true; return; }
        picks[id][r] = champCanonical(raw);
        all.push(picks[id][r]);
      });
    });
    if (missing) { await themedAlert(t("cup.114")); return; }
    const unknown = all.filter((c) => !champSet.has(c));
    if (unknown.length) { await themedAlert(t("cup.115", { names: unknown.join("、") })); return; }
    const used = all.filter((c) => formLocked.has(c));
    if (used.length) { await themedAlert(t("cup.116", { names: used.map(champLabel).join("、") })); return; }
    const dups = all.filter((c, i) => all.indexOf(c) !== i);
    if (dups.length) { await themedAlert(t("cup.117", { names: [...new Set(dups)].map(champLabel).join("、") })); return; }
    const lineErrs = ids.flatMap((id) => lineupCheck(id).errors.map((e) => `${teamName(id)}: ${fxIssueText(e, (pid) => playerNameIn(teamsObj[id], pid) || "?", teamName)}`));
    if (lineErrs.length) { await themedAlert(lineErrs.join("\n")); return; }
    const badBans = ids.flatMap((id) => splitChampList(form.bans[id]).map(champCanonical)).filter((c) => !champSet.has(c));
    if (badBans.length) { await themedAlert(t("cup.115", { names: badBans.join("、") })); return; }
    if (!(await requireAdminPass(t("cup.118")))) return;
    const bans = {};
    ids.forEach((id) => {
      const list = splitChampList(form.bans[id]).map(champCanonical);
      if (list.length) bans[id] = list;
    });
    const kda = {};
    if (form.showKda) {
      // 入力後に出場選手を入れ替えた場合、出場していない選手のKDAは保存しない
      const playing = new Set(ids.flatMap((id) => Object.values(form.lineup[id] || {})));
      Object.entries(form.kda).forEach(([pid, x]) => {
        if (!playing.has(pid) || (x.k === "" && x.d === "" && x.a === "")) return;
        kda[pid] = { k: Number(x.k) || 0, d: Number(x.d) || 0, a: Number(x.a) || 0 };
      });
    }
    // ドラフトから反映した記録は編集後も印(draftIdx)を残す: ドラフト側の確定取り消しで対応する記録を消せるように
    const draftIdx = form.editing ? gamesObj[`g${form.no}`]?.draftIdx : undefined;
    const game = { no: form.no, blue: form.blue, red: form.red, winner: form.winner || null, lineup: form.lineup, picks, bans, kda, ts: Date.now(),
      ...(draftIdx != null ? { draftIdx } : {}) };
    const ok = await fxSet(`tournaments/${tid}/series/${cur.key}/games/g${form.no}`, game);
    if (!ok) { await themedAlert(t("shell.001")); return; }
    if (tour.meta.status === "entry") await fxSet(`tournaments/${tid}/meta/status`, "running");
    setForm(null);
  };
  const removeGame = async (g) => {
    if (!(await themedConfirm(t("cup.119", { n: g.no })))) return;
    if (!(await requireAdminPass(t("cup.039")))) return;
    await fxRemove(`tournaments/${tid}/series/${cur.key}/games/g${g.no}`);
  };
  const copyPicks = () => {
    const n = (id) => teamsObj[id]?.name || "未定";
    const lines = [`【ピック記録】${STAGE_JA[cur.key]} ${n(cur.a)} vs ${n(cur.b)}（BO${cur.bestOf}）`];
    games.forEach((g) => {
      lines.push(`第${g.no}試合 ブルー:${n(g.blue)} / レッド:${n(g.red)}${g.winner ? ` → 勝者:${n(g.winner)}` : ""}`);
      [g.blue, g.red].forEach((id) => lines.push(` ${n(id)}: ${FX_ROLES.map((r) => g.picks?.[id]?.[r]).filter(Boolean).join("、")}`));
    });
    lines.push(`使用不可（${lockedNow.size}体）: ${[...lockedNow].join("、")}`);
    if (nextNo) lines.push(chooser ? `次の試合: ${n(chooser)} がサイド選択` : nextNo === 1 ? "次の試合: サイドはダイスBOTで決定" : `次の試合: 第${nextNo}試合`);
    else if (pendingNo) lines.push(`第${pendingNo}試合: 勝者未記録`);
    else lines.push(`シリーズ終了: 勝者 ${n(cur.state.winner)}`);
    fxCopy(lines.join("\n"));
  };

  const champCell = (c, size = 22) => (
    <span style={{ display: "inline-flex", alignItems: "center", fontSize: 13, whiteSpace: "nowrap" }}>
      <ChampIcon name={c} size={size} />{champLabel(c)}
    </span>
  );
  const sideColor = (id, g) => (id === g.blue ? theme.sideA : theme.sideB);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="cs-scroll" style={{ display: "flex", gap: 6, overflowX: "auto" }}>
        {playable.map((s) => (
          <button key={s.key} className="cs-btn-ghost" onClick={() => { setSeriesKey(s.key); setForm(null); }}
            style={{ padding: "5px 12px", fontSize: 14, whiteSpace: "nowrap", borderColor: s.key === cur.key ? theme.accent : theme.borderInput, color: s.key === cur.key ? theme.accent : theme.textSub, fontWeight: s.key === cur.key ? 700 : 400 }}>
            {t(FX_STAGE_KEYS[s.key])} {s.state.winsA}-{s.state.winsB}
          </button>
        ))}
      </div>

      <div style={cardStyle}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <b style={{ color: theme.accent, fontSize: 16 }}>{t(FX_STAGE_KEYS[cur.key])}</b>
          <span style={{ color: theme.textFaint }}>BO{cur.bestOf}</span>
          <b style={{ fontSize: 17 }}>{teamName(cur.a)} {cur.state.winsA} - {cur.state.winsB} {teamName(cur.b)}</b>
          <button className="cs-btn-ghost" style={{ ...fxSmallBtn, marginLeft: "auto" }} onClick={copyPicks}>{t("cup.122")}</button>
        </div>
        <div style={{ fontSize: 14, color: theme.textSub, marginTop: 6 }}>
          {nextNo ? (nextNo === 1 ? t("cup.096") : chooser ? t("cup.095", { n: nextNo, team: teamName(chooser) }) : t("cup.101", { n: nextNo }))
            : pendingNo ? <b style={{ color: theme.teamB }}>{t("cup.156", { n: pendingNo })}</b>
            : <b style={{ color: theme.accent }}>{t("cup.102")}: {teamName(cur.state.winner)}</b>}
        </div>
      </div>

      <div style={cardStyle}>
        <div style={{ fontWeight: 700, marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
          <Lock size={15} color={theme.teamB} />{cur.state.done ? t("cup.100") : t("cup.099", { n: lockedNow.size })}
        </div>
        {lockedNow.size === 0 ? <div style={{ color: theme.textFaint, fontSize: 14 }}>-</div> : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(64px, 1fr))", gap: 8 }}>
            {[...lockedNow].map((c) => (
              <div key={c} style={{ textAlign: "center", fontSize: 11, color: theme.textSub, filter: cur.state.done ? "none" : "grayscale(0.85)" }}>
                <ChampIcon name={c} size={40} /><div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{champLabel(c)}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {games.map((g) => {
        const gConf = conflicts.filter((x) => x.no === g.no);
        return (
          <div key={g.no} style={{ ...cardStyle, borderColor: gConf.length ? theme.teamB : theme.borderTable }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
              <b>{t("cup.101", { n: g.no })}</b>
              {g.winner && <span style={fxChip(theme.accent, true)}>{t("cup.102")}: {teamName(g.winner)}</span>}
              {g.draftIdx != null && <span style={fxChip(theme.textSub)}>{t("cup.153")}</span>}
              {!readOnly && (
                <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
                  <button className="cs-btn-ghost" style={fxSmallBtn} onClick={() => openForm(g)}><Pencil size={12} /> {t("cup.037")}</button>
                  {g.no === lastNo && <button className="cs-btn-ghost" style={fxSmallBtn} onClick={() => removeGame(g)}><Trash2 size={12} /> {t("cup.039")}</button>}
                </span>
              )}
            </div>
            {[g.blue, g.red].map((id) => (
              <div key={id} style={{ marginBottom: 6 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: sideColor(id, g) }}>
                  {sideLabel(id === g.blue ? "A" : "B")}{midDot()}{teamName(id)}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px", marginTop: 2 }}>
                  {FX_ROLES.map((r) => {
                    const c = g.picks?.[id]?.[r];
                    const pid = g.lineup?.[id]?.[r];
                    return c ? (
                      <span key={r} title={`${r} ${playerNameIn(teamsObj[id], pid) || ""}`} style={{ outline: gConf.some((x) => x.teamId === id && x.role === r) ? `2px solid ${theme.teamB}` : "none", borderRadius: 4 }}>
                        {champCell(c)}
                      </span>
                    ) : null;
                  })}
                </div>
                {g.bans?.[id] && (
                  <div style={{ fontSize: 12, color: theme.textFaint, marginTop: 2 }}>{t("cup.103")}: {Object.values(g.bans[id]).map(champLabel).join("、")}</div>
                )}
              </div>
            ))}
            {gConf.map((x, i) => (
              <div key={i} style={{ fontSize: 12, color: theme.teamB, fontWeight: 700 }}>⚠ {t("cup.121", { n: x.no, name: champLabel(x.champ) })}</div>
            ))}
          </div>
        );
      })}

      {!readOnly && <FxWinnerQuick ctx={ctx} cur={cur} />}

      {!readOnly && entryOpen && <div style={{ ...cardStyle, fontSize: 14, color: theme.textSub }}>{t("cup.164")}</div>}
      {!readOnly && !entryOpen && !form && nextNo && (
        <div><button className="cs-btn" style={{ padding: "8px 18px" }} onClick={() => openForm(null)}>+ {t("cup.104", { n: nextNo })}</button></div>
      )}

      {form && (
        <div style={{ ...cardStyle, borderColor: theme.accent, borderWidth: 2 }}>
          <datalist id="champListFx">
            {champOptions.filter((c) => !formLocked.has(c)).map((c) => <option key={c} value={champLabel(c)} />)}
          </datalist>
          <div style={{ fontWeight: 700, fontSize: 16, color: theme.accent, marginBottom: 10 }}>
            {t(form.editing ? "cup.105" : "cup.104", { n: form.no })}
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
            {[cur.a, cur.b].map((id) => (
              <button key={id} className="cs-btn-ghost" onClick={() => setForm({ ...form, blue: id, red: id === cur.a ? cur.b : cur.a })}
                style={{ padding: "5px 12px", fontSize: 14, borderColor: form.blue === id ? theme.accentBright : theme.borderInput, color: form.blue === id ? theme.accentBright : theme.textSub, fontWeight: form.blue === id ? 700 : 400 }}>
                {t("cup.106", { team: teamName(id) })}
              </button>
            ))}
          </div>
          <div className="cs-cols2" style={{ alignItems: "start" }}>
            {[form.blue, form.red].map((id) => {
              const tm = teamsObj[id];
              const lc = lineupCheck(id);
              const options = [...FX_ROLES.map((r) => tm.members?.[r]).filter(Boolean), ...teamSubs(tm)];
              return (
                <div key={id} style={{ border: `1px solid ${id === form.blue ? theme.sideA : theme.sideB}`, borderRadius: 8, padding: 10 }}>
                  <div style={{ fontWeight: 700, color: id === form.blue ? theme.sideA : theme.sideB, marginBottom: 6 }}>
                    {sideLabel(id === form.blue ? "A" : "B")}{midDot()}{tm.name}
                    <span style={{ fontWeight: 400, color: lc.total10 > lc.cap10 ? theme.teamB : theme.textFaint, fontSize: 13, marginLeft: 8 }}>{fmtTenths(lc.total10)} / {rules.pointCap}pt</span>
                  </div>
                  {FX_ROLES.map((r) => {
                    const raw = form.picks[id]?.[r] || "";
                    const canon = raw.trim() ? champCanonical(raw) : "";
                    const bad = canon && (formLocked.has(canon) || !champSet.has(canon));
                    const pid = form.lineup[id]?.[r];
                    return (
                      <div key={r} style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginBottom: 6 }}>
                        <b style={{ width: 36, color: theme.accent, fontSize: 13 }}>{r}</b>
                        <select className="cs-input" value={pid || ""} style={{ fontSize: 13, padding: "4px 6px", maxWidth: 130 }}
                          onChange={(e) => setForm({ ...form, lineup: { ...form.lineup, [id]: { ...form.lineup[id], [r]: e.target.value } } })}>
                          {options.map((o) => <option key={o.playerId} value={o.playerId}>{o.name}</option>)}
                        </select>
                        <input className="cs-input" list="champListFx" value={raw} placeholder={t("cup.108")}
                          onChange={(e) => setForm({ ...form, picks: { ...form.picks, [id]: { ...form.picks[id], [r]: e.target.value } } })}
                          style={{ flex: "1 1 110px", minWidth: 0, fontSize: 14, padding: "4px 6px", borderColor: bad ? theme.teamB : undefined }} />
                        {canon && formLocked.has(canon) && <span style={{ color: theme.teamB, fontSize: 12, fontWeight: 700 }}>{t("cup.120")}</span>}
                        {form.showKda && pid && ["k", "d", "a"].map((kk) => (
                          <input key={kk} className="cs-input" type="number" min="0" placeholder={kk.toUpperCase()} value={form.kda[pid]?.[kk] ?? ""}
                            onChange={(e) => setForm({ ...form, kda: { ...form.kda, [pid]: { k: "", d: "", a: "", ...form.kda[pid], [kk]: e.target.value } } })}
                            style={{ width: 46, fontSize: 13, padding: "4px 4px" }} />
                        ))}
                      </div>
                    );
                  })}
                  <input className="cs-input" value={form.bans[id] || ""} placeholder={t("cup.109")}
                    onChange={(e) => setForm({ ...form, bans: { ...form.bans, [id]: e.target.value } })}
                    style={{ width: "100%", boxSizing: "border-box", fontSize: 13, padding: "4px 6px", marginTop: 4 }} />
                  {lc.errors.map((e, i) => (
                    <div key={i} style={{ fontSize: 12, color: theme.teamB, fontWeight: 700, marginTop: 4 }}>⚠ {fxIssueText(e, (x) => playerNameIn(tm, x) || "?", teamName)}</div>
                  ))}
                </div>
              );
            })}
          </div>
          <div style={{ marginTop: 12, fontSize: 14 }}>
            <div style={{ fontWeight: 700, marginBottom: 4 }}>{t("cup.110")}</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {[cur.a, cur.b, null].map((id) => (
                <button key={id || "none"} className="cs-btn-ghost" onClick={() => setForm({ ...form, winner: id })}
                  style={{ padding: "5px 12px", fontSize: 14, borderColor: form.winner === id ? theme.accent : theme.borderInput, color: form.winner === id ? theme.accent : theme.textSub, fontWeight: form.winner === id ? 700 : 400 }}>
                  {id ? teamName(id) : t("cup.091")}
                </button>
              ))}
            </div>
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10, fontSize: 14, cursor: "pointer" }}>
            <input type="checkbox" checked={form.showKda} onChange={(e) => setForm({ ...form, showKda: e.target.checked })} /> {t("cup.111")}
          </label>
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <button className="cs-btn" style={{ padding: "6px 18px" }} onClick={save}>{t("cup.112")}</button>
            <button className="cs-btn-ghost" style={{ padding: "6px 14px" }} onClick={() => setForm(null)}>{t("cup.113")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function FxStatsView({ ctx }) {
  const { teamsObj, resolved, seriesMap, sched, ChampIcon, players, onOpenPlayer, teamName } = ctx;
  const st = tournamentStats(teamsObj, resolved, seriesMap);
  const placements = finalPlacements(sched.mode, resolved);
  if (!st.players.length) return <EmptyState text={t("cup.123")} />;

  const champCount = (row) => Object.keys(row.champs).length;
  const deepest = [...st.players].sort((a, b) => champCount(b) - champCount(a))[0];
  const mostBanned = [...st.champs].sort((a, b) => b.bans - a.bans)[0];
  const unbeaten = st.champs.filter((c) => c.wins >= 2 && c.losses === 0).map((c) => champLabel(c.champ));
  const wl = (w, l) => t("cup.143", { w, l });
  const teamsSorted = [...st.teams].filter((x) => x.gw + x.gl > 0)
    .sort((a, b) => (placements[a.teamId] || 9) - (placements[b.teamId] || 9) || b.sw - a.sw || (b.gw - b.gl) - (a.gw - a.gl));
  const wrap = { overflowX: "auto" };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ fontSize: 13, color: theme.textFaint }}>{t("cup.140")}</div>
      <div style={{ ...cardStyle, fontSize: 14, lineHeight: 1.8 }}>
        {deepest && champCount(deepest) > 0 && <div>🎯 {t("cup.135", { name: deepest.name, n: champCount(deepest) })}</div>}
        {mostBanned && mostBanned.bans > 0 && <div>🚫 {t("cup.136", { champ: champLabel(mostBanned.champ), n: mostBanned.bans })}</div>}
        {unbeaten.length > 0 && <div>🏅 {t("cup.137", { champs: unbeaten.join("、") })}</div>}
      </div>

      <div style={wrap}>
        <table className="cs-table">
          <thead><tr><th>{t("cup.127")}</th><th>{t("cup.124")}</th><th>{t("cup.125")}</th><th>{t("cup.126")}</th></tr></thead>
          <tbody>
            {teamsSorted.map((x) => (
              <tr key={x.teamId}>
                <td style={{ fontWeight: 700 }}>{placements[x.teamId] ? (placements[x.teamId] === 1 ? t("cup.139") : t("cup.138", { n: placements[x.teamId] })) : "-"}</td>
                <td style={{ fontWeight: 700 }}>{x.name}</td>
                <td>{wl(x.sw, x.sl)}</td>
                <td>{wl(x.gw, x.gl)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={wrap}>
        <table className="cs-table">
          <thead><tr><th>{t("cup.128")}</th><th>{t("cup.124")}</th><th>{t("cup.129")}</th><th>{t("cup.130")}</th><th>KDA</th><th>{t("cup.131")}</th><th>{t("cup.132")}</th></tr></thead>
          <tbody>
            {st.players.map((row) => {
              const exists = players.some((p) => p.id === row.playerId);
              return (
                <tr key={row.playerId}>
                  <td style={{ fontWeight: 700, cursor: exists ? "pointer" : "default", whiteSpace: "nowrap" }} onClick={() => exists && onOpenPlayer(row.playerId)}>{row.name}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{teamName(row.teamId)}</td>
                  <td>{row.games}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{wl(row.wins, row.losses)}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{row.kdaGames ? `${(row.k / row.kdaGames).toFixed(1)}/${(row.d / row.kdaGames).toFixed(1)}/${(row.a / row.kdaGames).toFixed(1)}` : "-"}</td>
                  <td>{champCount(row)}</td>
                  <td>{Object.keys(row.champs).map((c) => <span key={c} title={champLabel(c)}><ChampIcon name={c} size={20} /></span>)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div style={wrap}>
        <table className="cs-table">
          <thead><tr><th>{t("cup.132")}</th><th>{t("cup.133")}</th><th>{t("cup.134")}</th><th>{t("cup.103")}</th></tr></thead>
          <tbody>
            {st.champs.map((c) => (
              <tr key={c.champ}>
                <td style={{ whiteSpace: "nowrap" }}><ChampIcon name={c.champ} size={20} />{champLabel(c.champ)}</td>
                <td>{c.picks}</td>
                <td>{c.wins + c.losses ? `${Math.round((c.wins / (c.wins + c.losses)) * 100)}%` : "-"}</td>
                <td>{c.bans}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Badge({ count }) {
  if (!count) return null;
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", justifyContent: "center",
      minWidth: 18, height: 18, padding: "0 5px", borderRadius: 999,
      background: "#D93025", color: "#FFFFFF",
      fontSize: 11, fontWeight: 700, lineHeight: 1,
      border: "1px solid rgba(255,255,255,.6)",
    }}>
      {count > 99 ? "99+" : count}
    </span>
  );
}

function TabButton({ active, onClick, icon: Icon, label, badge }) {
  return (
    <button data-on={active ? "1" : undefined} onClick={onClick} style={{
      display: "flex", alignItems: "center", gap: 6,
      padding: "9px 14px", borderRadius: 6, border: "none", cursor: "pointer",
      background: active ? "linear-gradient(135deg, var(--cs-btnFrom), var(--cs-btnTo))" : "transparent",
      color: active ? theme.onBtn : theme.textSub,
      fontWeight: active ? 700 : 500, fontSize: 17,
      fontFamily: "var(--cs-font)",
      transition: "all .15s", whiteSpace: "nowrap", flexShrink: 0, // 狭い画面では潰さず横スクロール
      boxShadow: active ? "0 1px 3px rgba(15,95,163,0.35)" : "none",
    }}>
      <Icon size={15} /> {label} <Badge count={badge} />
    </button>
  );
}

// plain: 塗りつぶした面に載せる時は、習熟度の色だと背景に埋もれるので文字色を引き継ぐ
function ProfBadge({ prof, plain }) {
  const colors = { "◎": theme.profGreat, "〇": theme.profGood, "△": theme.profFair, "×": theme.profWeak };
  return <span style={{ color: plain ? "inherit" : colors[prof], fontWeight: 700 }}>{prof}</span>;
}

// オブザーバータグの印。label を渡すとその文言で出す(編成結果の「補充」など)
// icon は幅のない所(参加待機列)用で、目のマークだけを出す
function ObserverBadge({ label = null, title = undefined, muted = false, icon = false }) {
  const color = muted ? theme.textSub : theme.accent;
  if (icon) return <span title={t("observer.001")} style={{ display: "inline-flex", color, flexShrink: 0 }}><Eye size={14} aria-label={t("observer.001")} /></span>;
  return (
    <span title={title} style={{ display: "inline-flex", alignItems: "center", gap: 3, verticalAlign: "middle", whiteSpace: "nowrap", flexShrink: 0, fontSize: 11, fontWeight: 700, color, border: `1px solid ${color}`, borderRadius: 10, padding: "0 6px" }}>
      {!muted && <Eye size={11} />}{label || t("observer.001")}
    </span>
  );
}

/* --------------------------- main app --------------------------- */
export default function CustomStats() {
  const [tab, setTab] = useState("attendance");
  // スマホではタブが横スクロールになるため、選択中のタブを見える位置へ動かす(別画面からの移動でも隠れないように)
  useEffect(() => {
    document.querySelectorAll('.cs-navrow > [data-on="1"]').forEach((el) => {
      const box = el.parentElement, a = el.getBoundingClientRect(), b = box.getBoundingClientRect();
      box.scrollLeft += a.left - b.left - (b.width - a.width) / 2;
    });
  }, [tab]);
  const [players, setPlayers] = useState([]);
  const [matches, setMatches] = useState([]);
  // ダイアログを待つ間に他端末の承認・削除が届くことがある。await の後でレートを再計算する時は必ずこちらを読む
  // (関数を呼んだ時点の matches で再計算すると、その間に承認された試合のレートが消える)
  const matchesRef = useRef(matches);
  matchesRef.current = matches;
  const [rankRequests, setRankRequests] = useState([]); // ランク変更申請(承認待ち)
  const [requests, setRequests] = useState([]); // 要望掲示板の投稿
  const [fearlessData, setFearlessData] = useState(null); // フィアレス大会(customstats/cup)
  const [newDeploy, setNewDeploy] = useState(false); // 新しいバージョンが公開された(再読み込みを促す)
  const [fxTid, setFxTid] = useState(null); // 大会タブで表示中の大会(未選択=開催中)
  const [fxSeriesKey, setFxSeriesKey] = useState(null); // ピック記録で表示中のシリーズ
  const [loading, setLoading] = useState(true);

  // player registration
  const [newPlayerName, setNewPlayerName] = useState("");
  const [newRiotName, setNewRiotName] = useState("");
  const [newRiotTag, setNewRiotTag] = useState("");
  const [newProfs, setNewProfs] = useState({ TOP: "△", JG: "△", MID: "△", ADC: "△", SUP: "△" });
  const [newRank, setNewRank] = useState("アンランク");

  // report form: entries = [{playerId, team, role}]
  const [entries, setEntries] = useState([]);
  const [winner, setWinner] = useState("");
  const [kdaInputs, setKdaInputs] = useState({});
  const [reporterName, setReporterName] = useState("");
  const [ocrBusy, setOcrBusy] = useState("");
  const [ocrRows, setOcrRows] = useState(null); // [{ocrName, playerId, teamNo(1|2), champion, k,d,a}]
  const [ocrActiveRow, setOcrActiveRow] = useState(null); // directモード: 現在割当中の行index
  const [ocrPreviewUrl, setOcrPreviewUrl] = useState(null); // 確認用フルサイズ画像(objectURL)
  const [reportImage, setReportImage] = useState(null); // base64 thumbnail

  const [customChamps, setCustomChamps] = useState([]);
  const [ddChamps, setDdChamps] = useState(null); // [{name, img}] 最新パッチ(Data Dragon)
  const [ddVer, setDdVer] = useState(null);
  const [ioText, setIoText] = useState("");
  const [ioMsg, setIoMsg] = useState("");
  const [editId, setEditId] = useState(null);
  const [editForm, setEditForm] = useState(null); // {name, rank, profs}
  const [editError, setEditError] = useState("");

  const [balanceResult, setBalanceResult] = useState(undefined); // undefined=未実行, null=割当不能
  const [balanceResult2, setBalanceResult2] = useState(null); // 2試合同時編成の第2試合(null=1試合のみ)
  // 2試合同時の卓の分け方(tier=実力順 / mix=混ぜる)。操作する人の端末ごとに覚える
  const [lobbyMode, setLobbyModeState] = useState(() => { try { return localStorage.getItem("crl-lobby-mode") === "mix" ? "mix" : "tier"; } catch { return "tier"; } });
  const setLobbyMode = (m) => { setLobbyModeState(m); try { localStorage.setItem("crl-lobby-mode", m); } catch {} };
  // VSオブザーバー: オブザーバー側のサイド(端末ごとに記憶)
  const [observerSide, setObserverSideState] = useState(() => { try { return localStorage.getItem("crl-observer-side") === "B" ? "B" : "A"; } catch { return "A"; } });
  const setObserverSide = (v) => { setObserverSideState(v); try { localStorage.setItem("crl-observer-side", v); } catch {} };
  const [scoutLobby, setScoutLobby] = useState(0); // マルチサーチで表示中の試合(2試合同時のとき)
  const [pinMatch, setPinMatch] = useState(1); // レーン固定・対面指定で新しく固定する時の対象試合(1/2)
  // 運用設定(全端末共有・管理者PASSで変更)。customstats/settings を購読する。
  const [settings, setSettings] = useState({ matchupWarnThreshold: MATCHUP_WARN_DEFAULT, matchupWarnLanes: MATCHUP_LANES_DEFAULT, movedTo: "" });
  const matchupThreshold = settings.matchupWarnThreshold;
  const matchupLaneLimit = settings.matchupWarnLanes;
  const [swapSel, setSwapSel] = useState(null); // { li:0|1(試合), team:'A'|'B', idx:number } タップ入替の1人目選択
  const [subPickerOpen, setSubPickerOpen] = useState(false); // 選手交代の交代先選択パネル開閉
  const [champExpanded, setChampExpanded] = useState(false); // 個人成績: チャンピオン別成績の全件表示
  const [champHist, setChampHist] = useState(null); // 個人成績: チャンピオン別試合履歴ポップアップの対象チャンピオン
  const [champHistMatch, setChampHistMatch] = useState(null); // 上記ポップアップ内で展開中の試合ID
  const [statsLogMatch, setStatsLogMatch] = useState(null); // 個人成績: 試合ログで展開中の試合ID
  const [dialog, setDialog] = useState(null); // テーマ準拠ダイアログ {type, content, resolve, password, defaultValue}
  const [dialogInput, setDialogInput] = useState("");
  useEffect(() => { _dialogSet = (d) => { setDialogInput(d.defaultValue || ""); setDialog(d); }; return () => { _dialogSet = null; }; }, []);
  const closeDialog = (value) => { const d = dialog; setDialog(null); if (d && d.resolve) d.resolve(value); };
  const lobbyCardRefs = useRef([]); // 画像コピー対象DOM(試合ごとのチーム分け結果+バン保護枠)
  const [banInput, setBanInput] = useState({}); // バン保護枠の入力中テキスト(キー: 試合番号+チーム)
  const [otpInput, setOtpInput] = useState({ role: "", champ: "" }); // 自分カードのOTP入力中の値(role空=登録済みロール等を初期表示)
  const [riotEdit, setRiotEdit] = useState(null); // 自分カードのRiot ID編集中の値 {name, tag}(null=閉じている)
  const [rankReqOpenFor, setRankReqOpenFor] = useState(null); // ランク変更申請フォームを開いている選手ID
  const [rankReqValue, setRankReqValue] = useState("アンランク");
  const [rankReqProfs, setRankReqProfs] = useState({});
  const [session, setSession] = useState({ roster: [], prefs: {}, resetAt: 0, balance: null }); // {roster:[playerId], prefs:{playerId:{team,roles,force}}, resetAt, balance:チーム分け結果(共有)}
  const [chartPlayerId, setChartPlayerId] = useState(null);
  const [expandedMatch, setExpandedMatch] = useState(null);
  const [editMatchId, setEditMatchId] = useState(null);
  const [editMatchForm, setEditMatchForm] = useState(null);
  const [editMatchError, setEditMatchError] = useState("");
  const [chartRole, setChartRole] = useState("TOP");
  const [boardRole, setBoardRole] = useState("MAIN");
  const [statsPlayerId, setStatsPlayerId] = useState(null);
  const [scoutPlayerId, setScoutPlayerId] = useState(null);
  const [statsPickerOpen, setStatsPickerOpen] = useState(false);
  const [statsSearch, setStatsSearch] = useState("");
  const [statsSubTab, setStatsSubTab] = useState("overview");
  const [statsRole, setStatsRole] = useState("ALL"); // 個人成績の勝率・KDA・スコア等をロール別に見る(得意ロール・チャンピオン・試合ログは全ロールのまま)
  const [balanceSubTab, setBalanceSubTab] = useState("build");
  const [statsLogFilter, setStatsLogFilter] = useState("ALL");
  // 出欠ボード: 「自分」の識別は自己申告(端末localStorage)。本人確認ではない。
  const [myPlayerId, setMyPlayerIdState] = useState(() => {
    try { return localStorage.getItem("crl-my-player-id") || null; } catch { return null; }
  });
  const [myPickerOpen, setMyPickerOpen] = useState(false);
  const [myPickerSearch, setMyPickerSearch] = useState("");
  const [selfForm, setSelfForm] = useState({ from: "", to: "", memo: "" });
  const [attendExpanded, setAttendExpanded] = useState({ active: false, adjust: false, rest: false, noResponse: false });
  // 選手一覧タブ: 検索・表示件数
  const [playerSearch, setPlayerSearch] = useState("");
  const [listLimit, setListLimit] = useState(20);
  const myPlayerSyncedRef = useRef(null);
  useEffect(() => {
    if (!myPlayerId || !players.length || myPlayerSyncedRef.current === myPlayerId) return;
    const p = players.find((x) => x.id === myPlayerId);
    if (p) {
      setSelfForm({ from: p.availFrom || "", to: p.availTo || "", memo: p.memo || "" });
      myPlayerSyncedRef.current = myPlayerId;
    }
  }, [myPlayerId, players]);
  const chooseMyPlayer = (id) => {
    try { localStorage.setItem("crl-my-player-id", id); } catch {}
    myPlayerSyncedRef.current = null;
    setMyPlayerIdState(id);
    setMyPickerOpen(false);
    setMyPickerSearch("");
  };
  const [playerSort, setPlayerSort] = useState("name");
  const [playerFilter, setPlayerFilter] = useState("all"); // all | active | rest | adjust
  const [recordSubTab, setRecordSubTab] = useState("kill1");
  const [recordRole, setRecordRole] = useState("ALL");
  // 個人成績・記録の「相性のいい味方/苦手な相手」を自分と相手のロール別に分けるか(両タブ共通)
  const [pairRoleSplit, setPairRoleSplit] = useState(false);
  const pairSplitToggle = (
    <label style={{ fontSize: 13, color: theme.textSub, display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer", marginBottom: 8 }}>
      <input type="checkbox" checked={pairRoleSplit} onChange={(ev) => setPairRoleSplit(ev.target.checked)} /> {t("synergy.025")}
    </label>
  );
  const [recordSelectedPlayerId, setRecordSelectedPlayerId] = useState(null);

  const [dbError, setDbError] = useState("");
  const [gateOk, setGateOk] = useState(() => !VIEW_PASS || (typeof localStorage !== "undefined" && localStorage.getItem("crl-gate") === VIEW_PASS));

  // テーマカラー・書体(端末ローカルの表示設定。他人とは共有しない)
  const [colorKey, setColorKey] = useState(() => resolveThemeKey(typeof localStorage !== "undefined" ? localStorage.getItem("crl-color") : null));
  // 既定書体を gothic に変更(2026-08)。旧既定を明示的に選んでいない人だけ移行する。
  if (typeof localStorage !== "undefined" && !localStorage.getItem("crl-font-migrated-v1")) {
    try {
      if (localStorage.getItem("crl-font") === "kyokasho") localStorage.removeItem("crl-font");
      localStorage.setItem("crl-font-migrated-v1", "1");
    } catch {}
  }
  const [fontKey, setFontKey] = useState(() => (typeof localStorage !== "undefined" && localStorage.getItem("crl-font")) || "gothic");
  const [themePickerOpen, setThemePickerOpen] = useState(false);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [changelogAll, setChangelogAll] = useState(false); // 更新履歴: 既定は最近の CHANGELOG_SHOWN 件だけ表示
  useEffect(() => {
    applyTheme(colorKey, fontKey);
    try { localStorage.setItem("crl-color", colorKey); localStorage.setItem("crl-font", fontKey); } catch {}
  }, [colorKey, fontKey]);

  // 表示言語(端末ローカル。初回はブラウザ言語を自動判定。Discordコピー文面は常に日本語固定)
  const [lang, setLangState] = useState(() => initialLang());
  setLang(lang); // 同期反映(このレンダー内のt()呼び出しに即座に反映させるため)
  useEffect(() => {
    try { localStorage.setItem("crl-lang", lang); } catch {}
    try { document.documentElement.lang = lang; } catch {}
  }, [lang]);
  const [gateInput, setGateInput] = useState("");
  const [movedBypass, setMovedBypass] = useState(false); // 移転済みでも管理者は開ける(バックアップ取得・移転取消のため)
  const [movedPassInput, setMovedPassInput] = useState("");

  // 新しいバージョンの公開を検出する。開いたままの端末は再読み込みするまで古い画面で動き続け、
  // ドラフトの時間切れ処理のように全端末で動く処理が古い動きのまま走ってしまうため。
  // ビルドごとの version.json と、画面に埋め込んだビルドIDを比べる(開発サーバー等で取れない時は何もしない)
  useEffect(() => {
    const mine = typeof __BUILD_ID__ !== "undefined" ? __BUILD_ID__ : "";
    if (!mine) return undefined;
    let stop = false;
    const check = async () => {
      try {
        const res = await fetch(new URL(`version.json?v=${Date.now()}`, window.location.href), { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (!stop && isNewDeploy(mine, data && data.build)) setNewDeploy(true);
      } catch { /* 取れない時は何もしない */ }
    };
    check();
    const id = setInterval(check, 2 * 60 * 1000);
    const onVis = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { stop = true; clearInterval(id); document.removeEventListener("visibilitychange", onVis); };
  }, []);

  // Firebaseリアルタイム購読: 他ユーザーの更新が即時反映される
  useEffect(() => {
    const db = getDb();
    if (!db) { setLoading(false); return; }
    const onErr = (e) => { console.error(e); setDbError(t("shell.001")); setLoading(false); };
    const un1 = onValue(ref(db, "customstats/players"), (snap) => {
      const migrated = asArray(snap.val()).map(migratePlayer);
      setPlayers(migrated);
      setChartPlayerId((cur) => cur || (migrated.length ? migrated[0].id : null));
      setLoading(false);
    }, onErr);
    const un2 = onValue(ref(db, "customstats/matches"), (snap) => setMatches(asArray(snap.val())), onErr);
    const un2b = onValue(ref(db, "customstats/rankRequests"), (snap) => setRankRequests(asArray(snap.val())), onErr);
    const un3 = onValue(ref(db, "customstats/champions"), (snap) => setCustomChamps(asArray(snap.val())), onErr);
    const un4 = onValue(ref(db, "customstats/session"), (snap) => {
      const v = snap.val() || {};
      setSession({ roster: asArray(v.roster), prefs: v.prefs || {}, resetAt: v.resetAt || 0, balance: v.balance || null, balance2: v.balance2 || null });
      // チーム分け結果は共有session経由で全端末に反映する(自端末での再実行を不要にするため)
      setBalanceResult(v.balance || undefined);
      setBalanceResult2(v.balance2 || null);
    }, onErr);
    const un5 = onValue(ref(db, "customstats/settings"), (snap) => {
      const v = snap.val() || {};
      // RTDBは空オブジェクトを剪定するため、未設定時は既定値にフォールバックする
      setSettings({
        matchupWarnThreshold: clampMatchupWarn(v.matchupWarnThreshold ?? MATCHUP_WARN_DEFAULT),
        matchupWarnLanes: clampMatchupLanes(v.matchupWarnLanes ?? MATCHUP_LANES_DEFAULT),
        movedTo: typeof v.movedTo === "string" ? v.movedTo : "", // 移転先URL(設定時はこのサイトを移転案内のみにする)
      });
    }, onErr);
    // 要望掲示板は付加機能: ルール未設定等で読めなくても本体のDBエラー表示は出さない
    const un6 = onValue(ref(db, "customstats/requests"), (snap) => {
      const v = snap.val() || {};
      setRequests(Object.entries(v).map(([key, r]) => ({ ...(r || {}), id: key })));
    }, (e) => console.error(e));
    // フィアレス大会も付加機能: 読めなくても本体のDBエラー表示は出さない
    const un7 = onValue(ref(db, "customstats/cup"), (snap) => setFearlessData(snap.val() || null), (e) => console.error(e));
    return () => { un1(); un2(); un2b(); un3(); un4(); un5(); un6(); un7(); };
  }, []);

  // 要望掲示板の掃除: 期限切れ(回答から30日)と残骸ノードを削除。削除は冪等なので複数端末が同時に走っても問題ない
  useEffect(() => {
    const now = Date.now();
    requests.filter((r) => isReqGarbage(r, now)).forEach((r) => removeRequestPost(r.id));
  }, [requests]);
  const openRequestCount = requests.filter((r) => !isReqGarbage(r, Date.now()) && reqStatusOf(r) === "open").length;

  // Data Dragon: 最新パッチのチャンピオン一覧(日本語)と画像キーを取得
  useEffect(() => {
    (async () => {
      try {
        const vers = await (await fetch("https://ddragon.leagueoflegends.com/api/versions.json")).json();
        const ver = vers[0];
        const data = await (await fetch(`https://ddragon.leagueoflegends.com/cdn/${ver}/data/ja_JP/champion.json`)).json();
        // Classic版を除外したうえで表示名一意化。将来別系統の重複が増えても
        // key が小さい方(オリジナル)を残すことで通常版を優先する。
        const byName = new Map();
        Object.values(data.data).forEach((ch) => {
          if (isClassicChamp(ch)) return;
          const prev = byName.get(ch.name);
          if (!prev || Number(ch.key) < Number(prev.key)) {
            byName.set(ch.name, { name: ch.name, img: ch.image.full, key: ch.key });
          }
        });
        const list = [...byName.values()].map(({ name, img }) => ({ name, img }));
        list.sort((a, b) => a.name.localeCompare(b.name, "ja"));
        setDdChamps(list);
        setDdVer(ver);
      } catch (e) {
        console.warn(t("shell.002"), e);
      }
    })();
  }, []);

  // 端末内自動バックアップ(同期のたびに最新スナップショットを保存、10分間隔で世代保存)
  useEffect(() => {
    if (loading || (!players.length && !matches.length)) return;
    try {
      const snap = JSON.stringify({ players, matches, customChamps, savedAt: Date.now() });
      const hist = JSON.parse(localStorage.getItem("crl-backup-gens") || "[]");
      if (!hist.length || Date.now() - hist[0].savedAt > 10 * 60 * 1000) {
        hist.unshift({ savedAt: Date.now(), data: snap });
        localStorage.setItem("crl-backup-gens", JSON.stringify(hist.slice(0, 3)));
      }
      localStorage.setItem("crl-backup", snap);
    } catch {}
  }, [players, matches, customChamps, loading]);

  // 選手データの更新: 画面にはすぐ反映し、保存はサーバー上の最新に当てる(txPlayers)。確定値は購読で届く
  const updatePlayer = async (id, fn) => {
    setPlayers((cur) => patchPlayerById(cur, id, fn) || cur);
    return !!(await txPlayers((list) => patchPlayerById(list, id, fn)));
  };
  const updateAllPlayers = async (fn) => {
    setPlayers((cur) => fn(cur) || cur);
    return !!(await txPlayers(fn));
  };
  // 試合の出場メンバーの問題を文言にする(5対5・ロール重複なし・同一選手の重複なし)
  const matchEntryErrors = (es) => validateMatchEntries(es).map((e) => (
    e.code === "teamSize" ? t("report.040", { side: sideLabel(e.team), n: e.count })
      : e.code === "dupRole" ? t("report.041", { side: sideLabel(e.team), role: e.role })
        : t("report.042", { name: nameOf(e.playerId) })));

  const resetNewPlayerForm = () => {
    setNewPlayerName("");
    setNewRiotName("");
    setNewRiotTag("");
    setNewProfs({ TOP: "△", JG: "△", MID: "△", ADC: "△", SUP: "△" });
    setNewRank("アンランク");
  };
  const addPlayer = async () => {
    const name = newPlayerName.trim();
    if (!name || players.some((p) => p.name === name)) return;
    const summonerName = joinRiotId(newRiotName, newRiotTag);
    if (summonerName === null) { await themedAlert(t("players.078")); return; }
    const baseMu = RANKS.find(([label]) => label === newRank)?.[1] ?? MU0;
    const p = {
      id: crypto.randomUUID(), name,
      rank: newRank,
      summonerName,
      roles: initRoles(newProfs, baseMu, newRank === "アンランク" || newRank === "初心者"),
      baseMu,
      status: "active",
      adjust: false,
      prefRoles: [],
      wins: 0, losses: 0, kdaHistory: [],
    };
    resetNewPlayerForm();
    // 同時に別端末で同名が登録された場合は追加しない
    await updateAllPlayers((list) => (list.some((x) => x.name === name) ? null : [...list, p]));
  };

  const removePlayer = async (id) => {
    const p = players.find((x) => x.id === id);
    if (!(await requireAdminPass(t("shell.072", { name: p?.name })))) return;
    await updateAllPlayers((list) => list.filter((x) => x.id !== id));
  };

  const addEntry = (playerId, team) => {
    if (!playerId || entries.some((e) => e.playerId === playerId)) return;
    setEntries([...entries, { playerId, team, role: "MID", champion: "" }]);
  };
  const setEntryRole = (playerId, role) =>
    setEntries(entries.map((e) => (e.playerId === playerId ? { ...e, role } : e)));
  const setEntryChampion = (playerId, champion) =>
    setEntries(entries.map((e) => (e.playerId === playerId ? { ...e, champion } : e)));
  const removeEntry = (playerId) =>
    setEntries(entries.filter((e) => e.playerId !== playerId));

  const teamOf = (t) => entries.filter((e) => e.team === t);

  const setOcrPreview = (file) => {
    if (ocrPreviewUrl) URL.revokeObjectURL(ocrPreviewUrl);
    setOcrPreviewUrl(URL.createObjectURL(file));
  };
  const clearOcr = () => {
    setOcrRows(null);
    if (ocrPreviewUrl) { URL.revokeObjectURL(ocrPreviewUrl); setOcrPreviewUrl(null); }
  };

  // 転記済みメンバーへのKDA読み込み: 名前OCR・チャンピオン照合(いずれも実地精度が低い)を行わず、
  // 高精度なKDA数値だけを読み取る。行と選手の対応はユーザーがボタンタップで指定する(タップで次行へ自動送り)。
  const runOcrDirect = async (file) => {
    try {
      setOcrBusy(t("shell.007"));
      const img = await fileToImage(file);
      setReportImage(toThumbnailBase64(img));
      setOcrPreview(file);

      const kdaRows = analyzeKda(img).filter((r) => r.kda).slice(0, 10);
      if (kdaRows.length < 4) {
        setOcrBusy("");
        themedAlert(t("shell.008"));
        return;
      }
      const half = Math.ceil(kdaRows.length / 2);
      const rows = kdaRows.map((r, i) => ({
        ocrName: "",
        playerId: "",
        teamNo: i < half ? 1 : 2,
        champion: "",
        k: r.kda ? r.kda[0] : "", d: r.kda ? r.kda[1] : "", a: r.kda ? r.kda[2] : "",
      }));
      setOcrActiveRow(0);
      setOcrRows(rows);
      setOcrBusy("");
    } catch (e) {
      console.error(e);
      setOcrBusy("");
      themedAlert(t("shell.009") + " " + (e.message || e) + "\n" + t("shell.010"));
    }
  };

  // タップ割当: activeな行に選手を割当て、次の未割当行へ自動送り。既に割当済みの選手をタップした場合は付け替え
  const assignPlayerToActiveRow = (playerId) => {
    if (!ocrRows || ocrActiveRow == null) return;
    const next = ocrRows.map((r, i) => {
      if (i === ocrActiveRow) return { ...r, playerId };
      if (r.playerId === playerId) return { ...r, playerId: "" }; // 付け替え(旧行から外す)
      return r;
    });
    setOcrRows(next);
    const nextIdx = next.findIndex((r, i) => i !== ocrActiveRow && !r.playerId);
    setOcrActiveRow(nextIdx === -1 ? null : nextIdx);
  };

  const applyOcrToForm = () => {
    // KDAのみ更新。チーム・ロール・チャンピオンは一切変更しない
    const valid = ocrRows.filter((r) => r.playerId);
    const newKda = { ...kdaInputs };
    valid.forEach((r) => {
      if (r.k !== "" || r.d !== "" || r.a !== "") newKda[r.playerId] = { k: Number(r.k) || 0, d: Number(r.d) || 0, a: Number(r.a) || 0 };
    });
    setKdaInputs(newKda);
    clearOcr();
  };

  // 一覧にないチャンピオン名が入っていたら、保存前に確認する(誤入力の記録を防ぐ)。続けてよければ true。
  // 過去に候補入りした名前(customChamps)は誤入力を含み得るため、一覧にある名前としては扱わない
  const confirmChampNames = async (es) => {
    const official = new Set([...(ddChamps ? ddChamps.map((x) => x.name) : CHAMPIONS), ...Object.keys(CHAMP_I18N)]);
    const unknown = unknownChamps(es.map((e) => champCanonical(e.champion)), official);
    if (!unknown.length) return true;
    const hints = unknown.map((name) => champLabel(suggestChamp(name, official, (c) => [c, ...(CHAMP_I18N[c] || [])])));
    const lines = unknown.map((name, i) => t("otp.008", { name }) + (hints[i] ? "\n→ " + t("report.044", { name: hints[i] }) : ""));
    // 強調は長い名前から(「レネク」が「レネクトン」の一部だけを強調しないように)
    const marks = [...unknown, ...hints].filter(Boolean).sort((a, b) => b.length - a.length);
    return themedConfirm([...lines, "", t("report.045")].join("\n"), marks);
  };

  const submitReport = async () => {
    if (teamOf("A").length === 0 || teamOf("B").length === 0 || !winner) return;
    const entryErrs = matchEntryErrors(entries);
    if (entryErrs.length) { await themedAlert(entryErrs.join("\n")); return; }
    if (!(await confirmChampNames(entries))) return;
    const match = {
      id: crypto.randomUUID(),
      entries: entries.map((e) => ({ ...e, champion: champCanonical(e.champion) })), winner,
      kda: kdaInputs,
      reporter: reporterName || ANON_REPORTER,
      timestamp: Date.now(),
      status: "pending",
      image: reportImage || null,
    };
    // 重複報告チェック: 30分以内・同一メンバー構成
    const memberKey = (es) => es.map((e) => e.playerId).sort().join(",");
    const dup = matches.find((m) =>
      Math.abs(m.timestamp - match.timestamp) < 30 * 60 * 1000 &&
      memberKey(m.entries) === memberKey(match.entries));
    if (dup) {
      const ok = await themedConfirm([t("shell.074", { status: dup.status === "pending" ? t("header.026") : t("histAll.001") }), t("shell.089")].join("\n"));
      if (!ok) return;
    }
    setMatches([...matchesRef.current, match]);
    await saveMatch(match);
    setEntries([]); setKdaInputs({}); setReporterName(""); setWinner("");
    setReportImage(null); setOcrRows(null);
    setTab("pending");
  };

  // PASS認証: 承認(レート反映) / 却下(破棄)
  const approveMatch = async (matchId) => {
    if (!(await requireAdminPass(t("shell.015")))) return;
    const match = matchesRef.current.find((m) => m.id === matchId);
    if (!match || match.status !== "pending") return;
    // 修正前に報告された不正な試合(人数違い・ロール重複)はレートに入れない。編集で直してから承認する
    const entryErrs = matchEntryErrors(match.entries);
    if (entryErrs.length) { await themedAlert([t("report.043"), ...entryErrs].join("\n")); return; }
    // 原子的にpending→approvedへ。他端末が先に承認済みなら中断(レート二重反映防止)
    const claimed = await claimApproval(matchId);
    if (!claimed) { themedAlert(t("shell.016")); return; }
    // 承認済みに、より新しい試合がある場合(=後から報告された古い試合の承認)は
    // 差分適用だと以降のレート/履歴が時系列とずれるため全再計算する
    const latest = matchesRef.current;
    const priorApproved = latest.filter((m) => m.status === "approved" && m.id !== matchId);
    const isLate = priorApproved.some((m) => m.timestamp > match.timestamp);
    const approved = { ...match, status: "approved" };
    setMatches(latest.map((m) => (m.id === matchId ? { ...m, status: "approved", image: null } : m)));
    await updateAllPlayers((list) => (isLate ? recomputeAll(list, [...priorApproved, approved]) : applyMatchToPlayers(list, approved)));
    // 承認後は添付画像を削除(容量節約)
    const db = getDb();
    if (db && match.image) { try { await fbSet(ref(db, "customstats/matches/" + matchId + "/image"), null); } catch {} }
  };

  const rejectMatch = async (matchId) => {
    if (!(await requireAdminPass(t("shell.017")))) return;
    setMatches(matchesRef.current.filter((m) => m.id !== matchId));
    await removeMatchDb(matchId);
  };

  // PASS認証つき試合削除 → 全レート再計算
  // PASSは一度入れると省略されるため、押し間違いで消えないよう対象の試合を示して毎回確認する
  const deleteMatch = async (matchId) => {
    const target = matchesRef.current.find((m) => m.id === matchId);
    if (!target) return;
    const teamLine = (side) => `${sideLabel(side)}: ${target.entries.filter((e) => e.team === side).map((e) => nameOf(e.playerId)).join(", ")}`;
    const when = new Date(target.timestamp).toLocaleString(dateLocale());
    if (!(await themedConfirm([t("histAll.006"), "", when, teamLine("A"), teamLine("B"), "", t("histAll.003")].join("\n"), [when]))) return;
    if (!(await requireAdminPass(t("shell.018")))) return;
    const nextMatches = matchesRef.current.filter((m) => m.id !== matchId);
    setMatches(nextMatches);
    await removeMatchDb(matchId);
    await updateAllPlayers((list) => recomputeAll(list, nextMatches)); // 承認待ちは recomputeAll 側で除外
  };

  const startEdit = (p) => {
    const profs = {};
    ROLES.forEach((r) => { profs[r] = p.roles[r].prof; });
    setEditId(p.id);
    setEditForm({ name: p.name, rank: p.rank || "アンランク", riotName: splitRiotId(p.summonerName)[0], riotTag: splitRiotId(p.summonerName)[1], profs, status: p.status === "rest" ? "rest" : "active", adjust: !!p.adjust, honorRank: p.honorRank || "",
      otpRole: p.otp?.role || "", otpChamp: p.otp ? champLabel(p.otp.champion) : "" });
    setEditError("");
  };

  // ランク変更申請: 誰でもPASS不要で申請できる。反映は管理者の承認が必要。
  // 1選手につき同時に1件まで(既に申請中なら新規申請させない。取消してからやり直す)
  const submitRankRequest = async (playerId, toRank, toProfs) => {
    const p = players.find((x) => x.id === playerId);
    if (!p) return;
    if (rankRequests.some((r) => r.playerId === playerId)) { themedAlert(t("shell.019")); return; }
    const fromProfs = {};
    ROLES.forEach((r) => { fromProfs[r] = p.roles[r].prof; });
    const rankChanged = toRank !== p.rank;
    const profsChanged = ROLES.some((r) => toProfs[r] !== fromProfs[r]);
    if (!rankChanged && !profsChanged) { themedAlert(t("shell.020")); return; }
    const reqObj = { id: crypto.randomUUID(), playerId, playerName: p.name, fromRank: p.rank, toRank, fromProfs, toProfs, ts: Date.now() };
    setRankRequests([...rankRequests, reqObj]);
    await saveRankRequest(reqObj);
  };
  const cancelRankRequest = async (id) => {
    setRankRequests(rankRequests.filter((r) => r.id !== id));
    await removeRankRequestDb(id);
  };
  const approveRankRequest = async (id) => {
    const req = rankRequests.find((r) => r.id === id);
    if (!req) return;
    const changeLines = [];
    if (req.toRank !== req.fromRank) changeLines.push(`${t("shell.021")} ${rankLabel(req.fromRank)}→${rankLabel(req.toRank)}`);
    ROLES.forEach((r) => { if (req.toProfs[r] !== req.fromProfs[r]) changeLines.push(`${r}: ${req.fromProfs[r]}→${req.toProfs[r]}`); });
    if (!(await requireAdminPass([t("shell.076", { name: req.playerName }), changeLines.join(" / ")].join("\n")))) return;
    const baseMu = RANKS.find(([label]) => label === req.toRank)?.[1] ?? MU0;
    const applyReq = (p) => {
      const roles = { ...p.roles };
      ROLES.forEach((r) => { roles[r] = { ...roles[r], prof: req.toProfs[r] }; });
      const np = { ...p, rank: req.toRank, baseMu, roles };
      // 申告ランクが上がって名誉レートを追い越した場合、名誉レートは役目を終えるので解除する
      // (下方向指定と同じ状態になるのを防ぐ)
      if (np.honorRank) {
        const hm = rankMu(np.honorRank);
        if (hm == null || hm <= baseMu) delete np.honorRank;
      }
      return np;
    };
    // ランク/熟練度変更(初期値変更)が過去試合に波及するため全再計算
    setRankRequests(rankRequests.filter((r) => r.id !== id));
    await updateAllPlayers((list) => { const patched = patchPlayerById(list, req.playerId, applyReq); return patched && recomputeAll(patched, matchesRef.current); });
    await removeRankRequestDb(id);
  };
  const rejectRankRequest = async (id) => {
    const req = rankRequests.find((r) => r.id === id);
    if (!req) return;
    if (!(await requireAdminPass(t("shell.077", { name: req.playerName })))) return;
    setRankRequests(rankRequests.filter((r) => r.id !== id));
    await removeRankRequestDb(id);
  };

  const saveEdit = async () => {
    const name = editForm.name.trim();
    if (!name) { setEditError(t("shell.022")); return; }
    if (players.some((p) => p.name === name && p.id !== editId)) { setEditError(t("shell.023")); return; }
    const summonerName = joinRiotId(editForm.riotName, editForm.riotTag);
    if (summonerName === null) { setEditError(t("players.078")); return; }
    if (!(await requireAdminPass(t("shell.024")))) return;
    const baseMu = RANKS.find(([label]) => label === editForm.rank)?.[1] ?? MU0;
    // 名誉レートは申告ランクより上位のみ許可(格下げ扱いになる下方向指定を防ぐ)
    const honorRank = editForm.honorRank || "";
    if (honorRank) {
      const hm = rankMu(honorRank);
      if (hm == null || hm <= baseMu) { setEditError(t("players.049")); return; }
    }
    // OTPはロールとチャンピオンが両方揃った時だけ登録(どちらか空なら解除)
    let otp = null;
    if (editForm.otpRole && editForm.otpChamp.trim()) {
      const champion = champCanonical(editForm.otpChamp);
      if (!knownChampSet().has(champion)) { setEditError(t("otp.008", { name: champion })); return; }
      otp = { role: editForm.otpRole, champion };
    }
    const applyEdit = (p) => {
      const roles = { ...p.roles };
      ROLES.forEach((r) => { roles[r] = { ...roles[r], prof: editForm.profs[r] }; });
      const np = { ...p, name, rank: editForm.rank, summonerName, baseMu, roles, status: editForm.status, adjust: !!editForm.adjust };
      if (honorRank) np.honorRank = honorRank; else delete np.honorRank;
      if (otp) np.otp = otp; else delete np.otp;
      return np;
    };
    // 初期値変更が過去試合に波及するため全再計算
    const targetId = editId;
    setEditId(null); setEditForm(null);
    await updateAllPlayers((list) => { const patched = patchPlayerById(list, targetId, applyEdit); return patched && recomputeAll(patched, matchesRef.current); });
  };

  const exportData = () => {
    const json = JSON.stringify(buildBackup({ players, matches, customChamps, settings, requests, rankRequests, cup: fearlessData }));
    setIoText(json);
    try {
      const blob = new Blob([json], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `customstats-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      setIoMsg(t("shell.025"));
    } catch {
      setIoMsg(t("shell.026"));
    }
  };

  const exportCsv = () => {
    const esc = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;
    const rows = [[t("shell.027"), t("shell.028"), t("shell.029"), t("shell.030"), t("shell.031"), "K", "D", "A", t("shell.032"), t("shell.033")]];
    [...approvedMatches].sort((a, b) => a.timestamp - b.timestamp).forEach((m) => {
      m.entries.forEach((e) => {
        const kda = (m.kda || {})[e.playerId] || {};
        rows.push([
          new Date(m.timestamp).toLocaleString(dateLocale()), nameOf(e.playerId), e.team, e.role,
          champLabel(e.champion) || "", kda.k ?? "", kda.d ?? "", kda.a ?? "",
          e.team === m.winner ? t("shell.034") : t("shell.035"), reporterLabel(m.reporter),
        ]);
      });
    });
    const csv = "\uFEFF" + rows.map((r) => r.map(esc).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `customstats-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  // シーズンリセット: バックアップDL→試合全削除→レート50%圧縮持ち越し
  // 計算式変更時などに、登録済みの試合履歴から連勝/連敗カウント込みで全レートを再計算
  const recomputeStreaks = async () => {
    if (!(await requireAdminPass(t("shell.036")))) return;
    await updateAllPlayers((list) => recomputeAll(list, matchesRef.current));
    setIoMsg(t("shell.037"));
  };

  const resetSeason = async () => {
    if (!(await requireAdminPass([t("shell.038"), t("shell.088")].join("\n")))) return;
    if (!(await themedConfirm(t("shell.039")))) return;
    exportData();
    const compress = (list) => list.map((p) => {
      const unranked = p.rank === "アンランク" || p.rank === "初心者" || !p.rank;
      const init = initRoles(
        Object.fromEntries(ROLES.map((r) => [r, p.roles[r].prof])),
        effectiveBaseMu(p), unranked
      );
      const roles = {};
      ROLES.forEach((r) => {
        roles[r] = { ...init[r], mu: Math.round(((init[r].mu + p.roles[r].mu) / 2) * 10) / 10 };
      });
      return { ...p, roles, wins: 0, losses: 0, kdaHistory: [] };
    });
    setMatches([]);
    const db = getDb();
    if (db) { try { await fbRemove(ref(db, "customstats/matches")); } catch (e) { console.error(e); } }
    await updateAllPlayers(compress);
    setIoMsg(t("shell.040"));
  };

  const removeCustomChamp = async (name) => {
    if (!(await requireAdminPass(t("shell.078", { name })))) return;
    const next = customChamps.filter((c) => c !== name);
    setCustomChamps(next);
    await saveShared("champions", next);
  };

  // ロール枠クリックのサイクル: 通常 → 希望(★) → NG(✕、絶対にやりたくないレーン) → 通常
  // 希望とNGは排他(片方を設定するともう片方は自動解除)
  const cyclePrefRole = async (id, role) => {
    let ngCapped = false;
    const cycle = (p) => {
      const pref = p.prefRoles || [], ng = p.ngRoles || [];
      if (pref.includes(role)) {
        // NG上限到達時はNGを飛ばして通常へ戻す(希望のまま止めるとサイクルから抜けられないため)
        if (ngLimited(p) && ng.length >= NG_ROLE_MAX) {
          ngCapped = true;
          return { ...p, prefRoles: pref.filter((r) => r !== role), respondedAt: Date.now() };
        }
        // 希望 → NG
        return { ...p, prefRoles: pref.filter((r) => r !== role), ngRoles: [...ng, role], respondedAt: Date.now() };
      }
      if (ng.includes(role)) {
        // NG → 通常
        return { ...p, ngRoles: ng.filter((r) => r !== role), respondedAt: Date.now() };
      }
      // 通常 → 希望
      return { ...p, prefRoles: [...pref, role], respondedAt: Date.now() };
    };
    await updatePlayer(id, cycle);
    if (ngCapped) await themedAlert(t("players.073", { n: NG_ROLE_MAX }));
  };

  const knownChampSet = () => new Set([...(ddChamps ? ddChamps.map((x) => x.name) : CHAMPIONS), ...customChamps]);

  // OTP登録: 希望/NGレーンと同じく本人がPASS不要で設定できる。champInput=null で解除
  // Riot ID(サモナーネーム)の本人変更。ゲーム内の名前変更に追従するだけでレートに影響しないため、OTPと同じくPASS不要
  const setPlayerRiotId = async (id, riotName, riotTag) => {
    const summonerName = joinRiotId(riotName, riotTag);
    if (summonerName === null) { await themedAlert(t("players.078")); return false; }
    const dup = summonerName && players.find((x) => x.id !== id && (x.summonerName || "").toLowerCase() === summonerName.toLowerCase());
    if (dup) { await themedAlert(t("attend.043", { name: dup.name }), [dup.name]); return false; }
    return updatePlayer(id, (x) => ({ ...x, summonerName }));
  };

  const setPlayerOtp = async (id, role, champInput) => {
    let otp = null;
    if (champInput != null) {
      const champion = champCanonical(champInput);
      if (!champion) return false;
      if (!knownChampSet().has(champion)) { themedAlert(t("otp.008", { name: champion }), [champion]); return false; }
      otp = { role, champion };
    }
    await updatePlayer(id, (p) => {
      const np = { ...p };
      if (otp) np.otp = otp; else delete np.otp;
      return np;
    });
    return true;
  };

  // バン保護枠(チーム単位)。個々の選手ではなくブルー/レッドサイドそれぞれが宣言する。
  // balanceResult.banProtect = { A: [champion,...], B: [champion,...] } として管理し、
  // 他のチーム分け情報と同じくsession.balance経由で全端末に同期する。
  // 加えて、登録ロールに配置された選手のOTPを自動で保護扱いにする。OTP分は保存せず選手データから
  // 毎回ライブ計算するので、入替・交代・OTP変更にも追従する。✕で外したOTPは banProtectOff に記録する。
  const resultOf = (li) => (li === 1 ? balanceResult2 : balanceResult);
  // 試合 li のチーム分け結果を保存(画面と共有session)。extra は session に同時に書く値
  const saveLobby = async (li, result, extra = {}) => {
    (li === 1 ? setBalanceResult2 : setBalanceResult)(result);
    const nextSession = { ...session, [li === 1 ? "balance2" : "balance"]: result, ...extra };
    setSession(nextSession);
    await saveSession(nextSession);
  };
  const otpProtects = (li, team) => {
    const res = resultOf(li);
    if (!res) return [];
    return (team === "A" ? res.teamA : res.teamB).flatMap((s) => {
      const p = players.find((x) => x.id === s.id);
      const champ = otpChampFor(p, s.role);
      return champ ? [{ champ, otpOf: p.name }] : [];
    });
  };
  const banProtectList = (li, team) => {
    const res = resultOf(li);
    if (!res) return [];
    const manual = (res.banProtect || {})[team] || [];
    const off = (res.banProtectOff || {})[team] || [];
    const out = manual.map((champ) => ({ champ, otpOf: null }));
    otpProtects(li, team).forEach((o) => {
      if (!off.includes(o.champ) && !out.some((x) => x.champ === o.champ)) out.push(o);
    });
    return out;
  };
  const updateBanProtect = async (li, team, list, offList) => {
    const res = resultOf(li);
    await saveLobby(li, {
      ...res,
      banProtect: { ...(res.banProtect || { A: [], B: [] }), [team]: list },
      banProtectOff: { ...(res.banProtectOff || { A: [], B: [] }), [team]: offList },
    });
  };
  const addBanProtect = (li, team, champion) => {
    const res = resultOf(li);
    const champ = champCanonical(champion.trim());
    if (!champ || !res) return;
    const cur = (res.banProtect || {})[team] || [];
    const off = (res.banProtectOff || {})[team] || [];
    if (cur.includes(champ) && !off.includes(champ)) return;
    updateBanProtect(li, team, cur.includes(champ) ? cur : [...cur, champ], off.filter((c) => c !== champ));
  };
  const removeBanProtect = (li, team, champion) => {
    const res = resultOf(li);
    if (!res) return;
    const cur = (res.banProtect || {})[team] || [];
    const off = (res.banProtectOff || {})[team] || [];
    const fromOtp = otpProtects(li, team).some((o) => o.champ === champion);
    updateBanProtect(li, team, cur.filter((c) => c !== champion), fromOtp && !off.includes(champion) ? [...off, champion] : off);
  };

  // html2canvas動的ロード(Tesseract.jsと同じ遅延ロードパターン)
  const html2canvasPromiseRef = useRef(null);
  const loadHtml2Canvas = () => {
    if (window.html2canvas) return Promise.resolve(window.html2canvas);
    if (html2canvasPromiseRef.current) return html2canvasPromiseRef.current;
    html2canvasPromiseRef.current = new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";
      s.onload = () => res(window.html2canvas);
      s.onerror = () => rej(new Error(t("shell.041")));
      document.head.appendChild(s);
    });
    return html2canvasPromiseRef.current;
  };

  const [imgCopyBusy, setImgCopyBusy] = useState(false);
  const copyBalanceImage = async (node) => {
    if (!node) return;
    setImgCopyBusy(true);
    try {
      const html2canvas = await loadHtml2Canvas();
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const bg = getComputedStyle(document.documentElement).getPropertyValue("--cs-surface").trim() || "#FFFFFF";
      const canvas = await html2canvas(node, { backgroundColor: bg, scale: 2 });
      const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
      if (!blob) throw new Error(t("shell.042"));
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        themedAlert(t("shell.043"));
      } catch {
        // クリップボード非対応環境: ダウンロードにフォールバック
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = "team-balance.png"; a.click();
        URL.revokeObjectURL(url);
        themedAlert(t("shell.044"));
      }
    } catch (e) {
      themedAlert(t("shell.045") + " " + (e.message || e));
    } finally {
      setImgCopyBusy(false);
    }
  };

  // 休みと調整枠は排他: 片方をONにするともう片方は解除
  // 自分の状態を触る操作は「出欠ボード」の未回答判定(respondedAt)も更新する
  const toggleRest = async (id) => {
    await updatePlayer(id, (p) => (p.status === "rest" ? { ...p, status: "active", respondedAt: Date.now() } : { ...p, status: "rest", adjust: false, respondedAt: Date.now() }));
  };
  const toggleAdjust = async (id) => {
    await updatePlayer(id, (p) => (p.adjust ? { ...p, adjust: false, respondedAt: Date.now() } : { ...p, adjust: true, status: "active", respondedAt: Date.now() }));
  };
  // 出欠ボードの3択(参加する/調整枠/休み)から状態を一括で確定させる
  const setParticipation = async (id, mode) => {
    await updatePlayer(id, (p) => ({ ...p, status: mode === "rest" ? "rest" : "active", adjust: mode === "adjust", respondedAt: Date.now() }));
  };
  // オブザーバータグの付け外し(管理者のみ)。VSオブザーバーの編成で片方のチームに固める選手の目印
  const toggleObserver = async (id) => {
    const p = players.find((x) => x.id === id);
    if (!p) return;
    const on = !p.observer;
    if (!(await requireAdminPass(t(on ? "observer.004" : "observer.005", { name: p.name })))) return;
    await updatePlayer(id, (x) => {
      const np = { ...x };
      if (on) np.observer = true; else delete np.observer;
      return np;
    });
  };
  const saveMyAvailability = async (id, form) => {
    await updatePlayer(id, (p) => ({ ...p, availFrom: form.from.trim(), availTo: form.to.trim(), memo: form.memo.trim(), respondedAt: Date.now() }));
  };

  const setAllInactive = async (flag) => {
    if (!(await requireAdminPass(t("shell.079", { status: flag ? t("shell.046") : t("shell.047") })))) return;
    await updateAllPlayers((list) => list.map((p) => ({ ...p, status: flag ? "rest" : "active" })));
  };

  const restoreLocalBackup = async () => {
    try {
      const gens = JSON.parse(localStorage.getItem("crl-backup-gens") || "[]");
      const latest = localStorage.getItem("crl-backup");
      if (!latest && !gens.length) { setIoMsg(t("shell.048")); return; }
      const opts = [latest && { label: t("shell.049"), data: latest }, ...gens.map((g, i) => ({ label: t("shell.080", { n: i + 1, date: new Date(g.savedAt).toLocaleString(dateLocale()) }), data: g.data }))].filter(Boolean);
      const pick = await themedPrompt([t("shell.081"), ...opts.map((o, i) => `${i}: ${o.label}`)].join("\n"), { defaultValue: "0" });
      if (pick === null) return;
      const sel = opts[Number(pick)] || opts[0];
      setIoText(sel.data);
      setIoMsg(t("shell.050"));
    } catch { setIoMsg(t("shell.051")); }
  };

  const importData = async () => {
    let d = null, nodes = null;
    try { d = JSON.parse(ioText); nodes = backupToNodes(d); } catch {}
    if (!nodes) { setIoMsg(t("shell.054")); return; }
    if (!(await requireAdminPass(t("shell.052")))) return;
    // 上書き前に中身を見せる(取り違えたファイルでの全上書きを防ぐ)
    const sm = backupSummary(d);
    const lines = [
      t("handover.001", { date: sm.date }),
      t("handover.002", { players: sm.players, matches: sm.matches }),
      sm.full ? t("handover.003", { requests: sm.requests, rankRequests: sm.rankRequests }) : t("handover.004"),
    ];
    if (!(await themedConfirm([t("handover.005"), "", ...lines].join("\n")))) return;
    try {
      setPlayers(d.players.map(migratePlayer));
      setMatches(d.matches);
      setCustomChamps(nodes.champions);
      await writeBackupNodes(getDb(), nodes);
      setIoMsg(t("shell.053"));
    } catch (e) {
      console.error(e);
      setIoMsg(t("shell.054"));
    }
  };

  // 引継ぎ用HTML: 接続先とPASSを空にしたコピー。開くと初期設定画面(SetupScreen)になる
  const downloadHandoverHtml = async () => {
    if (!(await requireAdminPass(t("handover.013")))) return;
    const html = buildConfiguredHtml({}, { adminPass: "", viewPass: "" });
    if (!html) { await themedAlert(t("handover.014")); return; }
    downloadText(html, "crl-handover.html", "text/html");
  };

  // 移転先URLの設定/取消(管理者PASS要・全端末共有)。設定するとこのサイトは移転案内だけになる
  const editMovedTo = async () => {
    if (!(await requireAdminPass(t("handover.015")))) return;
    const v = await themedPrompt(t("handover.016"), { defaultValue: settings.movedTo || "https://" });
    if (v === null) return;
    const url = v.trim() === "https://" ? "" : v.trim();
    if (url && !/^https?:\/\/\S+$/.test(url)) { await themedAlert(t("handover.017")); return; }
    if (url && !(await themedConfirm(t("handover.018", { url })))) return;
    const next = { ...settings, movedTo: url };
    setSettings(next);
    await saveShared("settings", next);
  };

  const startEditMatch = (m) => {
    setEditMatchId(m.id);
    setEditMatchForm({
      entries: m.entries.map((e) => ({ ...e })),
      winner: m.winner,
      kda: JSON.parse(JSON.stringify(m.kda || {})),
    });
    setEditMatchError("");
  };
  const setEditEntryField = (idx, field, value) =>
    setEditMatchForm({ ...editMatchForm, entries: editMatchForm.entries.map((e, i) => (i === idx ? { ...e, [field]: value } : e)) });
  const setEditKda = (playerId, field, value) =>
    setEditMatchForm({ ...editMatchForm, kda: { ...editMatchForm.kda, [playerId]: { ...editMatchForm.kda[playerId], [field]: Math.max(0, Math.min(100, Number(value))) } } });
  // 選手の入れ替え(誤登録の修正用)。KDA記録も新しいplayerIdへ引き継ぐ
  const setEntryPlayer = (idx, newPlayerId) => {
    const oldEntry = editMatchForm.entries[idx];
    const oldId = oldEntry.playerId;
    const nextEntries = editMatchForm.entries.map((e, i) => (i === idx ? { ...e, playerId: newPlayerId } : e));
    const nextKda = { ...editMatchForm.kda };
    if (oldId !== newPlayerId) {
      nextKda[newPlayerId] = editMatchForm.kda[oldId] || {};
      delete nextKda[oldId];
    }
    setEditMatchForm({ ...editMatchForm, entries: nextEntries, kda: nextKda });
  };

  const saveMatchEdit = async () => {
    const ids = editMatchForm.entries.map((e) => e.playerId);
    if (new Set(ids).size !== ids.length) { setEditMatchError(t("shell.055")); return; }
    const entryErrs = matchEntryErrors(editMatchForm.entries);
    if (entryErrs.length) { setEditMatchError(entryErrs.join(" / ")); return; }
    const orig = matches.find((m) => m.id === editMatchId);
    if (!orig) return;
    if (!(await confirmChampNames(editMatchForm.entries))) return;
    if (!(await requireAdminPass(orig.status === "approved" ? t("shell.056") : t("shell.057")))) return;
    // ダイアログの間に他端末で承認・削除されていることがあるので取り直す
    const latest = matchesRef.current.find((m) => m.id === editMatchId);
    if (!latest) { setEditMatchId(null); setEditMatchForm(null); await themedAlert(t("shell.016")); return; }
    const updated = { ...latest, entries: editMatchForm.entries.map((e) => ({ ...e, champion: champCanonical(e.champion) })), winner: editMatchForm.winner, kda: editMatchForm.kda };
    const nextMatches = matchesRef.current.map((m) => (m.id === editMatchId ? updated : m));
    if (latest.status === "approved") {
      // レート反映済み試合の修正は全再計算が必要
      await updateAllPlayers((list) => recomputeAll(list, nextMatches));
    }
    setMatches(nextMatches);
    await saveMatch(updated);
    setEditMatchId(null); setEditMatchForm(null);
  };

  // 固定の変更で作り直しが必要な試合の結果だけ消す(第1試合が変われば第2試合の候補も変わるので両方)
  const pinClearPatch = (prevPrefs, nextPrefs) => {
    const cl = pinChangeClears(prevPrefs || {}, nextPrefs);
    return cl.match1 ? { balance: null, balance2: null } : cl.match2 ? { balance2: null } : {};
  };
  const setPref = async (playerId, patch) => {
    const cur = (session.prefs || {})[playerId] || { team: "AUTO", roles: [] };
    const nextPrefs = { ...(session.prefs || {}), [playerId]: { ...cur, ...patch } };
    const next = { ...session, prefs: nextPrefs, ...pinClearPatch(session.prefs, nextPrefs) };
    setSession(next);
    await saveSession(next);
  };
  // 複数選手のprefsを1回のsession更新で書き込む(対面指定など。連続setPrefのstale競合を防ぐ)
  const setPrefsBatch = async (patches) => { // patches: { [playerId]: patch }
    const nextPrefs = { ...(session.prefs || {}) };
    Object.entries(patches).forEach(([pid, patch]) => {
      const cur = nextPrefs[pid] || { team: "AUTO", roles: [] };
      nextPrefs[pid] = { ...cur, ...patch };
    });
    const next = { ...session, prefs: nextPrefs, ...pinClearPatch(session.prefs, nextPrefs) };
    setSession(next);
    await saveSession(next);
  };
  const clearRoster = async () => {
    const next = { roster: [], prefs: {}, resetAt: session.resetAt || 0, balance: null, balance2: null };
    setSession(next);
    await saveSession(next);
  };

  const todayCounts = useMemo(() => {
    const now = new Date();
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const cutoff = Math.max(dayStart, session.resetAt || 0);
    const counts = {};
    matches.forEach((m) => {
      // 報告時点で加算(承認待ち含む)。却下/削除された試合はDB上に残らないため自動的に減算される
      if (m.timestamp < cutoff) return;
      m.entries.forEach((e) => { counts[e.playerId] = (counts[e.playerId] || 0) + 1; });
    });
    return counts;
  }, [matches, session.resetAt]);

  // 参加待機列: アクティブな選手を「本日の参加回数が少ない順」に並べたもの(①選手管理タブで常時表示・表示順は閲覧用)
  const activePlayersByQueue = useMemo(() => {
    return players.filter((p) => p.status !== "rest")
      .sort((a, b) => (todayCounts[a.id] || 0) - (todayCounts[b.id] || 0));
  }, [players, todayCounts]);

  // ハイライト対象(初期候補10人): 実際の自動選出(pickSeatsFairly)と同一ロジックで算出。
  // 参加回数が同数の場合は登録順ではなく希望ロールのカバレッジを優先するため、表示順(上記)とは一致しないことがある
  const initialSeatIds = useMemo(() => {
    const pool = poolForMatch(players, session.prefs, 1, []);
    const locked = pool.filter((p) => isPinnedFor((session.prefs || {})[p.id], 1)).slice(0, 10);
    const rest = pool.filter((p) => !locked.includes(p));
    return new Set([...locked, ...pickSeatsFairly(rest, 10 - locked.length, todayCounts, locked)].map((p) => p.id));
  }, [players, todayCounts, session.prefs]);

  const resetTodayCount = async () => {
    if (!(await themedConfirm(t("shell.058")))) return;
    const next = { ...session, resetAt: Date.now() };
    setSession(next);
    await saveSession(next);
  };


  // 編成確定直後に格差マッチアップを通知する。
  // prevRoles を渡した場合は「新たに増えたレーンがある場合のみ」表示する
  // (タップ入替のたびに毎回モーダルが出るのを防ぐため)。
  const notifyMatchupGaps = async (result, prevRoles = null, label = "") => {
    const gaps = matchupGaps(result, players, matchupThreshold);
    if (!gaps.length) return;
    if (prevRoles && gaps.every((g) => prevRoles.has(g.role))) return;
    const lines = gaps.map((g) => t("balance.074", {
      role: g.role, hi: g.hiName, lo: g.loName,
      hiMu: g.hiMu.toFixed(1), loMu: g.loMu.toFixed(1), diff: g.diff.toFixed(1),
    }));
    const names = gaps.flatMap((g) => [g.role, g.aName, g.bName]);
    // 格差レーン数が警告ラインに達したら「合意があれば問題ない」ではなく組み直しを推奨する
    const footer = gaps.length >= matchupLaneLimit
      ? t("balance.097", { n: gaps.length, k: matchupLaneLimit })
      : t("balance.076");
    await themedAlert([...(label ? [label] : []), t("balance.075"), "", ...lines, "", footer].join("\n"), names, { nowrap: true });
  };

  // 対面レート格差の警告しきい値を変更する(管理者PASS要・全端末共有)。
  const editMatchupThreshold = async () => {
    if (!(await requireAdminPass(t("balance.080")))) return;
    const v = await themedPrompt(t("balance.081", { min: MATCHUP_WARN_MIN, max: MATCHUP_WARN_MAX }), {
      defaultValue: String(matchupThreshold),
    });
    if (v === null) return; // キャンセル
    const n = Number(String(v).trim());
    if (!Number.isFinite(n) || n < MATCHUP_WARN_MIN || n > MATCHUP_WARN_MAX) {
      await themedAlert(t("balance.082", { min: MATCHUP_WARN_MIN, max: MATCHUP_WARN_MAX }));
      return;
    }
    const next = { ...settings, matchupWarnThreshold: clampMatchupWarn(n) };
    setSettings(next);
    await saveShared("settings", next);
  };

  // 組み直し推奨とする格差レーン数を変更する(管理者PASS要・全端末共有)。
  const editMatchupLaneLimit = async () => {
    if (!(await requireAdminPass(t("balance.094")))) return;
    const v = await themedPrompt(t("balance.095", { min: MATCHUP_LANES_MIN, max: MATCHUP_LANES_MAX }), {
      defaultValue: String(matchupLaneLimit),
    });
    if (v === null) return; // キャンセル
    const n = Number(String(v).trim());
    if (!Number.isInteger(n) || n < MATCHUP_LANES_MIN || n > MATCHUP_LANES_MAX) {
      await themedAlert(t("balance.096", { min: MATCHUP_LANES_MIN, max: MATCHUP_LANES_MAX }));
      return;
    }
    const next = { ...settings, matchupWarnLanes: clampMatchupLanes(n) };
    setSettings(next);
    await saveShared("settings", next);
  };

  // チームA/B配列から差分指標(diff/laneDiff/prefHits/ngHits)を再計算する共通処理。
  // タップ入替・選手交代の両方から呼ばれる。
  const recalcResult = (teamA, teamB) => {
    // 表示値(0.1pt単位の整数)で計算し、表示の「計」「レート差」と一致させる
    const sum = (arr) => sumTenths(arr.map((x) => x.mu));
    const laneOf = (arr) => { const m = {}; arr.forEach((x) => { m[x.role] = toTenths(x.mu); }); return m; };
    const laneA = laneOf(teamA), laneB = laneOf(teamB);
    const laneDiff = ROLES.reduce((s, r) => s + (laneA[r] != null && laneB[r] != null ? Math.abs(laneA[r] - laneB[r]) : 0), 0) / 10;
    const prefHits = [...teamA, ...teamB].filter((x) => x.wanted).length;
    const ngHits = [...teamA, ...teamB].filter((x) => x.isNg).length;
    return { teamA, teamB, diff: Math.abs(sum(teamA) - sum(teamB)) / 10, laneDiff, prefHits, ngHits, manual: true };
  };
  const buildSlot = (p, role) => ({
    id: p.id, name: p.name, role,
    mu: p.roles[role].mu,
    wanted: !!(p.prefRoles || []).includes(role),
    isNg: !!(p.ngRoles || []).includes(role),
  });

  // VSオブザーバーの編成で、team の枠の outP を inP に替えるとオブザーバー側に一般の選手が増える時の注意書き(確認に添える)
  const observerMixNote = (res, team, outP, inP) =>
    (res.vsObserver?.side === team && isObserver(outP) && !isObserver(inP) ? [t("observer.023")] : []);

  // チーム分け結果のスロット(チーム×ロール)間で選手を入替える(手動微調整)。
  // ロールは各スロットに固定のまま、そこに座る選手だけが入れ替わる。
  const handleSlotTap = async (li, team, idx) => {
    // 入替は同じ試合の中だけ。別の試合の枠をタップしたら選び直し
    if (!swapSel || swapSel.li !== li) { setSwapSel({ li, team, idx }); setSubPickerOpen(false); return; }
    if (swapSel.team === team && swapSel.idx === idx) { setSwapSel(null); setSubPickerOpen(false); return; }

    const res = resultOf(li);
    const teamA = [...res.teamA], teamB = [...res.teamB];
    const arrOf = (team) => (team === "A" ? teamA : teamB);
    const slotA = arrOf(swapSel.team)[swapSel.idx];
    const slotB = arrOf(team)[idx];
    const roleA = slotA.role, roleB = slotB.role;
    const pA = players.find((x) => x.id === slotA.id);
    const pB = players.find((x) => x.id === slotB.id);
    if (!pA || !pB) { setSwapSel(null); return; }

    // NGロールへの入替は絶対に許可しない(自動編成と同じ方針をタップ入替にも適用)
    const pAWouldBeNg = (pA.ngRoles || []).includes(roleB);
    const pBWouldBeNg = (pB.ngRoles || []).includes(roleA);
    if (pAWouldBeNg || pBWouldBeNg) {
      const ngName = pAWouldBeNg ? pA.name : pB.name;
      const ngRole = pAWouldBeNg ? roleB : roleA;
      themedAlert(t("shell.082", { name: ngName, role: ngRole }), [ngName, ngRole]);
      setSwapSel(null);
      return;
    }

    // 暴発防止の確認ダイアログ(NGブロック判定より後・実際の入替処理より前)
    const mixNote = swapSel.team === team ? [] : [...observerMixNote(res, swapSel.team, pA, pB), ...observerMixNote(res, team, pB, pA)];
    if (!(await themedConfirm([t("shell.083", { name1: pA.name, role1: roleA, name2: pB.name, role2: roleB }), ...mixNote].join("\n"), [pA.name, pB.name]))) {
      setSwapSel(null);
      return;
    }

    const prevRoles = new Set(matchupGaps(res, players, matchupThreshold).map((g) => g.role));

    arrOf(swapSel.team)[swapSel.idx] = buildSlot(pB, roleA);
    arrOf(team)[idx] = buildSlot(pA, roleB);

    const result = { ...res, ...recalcResult(teamA, teamB) };
    setSwapSel(null);
    await saveLobby(li, result);
    await notifyMatchupGaps(result, prevRoles, balanceResult2 ? t("balance.103", { n: li + 1 }) : "");
  };

  // 選手交代: 選択中のスロットに、どちらの試合にも入っていない選手を投入する。
  // 交代元はチームから抜けるがrosterからは外さない(待機扱いに戻る)。
  const handleSubstitute = async (candidateId) => {
    if (!swapSel) return;
    const li = swapSel.li;
    const res = resultOf(li);
    if (!res) return;
    const teamA = [...res.teamA], teamB = [...res.teamB];
    const arrOf = (team) => (team === "A" ? teamA : teamB);
    const slot = arrOf(swapSel.team)[swapSel.idx];
    const role = slot.role;
    const outPlayer = players.find((x) => x.id === slot.id);
    const inPlayer = players.find((x) => x.id === candidateId);
    if (!inPlayer) return;

    if ((inPlayer.ngRoles || []).includes(role)) {
      themedAlert(t("shell.085", { name: inPlayer.name, role }), [inPlayer.name, role]);
      return;
    }
    if (!(await themedConfirm([t("shell.084", { out: outPlayer ? outPlayer.name : "-", in: inPlayer.name, role }), ...observerMixNote(res, swapSel.team, outPlayer, inPlayer)].join("\n"), [outPlayer ? outPlayer.name : "", inPlayer.name, role]))) return;
    if (!(await requireAdminPass(t("balance.059")))) return;

    const prevRoles = new Set(matchupGaps(res, players, matchupThreshold).map((g) => g.role));

    arrOf(swapSel.team)[swapSel.idx] = buildSlot(inPlayer, role);
    const result = { ...res, ...recalcResult(teamA, teamB) };
    setSwapSel(null);
    setSubPickerOpen(false);
    const nextRoster = session.roster.includes(candidateId) ? session.roster : [...session.roster, candidateId];
    await saveLobby(li, result, { roster: nextRoster });
    await notifyMatchupGaps(result, prevRoles, balanceResult2 ? t("balance.103", { n: li + 1 }) : "");
  };

  // 登録済み全メンバーから直接10人を自動選出してチーム編成まで一括実行。
  // 調整枠は「アクティブ不足時」に加え「レート差が大きい場合」にも入替投入される
  const AUTO_DIFF_THRESHOLD = 12; // このpt差を超えたら調整枠での改善を試みる
  const autoAssignAll = async () => {
    if (!(await requireAdminPass(t("balance.004")))) return;
    // 第2試合に固定した人は第1試合に入れない
    const pool = poolForMatch(players, session.prefs, 1, []);
    if (pool.length < 2) { themedAlert(t("shell.059")); return; }

    const prefOf = (id) => (session.prefs || {})[id] || { team: "AUTO" };
    const isLocked = (p) => isPinnedFor(prefOf(p.id), 1);
    const lockedPlayers = pool.filter(isLocked);
    if (!(await checkPins(pool, [1]))) return;

    const toChosen = (ps) => ps.map((p) => {
      const pref = isLocked(p) ? prefOf(p.id) : {};
      return {
        id: p.id, name: p.name, roles: p.roles,
        lockedTeam: pref.team && pref.team !== "AUTO" ? pref.team : null,
        lockedRole: pref.role && pref.role !== "AUTO" ? pref.role : null,
        prefRoles: p.prefRoles || [], ngRoles: p.ngRoles || [],
      };
    });

    const restPool = pool.filter((p) => !lockedPlayers.some((l) => l.id === p.id));
    let seated = [...lockedPlayers, ...pickSeatsFairly(restPool, 10 - lockedPlayers.length, todayCounts, lockedPlayers)];
    const split = (ps) => bestBalancedSplit(toChosen(ps), matchupThreshold, matchupLaneLimit);
    let result = split(seated);

    // 選出した10人の組み合わせではNG制約等により割当不能な場合、
    // その10人に固執せず、参加回数の多い人から順に1人ずつ他の候補と入替えて再試行する。
    // (参加回数が少ない人を優先的に外す=不公平になるのを避けるため、多い人から外す。
    //  固定選手はチーム/レーン指定の意図を壊さないよう除外対象から外す)
    if (!result) {
      const notSeated = pool.filter((p) => !seated.some((s) => s.id === p.id));
      const outOrder = [...seated]
        .filter((p) => !lockedPlayers.some((l) => l.id === p.id))
        .sort((a, b) => (todayCounts[b.id] || 0) - (todayCounts[a.id] || 0));
      outer: for (const out of outOrder) {
        for (const cand of notSeated) {
          const trial = seated.map((s) => (s.id === out.id ? cand : s));
          const r = split(trial);
          if (r) { seated = trial; result = r; break outer; }
        }
      }
      if (!result) {
        themedAlert(t("shell.060"));
        return;
      }
    }

    // レート差が閾値超なら、調整枠との入替で改善を反復探索
    // (NG違反数を悪化させる入替は採用しない。あくまでNG回避が最優先という設計を、
    //  この調整ループでも一貫させるため。固定選手は入替候補から除外)
    if (result) {
      let adjustBench = pool.filter((p) => p.adjust && !seated.some((s) => s.id === p.id));
      let guard = 0;
      while (result.diff > AUTO_DIFF_THRESHOLD && adjustBench.length && guard < 5) {
        guard++;
        // 外す候補: 出場中で参加回数が多い順に上位3人(公平性維持)、調整枠自身も外し候補
        const outCandidates = [...seated]
          .filter((p) => !lockedPlayers.some((l) => l.id === p.id))
          .sort((a, b) => (todayCounts[b.id] || 0) - (todayCounts[a.id] || 0))
          .slice(0, 3);
        let bestSwap = null;
        for (const out of outCandidates) {
          for (const inn of adjustBench) {
            const cand = seated.filter((s) => s.id !== out.id).concat(inn);
            const r2 = split(cand);
            if (!r2) continue;
            if (r2.ngHits > result.ngHits) continue; // NG違反を悪化させる入替は候補から除外
            if (r2.gapOver > result.gapOver) continue; // 組み直し推奨ラインの格差を生む入替も除外
            // 比較優先順位: ①NG違反数(少ない方) → ②レート差(小さい方)
            if (!bestSwap || r2.ngHits < bestSwap.r.ngHits || (r2.ngHits === bestSwap.r.ngHits && r2.diff < bestSwap.r.diff)) {
              bestSwap = { out, inn, r: r2, cand };
            }
          }
        }
        if (bestSwap && (bestSwap.r.ngHits < result.ngHits || bestSwap.r.diff < result.diff - 1)) {
          seated = bestSwap.cand;
          result = bestSwap.r;
          adjustBench = pool.filter((p) => p.adjust && !seated.some((s) => s.id === p.id));
        } else break;
      }
    }

    setBalanceResult(result);
    setBalanceResult2(null);
    const nextSession = { ...session, roster: seated.map((p) => p.id), resetAt: session.resetAt || 0, balance: result || null, balance2: null };
    setSession(nextSession);
    await saveSession(nextSession);
    await notifyMatchupGaps(result);
  };
  const pinIssueText = (e) => (e.code === "tooMany" ? t("balance.062")
    : e.code === "laneDup" ? t("balance.061", { team: sideLabel(e.team), role: e.role })
      : e.code === "teamOver" ? t("balance.113", { team: sideLabel(e.team), n: e.n })
        : t("balance.114", { role: e.role, n: e.n }));
  // 試合 matchList の固定に組めない指定があれば原因を表示して false(汎用の「割当不能」にしないため)
  const checkPins = async (pool, matchList) => {
    const prefOf = (p) => (session.prefs || {})[p.id] || {};
    const errs = matchList.flatMap((m) => pinIssues(pool, prefOf, m));
    if (!errs.length) return true;
    const withMatch = matchList.length > 1 || matchList[0] === 2;
    await themedAlert(errs.map((e) => (withMatch ? `${t("balance.103", { n: e.match })}: ` : "") + pinIssueText(e)).join("\n"));
    return false;
  };
  // VSオブザーバーが組めない理由(planVsObserver の戻り値)を文言にする
  const observerIssueText = (e) => {
    const list = (arr) => (arr || []).join(midDot().trim());
    const names = list(e.names), team = e.team && sideLabel(e.team);
    if (e.code === "noObserver") return t("observer.011");
    if (e.code === "fewGeneral") return t("observer.012", { need: e.need, n: e.n });
    if (e.code === "observerWrongSide") return t("observer.013", { names, team });
    if (e.code === "generalWrongSide") return t("observer.014", { names, team, max: e.max });
    if (e.code === "observerPinOver") return t("observer.015", { n: e.n });
    if (e.code === "generalPinOver") return t("observer.016", { n: e.n, max: e.max });
    if (e.code === "pins") return e.issues.map(pinIssueText).join("\n");
    if (e.code === "pinBlocked") return t("observer.017", { names });
    if (e.shortage) return t(e.code === "observerRoles" ? "observer.018" : "observer.022", { roles: list(e.shortage.roles), n: e.shortage.n });
    if (e.overlap) return t(e.overlap.roles.length ? "observer.019" : "observer.020", { names: list(e.overlap.names), roles: list(e.overlap.roles) });
    return t("shell.060");
  };
  // VSオブザーバー: 片方のチームをオブザーバーで固めた第1試合を組む(計算は vsObserver.js)。
  // 5人未満なら一般の選手で補う。5人以上いてもNGレーンで埋められない時は、理由を見せて補うかを確認する
  const autoAssignObserver = async () => {
    if (!(await requireAdminPass(t("observer.008")))) return;
    const pool = poolForMatch(players, session.prefs, 1, []);
    const build = (fill) => planVsObserver({
      pool, prefOf: (p) => (session.prefs || {})[p.id] || {}, side: observerSide, counts: todayCounts,
      gapTh: matchupThreshold, laneLimit: matchupLaneLimit, fill,
    });
    let plan = build(false);
    if (plan.code === "observerRoles") {
      const reason = observerIssueText(plan);
      const filled = build(true);
      if (!filled.ok) { await themedAlert([...new Set([reason, observerIssueText(filled)])].join("\n")); return; }
      if (!(await themedConfirm([reason, "", t("observer.021", { n: 5 - filled.observers })].join("\n")))) return;
      plan = filled;
    }
    if (!plan.ok) { await themedAlert(observerIssueText(plan)); return; }
    setSwapSel(null);
    setBalanceResult(plan.result);
    setBalanceResult2(null);
    const nextSession = { ...session, roster: plan.seated.map((p) => p.id), resetAt: session.resetAt || 0, balance: plan.result, balance2: null };
    setSession(nextSession);
    await saveSession(nextSession);
    await notifyMatchupGaps(plan.result);
  };
  // 2試合同時の自動編成: 参加回数の少ない順に20人を選び、卓の分け方(実力順/混ぜる)で10人ずつに分けてから、
  // 各卓を1試合のときと同じ方法でチーム分けする。レーン固定・対面指定(事前固定)は使わない
  const autoAssignTwo = async () => {
    if (!(await requireAdminPass(t("balance.098")))) return;
    const pool = players.filter((p) => p.status !== "rest");
    if (pool.length < 20) { themedAlert(t("balance.099", { n: pool.length })); return; }
    // 第1試合・第2試合に固定した人は、必ず選んでその試合の卓に固定どおりに置く
    const prefOf = (id) => (session.prefs || {})[id] || {};
    const pinOf = (p) => (isPinnedFor(prefOf(p.id), 1) ? 1 : isPinnedFor(prefOf(p.id), 2) ? 2 : null);
    const pinned = pool.filter(pinOf);
    if (!(await checkPins(pool, [1, 2]))) return;
    const toChosen = (ps) => ps.map((p) => {
      const pref = pinOf(p) ? prefOf(p.id) : {};
      return {
        id: p.id, name: p.name, roles: p.roles,
        lockedTeam: pref.team && pref.team !== "AUTO" ? pref.team : null,
        lockedRole: pref.role && pref.role !== "AUTO" ? pref.role : null,
        prefRoles: p.prefRoles || [], ngRoles: p.ngRoles || [],
      };
    });
    const split = (ps) => bestBalancedSplit(toChosen(ps), matchupThreshold, matchupLaneLimit);
    const ratingOf = (p) => repRating(p).mu;
    const free = pool.filter((p) => !pinOf(p));
    const seated = [...pinned, ...pickSeatsFairly(free, 20 - pinned.length, todayCounts, pinned)];
    let [l1, l2] = splitWithPins(seated, lobbyMode, ratingOf, pinOf);
    let r1 = split(l1), r2 = split(l2);
    // NGレーン等でどちらかの卓が組めなければ、レートの近い2人を卓の間で入れ替えて再試行(方針を崩しにくい順・固定した人は動かさない)
    if (!r1 || !r2) {
      for (const [a, b] of lobbySwapCandidates(l1, l2, ratingOf).filter(([a, b]) => !pinOf(a) && !pinOf(b)).slice(0, 15)) {
        const n1 = l1.map((x) => (x.id === a.id ? b : x)), n2 = l2.map((x) => (x.id === b.id ? a : x));
        const s1 = split(n1), s2 = split(n2);
        if (s1 && s2) { l1 = n1; l2 = n2; r1 = s1; r2 = s2; break; }
      }
    }
    if (!r1 || !r2) { themedAlert(t("shell.060")); return; }
    const res1 = { ...r1, lobbyMode }, res2 = { ...r2, lobbyMode };
    setSwapSel(null);
    setBalanceResult(res1);
    setBalanceResult2(res2);
    const nextSession = { ...session, roster: seated.map((p) => p.id), resetAt: session.resetAt || 0, balance: res1, balance2: res2 };
    setSession(nextSession);
    await saveSession(nextSession);
    await notifyMatchupGaps(res1, null, t("balance.103", { n: 1 }));
    await notifyMatchupGaps(res2, null, t("balance.103", { n: 2 }));
  };
  // 第1試合を組んだ後、そのメンバーを除いた出席者から10人を選んで第2試合を編成する(作り直しも同じ)。
  // 選び方・NGで組めない時の入替は1試合の全自動編成と同じ。レーン固定・対面指定は使わない
  const autoAssignNext = async () => {
    if (!balanceResult || !balanceResult.teamA) return;
    if (!(await requireAdminPass(t(balanceResult2 ? "balance.109" : "balance.107")))) return;
    // 第1試合の出場者・第1試合に固定した人を除いた出席者から選ぶ。第2試合に固定した人は必ず入れ、固定どおりに置く
    const pool = poolForMatch(players, session.prefs, 2, [balanceResult]);
    if (pool.length < 10) { themedAlert(t("balance.108", { n: pool.length })); return; }
    const prefOf = (id) => (session.prefs || {})[id] || {};
    const locked = pool.filter((p) => isPinnedFor(prefOf(p.id), 2));
    if (!(await checkPins(pool, [2]))) return;
    const isLocked = (p) => locked.some((l) => l.id === p.id);
    const toChosen = (ps) => ps.map((p) => {
      const pref = isLocked(p) ? prefOf(p.id) : {};
      return {
        id: p.id, name: p.name, roles: p.roles,
        lockedTeam: pref.team && pref.team !== "AUTO" ? pref.team : null,
        lockedRole: pref.role && pref.role !== "AUTO" ? pref.role : null,
        prefRoles: p.prefRoles || [], ngRoles: p.ngRoles || [],
      };
    });
    const split = (ps) => bestBalancedSplit(toChosen(ps), matchupThreshold, matchupLaneLimit);
    const restPool = pool.filter((p) => !isLocked(p));
    let seated = [...locked, ...pickSeatsFairly(restPool, 10 - locked.length, todayCounts, locked)];
    let result = split(seated);
    if (!result) {
      // 参加回数の多い人から順に、選ばれなかった人と1人ずつ入れ替えて再試行(固定した人は外さない・試行数は上限あり)
      const notSeated = pool.filter((p) => !seated.some((x) => x.id === p.id));
      const outOrder = [...seated].filter((p) => !isLocked(p)).sort((a, b) => (todayCounts[b.id] || 0) - (todayCounts[a.id] || 0));
      let tries = 0;
      outer: for (const out of outOrder) {
        for (const cand of notSeated) {
          if (++tries > 30) break outer;
          const trial = seated.map((x) => (x.id === out.id ? cand : x));
          const r = split(trial);
          if (r) { seated = trial; result = r; break outer; }
        }
      }
    }
    if (!result) { themedAlert(t("shell.060")); return; }
    setSwapSel(null);
    const roster = [...new Set([...session.roster, ...seated.map((p) => p.id)])];
    await saveLobby(1, result, { roster });
    await notifyMatchupGaps(result, null, t("balance.103", { n: 2 }));
  };
  // 段階①: 状態(アクティブ優先、調整枠は不足分のみ) → 参加回数(本日)が少ない順に自動選出
  const seating = useMemo(() => {
    const roster = session.roster.map((id) => players.find((p) => p.id === id)).filter(Boolean);
    const forceSeat = roster.filter((p) => (session.prefs || {})[p.id]?.force === "seat").map((p) => p.id);
    const forceBench = new Set(roster.filter((p) => (session.prefs || {})[p.id]?.force === "bench").map((p) => p.id));
    const free = roster.filter((p) => !forceSeat.includes(p.id) && !forceBench.has(p.id));
    const forceSeatPlayers = roster.filter((p) => forceSeat.includes(p.id));
    const remain = Math.max(0, 10 - forceSeat.length);
    const autoSeat = pickSeatsFairly(free, remain, todayCounts, forceSeatPlayers).map((p) => p.id);
    const seatedIds = [...forceSeat, ...autoSeat];
    const benchIds = roster.map((p) => p.id).filter((id) => !seatedIds.includes(id));
    return { seatedIds, benchIds, overflow: forceSeat.length > 10 };
  }, [session, players, todayCounts]);

  const leaderboard = useMemo(() => {
    const rated = players.map((p) => {
      const role = boardRole === "MAIN" ? mainRoleOf(p) : boardRole;
      const r = p.roles[role];
      const roleGames = p.kdaHistory.filter((h) => h.role === role);
      const roleWins = roleGames.filter((h) => h.won).length;
      const roleLosses = roleGames.length - roleWins;
      return {
        ...p, _mu: r.mu, _sigma: r.sigma, _role: role,
        _wins: roleWins, _losses: roleLosses, _prov: roleGames.length < 3,
      };
    });
    const bySkill = (a, b) => conservative(b._mu, b._sigma) - conservative(a._mu, a._sigma);
    return [...rated.filter((x) => !x._prov).sort(bySkill), ...rated.filter((x) => x._prov).sort(bySkill)];
  }, [players, boardRole]);

  // 前回開催日終了時点の順位(順位変動表示用)。承認済み試合を開催日単位で分割し、
  // 最新開催日より前の試合のみでrecomputeAllした順位を比較基準にする。
  const prevRankMap = useMemo(() => {
    const approved = matches.filter((m) => m.status === "approved");
    if (approved.length === 0) return new Map();
    const dayOf = (ts) => {
      const d = new Date(ts);
      return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
    };
    const latestDay = Math.max(...approved.map((m) => dayOf(m.timestamp)));
    const prevMatches = approved.filter((m) => dayOf(m.timestamp) < latestDay);
    if (prevMatches.length === 0) return new Map();
    const prevPlayers = recomputeAll(players, prevMatches);
    const rated = prevPlayers.map((p) => {
      const role = boardRole === "MAIN" ? mainRoleOf(p) : boardRole;
      const r = p.roles[role];
      const roleGames = p.kdaHistory.filter((h) => h.role === role);
      return { id: p.id, _mu: r.mu, _sigma: r.sigma, _prov: roleGames.length < 3 };
    });
    const bySkill = (a, b) => conservative(b._mu, b._sigma) - conservative(a._mu, a._sigma);
    const ranked = [...rated.filter((x) => !x._prov).sort(bySkill), ...rated.filter((x) => x._prov).sort(bySkill)];
    const map = new Map();
    ranked.forEach((p, i) => { if (!p._prov) map.set(p.id, i + 1); });
    return map;
  }, [players, matches, boardRole]);


  const pendingMatches = matches.filter((m) => m.status === "pending").sort((a, b) => a.timestamp - b.timestamp);

  const approvedMatches = matches.filter((m) => m.status === "approved");

  const chartData = useMemo(() => {
    const p = players.find((x) => x.id === chartPlayerId);
    if (!p) return [];
    const prof = p.roles[chartRole]?.prof || "△";
    const points = [{ idx: 0, mu: Math.round(effectiveBaseMu(p) * PROF_RATE[prof] * 10) / 10 }];
    p.kdaHistory.filter((h) => h.role === chartRole)
      .slice().sort((a, b) => (a.ts || 0) - (b.ts || 0))
      .forEach((h, i) => points.push({ idx: i + 1, mu: Math.round(h.mu * 10) / 10 }));
    return points;
  }, [players, chartPlayerId, chartRole]);

  const nameOf = (id) => players.find((p) => p.id === id)?.name || "?";

  // 試合の両チーム構成(選手・チャンプ・KDA・レート変動)。履歴タブの展開行とチャンピオン別試合履歴で共有。
  // highlightId の選手は名前を強調表示する
  const renderMatchTeams = (m, highlightId) => (
    <div className="cs-match-teams">
      {["A", "B"].map((side, ti) => (
        <React.Fragment key={side}>
          {ti === 1 && <div className="cs-match-sep" style={{ background: theme.border }} />}
          <div className="cs-repbox">
            <div style={{ fontSize: 14, fontWeight: 700, color: side === "A" ? theme.sideA : theme.sideB, marginBottom: 6 }}>
              {sideLabel(side)}{m.winner === side && " 🏆"}
            </div>
            <div className="cs-mrow" style={{ whiteSpace: "normal", lineHeight: 1.3, alignItems: "end", fontSize: 12, color: theme.textFaint, borderBottom: `1px solid ${theme.border}`, paddingBottom: 4, marginBottom: 2 }}>
              <span></span>
              <span style={{ borderLeft: `1px solid ${theme.borderTable}`, paddingLeft: 8 }}>{t("shell.028")}</span>
              <span>{t("shell.061")}</span>
              <span style={{ textAlign: "center", borderLeft: `1px solid ${theme.borderTable}`, paddingLeft: 8 }}>KDA</span>
              <span style={{ textAlign: "right", borderLeft: `1px solid ${theme.borderTable}`, paddingLeft: 8 }}>{t("shell.062")}</span>
            </div>
            {m.entries.filter((e) => e.team === side).map((e) => {
              const kda = (m.kda || {})[e.playerId] || {};
              const p = players.find((x) => x.id === e.playerId);
              const hist = p?.kdaHistory.find((h) => h.matchId === m.id && h.role === e.role);
              const hl = highlightId && e.playerId === highlightId;
              return (
                <div key={e.playerId} className="cs-mrow" style={{ alignItems: "center", fontSize: 14, padding: "5px 0", borderBottom: `1px solid ${theme.borderTable}` }}>
                  <span style={{ color: theme.textFaint, fontSize: 13 }}>{e.role}</span>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", borderLeft: `1px solid ${theme.borderTable}`, paddingLeft: 8, paddingRight: 6, ...(hl ? { fontWeight: 700, color: theme.accent } : {}) }} title={nameOf(e.playerId)}>{nameOf(e.playerId)}</span>
                  <span style={{ display: "flex", alignItems: "center", gap: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0, color: theme.textSub }}>
                    {e.champion ? <ChampIcon name={e.champion} size={16} /> : null}<span className="cs-ellipsis">{champLabel(e.champion) || "-"}</span>
                  </span>
                  <span style={{
                    display: "grid", gridTemplateColumns: "1fr auto 1fr auto 1fr",
                    color: theme.textSub, borderLeft: `1px solid ${theme.borderTable}`, paddingLeft: 8,
                    fontVariantNumeric: "tabular-nums",
                  }}>
                    {kda.k != null ? (
                      <>
                        <span style={{ textAlign: "right" }}>{kda.k}</span>
                        <span style={{ textAlign: "center", padding: "0 2px", color: theme.textFaint }}>/</span>
                        <span style={{ textAlign: "right" }}>{kda.d}</span>
                        <span style={{ textAlign: "center", padding: "0 2px", color: theme.textFaint }}>/</span>
                        <span style={{ textAlign: "right" }}>{kda.a}</span>
                      </>
                    ) : <span style={{ gridColumn: "1 / -1", textAlign: "center", color: theme.textFaint }}>-</span>}
                  </span>
                  <span style={{ textAlign: "right", fontWeight: 700, borderLeft: `1px solid ${theme.borderTable}`, paddingLeft: 8, color: hist == null ? theme.textFaint : hist.delta > 0 ? theme.accentBright : theme.teamB }}>
                    {hist ? `${hist.delta > 0 ? "+" : ""}${hist.delta.toFixed(1)}` : "-"}
                  </span>
                </div>
              );
            })}
          </div>
        </React.Fragment>
      ))}
    </div>
  );

  // 履歴タブ(個別/全体)で共有する試合1行分の描画。readOnly時は編集/削除アイコンを非表示
  const renderMatchRow = (m, { readOnly }) => (
    <React.Fragment key={m.id}>
      <tr className="cs-hist-row" style={{ cursor: "pointer" }} onClick={() => setExpandedMatch(expandedMatch === m.id ? null : m.id)}>
        <td style={{ color: theme.accent, fontWeight: 700 }}>{expandedMatch === m.id ? "▼" : "▶"}</td>
        <td className="cs-hist-when" style={{ color: theme.textSub, fontSize: 14, whiteSpace: "normal", minWidth: 84 }}>
          <span>{new Date(m.timestamp).toLocaleDateString(dateLocale())}</span> <span>{new Date(m.timestamp).toLocaleTimeString(dateLocale())}</span>
        </td>
        {["A", "B"].map((side) => (
          // 選手の途中では折らず、選手と選手の間だけで折り返す
          <td key={side} className={`cs-hist-team ${side === "A" ? "is-a" : "is-b"}`} style={{ whiteSpace: "normal", fontSize: 14, lineHeight: 1.6 }}>
            {m.entries.filter((e) => e.team === side).map((e) => (
              <span key={e.playerId} style={{ display: "inline-block", whiteSpace: "nowrap", margin: "0 5px" }}>
                {nameOf(e.playerId)}<span style={{ fontSize: 11.5, color: theme.textFaint, marginLeft: 3 }}>{e.role}</span>
              </span>
            ))}
          </td>
        ))}
        <td style={{ color: m.winner === "A" ? theme.sideA : theme.sideB, fontWeight: 700 }}>{sideLabel(m.winner)}</td>
        <td>
          {!readOnly && (
            <div style={{ display: "flex", gap: 12, justifyContent: "center" }}>
              <Pencil size={16} style={{ cursor: "pointer", color: theme.accent }} onClick={(ev) => { ev.stopPropagation(); editMatchId === m.id ? setEditMatchId(null) : startEditMatch(m); setExpandedMatch(m.id); }} />
              <Trash2 size={16} style={{ cursor: "pointer", color: theme.textFaint }} onClick={(ev) => { ev.stopPropagation(); deleteMatch(m.id); }} />
            </div>
          )}
        </td>
      </tr>
      {expandedMatch === m.id && (
        <tr>
          <td colSpan={6} style={{ background: theme.surfaceAlt, padding: "12px 14px", whiteSpace: "normal" }}>
            {renderMatchTeams(m)}
            {!readOnly && editMatchId === m.id && editMatchForm && (
              <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${theme.border}` }}>
                <MatchEditForm form={editMatchForm} players={players}
                  setEntryField={setEditEntryField} setKda={setEditKda} setEntryPlayer={setEntryPlayer}
                  setWinner={(w) => setEditMatchForm({ ...editMatchForm, winner: w })}
                  error={editMatchError} onSave={saveMatchEdit} onCancel={() => setEditMatchId(null)}
                  champList={ddChamps ? ddChamps.map((x) => x.name) : CHAMPIONS} customChamps={customChamps} />
                <div style={{ fontSize: 13, color: theme.teamB, marginTop: 6 }}>
                  {t("shell.063")}
                </div>
              </div>
            )}
          </td>
        </tr>
      )}
    </React.Fragment>
  );

  const sortedPlayersForList = useMemo(() => {
    let arr = [...players];
    if (playerFilter === "active") arr = arr.filter((p) => p.status !== "rest" && !p.adjust);
    else if (playerFilter === "rest") arr = arr.filter((p) => p.status === "rest");
    else if (playerFilter === "adjust") arr = arr.filter((p) => p.adjust);
    else if (playerFilter === "observer") arr = arr.filter(isObserver);
    else if (playerFilter === "noResponse") arr = arr.filter(isStaleResponse);
    // 休み/調整枠のON・OFFで並び順が変わるとカードが移動して操作しづらいため、
    // 状態(statusRank)は並び替えに使わない。選択中のソート基準のみで決まる固定順。
    if (playerSort === "name") return arr.sort((a, b) => a.name.localeCompare(b.name, "ja"));
    if (playerSort === "rate_desc") return arr.sort((a, b) => repRating(b).mu - repRating(a).mu);
    if (playerSort === "rate_asc") return arr.sort((a, b) => repRating(a).mu - repRating(b).mu);
    if (playerSort.startsWith("role_")) {
      const r = playerSort.slice(5);
      return arr.sort((a, b) => b.roles[r].mu - a.roles[r].mu);
    }
    return arr;
  }, [players, playerSort, playerFilter]);

  const champImgMap = useMemo(() => {
    const m = {};
    (ddChamps || []).forEach((x) => { m[x.name] = x.img; });
    return m;
  }, [ddChamps]);
  const ChampIcon = ({ name, size = 22 }) => {
    if (!name || !ddVer || !champImgMap[name]) return null;
    return (
      <img src={`https://ddragon.leagueoflegends.com/cdn/${ddVer}/img/champion/${champImgMap[name]}`}
        alt="" width={size} height={size}
        style={{ borderRadius: 4, verticalAlign: "middle", marginRight: 5, border: `1px solid ${theme.border}` }} />
    );
  };

  // 接続先が未設定(引継ぎ用HTML)なら初期設定画面を出す
  // チーム分け結果1試合分の表示(li: 0=第1試合 / 1=第2試合)。2試合同時のときは2回呼ぶ
  const renderLobby = (res, li) => {
    const two = !!balanceResult2;
    const warns = matchupGaps(res, players, matchupThreshold);
    const mySel = swapSel && swapSel.li === li ? swapSel : null;
    const liveNgCount = [...res.teamA, ...res.teamB].filter((bp) => {
      const p = players.find((x) => x.id === bp.id);
      return !!(p?.ngRoles || []).includes(bp.role);
    }).length;
    const lobbyTag = (() => {
      const other = li === 0 ? balanceResult2 : balanceResult;
      if (res.lobbyMode !== "tier" || !other || !other.teamA) return "";
      const sum10 = (r) => fxTeamSum10([...r.teamA, ...r.teamB], players);
      const mine = sum10(res), theirs = sum10(other);
      return mine === theirs ? "" : t(mine > theirs ? "balance.104" : "balance.105");
    })();
    return (
      <div style={{ marginBottom: two ? 28 : 0 }}>
        {two && (
          <div style={{ fontSize: 18, fontWeight: 800, color: theme.accent, margin: "4px 0 10px", display: "flex", gap: 8, alignItems: "baseline" }}>
            {t("balance.103", { n: li + 1 })}
            {lobbyTag && <span style={{ fontSize: 14, fontWeight: 700, color: theme.textSub }}>{lobbyTag}</span>}
          </div>
        )}
        {/* 対面レート格差の警告バナー(試合ごと) */}
        {warns.length > 0 && (
          <div className="cs-prose" style={{ border: `${warns.length >= matchupLaneLimit ? 2 : 1}px solid ${theme.teamB}`, background: theme.surfaceAlt, borderRadius: 6, padding: 10, marginBottom: 16, fontSize: 13 }}>
            <div style={{ color: theme.teamB, fontWeight: 700, marginBottom: 4 }}>
              {t("balance.077", { n: warns.length, th: matchupThreshold })}
            </div>
            {warns.map((g) => (
              <div key={g.role} style={{ color: theme.text, whiteSpace: "nowrap", overflowX: "auto" }}>
                {t("balance.074", { role: g.role, hi: g.hiName, lo: g.loName, hiMu: g.hiMu.toFixed(1), loMu: g.loMu.toFixed(1), diff: g.diff.toFixed(1) })}
              </div>
            ))}
            {warns.length >= matchupLaneLimit ? (
              <div style={{ color: theme.teamB, fontWeight: 700, marginTop: 4 }}>{t("balance.097", { n: warns.length, k: matchupLaneLimit })}</div>
            ) : (
              <div style={{ color: theme.textSub, marginTop: 4 }}>{t("balance.076")}</div>
            )}
          </div>
        )}
        <div style={{ fontSize: 13, color: theme.textSub, marginBottom: 8 }}>
          {t("balance.029")}
          {res.manual && <span style={{ color: theme.accent, fontWeight: 700, marginLeft: 6 }}>{t("balance.030")}</span>}
        </div>
        {liveNgCount > 0 && (
          <div style={{ ...cardStyle, borderColor: theme.teamB, marginBottom: 12, color: theme.teamB, fontSize: 13, fontWeight: 700 }}>
            {t("balance.031")}{liveNgCount}{t("balance.032")}
          </div>
        )}
        {mySel && (
          <div style={{ marginBottom: 12 }}>
            <button className="cs-btn" style={{ fontSize: 14, padding: "8px 18px" }} onClick={() => setSubPickerOpen(true)}>
              {t("balance.059")}
            </button>
          </div>
        )}
        {mySel && subPickerOpen && (() => {
          // 交代候補: どちらの試合にも出ていない出席者
          const inTeamIds = new Set([balanceResult, balanceResult2].filter((r) => r && r.teamA).flatMap((r) => [...r.teamA, ...r.teamB]).map((x) => x.id));
          const candidates = players.filter((p) => !inTeamIds.has(p.id) && p.status !== "rest");
          const slot = (mySel.team === "A" ? res.teamA : res.teamB)[mySel.idx];
          return (
            <div onClick={() => setSubPickerOpen(false)}
              style={{ position: "fixed", inset: 0, zIndex: 100, background: "rgba(0,0,0,.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
              <div onClick={(e) => e.stopPropagation()}
                style={{ ...cardStyle, background: theme.surface, width: "min(560px, 96vw)", maxHeight: "80vh", overflowY: "auto", padding: 22, boxShadow: "0 8px 40px rgba(0,0,0,.4)" }}>
                <div style={{ fontSize: 19, fontWeight: 700, color: theme.accent, marginBottom: 4 }}>{t("balance.059")}</div>
                <div style={{ fontSize: 14, color: theme.textSub, marginBottom: 14 }}>
                  {slot ? `${slot.role} / ${slot.name}` : ""} → {t("balance.060")}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                  {candidates.length === 0 ? (
                    <span style={{ fontSize: 14, color: theme.textFaint }}>-</span>
                  ) : candidates.map((p) => {
                    const ng = slot && (p.ngRoles || []).includes(slot.role);
                    return (
                      <button key={p.id} className="cs-btn-ghost" disabled={ng}
                        style={{ padding: "10px 18px", fontSize: 16, fontWeight: 700, opacity: ng ? 0.4 : 1,
                          borderColor: ng ? theme.borderInput : theme.accent }}
                        onClick={() => handleSubstitute(p.id)}>
                        {p.name}{ng ? " (NG)" : ""}{isObserver(p) && <> <ObserverBadge /></>}
                      </button>
                    );
                  })}
                </div>
                <div style={{ marginTop: 18, textAlign: "right" }}>
                  <button className="cs-btn-ghost" style={{ padding: "8px 20px", fontSize: 14 }} onClick={() => setSubPickerOpen(false)}>
                    {t("balance.071")}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
        <div ref={(el) => { lobbyCardRefs.current[li] = el; }} style={{ background: theme.surface, padding: 4 }}>
        <div className="cs-cols2">
          {["A", "B"].map((side) => {
            const color = side === "A" ? theme.sideA : theme.sideB;
            const list = side === "A" ? res.teamA : res.teamB;
            const obsSide = res.vsObserver?.side === side;
            return (
              <div key={side} style={{ ...cardStyle, borderColor: color }}>
                <div style={{ color, fontWeight: 700, marginBottom: 10, fontSize: 16 }}>
                  {sideLabel(side)} <span style={{ fontWeight: 400, color: theme.textFaint, fontSize: 14 }}>{t("balance.033")}{fmtTenths(fxTeamSum10(list, players))}</span>
                  {obsSide && <> <ObserverBadge label={t("observer.007")} /></>}
                </div>
                {list.map((bp, idx) => {
                  const gapWarn = warns.find((w) => w.role === bp.role) || null;
                  const p = players.find((x) => x.id === bp.id);
                  // オブザーバー側では補充の人だけ、それ以外ではオブザーバーの人に印を付ける(タグの変更・手動の入替にも追従)
                  const obsBadge = obsSide ? (p && !isObserver(p) && <ObserverBadge muted label={t("observer.002")} title={t("observer.003")} />) : isObserver(p) && <ObserverBadge />;
                  return (
                    <PlayerSlotCard key={idx} p={p} role={bp.role} name={bp.name} mu={slotLiveMu(bp, players)}
                      ChampIcon={ChampIcon} onClick={() => handleSlotTap(li, side, idx)}
                      selected={!!(mySel && mySel.team === side && mySel.idx === idx)} warnLeft={!!gapWarn}
                      badges={<>{obsBadge && <> {obsBadge}</>}{gapWarn && <span title={t("balance.076")} style={{ color: theme.teamB, fontWeight: 700, fontSize: 13, marginLeft: 6 }}>⚠ {t("balance.078", { diff: gapWarn.diff.toFixed(1) })}</span>}</>} />
                  );
                })}
              </div>
            );
          })}
        </div>

        {/* バン保護枠: チーム単位(ブルー/レッド)でチャンピオンを宣言。個々の選手には紐づけない */}
        <div style={{ ...cardStyle, marginTop: 16 }}>
          <datalist id={`champListBan${li}`}>
            {[...(ddChamps ? ddChamps.map((x) => x.name) : CHAMPIONS), ...customChamps].map((ch) => <option key={ch} value={champLabel(ch)} />)}
          </datalist>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>{t("balance.040")}</div>
          <div style={{ fontSize: 13, color: theme.textFaint, marginBottom: 10 }}>
            {t("balance.041")}
            <div>{t("otp.011")}</div>
          </div>
          <div className="cs-cols2">
            {["A", "B"].map((side) => {
              const color = side === "A" ? theme.sideA : theme.sideB;
              const list = banProtectList(li, side);
              const key = `${li}${side}`;
              return (
                <div key={side}>
                  <div style={{ color, fontWeight: 700, marginBottom: 6, fontSize: 14 }}>{sideLabel(side)}</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8, minHeight: 26 }}>
                    {list.length === 0 && <span style={{ fontSize: 13, color: theme.textFaint }}>{t("balance.042")}</span>}
                    {list.map(({ champ, otpOf }) => (
                      <span key={champ} title={otpOf ? t("otp.010", { name: otpOf }) : undefined}
                        style={{ display: "inline-flex", alignItems: "center", gap: 4, background: theme.surfaceAlt, border: `1px solid ${otpOf ? theme.accent : theme.borderInput}`, borderRadius: 5, padding: "3px 8px", fontSize: 13 }}>
                        {otpOf && <span style={{ fontSize: 11, fontWeight: 700, color: theme.accent }}>OTP</span>}
                        <ChampIcon name={champ} size={16} />{champLabel(champ)}
                        <X size={13} style={{ cursor: "pointer", color: theme.textFaint }} onClick={() => removeBanProtect(li, side, champ)} />
                      </span>
                    ))}
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <input className="cs-input" list={`champListBan${li}`} style={{ flex: 1, minWidth: 0, padding: "5px 8px", fontSize: 13 }}
                      placeholder={t("balance.043")} value={banInput[key] || ""}
                      onChange={(e) => setBanInput({ ...banInput, [key]: e.target.value })}
                      onKeyDown={(e) => { if (e.key === "Enter") { addBanProtect(li, side, banInput[key] || ""); setBanInput({ ...banInput, [key]: "" }); } }} />
                    <button className="cs-btn-ghost" style={{ padding: "5px 12px", fontSize: 13 }}
                      onClick={() => { addBanProtect(li, side, banInput[key] || ""); setBanInput({ ...banInput, [key]: "" }); }}>{t("balance.044")}</button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        </div>

        <div style={{ fontSize: 13, color: theme.textFaint, marginTop: 8, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <span>{t("balance.045")} {fxShownTeamDiff(res, players)} {t("balance.046")} {fxShownLaneDiff(res, players)}</span>
          <button className="cs-btn-ghost" title={t("balance.084")}
            style={{ padding: "1px 8px", fontSize: 13, lineHeight: 1.5, fontWeight: 700 }}
            onClick={() => themedAlert([
              t("balance.084"), "",
              t("balance.085"), "",
              t("balance.086"), "",
              t("balance.087"),
              t("balance.088"), "",
              t("balance.089"), "",
              t("balance.090"),
            ].join("\n"))}>
            ?
          </button>
        </div>
        <button className="cs-btn-ghost" style={{ marginTop: 12, marginRight: 8 }}
          onClick={async () => {
            const vs = res.vsObserver?.side;
            const fillIn = (side, x) => vs === side && !isObserver(players.find((p) => p.id === x.id)); // オブザーバー側に補充で入った一般の選手
            const line = (side) => (p) => `${p.role.padEnd(3)} ${p.name}${fillIn(side, p) ? "(補充)" : ""}`;
            const banText = (side) => banProtectList(li, side).map((o) => (o.otpOf ? `${o.champ}(OTP)` : o.champ)).join("、");
            const banLines = [];
            if (banText("A")) banLines.push(`ブルー: ${banText("A")}`);
            if (banText("B")) banLines.push(`レッド: ${banText("B")}`);
            const txt = [
              `【チーム分け${two ? ` 第${li + 1}試合` : ""}${vs ? " VSオブザーバー" : ""}】`,
              `■ ブルーサイド${vs === "A" ? " オブザーバー側" : ""}（計${fmtTenths(fxTeamSum10(res.teamA, players))}）`,
              ...res.teamA.map(line("A")),
              `■ レッドサイド${vs === "B" ? " オブザーバー側" : ""}（計${fmtTenths(fxTeamSum10(res.teamB, players))}）`,
              ...res.teamB.map(line("B")),
              `レート差: ${fxShownTeamDiff(res, players)}`,
              ...(banLines.length ? ["", "── バン保護 ──", ...banLines] : []),
            ].join("\n");
            try { await navigator.clipboard.writeText(txt); themedAlert(t("balance.047")); }
            catch { await themedPrompt(t("balance.048"), { defaultValue: txt }); }
          }}>
          {t("balance.049")}
        </button>
        <button className="cs-btn-ghost" style={{ marginTop: 12, marginRight: 8 }} disabled={imgCopyBusy}
          onClick={() => copyBalanceImage(lobbyCardRefs.current[li])}>
          {imgCopyBusy ? t("balance.050") : t("balance.051")}
        </button>
        <button className="cs-btn" style={{ marginTop: 12 }}
          onClick={() => {
            setEntries([
              ...res.teamA.map((p) => ({ playerId: p.id, team: "A", role: p.role, champion: "" })),
              ...res.teamB.map((p) => ({ playerId: p.id, team: "B", role: p.role, champion: "" })),
            ]);
            setKdaInputs({});
            setTab("report");
          }}>
          {t("balance.052")}
        </button>
      </div>
    );
  };

  if (!getDb()) return <SetupScreen />;

  if (VIEW_PASS && !gateOk) {
    return (
      <div style={{ fontFamily: "var(--cs-font)", maxWidth: 420, margin: "80px auto", padding: 28, background: theme.surface, border: `1px solid ${theme.border}`, borderRadius: 10, color: theme.text, textAlign: "center" }}>
        <h2 style={{ color: theme.accent, marginTop: 0 }}>CUSTOM RIFT LEDGER</h2>
        <p style={{ fontSize: 15 }}>{t("shell.068")}</p>
        <input type="password" value={gateInput} onChange={(e) => setGateInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && gateInput === VIEW_PASS) { localStorage.setItem("crl-gate", VIEW_PASS); setGateOk(true); } }}
          style={{ padding: "10px 12px", fontSize: 16, border: `1px solid ${theme.borderInput}`, borderRadius: 6, width: 200, textAlign: "center" }} />
        <div style={{ marginTop: 12 }}>
          <button onClick={() => { if (gateInput === VIEW_PASS) { localStorage.setItem("crl-gate", VIEW_PASS); setGateOk(true); } }}
            style={{ background: "linear-gradient(135deg,var(--cs-btnFrom),var(--cs-btnTo))", color: theme.onBtn, border: "none", borderRadius: 6, padding: "10px 28px", fontSize: 15, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
            {t("shell.069")}
          </button>
        </div>
      </div>
    );
  }

  if (dbError) {
    return (
      <div style={{ fontFamily: "var(--cs-font)", maxWidth: 720, margin: "40px auto", padding: 24, background: theme.surface, border: `1px solid ${theme.teamB}`, borderRadius: 10, color: theme.text, lineHeight: 1.7 }}>
        <h2 style={{ color: theme.teamB }}>{t("shell.070")}</h2>
        <p>{dbError}</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 300, color: theme.textSub }}>
        <Loader2 className="spin" size={22} style={{ marginRight: 8 }} /> {t("shell.071")}
      </div>
    );
  }

  // 移転済み: 旧サイトへの書き込みを防ぐため、案内だけを表示する(管理者はPASSで開ける)
  if (settings.movedTo && !movedBypass) {
    const openAsAdmin = () => {
      if (movedPassInput !== ADMIN_PASS) return;
      adminPassCache = movedPassInput;
      setMovedBypass(true);
    };
    return (
      <div style={{ fontFamily: "var(--cs-font)", maxWidth: 520, margin: "80px auto", padding: 28, background: theme.surface, border: `1px solid ${theme.border}`, borderRadius: 10, color: theme.text, textAlign: "center", lineHeight: 1.7 }}>
        <h2 style={{ color: theme.accent, marginTop: 0 }}>{t("handover.019")}</h2>
        <p style={{ fontSize: 15 }}>{t("handover.020")}</p>
        <p style={{ fontSize: 16, fontWeight: 700, wordBreak: "break-all" }}>
          <a href={settings.movedTo} style={{ color: theme.accent }}>{settings.movedTo}</a>
        </p>
        <div style={{ marginTop: 28, fontSize: 13, color: theme.textSub }}>
          <input type="password" value={movedPassInput} placeholder={t("handover.022")}
            onChange={(e) => setMovedPassInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") openAsAdmin(); }}
            style={{ padding: "6px 10px", fontSize: 14, border: `1px solid ${theme.borderInput}`, borderRadius: 6, width: 160, marginRight: 8 }} />
          <button onClick={openAsAdmin}
            style={{ background: "transparent", color: theme.textSub, border: `1px solid ${theme.borderInput}`, borderRadius: 6, padding: "6px 12px", fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>
            {t("handover.021")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{
      fontFamily: "var(--cs-font)",
      background: theme.bgVia,
      color: theme.text, fontWeight: 400, minHeight: "60vh", borderRadius: 10, padding: "20px 22px 28px",
      border: `1px solid ${theme.border}`,
    }}>
      {dialog && (
        <div onClick={() => { if (dialog.type === "alert") closeDialog(undefined); }}
          style={{ position: "fixed", inset: 0, zIndex: 200, background: "rgba(0,0,0,.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div onClick={(e) => e.stopPropagation()}
            style={{ ...cardStyle, background: theme.surface, width: "min(720px, 94vw)", padding: "26px 26px 20px", boxShadow: "0 8px 40px rgba(0,0,0,.4)", borderColor: dialog.type === "alert" ? theme.teamB : theme.accent, borderWidth: 2 }}>
            <div className="cs-prose" style={{ fontSize: 15, fontWeight: 700, color: theme.text, lineHeight: 1.7, marginBottom: 16, whiteSpace: dialog.nowrap ? "pre" : "pre-wrap", overflowX: "auto" }}>
              {dialog.content}
            </div>
            {dialog.type === "prompt" && (
              <input className="cs-input" autoFocus type={dialog.password ? "password" : "text"} value={dialogInput}
                onChange={(e) => setDialogInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") closeDialog(dialogInput); }}
                style={{ width: "100%", fontSize: 16, padding: "9px 12px", marginBottom: 16, boxSizing: "border-box" }} />
            )}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              {(dialog.type === "confirm" || dialog.type === "prompt") && (
                <button className="cs-btn-ghost" style={{ padding: "9px 22px", fontSize: 15 }}
                  onClick={() => closeDialog(dialog.type === "confirm" ? false : null)}>{t("players.044")}</button>
              )}
              <button className="cs-btn" style={{ padding: "9px 26px", fontSize: 15 }}
                onClick={() => closeDialog(dialog.type === "alert" ? undefined : dialog.type === "confirm" ? true : dialogInput)}>OK</button>
            </div>
          </div>
        </div>
      )}
      <style>{`
        :root {
          /* JSでのテーマ適用(applyTheme)前でも正しく表示されるデフォルト値(sky+ゴシック体) */
          --cs-bgFrom:#D8EBF8; --cs-bgVia:#D3E8F6; --cs-bgTo:#CEE4F3;
          --cs-text:#08283B; --cs-textSub:#3B5E75; --cs-textFaint:#56768C;
          --cs-surface:#FFFFFF; --cs-surfaceAlt:#F0F8FD; --cs-surfaceWhite:#FFFFFF;
          --cs-border:#A9C9DF; --cs-borderInput:#8AAFC8; --cs-borderTable:#D9E9F4;
          --cs-accent:#005A8C; --cs-accentBright:#0775B9; --cs-accentDeep:#00436B; --cs-btnFrom:#0E78BC; --cs-btnTo:#015D91; --cs-onBtn:#FFFFFF;
          --cs-onAccent:#FFFFFF;
          --cs-teamB:#B74D1C; --cs-sideA:#0C71BA; --cs-sideB:#BD4820;
          --cs-headAFrom:#13619D; --cs-headATo:#13619D; --cs-headBFrom:#A54121; --cs-headBTo:#A54121; --cs-badgeBg:transparent;
          --cs-headNeutral:#BDD7E8; --cs-headNeutralText:#08283B;
          --cs-profGreat:#9F4CB1; --cs-profGood:#0D844C; --cs-profFair:#956C04; --cs-profWeak:#757E89;
          --cs-font:'Noto Sans JP','Hiragino Kaku Gothic ProN','Yu Gothic','Meiryo',sans-serif;
        }
        .spin { animation: spin 1s linear infinite; }
        @keyframes spin { to { transform: rotate(360deg); } }
        @media (max-width: 640px) { .cs-hide-mobile { display: none; } }
        .cs-scroll::-webkit-scrollbar { height: 6px; width: 6px; }
        .cs-scroll::-webkit-scrollbar-thumb { background: ${theme.borderInput}; border-radius: 3px; }
        .cs-input { background:${theme.surfaceWhite}; border:1px solid ${theme.borderInput}; color:${theme.text}; border-radius:6px; padding:8px 10px; font-size:16.5px; font-family:var(--cs-font); }
        .cs-input:focus { outline: 1px solid ${theme.accentBright}; }
        .cs-btn { background:linear-gradient(135deg,var(--cs-btnFrom),var(--cs-btnTo)); color:var(--cs-onBtn); border:none; border-radius:6px; padding:9px 16px; font-weight:700; font-size:16.5px; cursor:pointer; }
        .cs-btn:disabled { opacity:.4; cursor:not-allowed; }
        .cs-btn-ghost { background:transparent; border:1px solid ${theme.borderInput}; color:${theme.text}; border-radius:6px; padding:9px 16px; font-size:16.5px; cursor:pointer; }
        .cs-growth-row:hover td { background:${theme.surfaceAlt} !important; }
        table.cs-table { width:100%; border-collapse:separate; border-spacing:0; font-size:16.5px; border-radius:8px; overflow:hidden; }
        table.cs-table th { text-align:center; background:var(--cs-headNeutral); color:var(--cs-headNeutralText); font-weight:700; font-size:14.5px; padding:9px 10px; border-bottom:none; white-space:nowrap; }
        table.cs-table td { padding:10px; border-bottom:1px solid ${theme.borderTable}; text-align:center; background:${theme.surface}; line-height:1.4; }
        table.cs-table tbody tr:nth-child(even) td { background:${theme.surfaceAlt}; }
        .cs-cols2 { display:grid; grid-template-columns:1fr 1fr; gap:16px; }
        .cs-cols2-wide { display:grid; grid-template-columns:1fr 1fr; gap:20px; align-items:start; }
        .cs-side-narrow { display:grid; grid-template-columns:minmax(280px,max-content) minmax(0,1fr); gap:20px; align-items:start; }
        .cs-reprow { display:grid; grid-template-columns:86px 1fr 1fr 44px 44px 44px 20px; gap:5px; align-items:center; }
        .cs-reprow6 { display:grid; grid-template-columns:70px 1fr 1fr 46px 46px 46px; gap:6px; align-items:center; }
        .cs-reg-split { display:grid; grid-template-columns:214px minmax(0,1fr); gap:16px; }
        .cs-reg-roles { display:grid; grid-template-columns:repeat(5, minmax(0,1fr)); gap:6px; }
        .cs-match-teams { display:grid; grid-template-columns:1fr 1px 1fr; gap:20px; }
        @media (max-width: 960px) { .cs-side-narrow { grid-template-columns:minmax(0,1fr); } }
        @media (max-width: 760px) {
          .cs-cols2, .cs-cols2-wide, .cs-side-narrow { grid-template-columns:minmax(0,1fr); }
          .cs-match-teams { grid-template-columns:1fr; gap:14px; }
          .cs-match-sep { display:none; }
          .cs-reprow { grid-template-columns:64px 1fr 1fr 36px 36px 36px 16px; gap:3px; }
          .cs-reprow6 { grid-template-columns:54px 1fr 1fr 34px 34px 34px; gap:3px; }
          table.cs-table th, table.cs-table td { padding:7px 5px; font-size:14px; }
          .cs-reg-split { grid-template-columns:1fr; }
          .cs-reg-roles { grid-template-columns:repeat(3, minmax(0,1fr)); }
        }

        /* フォーム部品はOS既定フォントに落ちるので明示的に継承させる */
        #root button, #root select, #root input, #root textarea, #root optgroup {
          font-family: var(--cs-font);
          font-size: inherit;
        }

        /* 数字を等幅に（教科書体では効かなかった。ゴシックなら効く） */
        #root, table.cs-table th, table.cs-table td {
          font-feature-settings: "palt" 1;   /* 日本語の詰め */
        }
        table.cs-table th, table.cs-table td,
        .cs-num { font-variant-numeric: tabular-nums; }

        /* --- 折らない。幅が足りなければ横スクロール --- */
        table.cs-table th, table.cs-table td,
        #root button, #root select, #root label,
        .cs-nowrap { white-space: nowrap; }

        /* スマホでは長いボタン(主に英語)だけ折り返す。keep-all なので「変更」などの短い日本語は途中で割れない */
        @media (max-width: 640px) { #root button { white-space:normal; word-break:keep-all; } }

        /* 長さが読めないものは1行＋… */
        .cs-ellipsis {
          overflow: hidden; text-overflow: ellipsis;
          white-space: nowrap; min-width: 0;
        }

        /* 折る必然があるのは長文だけ */
        .cs-prose {
          word-break: auto-phrase;   /* Chrome 119+ */
          word-break: keep-all;      /* フォールバック。韓国語でも文節相当になる */
          overflow-wrap: anywhere;   /* 長いURLだけはどこでも折る */
          text-wrap: pretty;
        }
        /* 上の2行はこの順序が必須。auto-phrase 非対応だと後行が勝つ */

        /* grid/flex の子を縮むようにする(列幅崩れ・横溢れの修正) */
        #root [style*="grid"] > *, #root [style*="flex"] > * { min-width: 0; }

        /* 横に並べたボタンは縮めない(文字が枠からはみ出すため)。足りなければ横スクロールか折り返し */
        .cs-scroll > button { flex-shrink:0; }

        /* 横スクロールできることを見せる */
        .cs-scroll {
          overflow-x: auto;
        }
        /* scrollbar-width を指定すると Chrome では上の細いスクロールバーが無効になるため、非対応のブラウザだけに使う */
        @supports not selector(::-webkit-scrollbar) { .cs-scroll { scrollbar-width: thin; } }

        /* 上段・下段のタブ。広い画面は折り返して全部見せ、スマホは横スクロール(選択中のタブは自動で見える位置へ) */
        .cs-navrow { display:flex; flex-wrap:wrap; }
        @media (max-width: 1340px) { .cs-navgroup svg { display:none; } }
        @media (max-width: 760px) { .cs-navrow { flex-wrap:nowrap; padding-bottom:4px; } }

        /* 見出し。スマホでは1行に収めて本文を早く見せる */
        .cs-head { position:relative; }
        .cs-title { font-size:34px; white-space:nowrap; }
        .cs-pop { box-sizing:border-box; }
        /* 狭い画面では見出し全体を基準に開く(ボタン基準だと左にはみ出す)。max-width を広い画面にも付けるとボタンの幅まで縮むので注意 */
        @media (max-width: 900px) {
          .cs-head-anchor { position:static !important; }
          .cs-pop { max-width:100%; }
        }
        @media (max-width: 640px) {
          .cs-title { font-size:clamp(18px, 5.2vw, 30px); flex:1 1 auto; }
          .cs-head { gap:8px !important; }
          .cs-head-anchor { margin-left:0 !important; }
          .cs-head-status { order:5; }
        }

        /* 試合報告・試合編集の1人分。幅が足りない時は2段(上=ロールと選手、下=チャンピオンとKDA)にする */
        .cs-repbox { container-type:inline-size; }
        .cs-mrow { display:grid; grid-template-columns:30px minmax(80px,150px) minmax(0,1fr) 92px 68px; }
        .cs-mrow > * { min-width:0; }
        .cs-mrow img { flex-shrink:0; }
        /* 試合の詳細も幅が足りない時はチャンピオンを選手名の下の段へ(横に並べると名前が消える) */
        @container (max-width: 480px) {
          .cs-mrow { grid-template-columns:34px minmax(0,1fr) 78px 70px; text-align:left; }
          .cs-mrow > :nth-child(1) { grid-area:1 / 1 / 3 / 2; align-self:center; }
          .cs-mrow > :nth-child(3) { grid-area:2 / 2 / 3 / 3; padding-left:8px; }
          .cs-mrow > :nth-child(4) { grid-area:1 / 3 / 3 / 4; align-self:center; }
          .cs-mrow > :nth-child(5) { grid-area:1 / 4 / 3 / 5; align-self:center; }
          .cs-mrow .cs-ellipsis { white-space:normal; }
        }
        @container (max-width: 520px) {
          .cs-reprow, .cs-reprow6 { grid-template-columns:86px minmax(0,1fr) 46px 46px 46px; gap:5px; padding-bottom:8px; border-bottom:1px solid ${theme.borderTable}; }
          .cs-reprow > :nth-child(2) { grid-area:1 / 2 / 2 / 5; }
          .cs-reprow > :nth-child(7) { grid-area:1 / 5 / 2 / 6; justify-self:center; }
          .cs-reprow6 > :nth-child(2) { grid-area:1 / 2 / 2 / 6; }
          .cs-reprow > :nth-child(3), .cs-reprow6 > :nth-child(3) { grid-area:2 / 1 / 3 / 3; }
        }

        /* 試合履歴。スマホでは1試合を3段(日時と勝者 / ブルー / レッド)に組み替え、横スクロールなしで読めるようにする */
        .cs-hist-when > span { display:inline-block; }
        @media (max-width: 640px) {
          table.cs-hist, table.cs-hist > tbody, table.cs-hist > tbody > tr, table.cs-hist > tbody > tr > td[colspan] { display:block; }
          table.cs-hist > thead { display:none; }
          table.cs-hist > tbody > tr.cs-hist-row { display:grid; grid-template-columns:24px 1fr auto auto; border-bottom:1px solid ${theme.borderTable}; }
          table.cs-hist > tbody > tr.cs-hist-row > td { border-bottom:none; text-align:left; padding:7px 6px; }
          table.cs-hist > tbody > tr.cs-hist-row > td.cs-hist-team { order:1; grid-column:1 / -1; padding:3px 8px 6px 10px; }
          td.cs-hist-team.is-a { box-shadow:inset 3px 0 0 ${theme.sideA}; }
          td.cs-hist-team.is-b { box-shadow:inset 3px 0 0 ${theme.sideB}; }
        }
      `}</style>

      <div className="cs-head" style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 4, flexWrap: "wrap" }}>
        <h1 className="cs-title" style={{
          fontFamily: "var(--cs-font)", fontWeight: 700, margin: 0,
          color: theme.text,
          letterSpacing: "0.02em",
        }}>
          CUSTOM RIFT LEDGER
        </h1>
        <span className="cs-hide-mobile" style={{ fontSize: 15, color: theme.textSub }}>{t("header.001")}</span>
        <span className="cs-head-anchor" style={{ marginLeft: "auto", position: "relative" }}>
          <button className="cs-btn-ghost" title={t("changelog.001")} style={{ padding: "6px 10px", display: "flex", alignItems: "center", gap: 6 }}
            onClick={() => { setChangelogOpen(!changelogOpen); setChangelogAll(false); }}>
            <Sparkles size={16} />
            <span className="cs-hide-mobile" style={{ fontSize: 13 }}>{t("changelog.001")}</span>
          </button>
          {changelogOpen && (
            <div className="cs-pop" style={{ ...cardStyle, position: "absolute", right: 0, top: "calc(100% + 6px)", zIndex: 20, width: 340, padding: 14 }}>
              <div style={{ fontSize: 13, color: theme.textSub, marginBottom: 10, fontWeight: 700 }}>{t("changelog.002")}</div>
              <div className="cs-scroll" style={{ display: "flex", flexDirection: "column", gap: 10, maxHeight: "60vh", overflowY: "auto" }}>
                {(changelogAll ? CHANGELOG : CHANGELOG.slice(0, CHANGELOG_SHOWN)).map((c, i) => (
                  <div key={i} style={{ display: "flex", gap: 10 }}>
                    <span className="cs-nowrap" style={{ fontSize: 12, color: theme.textFaint, flexShrink: 0 }}>{c.date}</span>
                    <span className="cs-prose" style={{ fontSize: 13, color: theme.text }}>{c.text}</span>
                  </div>
                ))}
              </div>
              {CHANGELOG.length > CHANGELOG_SHOWN && (
                <button className="cs-btn-ghost" style={{ marginTop: 10, padding: "4px 12px", fontSize: 13, width: "100%" }}
                  onClick={() => setChangelogAll(!changelogAll)}>
                  {changelogAll ? t("changelog.004", { n: CHANGELOG_SHOWN }) : t("changelog.003", { n: CHANGELOG.length - CHANGELOG_SHOWN })}
                </button>
              )}
            </div>
          )}
        </span>
        <span className="cs-head-status" style={{ fontSize: 13, color: theme.textSub, border: `1px solid ${theme.borderInput}`, borderRadius: 6, padding: "4px 12px" }}>
          {t("header.002")} {ddVer ? t("header.024", { ver: ddVer }) : t("header.003")}
        </span>
        <span className="cs-head-anchor" style={{ position: "relative" }}>
          <button className="cs-btn-ghost" title={t("header.004")} style={{ padding: "6px 10px", display: "flex", alignItems: "center" }}
            onClick={() => setThemePickerOpen(!themePickerOpen)}>
            <Palette size={16} />
          </button>
          {themePickerOpen && (
            <div className="cs-pop" style={{ ...cardStyle, position: "absolute", right: 0, top: "calc(100% + 6px)", zIndex: 20, width: 330, padding: 14 }}>
              <div style={{ fontSize: 13, color: theme.textSub, marginBottom: 10 }}>{t("header.005")}</div>
              <label style={{ fontSize: 13, color: theme.textSub, display: "block", marginBottom: 3 }}>{t("header.006")}</label>
              <select className="cs-input" style={{ width: "100%", marginBottom: 10, fontSize: 14 }} value={colorKey} onChange={(e) => setColorKey(e.target.value)}>
                {THEME_LIST.map((x) => <option key={x.key} value={x.key}>{t(x.nameKey)}</option>)}
              </select>
              <label style={{ fontSize: 13, color: theme.textSub, display: "block", marginBottom: 3 }}>{t("header.007")}</label>
              <select className="cs-input" style={{ width: "100%", fontSize: 14 }} value={fontKey} onChange={(e) => setFontKey(e.target.value)}>
                {FONT_LIST.map((x) => <option key={x.key} value={x.key}>{t(x.nameKey)}</option>)}
              </select>
              <label style={{ fontSize: 13, color: theme.textSub, display: "block", marginTop: 10, marginBottom: 3 }}>Language / 言語 / 언어</label>
              <div style={{ display: "flex", gap: 6 }}>
                {[["ja", "日本語"], ["en", "English"], ["ko", "한국어"]].map(([code, label]) => (
                  <button key={code} className={lang === code ? "cs-btn" : "cs-btn-ghost"}
                    style={{ flex: 1, padding: "5px 0", fontSize: 13 }}
                    onClick={() => setLangState(code)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </span>
      </div>
      <p style={{ fontSize: 15, color: theme.textFaint, marginTop: 0, marginBottom: 16 }}>
        {t("header.008")}
      </p>
      {newDeploy && (
        <div style={{ ...cardStyle, marginBottom: 12, borderColor: theme.accent, borderWidth: 2, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", fontSize: 14, fontWeight: 700 }}>
          <RefreshCw size={16} color={theme.accent} /> {t("shell.086")}
          <button className="cs-btn" style={{ padding: "5px 16px", fontSize: 14, marginLeft: "auto" }} onClick={() => window.location.reload()}>{t("shell.087")}</button>
        </div>
      )}

      {(() => {
        const GROUPS = [
          { key: "register", label: t("header.030"), icon: UserPlus, tabs: [
            { id: "playerRegister", icon: UserPlus, label: t("header.029") },
            { id: "playerData", icon: RefreshCw, label: t("header.031") },
          ] },
          { key: "players", label: t("header.009"), icon: Users, tabs: [
            { id: "attendance", icon: CheckCircle2, label: t("header.027") },
            { id: "playerList", icon: Users, label: t("header.028") },
            { id: "queue", icon: ListOrdered, label: t("header.011") },
            { id: "playerRequests", icon: Pencil, label: t("header.025"), badge: rankRequests.length },
          ] },
          { key: "matching", label: t("header.012"), icon: Scale, tabs: [
            { id: "balance", icon: Scale, label: t("header.013") },
            { id: "teamBuilder", icon: Users, label: t("cup.010") },
            { id: "fearless", icon: Ban, label: t("fearless.001") },
          ] },
          { key: "scouting", label: t("header.014"), icon: UserRound, tabs: [
            { id: "scoutStats", icon: UserRound, label: t("header.015") },
            { id: "scoutMulti", icon: Users, label: t("header.016") },
          ] },
          { key: "result", label: t("header.017"), icon: Swords, tabs: [
            { id: "report", icon: Swords, label: t("header.018") },
            { id: "pending", icon: CheckCircle2, label: t("header.026"), badge: pendingMatches.length },
            { id: "historyPlayer", icon: History, label: t("header.019") },
            { id: "historyAll", icon: History, label: t("header.020") },
          ] },
          { key: "records", label: t("header.032"), icon: Trophy, tabs: [
            { id: "board", icon: Trophy, label: t("header.022") },
            { id: "stats", icon: UserRound, label: t("header.023") },
            { id: "records", icon: Medal, label: t("shell.014") },
            { id: "champPick", icon: Swords, label: t("pick.001") },
            { id: "rateTable", icon: ListOrdered, label: t("board.014") },
          ] },
          { key: "database", label: t("header.021"), icon: Database, tabs: [
            { id: "roleImpact", icon: Crosshair, label: t("roleImpact.001") },
            { id: "pairSynergy", icon: Handshake, label: t("synergy.001") },
            { id: "itemEfficiency", icon: Coins, label: t("items.001") },
            { id: "champGrowth", icon: TrendingUp, label: t("growth.001") },
          ] },
          { key: "cup", label: t("cup.001"), icon: Flag, tabs: [
            { id: "fxTeams", icon: Users, label: t("cup.002") },
            { id: "fxBracket", icon: Swords, label: t("cup.003") },
            { id: "fxDraft", icon: Ban, label: t("cup.148") },
            { id: "fxPicks", icon: Lock, label: t("cup.004") },
            { id: "fxStats", icon: Medal, label: t("cup.005") },
          ] },
          { key: "requests", label: t("reqBoard.001"), icon: MessageSquare, tabs: [
            { id: "requestBoard", icon: MessageSquare, label: t("reqBoard.002"), badge: openRequestCount },
          ] },
        ];
        GROUPS.forEach((g) => { g.badge = g.tabs.reduce((sum, x) => sum + (x.badge || 0), 0); });
        const curGroup = GROUPS.find((g) => g.tabs.some((x) => x.id === tab)) || GROUPS[0];
        return (
          <>
            <div style={{ ...cardStyle, padding: "12px 14px 10px", marginBottom: 18 }}>
            <div className="cs-scroll cs-navrow cs-navgroup" style={{ gap: 6, marginBottom: 10 }}>
              {GROUPS.map((g) => {
                const on = curGroup.key === g.key;
                return (
                <button key={g.key} data-on={on ? "1" : undefined} onClick={() => setTab(g.tabs[0].id)}
                  style={{
                    display: "flex", alignItems: "center", gap: 6, padding: "10px 12px", borderRadius: 8,
                    border: `1px solid ${on ? "transparent" : theme.borderTable}`,
                    background: on ? "linear-gradient(135deg, var(--cs-btnFrom), var(--cs-btnTo))" : theme.surfaceAlt,
                    color: on ? theme.onBtn : theme.textSub,
                    fontWeight: on ? 700 : 500, fontSize: 15, fontFamily: "inherit",
                    cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0, // 狭い画面では潰さず横スクロール
                  }}>
                  <g.icon size={16} /> {g.label} <Badge count={g.badge} />
                </button>
              );})}
            </div>
            <div className="cs-scroll cs-navrow" style={{ gap: 4, borderTop: `1px solid ${theme.borderTable}`, paddingTop: 10 }}>
              {curGroup.tabs.map((tb) => (
                <TabButton key={tb.id} active={tab === tb.id} onClick={() => setTab(tb.id)} icon={tb.icon} label={tb.label} badge={tb.badge} />
              ))}
            </div>
            </div>
          </>
        );
      })()}

      {/* ---------- LEADERBOARD ---------- */}
      {tab === "board" && (
        <div>
          <div style={{ display: "flex", gap: 6, marginBottom: 12, flexWrap: "wrap" }}>
            {["MAIN", ...ROLES].map((r) => (
              <button key={r} className="cs-btn-ghost"
                style={{ padding: "5px 12px", fontSize: 15.5, borderColor: boardRole === r ? theme.accent : theme.borderInput, color: boardRole === r ? theme.accent : theme.textSub, fontWeight: boardRole === r ? 700 : 400 }}
                onClick={() => setBoardRole(r)}>
                {r === "MAIN" ? t("board.001") : r}
              </button>
            ))}
          </div>
          {leaderboard.length === 0 ? (
            <EmptyState text={t("board.002")} />
          ) : (
            <div className="cs-scroll">
            <table className="cs-table">
              <thead>
                <tr><th>#</th><th>{t("shell.028")}</th><th>{t("shell.030")}</th><th>{t("board.003")}</th><th>{t("board.004")}</th><th>{t("board.005")}</th><th>{t("board.006")}</th><th>{t("board.007")}</th><th>KD/A</th><th>{t("board.008")}</th></tr>
              </thead>
              <tbody>
                {leaderboard.map((p, i) => {
                  const total = p._wins + p._losses;
                  const wr = total ? Math.round((p._wins / total) * 100) : 0;
                  const roleHistory = p.kdaHistory.filter((h) => h.role === p._role).slice().sort((a, b) => (a.ts || 0) - (b.ts || 0));
                  const kdaGames = roleHistory.filter((h) => h.k != null);
                  const avgK = kdaGames.length ? (kdaGames.reduce((s, h) => s + h.k, 0) / kdaGames.length) : null;
                  const avgD = kdaGames.length ? (kdaGames.reduce((s, h) => s + h.d, 0) / kdaGames.length) : null;
                  const avgA = kdaGames.length ? (kdaGames.reduce((s, h) => s + h.a, 0) / kdaGames.length) : null;
                  const kdRatio = kdaGames.length
                    ? ((kdaGames.reduce((s, h) => s + h.k + h.a, 0)) / Math.max(kdaGames.reduce((s, h) => s + h.d, 0), 1)).toFixed(2)
                    : null;
                  const curRank = i + 1;
                  const prevRank = prevRankMap.get(p.id);
                  let rankChange = null;
                  if (!p._prov) {
                    if (prevRank == null) {
                      rankChange = <span style={{ fontSize: 12, color: theme.accent, fontWeight: 700, whiteSpace: "nowrap" }}>NEW</span>;
                    } else if (prevRank > curRank) {
                      rankChange = <span style={{ fontSize: 12, color: theme.profGood, fontWeight: 700, whiteSpace: "nowrap" }}>▲{prevRank - curRank}</span>;
                    } else if (prevRank < curRank) {
                      rankChange = <span style={{ fontSize: 12, color: theme.teamB, fontWeight: 700, whiteSpace: "nowrap" }}>▼{curRank - prevRank}</span>;
                    } else {
                      rankChange = <span style={{ fontSize: 12, color: theme.textFaint, whiteSpace: "nowrap" }}>−</span>;
                    }
                  }
                  return (
                    <tr key={p.id} style={p._prov ? { opacity: 0.5 } : undefined}>
                      <td style={{ color: i < 3 && !p._prov ? theme.accent : theme.textSub, fontWeight: 700 }}>
                        {p._prov ? "-" : curRank}
                        {rankChange && <div>{rankChange}</div>}
                      </td>
                      <td style={{ maxWidth: 200 }}><span style={{ fontWeight: 700, fontSize: 17, display: "inline-block", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", verticalAlign: "bottom" }} title={p.name}>{p.name}</span>{p.honorRank && <span title={t("players.072", { honor: rankLabel(p.honorRank), rank: rankLabel(p.rank || "アンランク") })} style={{ fontSize: 11.5, fontWeight: 700, color: theme.accent, border: `1px solid ${theme.accentBright}`, borderRadius: 4, padding: "1px 5px", marginLeft: 6, whiteSpace: "nowrap", flexShrink: 0 }}>↑{rankShortLang(p.honorRank)}</span>}{p._prov && <span style={{ fontSize: 13, color: theme.textFaint, fontWeight: 400 }}>{t("board.009")}</span>}</td>
                      <td style={{ fontWeight: 700 }}>{p._role}</td>
                      <td><ProfBadge prof={p.roles[p._role].prof} /></td>
                      <td style={{ fontSize: 19, fontWeight: 700 }}>
                        {p._mu.toFixed(1)}
                      </td>
                      <td style={{ color: theme.textSub }}>{p._wins}{t("board.010")}{p._losses}{t("board.011")}</td>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <div style={{ width: 60, height: 5, background: theme.borderTable, borderRadius: 3, overflow: "hidden" }}>
                            <div style={{ width: `${wr}%`, height: "100%", background: wr >= 50 ? theme.accentBright : theme.teamB }} />
                          </div>
                          <span style={{ fontSize: 15.5, color: theme.textSub }}>{wr}%</span>
                        </div>
                      </td>
                      <td style={{ color: theme.textSub, fontSize: 15, whiteSpace: "nowrap" }}>
                        {avgK != null ? `${avgK.toFixed(1)} / ${avgD.toFixed(1)} / ${avgA.toFixed(1)}` : "-"}
                      </td>
                      <td style={{ fontWeight: 700, color: kdRatio != null && kdRatio >= 3 ? theme.accentBright : theme.textSub }}>
                        {kdRatio != null ? kdRatio : "-"}
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 4 }}>
                          {roleHistory.slice(-5).reverse().map((h, j) => (
                            <img key={j} src={h.won ? WIN_BADGE_IMG : LOSE_BADGE_IMG} alt={h.won ? t("shell.034") : t("shell.035")} title={h.won ? t("shell.034") : t("shell.035")}
                              style={{ width: 22, height: 22, objectFit: "contain", background: "var(--cs-badgeBg)", borderRadius: 4 }} />
                          ))}
                          {roleHistory.length === 0 && <span style={{ fontSize: 13, color: theme.textFaint }}>-</span>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          )}
        </div>
      )}

      {/* ---------- REPORT ---------- */}
      {tab === "report" && (
        <div>
          {players.length < 2 ? (
            <EmptyState text={t("report.001")} />
          ) : (
            <>
              <datalist id="champList">
                {[...(ddChamps ? ddChamps.map((x) => x.name) : CHAMPIONS), ...customChamps].map((ch) => <option key={ch} value={champLabel(ch)} />)}
              </datalist>
              <div style={{ fontSize: 13, color: theme.textFaint, marginBottom: 10 }}>
                {t("report.002")}
              </div>

              {/* ---- スクショ読み取り(OCR) ---- */}
              <div style={{ ...cardStyle, marginBottom: 16, borderColor: theme.accent }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <div style={{ flex: "1 1 240px" }}>
                    <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 3 }}>{t("report.003")}</div>
                    <div style={{ fontSize: 13, color: theme.textSub }}>
                      {teamOf("A").length === 5 && teamOf("B").length === 5
                        ? t("report.004")
                        : t("report.039")}
                    </div>
                  </div>
                  {teamOf("A").length === 5 && teamOf("B").length === 5 && (
                    <label className="cs-btn" style={{ cursor: "pointer" }}>
                      {t("report.006")}
                      <input type="file" accept="image/*" style={{ display: "none" }}
                        onChange={(e) => { if (e.target.files?.[0]) runOcrDirect(e.target.files[0]); e.target.value = ""; }} />
                    </label>
                  )}
                </div>
                {ocrBusy && <div style={{ marginTop: 8, fontSize: 14, color: theme.accent, fontWeight: 700 }}>{ocrBusy}</div>}

                {ocrRows && (
                  <div style={{ marginTop: 12, display: "flex", gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
                  <div style={{ flex: "1 1 380px", minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 14, fontWeight: 700 }}>{t("report.008")}</span>
                      <span style={{ fontSize: 13, color: theme.textFaint }}>{t("report.013")}</span>
                    </div>

                                          <>
                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                          {ocrRows.map((r, i) => (
                            <div key={i} onClick={() => setOcrActiveRow(i)} style={{
                              display: "grid", gridTemplateColumns: "36px 60px 60px 60px minmax(0,1fr)", gap: 6, alignItems: "center", fontSize: 14,
                              background: r.teamNo === 1 ? "rgba(217,143,50,0.06)" : "rgba(156,59,46,0.06)",
                              padding: "5px 8px", borderRadius: 5, cursor: "pointer",
                              outline: ocrActiveRow === i ? `2px solid ${theme.accent}` : "none",
                            }}>
                              <span style={{ color: r.teamNo === 1 ? theme.sideA : theme.sideB, fontWeight: 700, fontSize: 12 }}>{t("report.038", { n: i + 1 })}</span>
                              {["k", "d", "a"].map((f) => (
                                <input key={f} className="cs-input" type="number" min="0" max="100" style={{ padding: "3px 4px", fontSize: 14, textAlign: "center", minWidth: 0 }}
                                  value={r[f]} placeholder={f.toUpperCase()} onClick={(ev) => ev.stopPropagation()}
                                  onChange={(e) => setOcrRows(ocrRows.map((x, j) => (j === i ? { ...x, [f]: e.target.value } : x)))} />
                              ))}
                              <span style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: r.playerId ? theme.text : theme.textFaint }}>
                                {r.playerId ? nameOf(r.playerId) : t("report.015")}
                              </span>
                            </div>
                          ))}
                        </div>
                        <div style={{ marginTop: 10 }}>
                          {["A", "B"].map((side) => (
                            <div key={side} style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 6 }}>
                              <span style={{ fontSize: 13, fontWeight: 700, color: side === "A" ? theme.sideA : theme.sideB, width: 84, flexShrink: 0 }}>{sideLabel(side)}</span>
                              {teamOf(side).map((e) => {
                                const assigned = ocrRows.some((r) => r.playerId === e.playerId);
                                return (
                                  <button key={e.playerId} className="cs-btn-ghost" style={{
                                    padding: "4px 10px", fontSize: 13, whiteSpace: "nowrap",
                                    borderColor: assigned ? theme.borderTable : (side === "A" ? theme.sideA : theme.sideB),
                                    color: assigned ? theme.textFaint : theme.text,
                                    opacity: assigned ? 0.55 : 1,
                                  }} onClick={() => assignPlayerToActiveRow(e.playerId)}>
                                    {e.role} {nameOf(e.playerId)}
                                  </button>
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      </>
                    <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "center", flexWrap: "wrap" }}>
                      <button className="cs-btn" onClick={applyOcrToForm} disabled={!ocrRows.some((r) => r.playerId)}>
                        {t("report.036", { n: ocrRows.filter((r) => r.playerId).length })}
                      </button>
                      <button className="cs-btn-ghost" onClick={clearOcr}>{t("report.020")}</button>
                    </div>
                    <div style={{ fontSize: 13, color: theme.textFaint, marginTop: 4 }}>
                      {t("report.021")}
                    </div>
                  </div>
                  {ocrPreviewUrl && (
                    <div style={{ flex: "1 1 560px", minWidth: 320, maxWidth: 720, position: "sticky", top: 12 }}>
                      <div style={{ fontSize: 13, color: theme.textSub, marginBottom: 4 }}>{t("report.023")}</div>
                      <img src={ocrPreviewUrl} alt={t("report.024")} style={{ width: "100%", borderRadius: 6, border: `1px solid ${theme.border}` }} />
                    </div>
                  )}
                  </div>
                )}
                {reportImage && !ocrRows && (
                  <div style={{ marginTop: 8, fontSize: 13, color: theme.textSub }}>
                    {t("report.025")}
                    <button className="cs-btn-ghost" style={{ marginLeft: 8, padding: "2px 8px", fontSize: 12 }} onClick={() => setReportImage(null)}>{t("report.026")}</button>
                  </div>
                )}
              </div>
              <div className="cs-cols2" style={{ marginBottom: 16 }}>
                {["A", "B"].map((side) => (
                  <div key={side} style={{ ...cardStyle, borderColor: side === "A" ? theme.sideA : theme.sideB }}>
                    <label style={{ ...labelStyle, color: side === "A" ? theme.sideA : theme.sideB, fontWeight: 700 }}>{sideLabel(side)}</label>
                    <div className="cs-repbox" style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 8 }}>
                      {teamOf(side).map((e) => (
                        <div key={e.playerId} className="cs-reprow">
                          <select className="cs-input" style={{ padding: "5px 4px" }} value={e.role} onChange={(ev) => setEntryRole(e.playerId, ev.target.value)}>
                            {ROLES.map((r) => {
                              const p = players.find((x) => x.id === e.playerId);
                              return <option key={r} value={r}>{r} {p?.roles[r].prof}</option>;
                            })}
                          </select>
                          <span style={{ fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nameOf(e.playerId)}</span>
                          <input className="cs-input" list="champList" style={{ padding: "5px 6px", minWidth: 0 }} placeholder={t("report.017")}
                            value={champLabel(e.champion)} onChange={(ev) => setEntryChampion(e.playerId, ev.target.value)} />
                          {["k", "d", "a"].map((f) => (
                            <input key={f} className="cs-input" style={{ padding: "5px 3px", textAlign: "center", minWidth: 0 }}
                              placeholder={f.toUpperCase()} type="number" min="0"
                              value={kdaInputs[e.playerId]?.[f] ?? ""}
                              onChange={(ev) => setKdaInputs({ ...kdaInputs, [e.playerId]: { ...kdaInputs[e.playerId], [f]: Math.max(0, Math.min(100, Number(ev.target.value))) } })}
                            />
                          ))}
                          <X size={14} style={{ cursor: "pointer", color: theme.textFaint }} onClick={() => removeEntry(e.playerId)} />
                        </div>
                      ))}
                    </div>
                    <select className="cs-input" value="" onChange={(ev) => addEntry(ev.target.value, side)} style={{ width: 180 }}>
                      <option value="">{t("report.027")}</option>
                      {[...players].sort((a, b) => statusRank(a) - statusRank(b))
                        .filter((p) => !entries.some((e) => e.playerId === p.id)).map((p) => (
                        <option key={p.id} value={p.id}>{p.name}{p.status === "rest" ? t("report.028") : p.adjust ? t("report.029") : ""}</option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              <div style={{ display: "flex", gap: 20, alignItems: "flex-end", flexWrap: "wrap" }}>
                <div>
                  <label style={labelStyle}>{t("report.030")}</label>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button className="cs-btn-ghost" style={{ borderColor: winner === "A" ? theme.sideA : theme.borderInput, color: winner === "A" ? theme.sideA : theme.text }} onClick={() => setWinner("A")}>{t("report.031")}</button>
                    <button className="cs-btn-ghost" style={{ borderColor: winner === "B" ? theme.sideB : theme.borderInput, color: winner === "B" ? theme.sideB : theme.text }} onClick={() => setWinner("B")}>{t("report.032")}</button>
                  </div>
                </div>
                <div>
                  <label style={labelStyle}>{t("report.033")}</label>
                  <input className="cs-input" value={reporterName} onChange={(e) => setReporterName(e.target.value)} placeholder={t("report.034")} style={{ width: 180 }} />
                </div>
                <button className="cs-btn" disabled={teamOf("A").length === 0 || teamOf("B").length === 0 || !winner} onClick={submitReport} style={{ width: 220 }}>
                  {t("report.035")}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* ---------- PLAYER REQUESTS(ランク・熟練度の変更申請) ---------- */}
      {tab === "playerRequests" && (
        <div>
          {rankRequests.length === 0 ? (
            <EmptyState text={t("playerReq.001")} />
          ) : (
            <div style={cardStyle}>
              <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>{t("playerReq.007", { n: rankRequests.length })}</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {rankRequests.map((r) => {
                  const profDiffs = ROLES.filter((role) => r.toProfs[role] !== r.fromProfs[role]);
                  return (
                    <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "6px 0", borderBottom: `1px solid ${theme.borderTable}` }}>
                      <span style={{ fontWeight: 700 }}>{r.playerName}</span>
                      <span style={{ color: theme.textSub, display: "flex", flexDirection: "column", gap: 2 }}>
                        {r.toRank !== r.fromRank && <span>{t("shell.021")} {rankLabel(r.fromRank)} → <b style={{ color: theme.accent }}>{rankLabel(r.toRank)}</b></span>}
                        {profDiffs.length > 0 && <span>{t("playerReq.004")} {profDiffs.map((role) => `${role} ${r.fromProfs[role]}→${r.toProfs[role]}`).join(t("common.003"))}</span>}
                      </span>
                      <span style={{ fontSize: 13, color: theme.textFaint }}>{new Date(r.ts).toLocaleString(dateLocale())}</span>
                      <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
                        <button className="cs-btn" style={{ padding: "3px 12px", fontSize: 13 }} onClick={() => approveRankRequest(r.id)}>{t("playerReq.005")}</button>
                        <button className="cs-btn-ghost" style={{ padding: "3px 12px", fontSize: 13 }} onClick={() => rejectRankRequest(r.id)}>{t("playerReq.006")}</button>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ---------- PENDING ---------- */}
      {tab === "pending" && (
        <div>
          {pendingMatches.length === 0 ? (
            <EmptyState text={t("pending.001")} />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {pendingMatches.map((m) => (
                <div key={m.id} style={cardStyle}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, color: theme.textSub, marginBottom: 8 }}>
                    <span>{t("pending.002")} {reporterLabel(m.reporter)}</span>
                    <span>{new Date(m.timestamp).toLocaleString(dateLocale())}</span>
                  </div>
                  <div style={m.image ? { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, alignItems: "start" } : undefined} className={m.image ? "cs-cols2" : undefined}>
                    <div>
                      <MatchTeams m={m} nameOf={nameOf} />
                      {/* KDA/チャンプ詳細(画像と突き合わせやすいよう一覧表示) */}
                      {m.kda && Object.keys(m.kda).length > 0 && (
                        <div className="cs-scroll" style={{ marginTop: 8 }}>
                        <table className="cs-table" style={{ fontSize: 14 }}>
                          <thead><tr><th>{t("shell.028")}</th><th>{t("shell.030")}</th><th>{t("report.017")}</th><th>KDA</th></tr></thead>
                          <tbody>
                            {m.entries.map((e) => (
                              <tr key={e.playerId}>
                                <td style={{ color: e.team === "A" ? theme.sideA : theme.sideB, fontWeight: 700 }}>{nameOf(e.playerId)}</td>
                                <td>{e.role}</td>
                                <td>{champLabel(e.champion) || "-"}</td>
                                <td>{m.kda[e.playerId] ? `${m.kda[e.playerId].k}/${m.kda[e.playerId].d}/${m.kda[e.playerId].a}` : "-"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        </div>
                      )}
                    </div>
                    {m.image && (
                      <div>
                        <div style={{ fontSize: 13, color: theme.textSub, marginBottom: 4 }}>{t("pending.003")}</div>
                        <a href={m.image} target="_blank" rel="noreferrer">
                          <img src={m.image} alt="scoreboard" style={{ width: "100%", borderRadius: 6, border: `1px solid ${theme.border}` }} />
                        </a>
                      </div>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                    <button className="cs-btn" onClick={() => approveMatch(m.id)}>{t("pending.004")}</button>
                    <button className="cs-btn-ghost" onClick={() => (editMatchId === m.id ? setEditMatchId(null) : startEditMatch(m))}>{t("pending.005")}</button>
                    <button className="cs-btn-ghost" style={{ borderColor: theme.teamB, color: theme.teamB }} onClick={() => rejectMatch(m.id)}>{t("playerReq.006")}</button>
                  </div>
                  {editMatchId === m.id && editMatchForm && (
                    <MatchEditForm form={editMatchForm} players={players}
                      setEntryField={setEditEntryField} setKda={setEditKda} setEntryPlayer={setEntryPlayer}
                      setWinner={(w) => setEditMatchForm({ ...editMatchForm, winner: w })}
                      error={editMatchError} onSave={saveMatchEdit} onCancel={() => setEditMatchId(null)}
                      champList={ddChamps ? ddChamps.map((x) => x.name) : CHAMPIONS} customChamps={customChamps} />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ---------- HISTORY: PLAYER(個別履歴) ---------- */}
      {tab === "historyPlayer" && (
        <div>
          {approvedMatches.length === 0 ? (
            <EmptyState text={t("histP.001")} />
          ) : (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
                <label style={{ fontSize: 16, color: theme.textSub }}>{t("histP.002")}</label>
                <select className="cs-input" value={chartPlayerId || ""} onChange={(e) => setChartPlayerId(e.target.value)}>
                  {players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <label style={{ fontSize: 16, color: theme.textSub }}>{t("histP.003")}</label>
                <select className="cs-input" value={chartRole} onChange={(e) => setChartRole(e.target.value)}>
                  {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
              <div style={{ height: 220, marginBottom: 22 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid stroke={theme.borderTable} />
                    <XAxis dataKey="idx" stroke={theme.textFaint} fontSize={14} label={{ value: t("histP.004"), position: "insideBottom", offset: -3, fill: theme.textFaint, fontSize: 14 }} />
                    <YAxis stroke={theme.textFaint} fontSize={14} domain={["auto", "auto"]} />
                    <Tooltip contentStyle={{ background: theme.surface, border: `1px solid ${theme.borderInput}`, fontSize: 15.5 }} />
                    <Line type="monotone" dataKey="mu" stroke={theme.accentBright} strokeWidth={2} dot={{ r: 2 }} name={t("board.004")} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div style={{ fontSize: 13, color: theme.textFaint, marginBottom: 8 }}>
                {t("histP.005")}
              </div>
              <MatchHistoryTable matches={approvedMatches.filter((m) => !chartPlayerId || m.entries.some((e) => e.playerId === chartPlayerId))}
                renderRow={(m) => renderMatchRow(m, { readOnly: true })} />
            </>
          )}
        </div>
      )}

      {/* ---------- HISTORY: ALL(全体履歴) ---------- */}
      {tab === "historyAll" && (
        <div>
          {approvedMatches.length === 0 ? (
            <EmptyState text={t("histP.001")} />
          ) : (
            <>
              <div style={{ fontSize: 14, color: theme.textSub, marginBottom: 10 }}>
                {t("histAll.001")} {approvedMatches.length} {t("histAll.002")}
              </div>
              <MatchHistoryTable matches={approvedMatches} renderRow={(m) => renderMatchRow(m, { readOnly: false })} />
              <div style={{ fontSize: 13, color: theme.textFaint, marginTop: 8 }}>
                {t("histAll.003")}
              </div>
            </>
          )}
        </div>
      )}


      {/* ---------- RECORDS (TOP記録) ---------- */}
      {tab === "records" && (() => {
        // 単試合記録: 全選手のkdaHistoryから収集(ロールフィルタ対応)
        const roleFiltered = (h) => recordRole === "ALL" || h.role === recordRole;
        const events = [];
        players.forEach((p) => p.kdaHistory.forEach((h) => {
          if ((h.k != null || h.d != null || h.a != null) && roleFiltered(h)) {
            events.push({ id: p.id, name: p.name, k: h.k || 0, d: h.d || 0, a: h.a || 0, champion: h.champion || "-", role: h.role, ts: h.ts, won: h.won });
          }
        }));
        const top = (key) => [...events].sort((x, y) => y[key] - x[key]).slice(0, 10);
        // 累計・平均系(ロールフィルタ時は3戦/5戦の閾値もそのロール内試合数で判定)
        const agg = computePlayerAggList(players, recordRole);
        const eligible = agg.filter((x) => x.games >= 5);
        const dateOf = (ts) => new Date(ts).toLocaleDateString(dateLocale());
        const RECORD_DEFS = [
          { key: "kill1", label: t("records.001"), rows: top("k").filter((e) => e.k > 0),
            cols: [
              { label: t("shell.028"), get: (r) => r.name, style: { fontWeight: 700 } },
              { label: t("records.002"), get: (r) => r.k, style: { fontWeight: 700, fontSize: 19 } },
              { label: t("report.017"), get: (r) => <><ChampIcon name={r.champion} />{champLabel(r.champion)}</> },
              { label: t("records.003"), get: (r) => dateOf(r.ts), style: { color: theme.textFaint, fontSize: 14 } },
            ] },
          { key: "assist1", label: t("records.004"), rows: top("a").filter((e) => e.a > 0),
            cols: [
              { label: t("shell.028"), get: (r) => r.name, style: { fontWeight: 700 } },
              { label: t("records.005"), get: (r) => r.a, style: { fontWeight: 700, fontSize: 19 } },
              { label: t("report.017"), get: (r) => <><ChampIcon name={r.champion} />{champLabel(r.champion)}</> },
              { label: t("records.003"), get: (r) => dateOf(r.ts), style: { color: theme.textFaint, fontSize: 14 } },
            ] },
          { key: "death1", label: t("records.006"), rows: top("d").filter((e) => e.d > 0),
            cols: [
              { label: t("shell.028"), get: (r) => r.name, style: { fontWeight: 700 } },
              { label: t("records.007"), get: (r) => r.d, style: { fontWeight: 700, fontSize: 19, color: theme.teamB } },
              { label: t("report.017"), get: (r) => <><ChampIcon name={r.champion} />{champLabel(r.champion)}</> },
              { label: t("records.003"), get: (r) => dateOf(r.ts), style: { color: theme.textFaint, fontSize: 14 } },
            ] },
          { key: "killTotal", label: t("records.008"), rows: [...agg].filter((x) => x.totalK > 0).sort((x, y) => y.totalK - x.totalK).slice(0, 10),
            cols: [
              { label: t("shell.028"), get: (r) => r.name, style: { fontWeight: 700 } },
              { label: t("records.008"), get: (r) => r.totalK, style: { fontWeight: 700, fontSize: 19 } },
              { label: t("histP.004"), get: (r) => r.kdaGames, style: { color: theme.textSub } },
            ] },
          { key: "assistTotal", label: t("records.009"), rows: [...agg].filter((x) => x.totalA > 0).sort((x, y) => y.totalA - x.totalA).slice(0, 10),
            cols: [
              { label: t("shell.028"), get: (r) => r.name, style: { fontWeight: 700 } },
              { label: t("records.009"), get: (r) => r.totalA, style: { fontWeight: 700, fontSize: 19 } },
              { label: t("histP.004"), get: (r) => r.kdaGames, style: { color: theme.textSub } },
            ] },
          { key: "deathTotal", label: t("records.010"), rows: [...agg].filter((x) => x.totalD > 0).sort((x, y) => y.totalD - x.totalD).slice(0, 10),
            cols: [
              { label: t("shell.028"), get: (r) => r.name, style: { fontWeight: 700 } },
              { label: t("records.010"), get: (r) => r.totalD, style: { fontWeight: 700, fontSize: 19, color: theme.teamB } },
              { label: t("histP.004"), get: (r) => r.kdaGames, style: { color: theme.textSub } },
            ] },
          { key: "avgK", label: t("records.011"), rows: [...agg].filter((x) => x.kdaGames >= 3).sort((x, y) => y.avgK - x.avgK).slice(0, 10),
            cols: [
              { label: t("shell.028"), get: (r) => r.name, style: { fontWeight: 700 } },
              { label: t("records.011"), get: (r) => r.avgK.toFixed(1), style: { fontWeight: 700, fontSize: 19 } },
              { label: t("records.012"), get: (r) => r.kdaGames, style: { color: theme.textSub } },
            ] },
          { key: "avgA", label: t("records.013"), rows: [...agg].filter((x) => x.kdaGames >= 3).sort((x, y) => y.avgA - x.avgA).slice(0, 10),
            cols: [
              { label: t("shell.028"), get: (r) => r.name, style: { fontWeight: 700 } },
              { label: t("records.013"), get: (r) => r.avgA.toFixed(1), style: { fontWeight: 700, fontSize: 19 } },
              { label: t("records.012"), get: (r) => r.kdaGames, style: { color: theme.textSub } },
            ] },
          { key: "avgD", label: t("records.014"), rows: [...agg].filter((x) => x.kdaGames >= 3).sort((x, y) => y.avgD - x.avgD).slice(0, 10),
            cols: [
              { label: t("shell.028"), get: (r) => r.name, style: { fontWeight: 700 } },
              { label: t("records.014"), get: (r) => r.avgD.toFixed(1), style: { fontWeight: 700, fontSize: 19, color: theme.teamB } },
              { label: t("records.012"), get: (r) => r.kdaGames, style: { color: theme.textSub } },
            ] },
          { key: "wr", label: t("board.006"), rows: [...eligible].sort((x, y) => y.wr - x.wr).slice(0, 10),
            cols: [
              { label: t("shell.028"), get: (r) => r.name, style: { fontWeight: 700 } },
              { label: t("board.006"), get: (r) => `${Math.round(r.wr * 100)}%`, style: { fontWeight: 700, fontSize: 19 } },
              { label: t("histP.004"), get: (r) => r.games, style: { color: theme.textSub } },
            ] },
          { key: "kda", label: t("records.015"), rows: [...eligible].filter((x) => x.kdaGames >= 5).sort((x, y) => y.kdaRatio - x.kdaRatio).slice(0, 10),
            cols: [
              { label: t("shell.028"), get: (r) => r.name, style: { fontWeight: 700 } },
              { label: "KDA", get: (r) => r.kdaRatio.toFixed(2), style: { fontWeight: 700, fontSize: 19 } },
              { label: t("records.012"), get: (r) => r.kdaGames, style: { color: theme.textSub } },
            ] },
          // 参加回数: 勝敗が確定した試合数。閾値を設けず全選手を対象にする(参加を促す指標のため)
          { key: "games", label: t("records.026"), headRight: t("records.027", { n: approvedMatches.length }),
            rows: [...agg].filter((x) => x.games > 0).sort((x, y) => y.games - x.games).slice(0, 10),
            cols: [
              { label: t("shell.028"), get: (r) => r.name, style: { fontWeight: 700 } },
              { label: t("records.026"), get: (r) => r.games, style: { fontWeight: 700, fontSize: 19 } },
              { label: t("records.028"), get: (r) => (approvedMatches.length ? `${Math.round(r.games / approvedMatches.length * 100)}%` : "-"), style: { color: theme.textSub } },
              { label: t("board.006"), get: (r) => `${Math.round(r.wr * 100)}%`, style: { color: theme.textSub } },
            ] },
        ];
        const active = RECORD_DEFS.find((d) => d.key === recordSubTab) || RECORD_DEFS[0];
        // 全登録試合のサイド別勝率
        const sideAgg = { A: 0, B: 0 };
        approvedMatches.forEach((m) => { if (sideAgg[m.winner] != null) sideAgg[m.winner]++; });
        const sideTotal = sideAgg.A + sideAgg.B;

        // ---- 選手詳細パネル(右側)用データ。サブタブ共通で選択選手を保持する ----
        const selectedId = (recordSelectedPlayerId && players.some((p) => p.id === recordSelectedPlayerId))
          ? recordSelectedPlayerId
          : (active.rows[0]?.id ?? players[0]?.id ?? null);
        const selectedPlayer = players.find((p) => p.id === selectedId) || null;
        const detail = selectedPlayer && computePlayerProfile(selectedPlayer, recordRole, players, matches, approvedMatches);

        // スコア一覧の比較マーカー: 現在のロールフィルタと同条件(3戦以上)の他選手平均
        const cmpAvg = computeCmpAvg(agg, selectedId);
        return (
          <div>
            <div style={{ ...cardStyle, marginBottom: 14, display: "flex", gap: 20, flexWrap: "wrap", alignItems: "center" }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: theme.textSub }}>{t("records.025", { n: sideTotal })}</div>
              <div style={{ fontSize: 17, fontWeight: 700, color: theme.sideA }}>
                {t("records.018")} {sideTotal ? Math.round(sideAgg.A / sideTotal * 100) : "-"}%
                <span style={{ fontSize: 13, color: theme.textFaint, fontWeight: 400 }}> ({sideAgg.A}{t("records.019")}</span>
              </div>
              <div style={{ fontSize: 17, fontWeight: 700, color: theme.sideB }}>
                {t("records.020")} {sideTotal ? Math.round(sideAgg.B / sideTotal * 100) : "-"}%
                <span style={{ fontSize: 13, color: theme.textFaint, fontWeight: 400 }}> ({sideAgg.B}{t("records.019")}</span>
              </div>
              {sideTotal > 0 && (
                <div style={{ flex: "1 1 160px", minWidth: 120, height: 10, borderRadius: 5, overflow: "hidden", display: "flex", border: `1px solid ${theme.border}` }}>
                  <div style={{ width: `${(sideAgg.A / sideTotal) * 100}%`, background: theme.sideA }} />
                  <div style={{ flex: 1, background: theme.sideB }} />
                </div>
              )}
            </div>
            <div className="cs-scroll" style={{ display: "flex", gap: 6, marginBottom: 10, flexWrap: "wrap" }}>
              {["ALL", ...ROLES].map((r) => (
                <button key={r} className="cs-btn-ghost"
                  style={{ padding: "5px 12px", fontSize: 14, whiteSpace: "nowrap",
                    borderColor: recordRole === r ? theme.accent : theme.borderInput,
                    color: recordRole === r ? theme.accent : theme.textSub,
                    fontWeight: recordRole === r ? 700 : 400 }}
                  onClick={() => setRecordRole(r)}>
                  {r === "ALL" ? t("board.001") : r}
                </button>
              ))}
            </div>
            <div className="cs-scroll" style={{ display: "flex", gap: 4, overflowX: "auto", marginBottom: 14 }}>
              {RECORD_DEFS.map((d) => (
                <button key={d.key} className="cs-btn-ghost"
                  style={{ padding: "7px 16px", fontSize: 15, whiteSpace: "nowrap",
                    borderColor: recordSubTab === d.key ? theme.accent : theme.borderInput,
                    color: recordSubTab === d.key ? theme.accent : theme.textSub,
                    fontWeight: recordSubTab === d.key ? 700 : 500 }}
                  onClick={() => setRecordSubTab(d.key)}>
                  {d.label}
                </button>
              ))}
            </div>
            <div className="cs-side-narrow">
              <div style={cardStyle}>
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
                  <div style={{ fontSize: 19, fontWeight: 700, color: theme.accent }}>{active.label}{brackets()[0]}{active.key.startsWith("kill1") || active.key === "assist1" || active.key === "death1" ? t("records.021") : active.key === "wr" || active.key === "kda" ? t("records.022") : t("records.023")}{brackets()[1]}</div>
                  {active.headRight && (
                    <div style={{ fontSize: 19, fontWeight: 700, color: theme.textSub }}>{active.headRight}</div>
                  )}
                </div>
                {active.rows.length === 0 ? (
                  <div style={{ fontSize: 15, color: theme.textFaint }}>{t("records.024")}</div>
                ) : (
                  <div className="cs-scroll">
                  <table className="cs-table">
                    <thead><tr><th>#</th>{active.cols.map((cl) => <th key={cl.label}>{cl.label}</th>)}</tr></thead>
                    <tbody>
                      {active.rows.map((r, i) => (
                        <tr key={i} onClick={() => r.id && setRecordSelectedPlayerId(r.id)}
                          style={{ cursor: r.id ? "pointer" : "default", background: r.id && r.id === selectedId ? theme.surfaceAlt : "transparent" }}>
                          <td style={{ color: i < 3 ? theme.accent : theme.textSub, fontWeight: 700 }}>{i + 1}</td>
                          {active.cols.map((cl) => <td key={cl.label} style={cl.style}>{cl.get(r)}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                )}
              </div>

              <div>
                {!detail ? (
                  <EmptyState text={t("records.024")} />
                ) : (
                  <>
                    <div style={{ ...cardStyle, marginBottom: 12, display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                      <div>
                        <div style={{ fontSize: 20, fontWeight: 700 }}>{detail.p.name}</div>
                        <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                          {detail.roleBadges.map(([role, n]) => (
                            <span key={role} style={{ fontSize: 13, fontWeight: 700, padding: "2px 8px", borderRadius: 10, border: `1px solid ${theme.borderInput}`, color: theme.textSub }}>
                              {role} {n}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 20 }}>
                        <div style={{ textAlign: "center" }}>
                          <div style={{ fontSize: 13, color: theme.textFaint }}>{t("records.031")}</div>
                          <div style={{ fontSize: 20, fontWeight: 700 }}>{detail.games}</div>
                        </div>
                        <div style={{ textAlign: "center" }}>
                          <div style={{ fontSize: 13, color: theme.textFaint }}>{t("board.006")}</div>
                          <div style={{ fontSize: 20, fontWeight: 700, color: theme.accentBright }}>{Math.round(detail.wr * 100)}%</div>
                        </div>
                        <div style={{ textAlign: "center" }}>
                          <div style={{ fontSize: 13, color: theme.textFaint }}>KDA</div>
                          <div style={{ fontSize: 20, fontWeight: 700 }}>{detail.kdaRatio.toFixed(2)}</div>
                        </div>
                      </div>
                    </div>

                    <div className="cs-cols2" style={{ marginBottom: 12 }}>
                      <div style={cardStyle}>
                        <div style={{ fontSize: 13, color: theme.textSub, marginBottom: 8, fontWeight: 700 }}>{t("stats.012")}</div>
                        {["A", "B"].map((s) => {
                          const st = detail.sideStat[s];
                          const pct = st.g ? Math.round((st.w / st.g) * 100) : 0;
                          return (
                            <div key={s} style={{ marginBottom: 8 }}>
                              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, fontWeight: 700 }}>
                                <span>{sideLabel(s)} ({st.g})</span>
                                <span style={{ fontWeight: 700 }}>{st.g ? `${pct}%` : "-"}</span>
                              </div>
                              <div style={{ height: 6, borderRadius: 3, background: theme.borderTable, overflow: "hidden", marginTop: 3 }}>
                                <div style={{ width: `${pct}%`, height: "100%", background: s === "A" ? theme.sideA : theme.sideB }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div style={cardStyle}>
                        <div style={{ fontSize: 13, color: theme.textSub, marginBottom: 8, fontWeight: 700 }}>{t("records.016")}</div>
                        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 8 }}>
                          {detail.recent.length === 0 ? (
                            <span style={{ fontSize: 13, color: theme.textFaint }}>{t("stats.015")}</span>
                          ) : detail.recent.map((h, i) => (
                            <img key={i} src={h.won ? WIN_BADGE_IMG : LOSE_BADGE_IMG} alt={h.won ? t("shell.034") : t("shell.035")} title={h.won ? t("shell.034") : t("shell.035")}
                              style={{ width: 26, height: 26, objectFit: "contain", background: "var(--cs-badgeBg)", borderRadius: 4, padding: 1 }} />
                          ))}
                        </div>
                        {detail.recent.length > 0 && (
                          <div style={{ fontSize: 13, color: theme.textSub }}>
                            {t("records.032", { w: detail.recentWins, l: detail.recent.length - detail.recentWins })}
                            {detail.streak >= 2 && (detail.streakWon ? t("records.033", { n: detail.streak }) : t("records.034", { n: detail.streak }))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div style={{ ...cardStyle, marginBottom: 12 }}>
                      <div style={{ fontSize: 13, color: theme.textSub, marginBottom: 8, fontWeight: 700 }}>{t("records.017")}</div>
                      {scoreBarRows(detail, cmpAvg)}
                    </div>

                    {pairSplitToggle}
                    <div className="cs-cols2">
                      <div style={cardStyle}>
                        <div style={{ fontSize: 13, color: theme.textSub, marginBottom: 8, fontWeight: 700 }}>{t("records.029")}</div>
                        {(pairRoleSplit ? detail.synergyRoleList : detail.synergyList).length === 0 ? (
                          <div style={{ fontSize: 13, color: theme.textFaint }}>{t("records.024")}</div>
                        ) : (pairRoleSplit ? detail.synergyRoleList : detail.synergyList).map((x) => pairRow(x, theme.accentBright))}
                      </div>
                      <div style={cardStyle}>
                        <div style={{ fontSize: 13, color: theme.textSub, marginBottom: 8, fontWeight: 700 }}>{t("records.030")}</div>
                        {(pairRoleSplit ? detail.counterRoleList : detail.counterList).length === 0 ? (
                          <div style={{ fontSize: 13, color: theme.textFaint }}>{t("records.024")}</div>
                        ) : (pairRoleSplit ? detail.counterRoleList : detail.counterList).map((x) => pairRow(x, theme.teamB))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* ---------- CHAMP PICK(チャンピオンのピック率) ---------- */}
      {tab === "champPick" && (
        <ChampPickTab matches={matches} players={players} ChampIcon={ChampIcon}
          onOpenPlayer={(id) => { setStatsPlayerId(id); setTab("stats"); }} />
      )}

      {/* ---------- RATE TABLE(ランク別レート基準の早見表) ---------- */}
      {tab === "rateTable" && (
        <div>
          <div style={{ ...cardStyle, marginBottom: 12, fontSize: 13, color: theme.textSub, lineHeight: 1.7 }}>
            {t("board.015")}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16, alignItems: "start" }}>
            <div>
              <div style={{ fontSize: 15, color: theme.textSub, marginBottom: 6, fontWeight: 700 }}>{t("board.017")}</div>
              <table className="cs-table">
                <thead><tr><th>{t("board.016")}</th><th>{t("board.017")}</th></tr></thead>
                <tbody>
                  {RANKS.map(([label, mu]) => (
                    <tr key={label}>
                      <td style={{ fontWeight: 700 }}>{rankLabel(label)}</td>
                      <td style={{ fontSize: 17, fontWeight: 700 }}>{mu}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <div style={{ fontSize: 15, color: theme.textSub, marginBottom: 6, fontWeight: 700 }}>{t("board.018")}</div>
              <table className="cs-table">
                <thead><tr><th>{t("board.019")}</th><th>×</th></tr></thead>
                <tbody>
                  {PROFS.map((pf) => (
                    <tr key={pf}>
                      <td><ProfBadge prof={pf} /></td>
                      <td style={{ fontSize: 17, fontWeight: 700 }}>{PROF_RATE[pf].toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ---------- ITEM EFFICIENCY(アイテム金銭効率) ---------- */}
      {tab === "itemEfficiency" && <ItemEfficiencyTab />}

      {tab === "champGrowth" && <ChampGrowthTab />}

      {tab === "roleImpact" && <RoleImpactTab players={players} matches={matches} />}

      {tab === "pairSynergy" && <PairSynergyTab players={players} matches={matches} />}

      {/* ---------- REQUEST BOARD(要望掲示板) ---------- */}
      {tab === "requestBoard" && <RequestBoardTab requests={requests} />}

      {tab === "teamBuilder" && <TeamBuilderTab players={players} ChampIcon={ChampIcon} />}

      {/* ---------- FEARLESS(フィアレス大会) ---------- */}
      {["fxTeams", "fxBracket", "fxDraft", "fxPicks", "fxStats"].includes(tab) && (
        <FearlessTab view={tab} data={fearlessData} players={players} ChampIcon={ChampIcon} ddVer={ddVer} champImgMap={champImgMap}
          champOptions={[...(ddChamps ? ddChamps.map((x) => x.name) : CHAMPIONS), ...customChamps]}
          // ドラフトの一覧は公式のチャンピオンのみ(試合報告から学習した名前は誤入力を含み得るため入れない)
          draftChamps={ddChamps ? ddChamps.map((x) => x.name) : CHAMPIONS}
          selTid={fxTid} setSelTid={setFxTid} seriesKey={fxSeriesKey} setSeriesKey={setFxSeriesKey} setTab={setTab}
          onOpenPlayer={(id) => { setStatsPlayerId(id); setTab("stats"); }} />
      )}
      {tab === "fearless" && (
        <FearlessDraftTab champList={ddChamps ? ddChamps.map((x) => x.name) : CHAMPIONS} ddVer={ddVer} champImgMap={champImgMap} />
      )}

      {/* ---------- PERSONAL STATS ---------- */}
      {/* ---------- SCOUT: MULTI SEARCH(ロール別対面比較) ---------- */}
      {tab === "scoutMulti" && (() => {
        const br = scoutLobby === 1 && balanceResult2 ? balanceResult2 : balanceResult;
        if (!br || !br.teamA) {
          return <EmptyState text={t("scoutMulti.001")} />;
        }
        const brWarnRoles = new Set(matchupGaps(br, players, matchupThreshold).map((w) => w.role)); // 表示中の試合の対面格差
        const statFor = (playerId, role) => {
          const p = players.find((x) => x.id === playerId);
          if (!p) return null;
          const rh = p.kdaHistory.filter((h) => h.role === role);
          const wins = rh.filter((h) => h.won).length;
          const kdaGames = rh.filter((h) => h.k != null);
          const sum = (f) => kdaGames.reduce((s, h) => s + (h[f] || 0), 0);
          // 得意チャンピオンTOP3: 試合数の多い順(同数は勝率順)。champion未記録は除外。
          const cc = {};
          p.kdaHistory.forEach((h) => {
            if (!h.champion) return;
            if (!cc[h.champion]) cc[h.champion] = { games: 0, wins: 0 };
            cc[h.champion].games++;
            if (h.won) cc[h.champion].wins++;
          });
          const top = Object.entries(cc)
            .sort((a, b) => b[1].games - a[1].games || (b[1].wins / b[1].games) - (a[1].wins / a[1].games))
            .slice(0, 3);
          return {
            p,
            roleMu: p.roles[role]?.mu,
            roleSigma: p.roles[role]?.sigma,
            prof: p.roles[role]?.prof,
            games: rh.length, wins, losses: rh.length - wins,
            avgKda: kdaGames.length ? `${(sum("k")/kdaGames.length).toFixed(1)}/${(sum("d")/kdaGames.length).toFixed(1)}/${(sum("a")/kdaGames.length).toFixed(1)}` : "-",
            kdRatio: kdaGames.length ? ((sum("k")+sum("a"))/Math.max(sum("d"),1)).toFixed(2) : null,
            topChamps: top,
            url: opggUrl(p.summonerName),
          };
        };
        const sideCell = (s, align) => {
          if (!s) return <td style={{ color: theme.textFaint }}>-</td>;
          return (
            <td style={{ textAlign: align, padding: "10px 8px", whiteSpace: "normal" }}>
              <div style={{ fontWeight: 700, fontSize: 16, display: "flex", alignItems: "center", gap: 6, justifyContent: align === "right" ? "flex-end" : "flex-start" }}>
                {align === "right" && s.url && (
                  <a href={s.url} target="_blank" rel="noopener noreferrer" title={t("scoutMulti.002")} style={{ color: theme.accentBright, display: "inline-flex" }}>
                    <ExternalLink size={14} />
                  </a>
                )}
                <span style={{ cursor: "pointer" }} onClick={() => { setScoutPlayerId(s.p.id); setTab("scoutStats"); }} title={t("scoutMulti.003")}>{s.p.name}</span>
                {align === "left" && s.url && (
                  <a href={s.url} target="_blank" rel="noopener noreferrer" title={t("scoutMulti.002")} style={{ color: theme.accentBright, display: "inline-flex" }}>
                    <ExternalLink size={14} />
                  </a>
                )}
              </div>
              <div style={{ fontSize: 13, color: theme.textSub, marginTop: 2 }}>
                {rankLabel(s.p.rank)} {t("scoutMulti.004")} {s.roleMu != null ? s.roleMu.toFixed(1) : "-"}pt <ProfBadge prof={s.prof} />
              </div>
              <div style={{ fontSize: 13, color: theme.textSub }}>
                {s.games ? t("scoutMulti.018", { w: s.wins, l: s.losses }) : t("scoutMulti.005")}{s.kdRatio ? t("scoutMulti.019", { kda: s.avgKda, kd: s.kdRatio }) : ""}
              </div>
              <div style={{ fontSize: 13, color: theme.textFaint, marginTop: 2, display: "flex", gap: 8, flexWrap: "wrap", justifyContent: align === "right" ? "flex-end" : "flex-start" }}>
                {s.topChamps.length ? s.topChamps.map(([n, st]) => (
                  <span key={n} style={{ display: "inline-flex", alignItems: "center", gap: 2 }} title={champLabel(n)}>
                    <ChampIcon name={n} size={18} />
                    {t("scoutMulti.017", { games: st.games, pct: Math.round((st.wins / st.games) * 100) })}
                  </span>
                )) : t("scoutMulti.007")}
              </div>
            </td>
          );
        };
        return (
          <div>
            <div style={{ fontSize: 14, color: theme.textSub, marginBottom: 10 }}>
              {t("scoutMulti.008")}
            </div>
            {balanceResult2 && (
              <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
                {[0, 1].map((li) => (
                  <button key={li} className="cs-btn-ghost" onClick={() => setScoutLobby(li)}
                    style={{ padding: "4px 14px", fontSize: 14, borderColor: (scoutLobby === 1 ? 1 : 0) === li ? theme.accent : theme.borderInput, color: (scoutLobby === 1 ? 1 : 0) === li ? theme.accent : theme.textSub, fontWeight: (scoutLobby === 1 ? 1 : 0) === li ? 700 : 400 }}>
                    {t("balance.103", { n: li + 1 })}
                  </button>
                ))}
              </div>
            )}
            {br.teamA.length === 5 && br.teamB.length === 5 && (() => {
              const teamAFull = br.teamA.map((x) => ({ mu: slotLiveMu(x, players), sigma: players.find((p) => p.id === x.id)?.roles[x.role]?.sigma ?? SIGMA_RATED }));
              const teamBFull = br.teamB.map((x) => ({ mu: slotLiveMu(x, players), sigma: players.find((p) => p.id === x.id)?.roles[x.role]?.sigma ?? SIGMA_RATED }));
              const pA = teamWinProb(teamAFull, teamBFull);
              const pct = Math.round(pA * 100);
              return (
                <div style={{ ...cardStyle, marginBottom: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 15, fontWeight: 700, marginBottom: 6 }}>
                    <span style={{ color: theme.sideA }}>{t("scoutMulti.009")} {pct}%</span>
                    <span style={{ color: theme.sideB }}>{t("scoutMulti.010")} {100 - pct}%</span>
                  </div>
                  <div style={{ display: "flex", height: 16, borderRadius: 8, overflow: "hidden" }}>
                    <div style={{ width: `${pct}%`, background: `linear-gradient(135deg, var(--cs-headAFrom), var(--cs-headATo))` }} />
                    <div style={{ width: `${100 - pct}%`, background: `linear-gradient(135deg, var(--cs-headBFrom), var(--cs-headBTo))` }} />
                  </div>
                  <div style={{ fontSize: 12, color: theme.textFaint, marginTop: 6 }}>
                    {t("scoutMulti.011")}
                  </div>
                </div>
              );
            })()}
            <div className="cs-scroll">
            <table className="cs-table">
              <thead>
                <tr>
                  <th style={{ width: "44%", background: "linear-gradient(135deg, var(--cs-headAFrom), var(--cs-headATo))", color: "#FFFFFF" }}>{t("report.011")}</th>
                  <th style={{ width: "12%" }}>{t("shell.030")}</th>
                  <th style={{ width: "44%", background: "linear-gradient(135deg, var(--cs-headBFrom), var(--cs-headBTo))", color: "#FFFFFF" }}>{t("report.012")}</th>
                </tr>
              </thead>
              <tbody>
                {ROLES.map((role) => {
                  const a = br.teamA.find((x) => x.role === role);
                  const b = br.teamB.find((x) => x.role === role);
                  const sa = a ? statFor(a.id, role) : null;
                  const sb = b ? statFor(b.id, role) : null;
                  const diff = sa?.roleMu != null && sb?.roleMu != null ? sa.roleMu - sb.roleMu : null;
                  const gapWarn = brWarnRoles.has(role);
                  return (
                    <tr key={role} style={{ boxShadow: gapWarn ? `inset 0 0 0 2px ${theme.teamB}` : "none" }}>
                      {sideCell(sa, "right")}
                      <td style={{ fontWeight: 700, fontSize: 15 }}>
                        {role}
                        {diff != null && (
                          <div style={{ fontSize: 12, fontWeight: 700, color: diff > 0 ? theme.accentBright : diff < 0 ? theme.teamB : theme.textFaint }}>
                            {diff > 0 ? t("scoutMulti.015", { v: diff.toFixed(1) }) : diff < 0 ? t("scoutMulti.016", { v: (-diff).toFixed(1) }) : t("scoutMulti.012")}
                          </div>
                        )}
                        {gapWarn && <div style={{ fontSize: 11.5, fontWeight: 700, color: theme.teamB, marginTop: 2 }}>{t("scoutMulti.021")}</div>}
                        {sa?.roleMu != null && sb?.roleMu != null && sa.roleSigma != null && sb.roleSigma != null && (() => {
                          const pA = winProb(sa.roleMu, sa.roleSigma, sb.roleMu, sb.roleSigma);
                          const pct = Math.round(pA * 100);
                          // このレーティング方式ではσ収束後でも1ディビジョン差(数pt)が数%の差にしかならないため、
                          // 「互角」帯を49〜51%(±1pt)まで狭め、それ以外は必ず数値を表示する(以前の45〜55%は
                          // 実質ほぼ全ケースを飲み込んでしまい、意味のある差を隠していたため)
                          const even = pct >= 49 && pct <= 51;
                          return (
                            <div style={{ marginTop: 6 }} title={t("scoutMulti.013")}>
                              <div style={{ display: "flex", height: 8, borderRadius: 4, overflow: "hidden", border: even ? `1px solid ${theme.accent}` : "none" }}>
                                <div style={{ width: `${pct}%`, background: theme.sideA }} />
                                <div style={{ width: `${100 - pct}%`, background: theme.sideB }} />
                              </div>
                              <div style={{ fontSize: 11, fontWeight: 700, marginTop: 2, color: theme.textFaint }}>
                                {pct}% | {100 - pct}%{even && t("scoutMulti.014")}
                              </div>
                            </div>
                          );
                        })()}
                      </td>
                      {sideCell(sb, "left")}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
            {brWarnRoles.size > 0 && (
              <div style={{ fontSize: 13, color: theme.textSub, marginTop: 8 }}>
                {t("scoutMulti.022", { th: matchupThreshold })}
              </div>
            )}
          </div>
        );
      })()}

      {(tab === "stats" || tab === "scoutStats") && (() => {
        const restricted = tab === "scoutStats";
        // 2試合同時のときは両試合の出場者(20人)。それ以外は従来どおり席決めの10人
        const lobbyIds = balanceResult2 && balanceResult?.teamA ? new Set([balanceResult, balanceResult2].flatMap((r) => [...r.teamA, ...r.teamB]).map((x) => x.id)) : null;
        const pool = restricted ? players.filter((p) => (lobbyIds ? lobbyIds.has(p.id) : seating.seatedIds.includes(p.id))) : players;
        const curId = restricted ? scoutPlayerId : statsPlayerId;
        const setCurId = restricted ? setScoutPlayerId : setStatsPlayerId;
        return (
        <div>
          {restricted && pool.length === 0 ? (
            <EmptyState text={t("stats.001")} />
          ) : pool.length === 0 ? (
            <EmptyState text={t("stats.002")} />
          ) : (() => {
            const sp = pool.find((p) => p.id === (curId || pool[0].id)) || pool[0];
            const fullProfile = computePlayerProfile(sp, "ALL", players, matches, approvedMatches);
            // ロール指定時: 参加率・KDA・勝率・サイド別・スコア一覧・相性・直近の調子をそのロールの試合だけで集計(比較の平均も同じロール)
            const profile = statsRole === "ALL" ? fullProfile : computePlayerProfile(sp, statsRole, players, matches, approvedMatches);
            const cmpAvg = computeCmpAvg(computePlayerAggList(players, statsRole), sp.id);
            const hist = fullProfile.history;
            const byRole = ROLES.map((r) => {
              const h = hist.filter((x) => x.role === r);
              const w = h.filter((x) => x.won).length;
              return { role: r, games: h.length, wins: w, losses: h.length - w };
            });
            const champCount = {};
            hist.forEach((x) => { if (x.champion) champCount[x.champion] = (champCount[x.champion] || 0) + 1; });
            const topChamps = Object.entries(champCount).sort((a, b) => b[1] - a[1]).slice(0, 5);
            // 得意ロール: 実効レート(mu)の高い順に上位3ロール
            const bestRoles = [...ROLES].sort((a, b) => sp.roles[b].mu - sp.roles[a].mu).slice(0, 3)
              .map((r) => ({ role: r, mu: sp.roles[r].mu, ...byRole.find((x) => x.role === r) }));
            // 最新の傾向: 直近5戦の成績に加え、平均より抜きん出ているロール(3戦以上・KDAが全体平均超え)があれば1つ添える
            const trendText = (() => {
              if (!hist.length) return null;
              const recent5 = fullProfile.recent.slice(0, 5);
              const w5 = recent5.filter((h) => h.won).length;
              const l5 = recent5.length - w5;
              const roleKda = ROLES.map((r) => {
                const h = hist.filter((x) => x.role === r && (x.k != null || x.d != null || x.a != null));
                if (h.length < 3) return null;
                const sum = (f) => h.reduce((s, x) => s + (x[f] || 0), 0);
                return { role: r, kda: (sum("k") + sum("a")) / Math.max(sum("d"), 1) };
              }).filter(Boolean);
              const best = roleKda.filter((x) => x.kda > fullProfile.kdaRatio).sort((a, b) => b.kda - a.kda)[0];
              return best
                ? t("stats.040", { n: recent5.length, w: w5, l: l5, role: best.role, kda: best.kda.toFixed(1), overall: fullProfile.kdaRatio.toFixed(2) })
                : t("stats.039", { n: recent5.length, w: w5, l: l5 });
            })();
            // 試合ログ: フィルタチップ(ロールは試合数の多い順)と絞り込み済み行(新しい順)
            const logRoleChips = [...byRole].filter((r) => r.games > 0).sort((a, b) => b.games - a.games);
            const logRows = [...hist].reverse().filter((h) => {
              if (statsLogFilter === "ALL") return true;
              if (statsLogFilter === "WIN") return h.won;
              if (statsLogFilter === "LOSE") return h.won === false;
              return h.role === statsLogFilter;
            });
            return (
              <>
                <div style={{ ...cardStyle, display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
                  <button className="cs-btn-ghost" style={{ fontSize: 15 }} onClick={() => setStatsPickerOpen(!statsPickerOpen)}>
                    {t("histP.002")} <b style={{ color: theme.accent, marginLeft: 4 }}>{sp.name}</b> {statsPickerOpen ? "▲" : t("stats.003")}
                  </button>
                  <span style={{ fontSize: 19, fontWeight: 700, color: theme.accent }}>
                    {rankLabel(sp.rank)} <span style={{ color: theme.textFaint, fontWeight: 400, fontSize: 16 }}>/</span> {t("stats.004")} {sp.wins}{t("board.010")}{sp.losses}{t("board.011")}
                  </span>
                  {opggUrl(sp.summonerName) && (
                    <a href={opggUrl(sp.summonerName)} target="_blank" rel="noopener noreferrer"
                      style={{ display: "inline-flex", alignItems: "center", gap: 3, color: theme.accentBright, fontSize: 15 }}>
                      <ExternalLink size={14} />{t("scoutMulti.002")}
                    </a>
                  )}
                </div>

                {statsPickerOpen && (
                  <div style={{ ...cardStyle, marginBottom: 14 }}>
                    <input className="cs-input" style={{ width: "100%", marginBottom: 10, boxSizing: "border-box" }} placeholder={t("stats.005")}
                      value={statsSearch} onChange={(e) => setStatsSearch(e.target.value)} />
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 8, maxHeight: 280, overflowY: "auto" }}>
                      {[...pool].sort((a, b) => statusRank(a) - statusRank(b) || a.name.localeCompare(b.name, "ja"))
                        .filter((p) => p.name.includes(statsSearch.trim()))
                        .map((p) => {
                          const total = p.wins + p.losses;
                          const wr = total ? Math.round((p.wins / total) * 100) : null;
                          return (
                            <div key={p.id} onClick={() => { setCurId(p.id); setStatsPickerOpen(false); setStatsSearch(""); setChampExpanded(false); setStatsLogFilter("ALL"); setStatsLogMatch(null); }}
                              style={{
                                cursor: "pointer", padding: "8px 10px", borderRadius: 6,
                                border: `1px solid ${p.id === sp.id ? theme.accentBright : theme.borderInput}`,
                                background: p.id === sp.id ? theme.surfaceAlt : theme.surfaceWhite,
                                opacity: p.status === "rest" ? 0.55 : 1,
                              }}>
                              <div style={{ fontWeight: 700, fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {p.name}{p.status === "rest" && <span style={{ fontSize: 12, color: theme.teamB, marginLeft: 4 }}>{t("stats.006")}</span>}{p.adjust && <span style={{ fontSize: 12, color: theme.accent, marginLeft: 4 }}>{t("stats.007")}</span>}
                              </div>
                              <div style={{ fontSize: 13, color: theme.textFaint }}>
                                {rankLabel(p.rank)}{wr != null && t("stats.026", { wr })}
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}

                <div style={{ marginBottom: 10 }}>
                  <SegGroup label={t("stats.048")}>
                    {["ALL", ...ROLES].map((r) => {
                      const n = r === "ALL" ? hist.length : hist.filter((h) => h.role === r).length;
                      return (
                        <SegBtn key={r} active={statsRole === r} onClick={() => setStatsRole(r)}>
                          {r === "ALL" ? t("board.001") : r}<span style={{ marginLeft: 4, fontSize: 11, opacity: 0.75 }}>{n}</span>
                        </SegBtn>
                      );
                    })}
                  </SegGroup>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12, marginBottom: 16 }}>
                  <div style={cardStyle}>
                    <div style={{ fontSize: 14, color: theme.textSub, marginBottom: 6 }}>{t("stats.010")}</div>
                    <div style={{ fontSize: 24, fontWeight: 700 }}>
                      {approvedMatches.length ? Math.round(profile.games / approvedMatches.length * 100) : 0}%
                      <span style={{ fontSize: 14, color: theme.textFaint, fontWeight: 400 }}>{t("stats.027", { a: profile.games, b: approvedMatches.length })}</span>
                    </div>
                  </div>
                  <div style={cardStyle}>
                    <div style={{ fontSize: 14, color: theme.textSub, marginBottom: 6 }}>{t("records.015")}</div>
                    <div style={{ fontSize: 24, fontWeight: 700 }}>
                      {profile.kdaRatio.toFixed(2)}
                      {cmpAvg.kdaRatio != null && <span style={{ fontSize: 14, color: theme.textFaint, fontWeight: 400 }}> {t("records.035", { v: cmpAvg.kdaRatio.toFixed(2) })}</span>}
                    </div>
                  </div>
                  <div style={cardStyle}>
                    <div style={{ fontSize: 14, color: theme.textSub, marginBottom: 6 }}>{t("board.006")}</div>
                    <div style={{ fontSize: 24, fontWeight: 700 }}>
                      {Math.round(profile.wr * 100)}%
                      {cmpAvg.wr != null && <span style={{ fontSize: 14, color: theme.textFaint, fontWeight: 400 }}> {t("records.035", { v: `${Math.round(cmpAvg.wr * 100)}%` })}</span>}
                    </div>
                  </div>
                  <div style={cardStyle}>
                    <div style={{ fontSize: 14, color: theme.textSub, marginBottom: 6 }}>{t("stats.012")}</div>
                    {["A", "B"].map((s) => {
                      const st = profile.sideStat[s];
                      return (
                        <div key={s} style={{ fontSize: 15, fontWeight: 700, color: s === "A" ? theme.sideA : theme.sideB }}>
                          {sideLabel(s)}: {st.g ? `${Math.round((st.w / st.g) * 100)}%` : "-"}
                          <span style={{ fontSize: 13, color: theme.textFaint, fontWeight: 400 }}> ({st.w}{t("board.010")}{st.g - st.w}{t("stats.013")}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="cs-scroll" style={{ display: "flex", gap: 4, marginBottom: 14 }}>
                  {[["overview", t("stats.009")], ["roleChamp", t("stats.030")], ["log", t("stats.031")]].map(([key, label]) => (
                    <button key={key} className="cs-btn-ghost"
                      style={{ padding: "7px 16px", fontSize: 15, whiteSpace: "nowrap",
                        borderColor: statsSubTab === key ? theme.accent : theme.borderInput,
                        color: statsSubTab === key ? theme.accent : theme.textSub,
                        fontWeight: statsSubTab === key ? 700 : 500 }}
                      onClick={() => setStatsSubTab(key)}>
                      {label}{key === "log" && hist.length > 0 && <span style={{ marginLeft: 6, fontSize: 13, color: theme.textFaint }}>{hist.length}</span>}
                    </button>
                  ))}
                </div>

                {statsSubTab === "overview" && (
                  <>
                    <div className="cs-cols2-wide">
                      <div>
                        <div style={{ ...cardStyle, marginBottom: 16 }}>
                          <div style={{ fontSize: 14, color: theme.textSub, marginBottom: 8, fontWeight: 700 }}>{t("records.017")}{t("stats.032")}</div>
                          {scoreBarRows(profile, cmpAvg)}
                        </div>
                        {pairSplitToggle}
                        <div className="cs-cols2">
                          <div style={cardStyle}>
                            <div style={{ fontSize: 14, color: theme.textSub, marginBottom: 8, fontWeight: 700 }}>{t("records.029")}</div>
                            {(pairRoleSplit ? profile.synergyRoleList : profile.synergyList).length === 0 ? (
                              <div style={{ fontSize: 13, color: theme.textFaint }}>{t("records.024")}</div>
                            ) : (pairRoleSplit ? profile.synergyRoleList : profile.synergyList).map((x) => pairRow(x, theme.accentBright))}
                          </div>
                          <div style={cardStyle}>
                            <div style={{ fontSize: 14, color: theme.textSub, marginBottom: 8, fontWeight: 700 }}>{t("records.030")}</div>
                            {(pairRoleSplit ? profile.counterRoleList : profile.counterList).length === 0 ? (
                              <div style={{ fontSize: 13, color: theme.textFaint }}>{t("records.024")}</div>
                            ) : (pairRoleSplit ? profile.counterRoleList : profile.counterList).map((x) => pairRow(x, theme.teamB))}
                          </div>
                        </div>
                      </div>
                      <div>
                        <div style={{ ...cardStyle, marginBottom: 16 }}>
                          <div style={{ fontSize: 14, color: theme.textSub, marginBottom: 6 }}>{t("stats.014")}</div>
                          <div style={{ display: "flex", gap: 6, alignItems: "center", minHeight: 36, flexWrap: "wrap" }}>
                            {profile.recent.slice(0, 8).map((h, j) => (
                              <img key={j} src={h.won ? WIN_BADGE_IMG : LOSE_BADGE_IMG} alt={h.won ? t("shell.034") : t("shell.035")} title={h.won ? t("shell.034") : t("shell.035")}
                                style={{ width: 34, height: 34, objectFit: "contain", flexShrink: 0, background: "var(--cs-badgeBg)", borderRadius: 5, padding: 1 }} />
                            ))}
                            {profile.history.length === 0 && <span style={{ fontSize: 14, color: theme.textFaint }}>{t("stats.015")}</span>}
                          </div>
                        </div>
                        <div style={{ ...cardStyle, marginBottom: 16 }}>
                          <div style={{ fontSize: 14, color: theme.textSub, marginBottom: 8, fontWeight: 700 }}>{t("stats.033")}</div>
                          {bestRoles.map((r) => (
                            <div key={r.role} style={{ marginBottom: 8 }}>
                              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                                <span style={{ fontWeight: 700 }}>{r.role}</span>
                                <span style={{ fontSize: 13, color: theme.textSub }}>{t("stats.041", { mu: r.mu.toFixed(1), w: r.wins, l: r.losses })}</span>
                              </div>
                              <div style={{ height: 6, borderRadius: 3, background: theme.borderTable, overflow: "hidden", marginTop: 3 }}>
                                <div style={{ width: `${Math.max(0, Math.min(100, (r.mu / 130) * 100))}%`, height: "100%", background: theme.accentBright }} />
                              </div>
                            </div>
                          ))}
                        </div>
                        <div style={{ ...cardStyle, marginBottom: 16 }}>
                          <div style={{ fontSize: 14, color: theme.textSub, marginBottom: 8, fontWeight: 700 }}>{t("stats.016")}</div>
                          {topChamps.length ? (
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                              {topChamps.map(([n, cnt]) => (
                                <div key={n} style={{ whiteSpace: "nowrap", display: "flex", alignItems: "center", gap: 6, border: `1px solid ${theme.borderInput}`, borderRadius: 6, padding: "6px 8px", fontSize: 14 }}>
                                  <ChampIcon name={n} />{champLabel(n)}({cnt})
                                </div>
                              ))}
                            </div>
                          ) : <span style={{ fontSize: 14, color: theme.textFaint }}>{t("stats.015")}</span>}
                        </div>
                      </div>
                    </div>

                    {trendText && (
                      <div style={{ ...cardStyle, margin: "16px 0" }}>
                        <div style={{ fontSize: 14, color: theme.textSub, marginBottom: 6, fontWeight: 700 }}>{t("stats.038")}</div>
                        <div style={{ fontSize: 14, lineHeight: 1.7 }}>{trendText}</div>
                      </div>
                    )}
                  </>
                )}

                {statsSubTab === "roleChamp" && (
                  <>
                    <div style={{ fontSize: 16, color: theme.textSub, marginBottom: 6 }}>{t("stats.017")}</div>
                    <div className="cs-scroll" style={{ marginBottom: 20 }}>
                    <table className="cs-table">
                      <thead><tr><th>{t("shell.030")}</th><th>{t("stats.018")}</th><th>{t("stats.019")}</th><th>{t("board.004")}</th><th>{t("stats.020")}</th><th>{t("stats.021")}</th><th>{t("board.007")}</th></tr></thead>
                      <tbody>
                        {byRole.map((r) => {
                          const h = hist.filter((x) => x.role === r.role && (x.k != null || x.d != null || x.a != null));
                          const n = h.length;
                          const av = (f) => n ? (h.reduce((s, x) => s + (x[f] || 0), 0) / n).toFixed(1) : "-";
                          return (
                            <tr key={r.role}>
                              <td style={{ fontWeight: 700 }}>{r.role}</td>
                              <td><ProfBadge prof={sp.roles[r.role].prof} /></td>
                              <td><ProfBadge prof={effectiveProf(sp.roles[r.role].mu, effectiveBaseMu(sp))} /></td>
                              <td style={{ fontSize: 17, fontWeight: 700 }}>{sp.roles[r.role].mu.toFixed(1)}</td>
                              <td>{r.games}</td>
                              <td style={{ color: theme.textSub }}>{r.wins}{t("board.010")}{r.losses}{t("board.011")}</td>
                              <td style={{ fontSize: 17, fontWeight: 700 }}>{n ? `${av("k")}/${av("d")}/${av("a")}` : "-"}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    </div>

                    <div style={{ fontSize: 16, color: theme.textSub, marginBottom: 6 }}>
                      {t("stats.022")}<span style={{ fontSize: 13, color: theme.textFaint, marginLeft: 6 }}>{t("stats.044")}</span>
                    </div>
                    {(() => {
                      const byChamp = {};
                      hist.forEach((x) => {
                        if (!x.champion) return;
                        if (!byChamp[x.champion]) byChamp[x.champion] = { games: 0, wins: 0, k: 0, d: 0, a: 0, kn: 0 };
                        const b = byChamp[x.champion];
                        b.games++; if (x.won) b.wins++;
                        if (x.k != null || x.d != null || x.a != null) { b.k += x.k || 0; b.d += x.d || 0; b.a += x.a || 0; b.kn++; }
                      });
                      // 「成績のいい順」= 勝率降順、同率は試合数が多い方を上位に(1戦1勝が最上位に来るのを避ける)
                      const rows = Object.entries(byChamp).sort((a, b) => {
                        const wrA = a[1].wins / a[1].games, wrB = b[1].wins / b[1].games;
                        return wrB - wrA || b[1].games - a[1].games;
                      });
                      if (!rows.length) return <EmptyState text={t("stats.023")} />;
                      const shown = champExpanded ? rows : rows.slice(0, 5);
                      return (
                        <>
                        <div className="cs-scroll" style={{ marginBottom: rows.length > 5 ? 6 : 20 }}>
                        <table className="cs-table">
                          <thead><tr><th>{t("shell.031")}</th><th>{t("stats.020")}</th><th>{t("stats.021")}</th><th>{t("board.006")}</th><th>{t("board.007")}</th></tr></thead>
                          <tbody>
                            {shown.map(([name, b]) => (
                              <tr key={name} style={{ cursor: "pointer" }} onClick={() => { setChampHist(name); setChampHistMatch(null); }}>
                                <td style={{ fontWeight: 700 }}><ChampIcon name={name} />{champLabel(name)}</td>
                                <td>{b.games}</td>
                                <td style={{ color: theme.textSub }}>{b.wins}{t("board.010")}{b.games - b.wins}{t("board.011")}</td>
                                <td>{Math.round((b.wins / b.games) * 100)}%</td>
                                <td style={{ fontSize: 17, fontWeight: 700 }}>
                                  {b.kn ? `${(b.k / b.kn).toFixed(1)}/${(b.d / b.kn).toFixed(1)}/${(b.a / b.kn).toFixed(1)}` : "-"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        </div>
                        {rows.length > 5 && (
                          <div style={{ marginBottom: 20 }}>
                            <button className="cs-btn-ghost" style={{ padding: "4px 14px", fontSize: 13 }}
                              onClick={() => setChampExpanded((v) => !v)}>
                              {champExpanded ? t("stats.028") : t("stats.029", { n: rows.length })}
                            </button>
                          </div>
                        )}
                        </>
                      );
                    })()}
                  </>
                )}

                {statsSubTab === "log" && (
                  <>
                    <div className="cs-scroll" style={{ display: "flex", gap: 6, marginBottom: 12, flexWrap: "wrap" }}>
                      {[["ALL", t("stats.034"), hist.length], ["WIN", t("stats.035"), hist.filter((h) => h.won).length], ["LOSE", t("stats.036"), hist.filter((h) => h.won === false).length]].map(([key, label, n]) => (
                        <button key={key} className="cs-btn-ghost"
                          style={{ padding: "6px 14px", fontSize: 14, whiteSpace: "nowrap",
                            borderColor: statsLogFilter === key ? theme.accent : theme.borderInput,
                            color: statsLogFilter === key ? theme.accent : theme.textSub,
                            fontWeight: statsLogFilter === key ? 700 : 400 }}
                          onClick={() => setStatsLogFilter(key)}>
                          {label} {n}
                        </button>
                      ))}
                      {logRoleChips.length > 1 && <span style={{ borderLeft: `1px solid ${theme.borderInput}`, margin: "2px 2px" }} />}
                      {logRoleChips.length > 1 && logRoleChips.map((r) => (
                        <button key={r.role} className="cs-btn-ghost"
                          style={{ padding: "6px 14px", fontSize: 14, whiteSpace: "nowrap",
                            borderColor: statsLogFilter === r.role ? theme.accent : theme.borderInput,
                            color: statsLogFilter === r.role ? theme.accent : theme.textSub,
                            fontWeight: statsLogFilter === r.role ? 700 : 400 }}
                          onClick={() => setStatsLogFilter(r.role)}>
                          {r.role} {r.games}
                        </button>
                      ))}
                    </div>
                    {logRows.length === 0 ? (
                      <EmptyState text={t("stats.015")} />
                    ) : (
                      <>
                      <div style={{ fontSize: 13, color: theme.textFaint, marginBottom: 8 }}>{t("stats.045")}{t("stats.046")}</div>
                      <div className="cs-scroll">
                      <table className="cs-table">
                        <thead><tr><th></th><th>{t("shell.027")}</th><th>{t("stats.037")}</th><th>{t("shell.030")}</th><th>{t("shell.031")}</th><th>KDA</th><th>{t("shell.032")}</th><th>{t("stats.025")}</th></tr></thead>
                        <tbody>
                          {logRows.map((h, i) => {
                            const m = h.matchId && matches.find((x) => x.id === h.matchId);
                            const open = m && statsLogMatch === m.id;
                            return (
                            <React.Fragment key={h.matchId || i}>
                            <tr style={{ cursor: m ? "pointer" : "default" }} onClick={() => m && setStatsLogMatch(open ? null : m.id)}>
                              <td style={{ color: theme.accent, fontWeight: 700 }}>{m ? (open ? "▼" : "▶") : ""}</td>
                              <td style={{ color: theme.textSub }}>{new Date(h.ts).toLocaleDateString(dateLocale())}</td>
                              <td style={{ color: h.side === "A" ? theme.sideA : theme.sideB, fontWeight: 700 }}>{h.side ? sideLabel(h.side) : "-"}</td>
                              <td>{h.role}</td>
                              <td>
                                {h.champion ? (
                                  <span style={{ cursor: "pointer", color: theme.accentBright, fontWeight: 700 }} title={t("stats.047")}
                                    onClick={(ev) => { ev.stopPropagation(); setChampHist(h.champion); setChampHistMatch(null); }}>
                                    <ChampIcon name={h.champion} />{champLabel(h.champion)}
                                  </span>
                                ) : "-"}
                              </td>
                              <td style={{ fontSize: 17, fontWeight: 700 }}>{h.k != null ? `${h.k}/${h.d}/${h.a}` : "-"}</td>
                              <td style={{ color: h.won ? theme.accentBright : theme.teamB, fontWeight: 700 }}>{h.won ? t("shell.034") : t("shell.035")}</td>
                              <td style={{ fontWeight: 700, color: h.delta > 0 ? theme.accentBright : theme.teamB }}>
                                {h.delta != null ? `${h.delta > 0 ? "+" : ""}${h.delta.toFixed(1)}` : "-"}
                              </td>
                            </tr>
                            {open && (
                              <tr>
                                <td colSpan={8} style={{ background: theme.surfaceAlt, padding: "12px 14px", whiteSpace: "normal" }}>
                                  {renderMatchTeams(m, sp.id)}
                                </td>
                              </tr>
                            )}
                            </React.Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                      </div>
                      </>
                    )}
                  </>
                )}

                {/* チャンピオン別試合履歴ポップアップ(チャンピオン別成績の行・試合ログのチャンピオン名から開く) */}
                {champHist && (() => {
                  const rows = [...hist].reverse().filter((h) => h.champion === champHist);
                  const wins = rows.filter((h) => h.won).length;
                  const kdaRows = rows.filter((h) => h.k != null || h.d != null || h.a != null);
                  const avg = (f) => (kdaRows.reduce((s, x) => s + (x[f] || 0), 0) / kdaRows.length).toFixed(1);
                  const close = () => { setChampHist(null); setChampHistMatch(null); };
                  return (
                    <div onClick={close}
                      style={{ position: "fixed", inset: 0, zIndex: 100, background: "rgba(0,0,0,.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
                      <div onClick={(e) => e.stopPropagation()}
                        style={{ ...cardStyle, background: theme.surface, width: "min(920px, 96vw)", maxHeight: "86vh", overflowY: "auto", padding: 22, boxShadow: "0 8px 40px rgba(0,0,0,.4)", boxSizing: "border-box" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 19, fontWeight: 700, color: theme.accent, marginBottom: 4 }}>
                          <ChampIcon name={champHist} size={30} />{t("stats.042", { champ: champLabel(champHist), name: sp.name })}
                        </div>
                        {rows.length === 0 ? (
                          <EmptyState text={t("stats.015")} />
                        ) : (
                          <>
                            <div style={{ fontSize: 14, color: theme.textSub, marginBottom: 4 }}>
                              {t("stats.020")} {rows.length} / {t("stats.021")} {wins}{t("board.010")}{rows.length - wins}{t("board.011")} / {t("board.006")} {Math.round((wins / rows.length) * 100)}%
                              {kdaRows.length > 0 && ` / ${t("board.007")} ${avg("k")}/${avg("d")}/${avg("a")}`}
                            </div>
                            <div style={{ fontSize: 13, color: theme.textFaint, marginBottom: 10 }}>{t("stats.045")}</div>
                            <div className="cs-scroll">
                              <table className="cs-table">
                                <thead><tr><th></th><th>{t("shell.027")}</th><th>{t("stats.037")}</th><th>{t("shell.030")}</th><th>KDA</th><th>{t("stats.043")}</th><th>{t("shell.032")}</th><th>{t("stats.025")}</th></tr></thead>
                                <tbody>
                                  {rows.map((h, i) => {
                                    const m = h.matchId && matches.find((x) => x.id === h.matchId);
                                    const opp = m && h.side ? m.entries.find((e) => e.team !== h.side && e.role === h.role) : null;
                                    const open = m && champHistMatch === m.id;
                                    return (
                                      <React.Fragment key={h.matchId || i}>
                                        <tr style={{ cursor: m ? "pointer" : "default" }} onClick={() => m && setChampHistMatch(open ? null : m.id)}>
                                          <td style={{ color: theme.accent, fontWeight: 700 }}>{m ? (open ? "▼" : "▶") : ""}</td>
                                          <td style={{ color: theme.textSub, whiteSpace: "nowrap" }}>{new Date(h.ts).toLocaleDateString(dateLocale())}</td>
                                          <td style={{ color: h.side === "A" ? theme.sideA : theme.sideB, fontWeight: 700 }}>{h.side ? sideLabel(h.side) : "-"}</td>
                                          <td>{h.role}</td>
                                          <td style={{ fontSize: 17, fontWeight: 700, whiteSpace: "nowrap" }}>{h.k != null ? `${h.k}/${h.d}/${h.a}` : "-"}</td>
                                          <td>
                                            {opp ? (
                                              <>
                                                <div style={{ fontWeight: 700 }}>{nameOf(opp.playerId)}</div>
                                                {opp.champion && <div style={{ fontSize: 13, color: theme.textSub, whiteSpace: "nowrap" }}><ChampIcon name={opp.champion} size={16} />{champLabel(opp.champion)}</div>}
                                              </>
                                            ) : "-"}
                                          </td>
                                          <td style={{ color: h.won ? theme.accentBright : theme.teamB, fontWeight: 700 }}>{h.won ? t("shell.034") : t("shell.035")}</td>
                                          <td style={{ fontWeight: 700, color: h.delta > 0 ? theme.accentBright : theme.teamB }}>
                                            {h.delta != null ? `${h.delta > 0 ? "+" : ""}${h.delta.toFixed(1)}` : "-"}
                                          </td>
                                        </tr>
                                        {open && (
                                          <tr>
                                            <td colSpan={8} style={{ background: theme.surfaceAlt, padding: "12px 14px", whiteSpace: "normal" }}>
                                              {renderMatchTeams(m, sp.id)}
                                            </td>
                                          </tr>
                                        )}
                                      </React.Fragment>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </>
                        )}
                        <div style={{ marginTop: 16, textAlign: "right" }}>
                          <button className="cs-btn-ghost" style={{ padding: "8px 20px", fontSize: 14 }} onClick={close}>
                            {t("balance.071")}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </>
            );
          })()}
        </div>
        );
      })()}

      {/* ---------- BALANCE ---------- */}
      {tab === "balance" && (
        <div>
          {players.length < 2 ? (
            <EmptyState text={t("balance.001")} />
          ) : (
            <div>
            <div className="cs-scroll" style={{ display: "flex", gap: 6, marginBottom: 16, flexWrap: "wrap" }}>
              {[["build", t("balance.091")], ["pin", t("balance.092")]].map(([key, label]) => (
                <button key={key} className="cs-btn-ghost"
                  style={{ padding: "6px 16px", fontSize: 14, whiteSpace: "nowrap",
                    borderColor: balanceSubTab === key ? theme.accent : theme.borderInput,
                    color: balanceSubTab === key ? theme.accent : theme.textSub,
                    fontWeight: balanceSubTab === key ? 700 : 500 }}
                  onClick={() => setBalanceSubTab(key)}>
                  {label}
                </button>
              ))}
            </div>
            <div style={{ ...cardStyle, marginBottom: 16, borderColor: theme.accent, display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
              <div style={{ flex: "1 1 240px" }}>
                <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 4 }}>{t("balance.002")}</div>
                <div style={{ fontSize: 13, color: theme.textSub }}>
                  {t("balance.003")}
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <button className="cs-btn-ghost"
                  style={{ padding: "6px 14px", fontSize: 13, fontWeight: 700, color: theme.teamB, borderColor: theme.teamB }}
                  title={t("balance.006")} onClick={resetTodayCount}>{t("balance.007")}</button>
                {session.roster.length > 0 && (
                  <button className="cs-btn-ghost"
                    style={{ padding: "6px 14px", fontSize: 13, fontWeight: 700, color: theme.teamB, borderColor: theme.teamB }}
                    onClick={clearRoster}>{t("balance.008")}</button>
                )}
                <button className="cs-btn" style={{ padding: "10px 20px", fontSize: 15, marginLeft: 4 }} onClick={autoAssignAll}>
                  {t("balance.004")}
                </button>
              </div>
              {(() => {
                const activeCount = players.filter((p) => p.status !== "rest").length;
                const chip = (on) => ({ padding: "4px 12px", fontSize: 13, whiteSpace: "nowrap", borderColor: on ? theme.accent : theme.borderInput, color: on ? theme.accent : theme.textSub, fontWeight: on ? 700 : 400 });
                return (
                  <div style={{ flex: "1 1 100%", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", borderTop: `1px solid ${theme.borderTable}`, paddingTop: 10 }}>
                    <span style={{ fontSize: 13, color: theme.textSub, fontWeight: 700 }}>{t("balance.100")}</span>
                    {[["tier", "balance.101"], ["mix", "balance.102"]].map(([m, k]) => (
                      <button key={m} className="cs-btn-ghost" style={chip(lobbyMode === m)} onClick={() => setLobbyMode(m)}>{t(k)}</button>
                    ))}
                    <button className="cs-btn" disabled={activeCount < 20} title={activeCount < 20 ? t("balance.099", { n: activeCount }) : undefined}
                      style={{ padding: "8px 18px", fontSize: 14, marginLeft: "auto", opacity: activeCount < 20 ? 0.5 : 1 }} onClick={autoAssignTwo}>
                      {t("balance.098")}
                    </button>
                    <div style={{ flex: "1 1 100%", fontSize: 12, color: theme.textFaint }}>
                      {activeCount < 20 ? t("balance.099", { n: activeCount }) : t("balance.106")}
                    </div>
                  </div>
                );
              })()}
              {(() => {
                // VSオブザーバー: 第2試合に固定した人を除いた出席者から組む
                const pool = poolForMatch(players, session.prefs, 1, []);
                const obsN = pool.filter(isObserver).length, genN = pool.length - obsN;
                const need = 10 - Math.min(5, obsN);
                const blocked = !obsN ? t("observer.011") : genN < need ? t("observer.012", { need, n: genN }) : "";
                const chip = (on, color) => ({ padding: "4px 12px", fontSize: 13, whiteSpace: "nowrap", borderColor: on ? color : theme.borderInput, color: on ? color : theme.textSub, fontWeight: on ? 700 : 400 });
                return (
                  <div style={{ flex: "1 1 100%", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", borderTop: `1px solid ${theme.borderTable}`, paddingTop: 10 }}>
                    <span style={{ fontSize: 13, color: theme.textSub, fontWeight: 700 }}>{t("observer.007")}</span>
                    <span style={{ display: "inline-flex", gap: 8 }}>
                      {["A", "B"].map((side) => (
                        <button key={side} className="cs-btn-ghost" style={chip(observerSide === side, side === "A" ? theme.sideA : theme.sideB)} onClick={() => setObserverSide(side)}>{sideLabel(side)}</button>
                      ))}
                    </span>
                    <button className="cs-btn" disabled={!!blocked} title={blocked || undefined}
                      style={{ padding: "8px 18px", fontSize: 14, marginLeft: "auto", opacity: blocked ? 0.5 : 1 }} onClick={autoAssignObserver}>
                      {t("observer.008")}
                    </button>
                    <div style={{ flex: "1 1 100%", fontSize: 12, color: theme.textFaint }}>
                      {t("observer.010", { n: obsN, m: genN })}
                      <div>{blocked || t("observer.009")}</div>
                    </div>
                  </div>
                );
              })()}
              {balanceResult && balanceResult.teamA && (() => {
                const restCount = poolForMatch(players, session.prefs, 2, [balanceResult]).length; // 第2試合の候補(第1試合の出場者・第1試合の固定を除く)
                return (
                  <div style={{ flex: "1 1 100%", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", borderTop: `1px solid ${theme.borderTable}`, paddingTop: 10 }}>
                    <span style={{ fontSize: 12, color: theme.textFaint, flex: "1 1 240px" }}>
                      {restCount < 10 ? t("balance.108", { n: restCount }) : t("balance.110", { n: restCount })}
                    </span>
                    <button className="cs-btn-ghost" disabled={restCount < 10}
                      style={{ padding: "8px 16px", fontSize: 14, fontWeight: 700, borderColor: theme.accent, color: theme.accent, opacity: restCount < 10 ? 0.5 : 1 }}
                      onClick={autoAssignNext}>
                      {t(balanceResult2 ? "balance.109" : "balance.107")}
                    </button>
                  </div>
                );
              })()}
            </div>

            {balanceSubTab === "pin" && (
            <>
            {/* 事前固定(レーン・対面): マッチング実行前に選手のチーム・レーンを固定する */}
            {(() => {
              const activePool = players.filter((p) => p.status !== "rest");
              const prefsMap = session.prefs || {};
              // 固定中の選手(第1試合 → 第2試合の順)
              const locked = activePool.filter((p) => isPinnedFor(prefsMap[p.id], 1) || isPinnedFor(prefsMap[p.id], 2))
                .sort((a, b) => pinMatchOf(prefsMap[a.id]) - pinMatchOf(prefsMap[b.id]));
              const matchChip = (on) => ({ padding: "4px 14px", fontSize: 13, borderColor: on ? theme.accent : theme.borderInput, color: on ? theme.accent : theme.textSub, fontWeight: on ? 700 : 400 });
              const setLockPref = (id, patch) => setPref(id, patch);
              return (
                <div style={{ ...cardStyle, marginBottom: 16 }}>
                  <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 4 }}>{t("balance.063")}</div>
                  <div style={{ fontSize: 13, color: theme.textSub, marginBottom: 10 }}>{t("balance.064")}</div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: theme.textSub }}>{t("balance.111")}</span>
                    {[1, 2].map((n) => (
                      <button key={n} className="cs-btn-ghost" style={matchChip(pinMatch === n)} onClick={() => setPinMatch(n)}>{t("balance.103", { n })}</button>
                    ))}
                  </div>
                  <div style={{ fontSize: 12, color: theme.textFaint, marginBottom: 10 }}>{t("balance.112")}</div>

                  {locked.length === 0 ? (
                    <div style={{ fontSize: 13, color: theme.textFaint, marginBottom: 10 }}>{t("balance.070")}</div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 10 }}>
                      {locked.map((p) => {
                        const pf = prefsMap[p.id] || {};
                        return (
                          <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", borderBottom: `1px solid ${theme.borderTable}`, paddingBottom: 6 }}>
                            <span style={{ fontSize: 15, fontWeight: 700, minWidth: 80 }}>{p.name}{isObserver(p) && <> <ObserverBadge /></>}</span>
                            <select className="cs-input" style={{ padding: "4px 6px", fontSize: 13, borderColor: pinMatchOf(pf) === 2 ? theme.accent : undefined }} value={pinMatchOf(pf)}
                              onChange={(e) => setLockPref(p.id, { match: Number(e.target.value) })}>
                              {[1, 2].map((n) => <option key={n} value={n}>{t("balance.103", { n })}</option>)}
                            </select>
                            <select className="cs-input" style={{ padding: "4px 6px", fontSize: 13 }} value={pf.team || "AUTO"}
                              onChange={(e) => setLockPref(p.id, { team: e.target.value })}>
                              <option value="AUTO">{t("balance.015")}</option>
                              <option value="A">{t("balance.016")}</option>
                              <option value="B">{t("balance.017")}</option>
                            </select>
                            <select className="cs-input" style={{ padding: "4px 6px", fontSize: 13 }} value={pf.role || "AUTO"}
                              onChange={(e) => setLockPref(p.id, { role: e.target.value })}>
                              <option value="AUTO">{t("balance.015")}</option>
                              {ROLES.filter((r) => !(p.ngRoles || []).includes(r)).map((r) => (
                                <option key={r} value={r}>{r}</option>
                              ))}
                            </select>
                            <button className="cs-btn-ghost" style={{ padding: "3px 10px", fontSize: 13, color: theme.teamB, borderColor: theme.teamB }}
                              onClick={() => setLockPref(p.id, { team: "AUTO", role: "AUTO" })}>
                              {t("balance.065")}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* 個別追加 */}
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                    <select className="cs-input" style={{ padding: "4px 6px", fontSize: 13 }} value=""
                      onChange={(e) => { if (e.target.value) setLockPref(e.target.value, { team: "A", match: pinMatch }); }}>
                      <option value="">{t("balance.066")}: {t("balance.069")}</option>
                      {activePool.filter((p) => !locked.some((l) => l.id === p.id)).map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>

                  {/* 対面指定ショートカット+全解除 */}
                  <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                    <LaneMatchupSetter players={activePool} onSet={(xId, yId, role) => {
                      setPrefsBatch({ [xId]: { team: "A", role, match: pinMatch }, [yId]: { team: "B", role, match: pinMatch } });
                    }} />
                    {locked.length > 0 && (
                      <button className="cs-btn-ghost" style={{ padding: "5px 14px", fontSize: 13, color: theme.teamB, borderColor: theme.teamB, fontWeight: 700 }}
                        onClick={async () => {
                          if (!(await themedConfirm(t("balance.073")))) return;
                          const patches = {};
                          locked.forEach((p) => { patches[p.id] = { team: "AUTO", role: "AUTO" }; });
                          setPrefsBatch(patches);
                        }}>
                        {t("balance.072")}
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}

            </>
            )}

            {/* 対面レート格差の警告しきい値(全端末共有・管理者PASSで変更): 事前固定タブ限定の設定ではなく
                下の警告バナーの発火ラインなので、どちらのサブタブでも見えるようにここに置く */}
            <div style={{ ...cardStyle, marginBottom: 16, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span style={{ fontSize: 13, color: theme.textSub }}>{t("balance.079", { v: matchupThreshold })}</span>
                <button className="cs-btn-ghost" style={{ padding: "3px 10px", fontSize: 13 }} onClick={editMatchupThreshold}>
                  {t("balance.083")}
                </button>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span style={{ fontSize: 13, color: theme.textSub }}>{t("balance.093", { v: matchupLaneLimit })}</span>
                <button className="cs-btn-ghost" style={{ padding: "3px 10px", fontSize: 13 }} onClick={editMatchupLaneLimit}>
                  {t("balance.083")}
                </button>
              </div>
            </div>

              {/* 右: 結果(2試合同時のときは第1試合・第2試合を縦に並べる) */}
              <div style={{ minWidth: 0 }}>
                {balanceResult === undefined && <EmptyState text={t("balance.027")} />}
                {balanceResult === null && (
                  <EmptyState text={t("balance.028")} />
                )}
                {[balanceResult, balanceResult2].map((res, li) => (res && res.teamA ? <React.Fragment key={li}>{renderLobby(res, li)}</React.Fragment> : null))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ---------- ATTENDANCE BOARD(出欠ボード) ---------- */}
      {tab === "attendance" && (() => {
        if (players.length === 0) return <EmptyState text={t("stats.002")} />;
        const myPlayer = players.find((p) => p.id === myPlayerId) || null;
        const myRankReq = myPlayer ? rankRequests.find((r) => r.playerId === myPlayer.id) : null;

        const bucketOf = (p) => (isStaleResponse(p) ? "noResponse" : p.status === "rest" ? "rest" : p.adjust ? "adjust" : "active");
        const buckets = { active: [], adjust: [], rest: [], noResponse: [] };
        players.forEach((p) => buckets[bucketOf(p)].push(p));

        // 編成見込み: 参加中のみを母数に、10人単位で試合成立数を判定
        const activeCount = buckets.active.length;
        const matchesPossible = Math.floor(activeCount / 10);
        const remainder = activeCount % 10;
        const need = matchesPossible >= 1 ? matchesPossible * 2 : 0;
        // ロール別の希望/可・過不足はヒューリスティック: 必要数との差が0=ちょうど、マイナス=不足、
        // +1〜2=余裕、+3以上=過多として大まかに区分する(細かい調整は運用しながら見直す想定)
        const roleForecast = ROLES.map((r) => {
          const want = buckets.active.filter((p) => (p.prefRoles || []).includes(r)).length;
          const can = buckets.active.filter((p) => !(p.ngRoles || []).includes(r)).length;
          const diff = want - need;
          const status = need === 0 ? null : diff < 0 ? "short" : diff === 0 ? "exact" : diff <= 2 ? "surplus" : "over";
          return { role: r, want, can, diff, status };
        });

        const timeLabel = (p) => {
          if (p.availFrom && p.availTo) return t("attend.032", { from: p.availFrom, to: p.availTo });
          if (p.availFrom) return t("attend.033", { from: p.availFrom });
          if (p.availTo) return t("attend.034", { to: p.availTo });
          return t("attend.031");
        };
        const respondLabel = (p) => {
          if (!p.respondedAt) return t("attend.037");
          const days = Math.floor((Date.now() - p.respondedAt) / 86400000);
          return days < 7 ? t("attend.035", { n: days }) : t("attend.036", { n: Math.floor(days / 7) });
        };
        const orderMeFirst = (arr) => [...arr].sort((a, b) => (a.id === myPlayerId ? -1 : b.id === myPlayerId ? 1 : 0));
        // 右側の補足テキスト: 参加中/調整枠は時間(+メモがあれば併記)、休みはメモのみ、未回答は未応答日数
        const rightText = (p, colKey) => {
          if (colKey === "noResponse") return respondLabel(p);
          if (colKey === "rest") return p.memo || "";
          return p.memo ? `${timeLabel(p)} / ${p.memo}` : timeLabel(p);
        };
        const renderCard = (p, colKey) => (
          <div key={p.id} style={{
            display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8,
            padding: "6px 8px", borderRadius: 6, background: theme.surfaceWhite,
            border: `1px solid ${p.id === myPlayerId ? theme.accent : theme.borderInput}`,
          }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 14, cursor: "pointer", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                onClick={() => { setStatsPlayerId(p.id); setTab("stats"); }} title={p.name}>
                {p.name}
              </div>
              <div style={{ fontSize: 11.5, color: theme.textFaint }}>
                {(p.prefRoles || []).length ? p.prefRoles.map((r) => `★${r}`).join(" ") : "-"}
              </div>
              {isObserver(p) && <div><ObserverBadge /></div>}
            </div>
            <div className="cs-prose" style={{ fontSize: 12, color: theme.textSub, textAlign: "right" }}>
              {rightText(p, colKey)}
            </div>
          </div>
        );
        const COLS = [
          { key: "active", label: t("attend.015"), color: theme.accentBright },
          { key: "adjust", label: t("queue.003"), color: theme.accent },
          { key: "rest", label: t("players.028"), color: theme.textSub },
          { key: "noResponse", label: t("attend.037"), color: theme.teamB },
        ];

        return (
          <div>
            {(!myPlayerId || myPickerOpen) ? (
              <div style={{ ...cardStyle, marginBottom: 16 }}>
                <div style={{ fontWeight: 700, marginBottom: 8 }}>{t("attend.029")}</div>
                <input className="cs-input" style={{ width: "100%", marginBottom: 10, boxSizing: "border-box" }} placeholder={t("attend.040")}
                  value={myPickerSearch} onChange={(e) => setMyPickerSearch(e.target.value)} />
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 8, maxHeight: 280, overflowY: "auto" }}>
                  {[...players].sort((a, b) => a.name.localeCompare(b.name, "ja"))
                    .filter((p) => p.name.includes(myPickerSearch.trim()))
                    .map((p) => (
                      <div key={p.id} onClick={() => chooseMyPlayer(p.id)}
                        style={{
                          cursor: "pointer", padding: "8px 10px", borderRadius: 6,
                          border: `1px solid ${p.id === myPlayerId ? theme.accentBright : theme.borderInput}`,
                          background: p.id === myPlayerId ? theme.surfaceAlt : theme.surfaceWhite,
                        }}>
                        <div style={{ fontWeight: 700, fontSize: 15 }}>{p.name}</div>
                        <div style={{ fontSize: 13, color: theme.textFaint }}>{rankLabel(p.rank)}</div>
                      </div>
                    ))}
                </div>
              </div>
            ) : myPlayer && (
              <div style={{ ...cardStyle, marginBottom: 16, borderColor: theme.accent, borderWidth: 2 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: theme.accent }}>{t("attend.017")}</div>
                    <div style={{ fontSize: 13, color: theme.textFaint }}>{t("attend.018")}</div>
                  </div>
                  <div style={{ fontSize: 13, color: theme.textFaint }}>
                    {myPlayer.respondedAt && t("attend.019", { time: new Date(myPlayer.respondedAt).toLocaleTimeString(dateLocale(), { hour: "2-digit", minute: "2-digit" }) })}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 17 }}>{myPlayer.name}{isObserver(myPlayer) && <> <ObserverBadge /></>}</div>
                    <div style={{ fontSize: 13, color: theme.textSub }}>{rankLabel(myPlayer.rank)}{midDot()}{t("stats.004")} {myPlayer.wins}{t("board.010")}{myPlayer.losses}{t("board.011")}</div>
                  </div>
                  <button className="cs-btn-ghost" style={{ padding: "3px 10px", fontSize: 13, marginLeft: "auto" }} onClick={() => setMyPickerOpen(true)}>{t("attend.030")}</button>
                </div>

                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 13, color: theme.textSub, marginBottom: 6, fontWeight: 700 }}>{t("attend.041")}</div>
                  {riotEdit ? (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                      <RiotIdInputs name={riotEdit.name} tag={riotEdit.tag} nameWidth={180} onChange={(n, tg) => setRiotEdit({ name: n, tag: tg })} />
                      <button className="cs-btn" style={{ padding: "4px 12px", fontSize: 13 }}
                        onClick={async () => { if (await setPlayerRiotId(myPlayer.id, riotEdit.name, riotEdit.tag)) setRiotEdit(null); }}>{t("otp.004")}</button>
                      <button className="cs-btn-ghost" style={{ padding: "4px 12px", fontSize: 13 }} onClick={() => setRiotEdit(null)}>{t("players.040")}</button>
                    </div>
                  ) : (
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 14 }}>
                      {myPlayer.summonerName ? <b>{myPlayer.summonerName}</b> : <span style={{ color: theme.textFaint }}>{t("attend.042")}</span>}
                      <button className="cs-btn-ghost" style={{ padding: "1px 10px", fontSize: 12 }}
                        onClick={() => { const [n, tg] = splitRiotId(myPlayer.summonerName); setRiotEdit({ name: n, tag: tg }); }}>
                        <Pencil size={11} /> {t("attend.044")}
                      </button>
                    </div>
                  )}
                  <div style={{ fontSize: 11.5, color: theme.textFaint, marginTop: 4 }}>{t("attend.045")}</div>
                </div>

                <div style={{ fontSize: 13, color: theme.textSub, marginBottom: 6, fontWeight: 700 }}>{t("attend.025")}</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(90px, 1fr))", gap: 6, marginBottom: 6, maxWidth: 674 }}>
                  {ROLES.map((r) => {
                    const wanted = (myPlayer.prefRoles || []).includes(r);
                    const isNg = (myPlayer.ngRoles || []).includes(r);
                    return (
                      <div key={r} onClick={() => cyclePrefRole(myPlayer.id, r)}
                        style={{
                          cursor: "pointer", textAlign: "center", padding: "8px 4px", borderRadius: 6,
                          background: isNg ? theme.teamB : wanted ? theme.accent : theme.surfaceAlt,
                          color: isNg || wanted ? theme.onAccent : theme.text,
                        }}>
                        <div style={{ fontSize: 13, fontWeight: 700 }}>{r}{wanted && " ★"}{isNg && " ✕"}</div>
                        <div style={{ fontSize: 17, fontWeight: 700 }}>{myPlayer.roles[r].mu.toFixed(1)}</div>
                        <div style={{ fontSize: 11, opacity: 0.85 }}>{t("board.019")}<ProfBadge prof={myPlayer.roles[r].prof} plain={isNg || wanted} /></div>
                      </div>
                    );
                  })}
                </div>
                <div style={{ fontSize: 11.5, color: theme.textFaint, marginBottom: 6 }}>{t("attend.026")}</div>
                {ngLimited(myPlayer) && (
                  <div style={{ fontSize: 11.5, color: theme.textFaint, marginBottom: 6 }}>{t("players.074", { n: NG_ROLE_MAX })}</div>
                )}

                {(() => {
                  const otpRoleSel = otpInput.role || myPlayer.otp?.role || (myPlayer.prefRoles || [])[0] || ROLES[0];
                  const submitOtp = async () => {
                    if (await setPlayerOtp(myPlayer.id, otpRoleSel, otpInput.champ)) setOtpInput({ role: "", champ: "" });
                  };
                  return (
                    <div style={{ marginBottom: 14 }}>
                      <datalist id="champListOtp">
                        {[...(ddChamps ? ddChamps.map((x) => x.name) : CHAMPIONS), ...customChamps].map((ch) => <option key={ch} value={champLabel(ch)} />)}
                      </datalist>
                      <div style={{ fontSize: 13, color: theme.textSub, marginBottom: 6, fontWeight: 700 }}>{t("otp.001")}</div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 6, fontSize: 14 }}>
                        {myPlayer.otp ? (
                          <>
                            <b style={{ color: theme.accent }}>{myPlayer.otp.role}</b>
                            <ChampIcon name={myPlayer.otp.champion} size={18} />
                            <b>{champLabel(myPlayer.otp.champion)}</b>
                            <button className="cs-btn-ghost" style={{ padding: "1px 8px", fontSize: 12 }} onClick={() => setPlayerOtp(myPlayer.id, null, null)}>{t("otp.005")}</button>
                          </>
                        ) : <span style={{ color: theme.textFaint }}>{t("otp.003")}</span>}
                      </div>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <select className="cs-input" style={{ padding: "4px 6px", fontSize: 13 }} value={otpRoleSel}
                          onChange={(e) => setOtpInput({ ...otpInput, role: e.target.value })}>
                          {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                        </select>
                        <input className="cs-input" list="champListOtp" style={{ flex: "0 1 220px", minWidth: 120, padding: "4px 8px", fontSize: 13 }}
                          placeholder={t("otp.006")} value={otpInput.champ}
                          onChange={(e) => setOtpInput({ ...otpInput, champ: e.target.value })}
                          onKeyDown={(e) => { if (e.key === "Enter") submitOtp(); }} />
                        <button className="cs-btn-ghost" style={{ padding: "4px 12px", fontSize: 13 }} disabled={!otpInput.champ.trim()} onClick={submitOtp}>{t("otp.004")}</button>
                      </div>
                      <div style={{ fontSize: 11.5, color: theme.textFaint, marginTop: 4 }}>{t("otp.002")}</div>
                    </div>
                  );
                })()}

                {myRankReq ? (() => {
                  const profDiffs = ROLES.filter((r) => myRankReq.toProfs[r] !== myRankReq.fromProfs[r]);
                  return (
                    <div style={{ fontSize: 13, color: theme.accent, marginBottom: 14 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <span>{t("players.035")}</span>
                        <button className="cs-btn-ghost" style={{ padding: "1px 8px", fontSize: 11.5 }} onClick={() => cancelRankRequest(myRankReq.id)}>{t("players.036")}</button>
                      </div>
                      {myRankReq.toRank !== myRankReq.fromRank && <div>{t("shell.021")} {rankShortLang(myRankReq.fromRank)} → {rankShortLang(myRankReq.toRank)}</div>}
                      {profDiffs.length > 0 && <div>{t("playerReq.004")} {profDiffs.map((r) => `${r} ${myRankReq.fromProfs[r]}→${myRankReq.toProfs[r]}`).join("、")}</div>}
                    </div>
                  );
                })() : rankReqOpenFor === myPlayer.id ? (
                  <div style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: 12, color: theme.textSub, marginBottom: 4 }}>{t("players.037")}</div>
                    <select className="cs-input" style={{ padding: "3px 6px", fontSize: 13, marginBottom: 8 }} value={rankReqValue} onChange={(e) => setRankReqValue(e.target.value)}>
                      {RANKS.map(([label]) => <option key={label} value={label}>{rankLabel(label)}</option>)}
                    </select>
                    <div style={{ fontSize: 12, color: theme.textSub, marginBottom: 4 }}>{t("players.038")}</div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                      {ROLES.map((r) => (
                        <label key={r} style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 13 }}>
                          {r}
                          <select className="cs-input" style={{ padding: "2px 4px", fontSize: 13 }}
                            value={rankReqProfs[r] ?? myPlayer.roles[r].prof}
                            onChange={(e) => setRankReqProfs({ ...rankReqProfs, [r]: e.target.value })}>
                            {PROFS.map((pr) => <option key={pr} value={pr}>{pr}</option>)}
                          </select>
                        </label>
                      ))}
                    </div>
                    <button className="cs-btn" style={{ padding: "3px 10px", fontSize: 13, marginRight: 6 }}
                      onClick={async () => {
                        const toProfs = {};
                        ROLES.forEach((r) => { toProfs[r] = rankReqProfs[r] ?? myPlayer.roles[r].prof; });
                        await submitRankRequest(myPlayer.id, rankReqValue, toProfs);
                        setRankReqOpenFor(null); setRankReqProfs({});
                      }}>{t("players.039")}</button>
                    <button className="cs-btn-ghost" style={{ padding: "3px 10px", fontSize: 13 }} onClick={() => { setRankReqOpenFor(null); setRankReqProfs({}); }}>{t("players.040")}</button>
                  </div>
                ) : (
                  <div style={{ marginBottom: 14 }}>
                    <button className="cs-btn-ghost" style={{ padding: "3px 10px", fontSize: 13 }}
                      onClick={() => {
                        setRankReqValue(myPlayer.rank || "アンランク");
                        const initProfs = {};
                        ROLES.forEach((r) => { initProfs[r] = myPlayer.roles[r].prof; });
                        setRankReqProfs(initProfs);
                        setRankReqOpenFor(myPlayer.id);
                      }}>{t("players.041")}</button>
                  </div>
                )}

                <div style={{ fontSize: 13, color: theme.textSub, marginBottom: 6, fontWeight: 700 }}>{t("attend.020")}</div>
                <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
                  {[
                    ["active", t("attend.021"), t("attend.022")],
                    ["adjust", t("queue.003"), t("attend.023")],
                    ["rest", t("players.028"), t("attend.024")],
                  ].map(([mode, label, sub]) => {
                    const on = mode === "rest" ? myPlayer.status === "rest" : mode === "adjust" ? myPlayer.adjust : (myPlayer.status !== "rest" && !myPlayer.adjust);
                    return (
                      <button key={mode} onClick={() => setParticipation(myPlayer.id, mode)}
                        style={{
                          flex: "1 1 120px", textAlign: "left", padding: "8px 12px", borderRadius: 8, cursor: "pointer",
                          border: `2px solid ${on ? theme.accent : theme.borderInput}`,
                          background: on ? theme.surfaceAlt : theme.surfaceWhite,
                        }}>
                        <div style={{ fontWeight: 700, fontSize: 14, color: on ? theme.accent : theme.text }}>{label}</div>
                        <div style={{ fontSize: 11.5, color: theme.textFaint }}>{sub}</div>
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
                  <div>
                    <div style={{ fontSize: 12, color: theme.textFaint, marginBottom: 3 }}>{t("attend.027")}</div>
                    <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                      <input className="cs-input" style={{ width: 90 }} placeholder="21:30" value={selfForm.from} onChange={(e) => setSelfForm({ ...selfForm, from: e.target.value })} />
                      <span>〜</span>
                      <input className="cs-input" style={{ width: 90 }} placeholder="24:00" value={selfForm.to} onChange={(e) => setSelfForm({ ...selfForm, to: e.target.value })} />
                    </div>
                  </div>
                  <input className="cs-input" style={{ flex: "1 1 220px" }} placeholder={t("attend.028")} value={selfForm.memo} onChange={(e) => setSelfForm({ ...selfForm, memo: e.target.value })} />
                  <button className="cs-btn" style={{ padding: "8px 20px" }} onClick={() => saveMyAvailability(myPlayer.id, selfForm)}>{t("misc.003")}</button>
                </div>
              </div>
            )}

            <div style={{ ...cardStyle, marginBottom: 16 }}>
              <div style={{ fontSize: 13, color: theme.textSub, marginBottom: 4 }}>{t("attend.001")}</div>
              <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>
                {matchesPossible >= 1 ? t("attend.002", { n: activeCount, m: matchesPossible }) : t("attend.003", { n: activeCount })}
              </div>
              {matchesPossible >= 1 && (buckets.adjust.length > 0 || remainder > 0) && (
                <div style={{ fontSize: 13, color: theme.textFaint, marginBottom: 14 }}>
                  {buckets.adjust.length > 0 && t("attend.004", { n: buckets.adjust.length })}
                  {remainder > 0 && t("attend.005", { n: 10 - remainder })}
                </div>
              )}
              {need > 0 && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 260px))", gap: 14 }}>
                  {roleForecast.map((r) => {
                    const statusLabel = r.status === "short" ? t("attend.009") : r.status === "exact" ? t("attend.008") : r.status === "over" ? t("attend.007") : t("attend.006");
                    const barColor = r.status === "short" ? theme.teamB : r.status === "over" ? theme.accent : theme.accentBright;
                    const pct = Math.min(100, (r.want / Math.max(r.can, 1)) * 100);
                    return (
                      <div key={r.role}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 2 }}>
                          <span style={{ fontWeight: 700 }}>{r.role}</span>
                          <span style={{ fontWeight: 700, color: barColor }}>{statusLabel}{r.status === "short" ? ` ${r.diff}` : ""}</span>
                        </div>
                        <div style={{ height: 8, borderRadius: 4, background: theme.borderTable, overflow: "hidden", marginBottom: 2 }}>
                          <div style={{ width: `${pct}%`, height: "100%", background: barColor }} />
                        </div>
                        <div style={{ fontSize: 11.5, color: theme.textFaint }}>{t("attend.010", { want: r.want, can: r.can })}</div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
              <div>
                <span style={{ fontSize: 15, fontWeight: 700 }}>{t("attend.011", { n: players.length })}</span>
                <span style={{ fontSize: 13, color: theme.textFaint, marginLeft: 10 }}>{t("attend.012")}</span>
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                <button className="cs-btn-ghost" style={{ padding: "4px 12px", fontSize: 13 }} onClick={() => setTab("playerList")}>{t("attend.014")}</button>
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 12 }}>
              {COLS.map((col) => {
                const arr = orderMeFirst(buckets[col.key]);
                const shown = attendExpanded[col.key] ? arr : arr.slice(0, 6);
                return (
                  <div key={col.key} style={{ ...cardStyle, padding: "10px 12px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, paddingBottom: 6, borderBottom: `2px solid ${col.color}` }}>
                      <span style={{ fontWeight: 700, color: col.color }}>{col.label}</span>
                      <span style={{ fontWeight: 700, color: col.color }}>{arr.length}</span>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {shown.length === 0 ? <span style={{ fontSize: 13, color: theme.textFaint }}>-</span> : shown.map((p) => renderCard(p, col.key))}
                    </div>
                    {arr.length > 6 && !attendExpanded[col.key] && (
                      <button className="cs-btn-ghost" style={{ marginTop: 8, padding: "3px 10px", fontSize: 13, width: "100%" }}
                        onClick={() => setAttendExpanded({ ...attendExpanded, [col.key]: true })}>
                        {t("attend.016", { n: arr.length - 6 })}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* ---------- PLAYERS ---------- */}
      {tab === "queue" && (
        <div>
          <div style={{ ...cardStyle, marginBottom: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, flexWrap: "wrap", gap: 6 }}>
              <label style={{ ...labelStyle, marginBottom: 0, whiteSpace: "normal" }}>{t("queue.001")}</label>
              <button className="cs-btn-ghost" style={{ padding: "3px 10px", fontSize: 13 }} title={t("balance.006")} onClick={resetTodayCount}>{t("balance.007")}</button>
            </div>
            {activePlayersByQueue.length === 0 ? (
              <div style={{ fontSize: 13, color: theme.textFaint }}>{t("queue.002")}</div>
            ) : (
              <div style={{ columns: "280px auto", columnGap: 24 }}>
                {activePlayersByQueue.map((p, i) => {
                  const seatCandidate = initialSeatIds.has(p.id);
                  return (
                    <div key={p.id} style={{
                      display: "flex", alignItems: "center", gap: 8, padding: "4px 6px", borderRadius: 4, breakInside: "avoid", marginBottom: 2,
                      background: seatCandidate ? "rgba(217,143,50,0.08)" : "transparent",
                    }}>
                      <span style={{ fontSize: 13, color: seatCandidate ? theme.accentBright : theme.textFaint, fontWeight: 700, width: 22, textAlign: "right" }}>{i + 1}</span>
                      <span style={{ fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1, minWidth: 0 }} title={p.name}>
                        {p.name}{p.adjust && <span style={{ fontSize: 11.5, color: theme.accent, marginLeft: 5 }}>{t("queue.003")}</span>}
                      </span>
                      {isObserver(p) && <ObserverBadge icon />}
                      <span style={{ fontSize: 13, color: theme.textSub, flexShrink: 0 }}>{t("balance.009")} {todayCounts[p.id] || 0} {t("scoutMulti.006")}</span>
                    </div>
                  );
                })}
              </div>
            )}
            <div style={{ fontSize: 12, color: theme.textFaint, marginTop: 8 }}>
              {t("queue.004")}
            </div>
          </div>
        </div>
      )}

      {tab === "playerRegister" && (
        <div style={{ maxWidth: 900 }}>
          <div style={{ ...cardStyle, padding: 0, overflow: "hidden" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 20px", borderBottom: `1px solid ${theme.borderTable}` }}>
              <span style={{ fontSize: 19, fontWeight: 700 }}>{t("players.001")}</span>
              <X size={20} style={{ cursor: "pointer", color: theme.textFaint }} onClick={resetNewPlayerForm} />
            </div>
            <div style={{ padding: 20 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 420px))", gap: 16, marginBottom: 16 }}>
                <div>
                  <label style={{ ...labelStyle, fontSize: 14 }}>{t("players.075")}</label>
                  <input className="cs-input" style={{ width: "100%", boxSizing: "border-box" }} placeholder={t("players.075")}
                    value={newPlayerName} onChange={(e) => setNewPlayerName(e.target.value)} />
                </div>
                <div>
                  <label style={{ ...labelStyle, fontSize: 14 }}>{t("players.003")}</label>
                  <RiotIdInputs name={newRiotName} tag={newRiotTag} onChange={(n, tg) => { setNewRiotName(n); setNewRiotTag(tg); }} />
                  <div style={{ fontSize: 11.5, color: theme.textFaint, marginTop: 4 }}>{t("players.079")} {t("players.004")}</div>
                </div>
              </div>

              <div className="cs-reg-split" style={{ marginBottom: 6 }}>
                <div>
                  <label style={{ ...labelStyle, fontSize: 14 }}>{t("players.005")}</label>
                  <select className="cs-input" style={{ width: "100%" }} value={newRank} onChange={(e) => setNewRank(e.target.value)}>
                    {RANKS.map(([label, mu]) => <option key={label} value={label}>{rankLabel(label)} ({mu}pt)</option>)}
                  </select>
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 6 }}>
                    <label style={{ ...labelStyle, fontSize: 14, marginBottom: 6 }}>{t("players.066")}</label>
                    <span style={{ fontSize: 11.5, color: theme.textFaint }}>{t("players.006")}{paren("◎1.00 〇0.92 △0.85 ×0.75")}</span>
                  </div>
                  <div className="cs-reg-roles">
                    {ROLES.map((r) => {
                      const baseMu = RANKS.find(([label]) => label === newRank)?.[1] ?? MU0;
                      const pt = Math.round(baseMu * PROF_RATE[newProfs[r]] * 10) / 10;
                      return (
                        <div key={r} style={{ border: `1px solid ${theme.borderInput}`, borderRadius: 8, padding: "8px 2px", textAlign: "center", minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: theme.textSub, marginBottom: 6 }}>{r}</div>
                          <div style={{ display: "flex", justifyContent: "center", gap: 3, marginBottom: 6 }}>
                            {PROFS.map((pf) => (
                              <button key={pf} onClick={() => setNewProfs({ ...newProfs, [r]: pf })}
                                style={{
                                  width: 22, height: 22, borderRadius: "50%", border: `1px solid ${theme.borderInput}`, padding: 0, flexShrink: 0,
                                  background: newProfs[r] === pf ? theme.accent : theme.surfaceWhite,
                                  color: newProfs[r] === pf ? theme.onAccent : theme.textSub,
                                  fontSize: 12, cursor: "pointer", lineHeight: 1,
                                }}>
                                {pf}
                              </button>
                            ))}
                          </div>
                          <div style={{ fontSize: 12, color: theme.textFaint }}>{pt}pt</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
              <div style={{ fontSize: 12, color: theme.textFaint, marginBottom: 16 }}>{t("players.007")}</div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, paddingTop: 14, borderTop: `1px solid ${theme.borderTable}` }}>
                <span style={{ fontSize: 12, color: theme.textFaint }}>{t("players.067")}</span>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginLeft: "auto" }}>
                  <button className="cs-btn-ghost" onClick={resetNewPlayerForm}>{t("players.044")}</button>
                  <button className="cs-btn" onClick={addPlayer}><UserPlus size={14} style={{ marginRight: 4, verticalAlign: -2 }} />{t("players.068")}</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "playerData" && (
        <div>
          <div style={{ ...cardStyle, marginBottom: 16 }}>
            <label style={labelStyle}>{t("players.008")}</label>
            <div style={{ fontSize: 13, color: theme.textFaint, marginBottom: 8 }}>
              {t("players.009")}
            </div>
            <div style={{ display: "flex", gap: 8, marginBottom: 8, flexWrap: "wrap", alignItems: "center" }}>
              <button className="cs-btn-ghost" onClick={exportData}>{t("players.010")}</button>
              <button className="cs-btn" onClick={importData}>{t("players.011")}</button>
              <button className="cs-btn-ghost" onClick={restoreLocalBackup}>{t("players.012")}</button>
              <button className="cs-btn-ghost" onClick={exportCsv}>{t("players.013")}</button>
              <button className="cs-btn-ghost" onClick={recomputeStreaks}>{t("players.014")}</button>
              <button className="cs-btn-ghost" style={{ borderColor: theme.teamB, color: theme.teamB }} onClick={resetSeason}>{t("players.015")}</button>
            </div>
            {ioMsg && <div style={{ fontSize: 14, color: theme.textSub, marginBottom: 6 }}>{ioMsg}</div>}
            <textarea className="cs-input" style={{ width: "100%", height: 80, boxSizing: "border-box", fontSize: 12 }}
              placeholder={t("players.016")}
              value={ioText} onChange={(e) => setIoText(e.target.value)} />
          </div>

          {/* 引継ぎ: 後任者には「エクスポート」のJSONと引継ぎ用HTMLの2つを渡す(手順は 引継ぎ手順書.md) */}
          <div style={{ ...cardStyle, marginBottom: 16 }}>
            <label style={labelStyle}>{t("handover.006")}</label>
            <div style={{ fontSize: 13, color: theme.textFaint, marginBottom: 8, lineHeight: 1.6 }}>
              <div>{t("handover.007")}</div>
              <div>{t("handover.008")}</div>
              <div>{t("handover.009")}</div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <button className="cs-btn-ghost" onClick={downloadHandoverHtml}>{t("handover.010")}</button>
              <button className="cs-btn-ghost" onClick={editMovedTo}>{t("handover.011")}</button>
              {settings.movedTo && (
                <span style={{ fontSize: 13, color: theme.teamB, wordBreak: "break-all" }}>{t("handover.012", { url: settings.movedTo })}</span>
              )}
            </div>
          </div>

          {customChamps.length > 0 && (
            <div style={{ ...cardStyle, marginBottom: 16 }}>
              <label style={labelStyle}>{t("players.046", { n: customChamps.length })}</label>
              <div style={{ fontSize: 13, color: theme.textFaint, marginBottom: 8 }}>
                {t("players.018")}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {customChamps.map((name) => (
                  <span key={name} style={{
                    display: "inline-flex", alignItems: "center", gap: 5,
                    background: theme.surfaceWhite, border: `1px solid ${theme.borderInput}`, borderRadius: 5,
                    padding: "4px 8px 4px 10px", fontSize: 14,
                  }}>
                    {name}
                    <X size={13} style={{ cursor: "pointer", color: theme.textFaint }} onClick={() => removeCustomChamp(name)} />
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "playerList" && (() => {
        const searchLower = playerSearch.trim().toLowerCase();
        const searched = !searchLower ? sortedPlayersForList : sortedPlayersForList.filter((p) =>
          p.name.toLowerCase().includes(searchLower) || (p.summonerName || "").toLowerCase().includes(searchLower));
        const shown = searched.slice(0, listLimit);
        const jumpToMe = () => {
          if (!myPlayerId) return;
          const idx = searched.findIndex((p) => p.id === myPlayerId);
          if (idx === -1) return;
          if (idx >= listLimit) setListLimit(idx + 1);
          requestAnimationFrame(() => {
            document.getElementById(`player-row-${myPlayerId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
          });
        };
        const statusModes = [["active", t("shell.047")], ["adjust", t("queue.003")], ["rest", t("players.028")]];
        return (
          <div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
              <input className="cs-input" style={{ flex: "1 1 220px" }} placeholder={t("players.051")}
                value={playerSearch} onChange={(e) => { setPlayerSearch(e.target.value); setListLimit(20); }} />
              <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 13, color: theme.textSub }}>{t("players.022")}</span>
                <select className="cs-input" style={{ padding: "4px 8px", fontSize: 13 }} value={playerSort} onChange={(e) => setPlayerSort(e.target.value)}>
                  <option value="name">{t("players.023")}</option>
                  <option value="rate_desc">{t("players.024")}</option>
                  <option value="rate_asc">{t("players.025")}</option>
                  {ROLES.map((r) => <option key={r} value={`role_${r}`}>{r} {t("players.026")}</option>)}
                </select>
              </span>
              <button className="cs-btn" style={{ padding: "8px 16px" }} onClick={() => setTab("playerRegister")}>
                <UserPlus size={14} style={{ marginRight: 4, verticalAlign: -2 }} />{t("header.029")}
              </button>
            </div>

            <div style={{ display: "flex", gap: 6, marginBottom: 10, flexWrap: "wrap" }}>
              {[
                ["all", t("players.027"), players.length],
                ["active", t("shell.047"), players.filter((p) => p.status !== "rest" && !p.adjust).length],
                ["adjust", t("queue.003"), players.filter((p) => p.adjust).length],
                ["rest", t("players.028"), players.filter((p) => p.status === "rest").length],
                ["noResponse", t("attend.037"), players.filter(isStaleResponse).length],
                ["observer", t("observer.001"), players.filter(isObserver).length],
              ].map(([key, label, count]) => (
                <button key={key} className="cs-btn-ghost" style={{
                  padding: "3px 12px", fontSize: 13,
                  borderColor: playerFilter === key ? theme.accent : theme.borderInput,
                  color: playerFilter === key ? theme.accent : theme.textSub,
                  fontWeight: playerFilter === key ? 700 : 500,
                }} onClick={() => { setPlayerFilter(key); setListLimit(20); }}>
                  {label}{paren(count)}
                </button>
              ))}
              {myPlayerId && (
                <button className="cs-btn-ghost" style={{ padding: "3px 12px", fontSize: 13, marginLeft: "auto" }} onClick={jumpToMe}>
                  {t("players.062")}
                </button>
              )}
            </div>

            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
              <span style={{ fontWeight: 700, fontSize: 13, color: theme.textSub }}>{t("players.059")}</span>
              <button className="cs-btn-ghost" style={{ padding: "4px 10px", fontSize: 13 }} onClick={() => setAllInactive(true)}>{t("players.020")}</button>
              <button className="cs-btn-ghost" style={{ padding: "4px 10px", fontSize: 13 }} onClick={() => setAllInactive(false)}>{t("players.021")}</button>
              <span style={{ fontSize: 12, color: theme.textFaint, marginLeft: "auto" }}>
                {t("players.045", { a: searched.length, b: players.length })}{midDot()}{t("players.032")}{paren("◎1.00 〇0.92 △0.85 ×0.75")}
                {players.some((p) => p.honorRank) && <>{midDot()}{t("players.071")}</>}
                {midDot()}<Eye size={13} style={{ verticalAlign: -2, color: theme.accent }} />{t("observer.006")}
              </span>
            </div>

            <div className="cs-scroll" style={{ overflowX: "auto" }}>
              <table className="cs-table">
                <thead>
                  <tr>
                    <th style={{ width: "100%", textAlign: "left" }}>{t("shell.028")}</th>
                    <th style={{ width: 1 }}>{t("board.016")}</th>
                    <th style={{ width: 1 }}>{t("players.063")}</th>
                    {ROLES.map((r) => <th key={r} style={{ width: 1 }}>{r}</th>)}
                    <th style={{ width: 1 }}>{t("players.064")}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((p) => {
                    const myReq = rankRequests.find((r) => r.playerId === p.id);
                    const expanded = editId === p.id || rankReqOpenFor === p.id || !!myReq;
                    return (
                      <React.Fragment key={p.id}>
                        <tr id={`player-row-${p.id}`} style={{ background: p.id === myPlayerId ? theme.surfaceAlt : "transparent" }}>
                          <td style={{ textAlign: "left" }}>
                            <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                              <span style={{ fontWeight: 700 }}>{p.name}</span>
                              {p.id === myPlayerId && (
                                <span style={{ fontSize: 11, fontWeight: 700, color: theme.accent, border: `1px solid ${theme.accent}`, borderRadius: 10, padding: "0 6px" }}>
                                  {t("players.065")}
                                </span>
                              )}
                              {isObserver(p) && <ObserverBadge />}
                              {p.otp?.champion && (
                                <span title={`OTP: ${p.otp.role} ${champLabel(p.otp.champion)}`} style={{ display: "inline-flex", alignItems: "center", gap: 2, fontSize: 11, fontWeight: 700, color: theme.accent }}>
                                  OTP<ChampIcon name={p.otp.champion} size={14} />
                                </span>
                              )}
                              {opggUrl(p.summonerName) && (
                                <a href={opggUrl(p.summonerName)} target="_blank" rel="noopener noreferrer" style={{ color: theme.accentBright, display: "inline-flex" }}>
                                  <ExternalLink size={13} />
                                </a>
                              )}
                            </div>
                          </td>
                          <td title={p.honorRank ? t("players.072", { honor: rankLabel(p.honorRank), rank: rankLabel(p.rank || "アンランク") }) : undefined}>
                            {p.honorRank ? (
                              <>
                                <span style={{ color: theme.accent, fontWeight: 700 }}>↑{rankShortLang(p.honorRank)}</span>
                                <span style={{ color: theme.textFaint, fontSize: 12.5, marginLeft: 4 }}>({p.rank ? rankShortLang(p.rank) : "-"})</span>
                              </>
                            ) : (p.rank ? rankShortLang(p.rank) : "-")}
                          </td>
                          <td>
                            <div style={{ display: "inline-flex", borderRadius: 6, overflow: "hidden", border: `1px solid ${theme.borderInput}` }}>
                              {statusModes.map(([mode, label]) => {
                                const on = mode === "rest" ? p.status === "rest" : mode === "adjust" ? p.adjust : (p.status !== "rest" && !p.adjust);
                                return (
                                  <button key={mode} onClick={() => setParticipation(p.id, mode)}
                                    style={{
                                      padding: "5px 9px", fontSize: 12, border: "none", cursor: "pointer", whiteSpace: "nowrap",
                                      background: on ? theme.accent : theme.surfaceWhite,
                                      color: on ? theme.onAccent : theme.textSub, fontWeight: on ? 700 : 400,
                                    }}>
                                    {label}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          {ROLES.map((r) => {
                            const wanted = (p.prefRoles || []).includes(r);
                            const isNg = (p.ngRoles || []).includes(r);
                            return (
                              <td key={r} onClick={() => cyclePrefRole(p.id, r)}
                                title={isNg ? `${t("players.034")} ${r}` : t("players.031")}
                                style={{ padding: 4, cursor: "pointer" }}>
                                <div style={{
                                  borderRadius: 6, padding: "4px 2px", textAlign: "center", minWidth: 46,
                                  background: isNg ? theme.teamB : wanted ? theme.accent : theme.surfaceAlt,
                                  border: isNg || wanted ? "none" : `1px solid ${theme.borderInput}`,
                                  color: isNg || wanted ? theme.onAccent : theme.text,
                                }}>
                                  <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.02em" }}>
                                    {wanted && "★"}{isNg && "✕"}<ProfBadge prof={p.roles[r].prof} plain={isNg || wanted} />
                                  </div>
                                  <div style={{ fontSize: 15, fontWeight: 700 }}>{p.roles[r].mu.toFixed(1)}</div>
                                </div>
                              </td>
                            );
                          })}
                          <td>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <button className="cs-btn-ghost" style={{ padding: "2px 8px", fontSize: 11.5 }}
                                title={t("players.041")}
                                onClick={() => {
                                  if (editId === p.id) { setEditId(null); setEditForm(null); return; }
                                  if (rankReqOpenFor === p.id) { setRankReqOpenFor(null); setRankReqProfs({}); return; }
                                  if (myReq) return;
                                  setRankReqValue(p.rank || "アンランク");
                                  const initProfs = {};
                                  ROLES.forEach((r) => { initProfs[r] = p.roles[r].prof; });
                                  setRankReqProfs(initProfs);
                                  setRankReqOpenFor(p.id);
                                }}>
                                {t("players.069")}
                              </button>
                              <Eye size={17} aria-label={t(isObserver(p) ? "observer.005" : "observer.004", { name: p.name })} style={{ cursor: "pointer", color: isObserver(p) ? theme.accent : theme.textFaint, opacity: isObserver(p) ? 1 : 0.6, flexShrink: 0 }} onClick={() => toggleObserver(p.id)} />
                              <Pencil size={15} style={{ cursor: "pointer", color: theme.accent, flexShrink: 0 }} onClick={() => startEdit(p)} />
                              <Trash2 size={15} style={{ cursor: "pointer", color: theme.textFaint, flexShrink: 0 }} onClick={() => removePlayer(p.id)} />
                            </div>
                          </td>
                        </tr>
                        {expanded && (
                          <tr>
                            <td colSpan={9} style={{ background: theme.surfaceAlt, textAlign: "left" }}>
                              {myReq && (() => {
                                const profDiffs = ROLES.filter((r) => myReq.toProfs[r] !== myReq.fromProfs[r]);
                                return (
                                  <div style={{ fontSize: 13, color: theme.accent, padding: "6px 4px" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                      <span>{t("players.035")}</span>
                                      <button className="cs-btn-ghost" style={{ padding: "1px 8px", fontSize: 11.5 }} onClick={() => cancelRankRequest(myReq.id)}>{t("players.036")}</button>
                                    </div>
                                    {myReq.toRank !== myReq.fromRank && <div>{t("shell.021")} {rankShortLang(myReq.fromRank)} → {rankShortLang(myReq.toRank)}</div>}
                                    {profDiffs.length > 0 && <div>{t("playerReq.004")} {profDiffs.map((r) => `${r} ${myReq.fromProfs[r]}→${myReq.toProfs[r]}`).join("、")}</div>}
                                  </div>
                                );
                              })()}
                              {!myReq && rankReqOpenFor === p.id && (
                                <div style={{ padding: 8 }}>
                                  <div style={{ fontSize: 12, color: theme.textSub, marginBottom: 4 }}>{t("players.037")}</div>
                                  <select className="cs-input" style={{ padding: "3px 6px", fontSize: 13, marginBottom: 8 }} value={rankReqValue} onChange={(e) => setRankReqValue(e.target.value)}>
                                    {RANKS.map(([label]) => <option key={label} value={label}>{rankLabel(label)}</option>)}
                                  </select>
                                  <div style={{ fontSize: 12, color: theme.textSub, marginBottom: 4 }}>{t("players.038")}</div>
                                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                                    {ROLES.map((r) => (
                                      <label key={r} style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 13 }}>
                                        {r}
                                        <select className="cs-input" style={{ padding: "2px 4px", fontSize: 13 }}
                                          value={rankReqProfs[r] ?? p.roles[r].prof}
                                          onChange={(e) => setRankReqProfs({ ...rankReqProfs, [r]: e.target.value })}>
                                          {PROFS.map((pr) => <option key={pr} value={pr}>{pr}</option>)}
                                        </select>
                                      </label>
                                    ))}
                                  </div>
                                  <button className="cs-btn" style={{ padding: "3px 10px", fontSize: 13, marginRight: 6 }}
                                    onClick={async () => {
                                      const toProfs = {};
                                      ROLES.forEach((r) => { toProfs[r] = rankReqProfs[r] ?? p.roles[r].prof; });
                                      await submitRankRequest(p.id, rankReqValue, toProfs);
                                      setRankReqOpenFor(null); setRankReqProfs({});
                                    }}>{t("players.039")}</button>
                                  <button className="cs-btn-ghost" style={{ padding: "3px 10px", fontSize: 13 }} onClick={() => { setRankReqOpenFor(null); setRankReqProfs({}); }}>{t("players.040")}</button>
                                </div>
                              )}
                              {editId === p.id && editForm && (
                                <div style={{ padding: 8 }}>
                                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                                    <input className="cs-input" style={{ width: 140 }} value={editForm.name}
                                      onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} placeholder={t("players.042")} />
                                    <RiotIdInputs name={editForm.riotName} tag={editForm.riotTag} nameWidth={150}
                                      onChange={(n, tg) => setEditForm({ ...editForm, riotName: n, riotTag: tg })} />
                                    <select className="cs-input" value={editForm.rank}
                                      onChange={(e) => setEditForm({ ...editForm, rank: e.target.value })}>
                                      {RANKS.map(([label, mu]) => <option key={label} value={label}>{rankLabel(label)} ({mu}pt)</option>)}
                                    </select>
                                    <select className="cs-input" title={t("players.047")} value={editForm.honorRank}
                                      onChange={(e) => setEditForm({ ...editForm, honorRank: e.target.value })}>
                                      <option value="">{t("players.047")}: {t("players.048")}</option>
                                      {RANKS.filter(([, mu]) => mu > (rankMu(editForm.rank) ?? MU0)).map(([label, mu]) => (
                                        <option key={label} value={label}>{t("players.047")}: {rankLabel(label)} ({mu}pt)</option>
                                      ))}
                                    </select>
                                  </div>
                                  <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 6, marginBottom: 8, maxWidth: 480 }}>
                                    {ROLES.map((r) => (
                                      <div key={r}>
                                        <div style={{ fontSize: 13, color: theme.textSub, textAlign: "center" }}>{r}</div>
                                        <select className="cs-input" style={{ width: "100%", padding: "4px", textAlign: "center" }}
                                          value={editForm.profs[r]}
                                          onChange={(e) => setEditForm({ ...editForm, profs: { ...editForm.profs, [r]: e.target.value } })}>
                                          {PROFS.map((pf) => <option key={pf} value={pf}>{pf}</option>)}
                                        </select>
                                      </div>
                                    ))}
                                  </div>
                                  <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
                                    <datalist id="champListOtpEdit">
                                      {[...(ddChamps ? ddChamps.map((x) => x.name) : CHAMPIONS), ...customChamps].map((ch) => <option key={ch} value={champLabel(ch)} />)}
                                    </datalist>
                                    <span style={{ fontSize: 13, color: theme.textSub, fontWeight: 700 }}>OTP</span>
                                    <select className="cs-input" style={{ padding: "4px 6px", fontSize: 13 }} value={editForm.otpRole}
                                      onChange={(e) => setEditForm({ ...editForm, otpRole: e.target.value })}>
                                      <option value="">{t("otp.007")}</option>
                                      {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                                    </select>
                                    <input className="cs-input" list="champListOtpEdit" style={{ width: 160, padding: "4px 8px", fontSize: 13 }}
                                      disabled={!editForm.otpRole} placeholder={t("otp.006")} value={editForm.otpChamp}
                                      onChange={(e) => setEditForm({ ...editForm, otpChamp: e.target.value })} />
                                  </div>
                                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                                    <label style={{ fontSize: 14, color: theme.textSub, display: "flex", alignItems: "center", gap: 4 }}>
                                      <select className="cs-input" style={{ padding: "4px 8px", fontSize: 14 }} value={editForm.status === "rest" ? "rest" : editForm.adjust ? "adjust" : "active"}
                                        onChange={(e) => {
                                          const v = e.target.value;
                                          setEditForm({ ...editForm, status: v === "rest" ? "rest" : "active", adjust: v === "adjust" });
                                        }}>
                                        <option value="active">{t("shell.047")}</option>
                                        <option value="adjust">{t("queue.003")}</option>
                                        <option value="rest">{t("players.028")}</option>
                                      </select>
                                    </label>
                                    <button className="cs-btn" onClick={saveEdit}>{t("players.043")}</button>
                                    <button className="cs-btn-ghost" onClick={() => { setEditId(null); setEditForm(null); }}>{t("players.044")}</button>
                                    {editError && <span style={{ fontSize: 14, color: theme.teamB }}>{editError}</span>}
                                  </div>
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {searched.length > listLimit && (
              <div style={{ textAlign: "center", marginTop: 12 }}>
                <button className="cs-btn-ghost" style={{ padding: "6px 20px" }} onClick={() => setListLimit((v) => v + 20)}>
                  {t("players.061", { n: searched.length - listLimit })}
                </button>
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}

/* --------------------------- helpers --------------------------- */
const labelStyle = { display: "block", fontSize: 15.5, color: theme.textSub, marginBottom: 6 };
const cardStyle = { background: theme.surface, border: `1px solid ${theme.borderTable}`, borderRadius: 12, padding: 14, boxShadow: "0 1px 4px rgba(27,58,86,0.07)" };

// チャンピオンのピック率。承認済みの試合から毎回計算する(DBには保存しない)
const PICK_ROWS_INITIAL = 30;
function ChampPickTab({ matches, players, ChampIcon, onOpenPlayer }) {
  const lang = getLang();
  const [role, setRole] = useState("ALL");
  const [sortKey, setSortKey] = useState("rate"); // rate | wr
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(false);
  const stats = useMemo(
    () => computePickRates(matches.filter((m) => m.status === "approved"), role, champCanonical),
    [matches, role]
  );
  const sorted = useMemo(
    () => sortPickRates(stats.rows, sortKey, (a, b) => champLabel(a).localeCompare(champLabel(b), lang)),
    [stats, sortKey, lang]
  );
  const nameOf = useMemo(() => new Map(players.map((p) => [p.id, p.name])), [players]);
  if (!stats.total) return <EmptyState text={t("stats.023")} />;

  const q = toKatakana(query.trim().toLowerCase());
  const ranked = sorted.map((r, i) => ({ ...r, no: i + 1 }));
  const matched = !q ? ranked : ranked.filter((r) =>
    [r.name, champLabel(r.name), ...(CHAMP_I18N[r.name] || [])].some((s) => s && toKatakana(s.toLowerCase()).includes(q)));
  const shown = q || expanded ? matched : matched.slice(0, PICK_ROWS_INITIAL);
  const maxRate = Math.max(0, ...stats.rows.map((r) => r.rate));
  const dateOf = (ts) => new Date(ts).toLocaleDateString(dateLocale());
  return (
    <div>
      <div style={{ ...cardStyle, marginBottom: 12, fontSize: 13, color: theme.textSub, lineHeight: 1.7 }}>
        {t("pick.002")}
        <div style={{ color: theme.textFaint }}>{t("pick.003", { n: PICK_WR_MIN })}</div>
        <div style={{ marginTop: 4, fontSize: 15, fontWeight: 700, display: "flex", gap: "2px 18px", flexWrap: "wrap" }}>
          <span>{t("pick.004", { n: stats.total, from: dateOf(stats.from), to: dateOf(stats.to) })}</span>
          <span>{t("pick.005", { n: stats.rows.length })}</span>
        </div>
      </div>
      <div style={{ display: "flex", gap: "8px 16px", flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
        <SegGroup>
          {["ALL", ...ROLES].map((r) => (
            <SegBtn key={r} active={role === r} onClick={() => setRole(r)}>{r === "ALL" ? t("board.001") : r}</SegBtn>
          ))}
        </SegGroup>
        <SegGroup label={t("pick.008")}>
          {[["rate", t("pick.001")], ["wr", t("board.006")]].map(([k, lb]) => (
            <SegBtn key={k} active={sortKey === k} onClick={() => setSortKey(k)}>{lb}</SegBtn>
          ))}
        </SegGroup>
        <input className="cs-input" placeholder={t("growth.004")} value={query} onChange={(ev) => setQuery(ev.target.value)}
          style={{ flex: "1 1 180px", maxWidth: 320, minWidth: 0, padding: "7px 10px", fontSize: 14, boxSizing: "border-box" }} />
      </div>
      {shown.length === 0 ? <EmptyState text={t("records.024")} /> : (
        <div className="cs-scroll" style={{ overflowX: "auto" }}>
          <table className="cs-table">
            <thead><tr><th>#</th><th>{t("shell.031")}</th><th>{t("pick.001")}</th><th>{t("pick.006")}</th><th>{t("board.006")}</th><th style={{ textAlign: "left" }}>{t("pick.007")}</th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.name}>
                  <td style={{ color: r.no <= 3 ? theme.accent : theme.textSub, fontWeight: 700 }}>{r.no}</td>
                  <td style={{ fontWeight: 700, textAlign: "left", whiteSpace: "nowrap" }}><ChampIcon name={r.name} />{champLabel(r.name)}</td>
                  <td>
                    <div style={{ fontSize: 17, fontWeight: 700 }}>{(r.rate * 100).toFixed(1)}%</div>
                    <div style={{ height: 5, minWidth: 50, borderRadius: 3, background: theme.borderTable, overflow: "hidden", marginTop: 3 }}>
                      <div style={{ width: `${(r.rate / maxRate) * 100}%`, height: "100%", background: theme.accent }} />
                    </div>
                  </td>
                  <td>{r.picks}</td>
                  <td style={{ whiteSpace: "nowrap", opacity: r.picks < PICK_WR_MIN ? 0.5 : 1 }}>
                    <span style={{ fontWeight: 700 }}>{Math.round(r.wr * 100)}%</span>
                    <div style={{ fontSize: 13, color: theme.textSub }}>{r.wins}{t("board.010")}{r.picks - r.wins}{t("board.011")}</div>
                  </td>
                  <td style={{ fontSize: 14 }}>
                    {/* 名前の数字と回数がつながって見えないよう、1人ずつ枠で区切り回数は単位付きで出す */}
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {r.users.filter((u) => nameOf.has(u.id)).slice(0, 3).map((u) => (
                        <span key={u.id} onClick={() => onOpenPlayer(u.id)} style={{
                          display: "inline-flex", cursor: "pointer", whiteSpace: "nowrap", lineHeight: "24px", // 文字サイズが違っても上下がそろうよう行の高さを固定
                          border: `1px solid ${theme.borderInput}`, borderRadius: 6, overflow: "hidden",
                        }}>
                          <span style={{ padding: "0 8px", background: theme.surface }}>{nameOf.get(u.id)}</span>
                          <b style={{ padding: "0 7px", background: theme.surfaceAlt, borderLeft: `1px solid ${theme.borderInput}`, color: theme.accent, fontSize: 14 }}>{t("pick.009", { n: u.picks })}</b>
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!q && matched.length > PICK_ROWS_INITIAL && (
        <div style={{ marginTop: 8 }}>
          <button className="cs-btn-ghost" style={{ padding: "4px 14px", fontSize: 13 }} onClick={() => setExpanded((v) => !v)}>
            {expanded ? t("stats.028") : t("stats.029", { n: matched.length })}
          </button>
        </div>
      )}
    </div>
  );
}

// 試合履歴の一覧(個別・全体で共用)。月を選ぶとその月は全件、全期間は50件ずつ表示する(計算は matchHistory.js)
function MatchHistoryTable({ matches, renderRow }) {
  const [month, setMonth] = useState("ALL");
  const [limit, setLimit] = useState(HIST_PAGE);
  const { months, years, month: cur, list, rest, total } = historyView(matches, month, limit);
  // 件数は月名と並べると日付(8月 21)に見えるため、単位を付けて下の段に出す
  const chip = (key, label, n) => (
    <SegBtn key={key} active={cur === key} onClick={() => setMonth(key)}>
      <span style={{ display: "block", fontSize: 14, fontWeight: 700, lineHeight: 1.35 }}>{label}</span>
      <span style={{ display: "block", fontSize: 11.5, fontWeight: 500, lineHeight: 1.35, opacity: 0.8 }}>{t("roleImpact.020", { n })}</span>
    </SegBtn>
  );
  return (
    <>
      {months.length > 1 && (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 16px", marginBottom: 12 }}>
          <SegGroup>{chip("ALL", t("histAll.004"), total)}</SegGroup>
          {years.map((y) => (
            <SegGroup key={y.ts} label={<b style={{ fontSize: 14, color: theme.textSub }}>{new Date(y.ts).toLocaleDateString(dateLocale(), { year: "numeric" })}</b>}>
              {y.months.map((x) => chip(x.key, new Date(x.ts).toLocaleDateString(dateLocale(), { month: "short" }), x.n))}
            </SegGroup>
          ))}
        </div>
      )}
      <div className="cs-scroll">
      <table className="cs-table cs-hist">
        <thead><tr><th></th><th>{t("shell.027")}</th><th>{t("report.011")}</th><th>{t("report.012")}</th><th>{t("histP.006")}</th><th></th></tr></thead>
        <tbody>{list.map(renderRow)}</tbody>
      </table>
      </div>
      {rest > 0 && (
        <button className="cs-btn-ghost" style={{ padding: "5px 16px", fontSize: 14, marginTop: 8 }} onClick={() => setLimit(limit + HIST_PAGE)}>
          {t("histAll.005", { n: rest })}
        </button>
      )}
    </>
  );
}

function EmptyState({ text }) {
  return (
    <div style={{ ...cardStyle, textAlign: "center", color: theme.textFaint, padding: 32, fontSize: 15 }}>
      {text}
    </div>
  );
}

function MatchEditForm({ form, players, setEntryField, setKda, setEntryPlayer, setWinner, error, onSave, onCancel, champList, customChamps }) {
  const usedIds = new Set(form.entries.map((e) => e.playerId));
  return (
    <div style={{ ...cardStyle, marginTop: 10, background: theme.surfaceAlt }}>
      <datalist id="champListEdit">
        {[...champList, ...customChamps].map((ch) => <option key={ch} value={champLabel(ch)} />)}
      </datalist>
      <div className="cs-cols2" style={{ marginBottom: 10 }}>
        {["A", "B"].map((side) => (
          <div key={side} className="cs-repbox">
            <div style={{ fontSize: 16, fontWeight: 700, color: side === "A" ? theme.sideA : theme.sideB, marginBottom: 6 }}>{sideLabel(side)}</div>
            {form.entries.map((e, idx) => ({ e, idx })).filter(({ e }) => e.team === side).map(({ e, idx }) => (
              <div key={idx} className="cs-reprow6" style={{ marginBottom: 6 }}>
                <select className="cs-input" style={{ padding: "5px 4px", fontSize: 15 }} value={e.role} onChange={(ev) => setEntryField(idx, "role", ev.target.value)}>
                  {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
                <select className="cs-input" style={{ padding: "5px 4px", fontSize: 15, minWidth: 0 }} value={e.playerId}
                  onChange={(ev) => setEntryPlayer(idx, ev.target.value)}>
                  {players.filter((p) => p.id === e.playerId || !usedIds.has(p.id)).map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                <input className="cs-input" list="champListEdit" style={{ padding: "5px 6px", fontSize: 15, minWidth: 0 }} placeholder={t("shell.031")}
                  value={champLabel(e.champion) || ""} onChange={(ev) => setEntryField(idx, "champion", ev.target.value)} />
                {["k", "d", "a"].map((f) => (
                  <input key={f} className="cs-input" style={{ padding: "5px 3px", fontSize: 15, textAlign: "center", minWidth: 0 }}
                    placeholder={f.toUpperCase()} type="number" min="0"
                    value={form.kda[e.playerId]?.[f] ?? ""} onChange={(ev) => setKda(e.playerId, f, ev.target.value)} />
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>
      <div style={{ fontSize: 13, color: theme.textFaint, marginBottom: 6 }}>{t("misc.001")}</div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 6 }}>
        <span style={{ fontSize: 16, color: theme.textSub }}>{t("misc.002")}</span>
        <button className="cs-btn-ghost" style={{ borderColor: form.winner === "A" ? theme.sideA : theme.borderInput, color: form.winner === "A" ? theme.sideA : theme.text, padding: "6px 14px", fontSize: 15 }} onClick={() => setWinner("A")}>A</button>
        <button className="cs-btn-ghost" style={{ borderColor: form.winner === "B" ? theme.sideB : theme.borderInput, color: form.winner === "B" ? theme.sideB : theme.text, padding: "6px 14px", fontSize: 15 }} onClick={() => setWinner("B")}>B</button>
        <button className="cs-btn" style={{ fontSize: 15 }} onClick={onSave}>{t("misc.003")}</button>
        <button className="cs-btn-ghost" style={{ fontSize: 15 }} onClick={onCancel}>{t("players.044")}</button>
        {error && <span style={{ fontSize: 15, color: theme.teamB }}>{error}</span>}
      </div>
    </div>
  );
}

function MatchTeams({ m, nameOf }) {
  const side = (t, color) => (
    <div style={{ flex: 1 }}>
      <span style={{ color: m.winner === t ? color : theme.textSub, fontWeight: 700 }}>
        {sideLabel(t)} {m.winner === t && "🏆"}
      </span>
      <div style={{ color: theme.textSub }}>
        {m.entries.filter((e) => e.team === t).map((e) => `${nameOf(e.playerId)}(${e.role})`).join(", ")}
      </div>
    </div>
  );
  return (
    <div style={{ display: "flex", gap: 16, fontSize: 15 }}>
      {side("A", theme.sideA)}
      {side("B", theme.sideB)}
    </div>
  );
}

// 初期設定画面: 接続先が未設定のHTML(引継ぎ用HTML)を開いたときに表示する。
// Firebase設定とPASSを入力して設定済みHTMLを書き出し、任意でバックアップJSONを新DBへ書き込む。
const SETUP_WRITE_TIMEOUT_MS = 20000;
// 新しいDBに設定するルール(運用中の本番ルールと同一)。CRLはログイン機能を使わないため customstats 配下のみ読み書き可。
// 注: .validate は削除時には評価されないため、players の削除防止としては機能しない(エミュレーターで確認済み)
const SETUP_RULES_JSON = JSON.stringify({
  rules: {
    ".read": false,
    ".write": false,
    customstats: {
      ".read": true,
      ".write": true,
      ".validate": "newData.exists()",
      players: { ".validate": "newData.exists()" },
      matches: { ".validate": true },
      champions: { ".validate": true },
    },
  },
}, null, 2);
function SetupScreen() {
  const [cfgText, setCfgText] = useState("");
  const [dbUrl, setDbUrl] = useState("");
  const [adminPass, setAdminPass] = useState("");
  const [viewPass, setViewPass] = useState("");
  const [backup, setBackup] = useState(null); // { d, nodes, name }
  const [msg, setMsg] = useState(null); // { ok, text }
  const [busy, setBusy] = useState(false);
  const parsed = useMemo(() => parseFirebaseConfig(cfgText), [cfgText]);
  const cfg = dbUrl.trim() ? { ...parsed, databaseURL: dbUrl.trim() } : parsed;
  const missing = [
    !cfg.apiKey && "apiKey", !cfg.projectId && "projectId", !cfg.databaseURL && "databaseURL",
  ].filter(Boolean);

  const loadFile = async (file) => {
    setMsg(null);
    try {
      const d = JSON.parse(await file.text());
      const nodes = backupToNodes(d);
      if (!nodes) throw new Error("invalid");
      setBackup({ d, nodes, name: file.name });
    } catch {
      setBackup(null);
      setMsg({ ok: false, text: t("handover.037") });
    }
  };

  const writeData = async () => {
    if (missing.length) { setMsg({ ok: false, text: t("handover.041", { items: missing.join(" / ") }) }); return; }
    setBusy(true); setMsg(null);
    try {
      const db = getDatabase(initializeApp(cfg, `crl-setup-${Date.now()}`));
      // URL誤りなどで応答が返らない場合に待ち続けないよう、一定時間で打ち切る
      await Promise.race([
        writeBackupNodes(db, backup.nodes),
        new Promise((_, reject) => setTimeout(() => reject(new Error(t("handover.042"))), SETUP_WRITE_TIMEOUT_MS)),
      ]);
      const sm = backupSummary(backup.d);
      setMsg({ ok: true, text: t("handover.035", { summary: t("handover.002", { players: sm.players, matches: sm.matches }) }) });
    } catch (e) {
      setMsg({ ok: false, text: t("handover.036", { err: e?.message || String(e) }) });
    }
    setBusy(false);
  };

  const download = () => {
    const lack = [...missing, !adminPass.trim() && t("handover.030")].filter(Boolean);
    if (lack.length) { setMsg({ ok: false, text: t("handover.041", { items: lack.join(" / ") }) }); return; }
    const html = buildConfiguredHtml(cfg, { adminPass: adminPass.trim(), viewPass: viewPass.trim() });
    if (!html) { setMsg({ ok: false, text: t("handover.014") }); return; }
    downloadText(html, "index.html", "text/html");
  };

  const inputStyle = { width: "100%", boxSizing: "border-box", padding: "8px 10px", fontSize: 14, border: `1px solid ${theme.borderInput}`, borderRadius: 6, fontFamily: "inherit" };
  const stepStyle = { ...cardStyle, marginBottom: 12 };
  const headStyle = { fontWeight: 700, fontSize: 16, marginBottom: 6, color: theme.accent };
  const noteStyle = { fontSize: 13, color: theme.textSub, marginBottom: 8, lineHeight: 1.6 };
  // 本体の共通スタイル(.cs-btn 等)は本体描画時にしか入らないため、閲覧PASS画面と同じくインラインで指定する
  const btnStyle = { background: "linear-gradient(135deg,var(--cs-btnFrom),var(--cs-btnTo))", color: theme.onBtn, border: "none", borderRadius: 6, padding: "9px 18px", fontSize: 15, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" };
  return (
    <div style={{ fontFamily: "var(--cs-font)", maxWidth: 720, margin: "24px auto", padding: "0 16px", color: theme.text, lineHeight: 1.6 }}>
      <h2 style={{ color: theme.accent, marginBottom: 4 }}>{t("handover.023")}</h2>
      <p style={noteStyle}>{t("handover.024")}</p>

      <div style={stepStyle}>
        <div style={headStyle}>{t("handover.025")}</div>
        {/* Firebase未作成の後任者向け。このHTMLだけで引継ぎが完結するよう、作り方を画面に載せる */}
        <details style={{ fontSize: 13, marginBottom: 10 }}>
          <summary style={{ cursor: "pointer", color: theme.accent, fontWeight: 700 }}>{t("handover.043")}</summary>
          <div style={{ color: theme.textSub, lineHeight: 1.7, marginTop: 6 }}>
            <div>{t("handover.044")}</div>
            <div>{t("handover.045")}</div>
            <div>{t("handover.046")}</div>
            <pre style={{ background: theme.surfaceAlt, padding: 8, borderRadius: 6, margin: "4px 0", fontSize: 12, overflowX: "auto" }}>{SETUP_RULES_JSON}</pre>
            <div>{t("handover.047")}</div>
          </div>
        </details>
        <div style={noteStyle}>{t("handover.026")}</div>
        <textarea value={cfgText} onChange={(e) => setCfgText(e.target.value)} rows={7}
          placeholder={'const firebaseConfig = {\n  apiKey: "...",\n  ...\n};'}
          style={{ ...inputStyle, fontFamily: "monospace", fontSize: 12.5 }} />
        <div style={{ fontSize: 13, marginTop: 6, color: theme.textSub }}>
          {t("handover.027", { project: cfg.projectId || "-", db: cfg.databaseURL || "-" })}
        </div>
        {!parsed.databaseURL && (
          <div style={{ marginTop: 8 }}>
            <label style={{ fontSize: 13, color: theme.textSub }}>{t("handover.028")}</label>
            <input value={dbUrl} onChange={(e) => setDbUrl(e.target.value)} placeholder="https://xxxx-default-rtdb.asia-southeast1.firebasedatabase.app" style={inputStyle} />
          </div>
        )}
      </div>

      <div style={stepStyle}>
        <div style={headStyle}>{t("handover.029")}</div>
        <label style={{ fontSize: 13, color: theme.textSub }}>{t("handover.030")}</label>
        <input value={adminPass} onChange={(e) => setAdminPass(e.target.value)} style={{ ...inputStyle, marginBottom: 8 }} />
        <label style={{ fontSize: 13, color: theme.textSub }}>{t("handover.031")}</label>
        <input value={viewPass} onChange={(e) => setViewPass(e.target.value)} style={inputStyle} />
      </div>

      <div style={stepStyle}>
        <div style={headStyle}>{t("handover.032")}</div>
        <div style={noteStyle}>{t("handover.033")}</div>
        <input type="file" accept="application/json,.json" onChange={(e) => e.target.files?.[0] && loadFile(e.target.files[0])} />
        {backup && (() => {
          const sm = backupSummary(backup.d);
          return (
            <div style={{ fontSize: 13, marginTop: 8 }}>
              <div>{backup.name}</div>
              <div style={{ color: theme.textSub }}>{t("handover.001", { date: sm.date })}{midDot()}{t("handover.002", { players: sm.players, matches: sm.matches })}</div>
              {!sm.full && <div style={{ color: theme.textSub }}>{t("handover.004")}</div>}
              <button style={{ ...btnStyle, marginTop: 8, opacity: busy ? 0.6 : 1 }} disabled={busy} onClick={writeData}>
                {busy ? <Loader2 className="spin" size={14} /> : t("handover.034")}
              </button>
            </div>
          );
        })()}
      </div>

      <div style={stepStyle}>
        <div style={headStyle}>{t("handover.038")}</div>
        <div style={noteStyle}>{t("handover.039")}</div>
        <button style={btnStyle} onClick={download}>{t("handover.040")}</button>
      </div>

      {msg && (
        <div style={{ ...cardStyle, borderColor: msg.ok ? theme.accent : theme.teamB, color: msg.ok ? theme.text : theme.teamB, fontSize: 14 }}>
          {msg.text}
        </div>
      )}
    </div>
  );
}
