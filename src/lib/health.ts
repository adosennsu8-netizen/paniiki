// 体調記録（1日1件）の定義と集計
// 保存先：users/{uid}/healthLogs/{YYYY-MM-DD}（本人のみ読み書き）

export type Mood = "genki" | "futsuu" | "moya";
export const MOODS: { key: Mood; emoji: string; label: string }[] = [
  { key: "genki", emoji: "😊", label: "元気だった" },
  { key: "futsuu", emoji: "🙂", label: "ふつう" },
  { key: "moya", emoji: "😶", label: "少しモヤモヤ" },
];

export const COUNT_FIELDS = [
  { key: "lightAnx", label: "軽い予期不安", icon: "😟" },
  { key: "strongAnx", label: "強い予期不安", icon: "😰" },
  { key: "lightAtk", label: "軽い発作", icon: "⚡" },
  { key: "strongAtk", label: "強い発作", icon: "🌩" },
  { key: "tonpuku", label: "頓服を飲んだ", icon: "💊" },
] as const;
export type CountKey = typeof COUNT_FIELDS[number]["key"];

export interface HealthLog {
  date: string; mood: Mood | null; memo: string;
  lightAnx: number; strongAnx: number; lightAtk: number; strongAtk: number; tonpuku: number;
}
export const emptyLog = (date: string): HealthLog => ({
  date, mood: null, memo: "", lightAnx: 0, strongAnx: 0, lightAtk: 0, strongAtk: 0, tonpuku: 0,
});
export function toLog(date: string, d: Record<string, unknown>): HealthLog {
  const n = (k: string) => (typeof d[k] === "number" ? (d[k] as number) : 0);
  return {
    date, mood: (d.mood as Mood) ?? null, memo: (d.memo as string) ?? "",
    lightAnx: n("lightAnx"), strongAnx: n("strongAnx"), lightAtk: n("lightAtk"), strongAtk: n("strongAtk"), tonpuku: n("tonpuku"),
  };
}

// その日いちばん強かった状態（カレンダーの色分け用）
export const LEVELS = [
  { key: "strongAtk", label: "強い発作", color: "#b83232", text: "#fff" },
  { key: "lightAtk", label: "軽い発作", color: "#e88080", text: "#fff" },
  { key: "strongAnx", label: "強い予期不安", color: "#c98a12", text: "#fff" },
  { key: "lightAnx", label: "軽い予期不安", color: "#f2cf7e", text: "#5a4200" },
  { key: "moya", label: "少しモヤモヤ", color: "#d9d2ea", text: "#4a3f66" },
  { key: "futsuu", label: "ふつう", color: "#cfe8d6", text: "#2d4a38" },
  { key: "genki", label: "元気", color: "#5ba872", text: "#fff" },
] as const;
export function levelOf(l: HealthLog) {
  if (l.strongAtk) return LEVELS[0];
  if (l.lightAtk) return LEVELS[1];
  if (l.strongAnx) return LEVELS[2];
  if (l.lightAnx) return LEVELS[3];
  if (l.mood === "moya") return LEVELS[4];
  if (l.mood === "futsuu") return LEVELS[5];
  if (l.mood === "genki") return LEVELS[6];
  return null;
}

// ---- 日付（端末の日付で扱う） ----
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const parseYmd = (s: string) => new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const md = (s: string) => `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}`;
const mondayOf = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));

// ---- 週ごとの集計（記録のない日は0として数えない） ----
export interface Week {
  start: string; recorded: number; genki: number;
  lightAnx: number; strongAnx: number; lightAtk: number; strongAtk: number; tonpuku: number;
  events: { type: string; label: string; date: string }[];
}
export function weeklySeries(
  logs: Record<string, HealthLog>, events: { type: string; label: string; date: string }[],
  weeks: number | "all", today = new Date(),
): Week[] {
  const dates = Object.keys(logs).sort();
  const lastMon = mondayOf(today);
  let firstMon: Date;
  if (weeks === "all") firstMon = dates.length ? mondayOf(parseYmd(dates[0])) : lastMon;
  else firstMon = addDays(lastMon, -7 * (weeks - 1));
  const out: Week[] = [];
  for (let m = firstMon; m <= lastMon; m = addDays(m, 7)) {
    const w: Week = { start: ymd(m), recorded: 0, genki: 0, lightAnx: 0, strongAnx: 0, lightAtk: 0, strongAtk: 0, tonpuku: 0, events: [] };
    for (let i = 0; i < 7; i++) {
      const key = ymd(addDays(m, i));
      const l = logs[key];
      if (l) {
        w.recorded++;
        if (l.mood === "genki") w.genki++;
        w.lightAnx += l.lightAnx; w.strongAnx += l.strongAnx; w.lightAtk += l.lightAtk; w.strongAtk += l.strongAtk; w.tonpuku += l.tonpuku;
      }
      events.filter(e => e.date === key).forEach(e => w.events.push(e));
    }
    out.push(w);
  }
  return out;
}

// ---- ひとことサマリー（直近4週間とその前の4週間を、1日あたりで比べる） ----
export function summarize(logs: Record<string, HealthLog>, today = new Date()) {
  const lines: string[] = [];
  const win = (from: number, to: number) => {
    const ls: HealthLog[] = [];
    for (let i = from; i < to; i++) { const l = logs[ymd(addDays(today, -i))]; if (l) ls.push(l); }
    return ls;
  };
  const recent = win(0, 28), prev = win(28, 56);
  const per = (ls: HealthLog[], f: (l: HealthLog) => number) => ls.reduce((s, l) => s + f(l), 0) / ls.length;
  const atk = (l: HealthLog) => l.lightAtk + l.strongAtk;
  const anx = (l: HealthLog) => l.lightAnx + l.strongAnx;

  if (recent.length >= 7 && prev.length >= 7) {
    const cmp = (name: string, f: (l: HealthLog) => number) => {
      const a = per(prev, f), b = per(recent, f);
      if (a === 0 && b === 0) return `直近4週間も、その前の4週間も${name}はありませんでした。`;
      if (b <= a * 0.8) return `直近4週間の${name}は、その前の4週間より減っています。`;
      if (b >= a * 1.2) return `直近4週間は、その前の4週間より${name}が多い時期です。波があるのは自然なことです。`;
      return `${name}は、その前の4週間と同じくらいです。`;
    };
    lines.push(cmp("発作", atk));
    lines.push(cmp("予期不安", anx));
    const ga = prev.filter(l => l.mood === "genki").length / prev.length;
    const gb = recent.filter(l => l.mood === "genki").length / recent.length;
    if (gb >= ga + 0.1) lines.push("「元気だった」日の割合が増えています。");
  } else {
    lines.push("記録が4週間分たまると、その前の4週間と比べた変化をここでお知らせします。");
  }

  // 最後に強い発作があった日
  const lastStrong = Object.keys(logs).sort().reverse().find(d => logs[d].strongAtk > 0);
  if (lastStrong) {
    const days = Math.round((parseYmd(ymd(today)).getTime() - parseYmd(lastStrong).getTime()) / 86400_000);
    if (days >= 7) lines.push(`最後に強い発作を記録したのは${md(lastStrong)}（${days}日前）です。`);
  }
  return { lines, recentDays: recent.length };
}
