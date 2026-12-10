// 管理者専用の利用状況集計API
// ・Firebase の IDトークンを検証し、管理者UID以外は 403
// ・返すのは集計値だけ（UID・ニックネーム・投稿内容は一切返さない）
import { adminAuth, adminDb } from "@/lib/firebaseAdmin";
import type { StatsResponse, WeekFlow, Cohort, FeatureUse, DailyPoint } from "@/lib/statsTypes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ADMIN_UID = "tYMe5rMBWRbPk8etZl1NbQSwARs1";
const DAILY_DAYS = 90;
const WEEKS = 12;
const COHORT_WEEKS = 8;
const DAY = 86400_000;

// ---- 日付ユーティリティ（すべて日本時間） ----
const jst = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
const dayNum = (d: string) => Math.floor(Date.parse(d + "T00:00:00Z") / DAY);
const numDay = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
const weekStart = (n: number) => n - ((new Date(n * DAY).getUTCDay() + 6) % 7); // 月曜始まり

export async function GET(req: Request) {
  // ---- 認証 ----
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return Response.json({ error: "unauthorized" }, { status: 401 });
  let auth;
  try {
    auth = adminAuth();
  } catch (e) {
    console.error("[admin/stats] init", e);
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: `サーバー鍵の設定エラー（FIREBASE_PRIVATE_KEY / FIREBASE_CLIENT_EMAIL）: ${msg.slice(0, 120)}` }, { status: 500 });
  }
  try {
    const decoded = await auth.verifyIdToken(token);
    if (decoded.uid !== ADMIN_UID) return Response.json({ error: "forbidden" }, { status: 403 });
  } catch (e) {
    console.error("[admin/stats] verify", e);
    const code = (e as { code?: string })?.code ?? "";
    return Response.json({ error: `ログイン確認に失敗 ${code}`.trim() }, { status: 401 });
  }

  try {
    const db = adminDb();
    const today = dayNum(jst(Date.now()));
    const backfillFrom = new Date((today - 180) * DAY);

    // ---- 登録日（Firebase Auth） ----
    const signup = new Map<string, number>();
    let pageToken: string | undefined;
    do {
      const res = await adminAuth().listUsers(1000, pageToken);
      res.users.forEach((u) => {
        if (u.uid !== ADMIN_UID) signup.set(u.uid, dayNum(jst(Date.parse(u.metadata.creationTime))));
      });
      pageToken = res.pageToken;
    } while (pageToken);

    // ---- 利用日（uid → 日番号の集合）と機能別利用 ----
    const days = new Map<string, Set<number>>();
    const feat = new Map<string, Map<string, Set<number>>>(); // feature → uid → days
    const mark = (uid: string, d: number, feature?: string) => {
      if (!signup.has(uid)) return; // 退会済み・管理者は除外
      if (!days.has(uid)) days.set(uid, new Set());
      days.get(uid)!.add(d);
      if (feature) {
        if (!feat.has(feature)) feat.set(feature, new Map());
        const m = feat.get(feature)!;
        if (!m.has(uid)) m.set(uid, new Set());
        m.get(uid)!.add(d);
      }
    };

    // 登録した日は「使った日」として数える
    signup.forEach((d, uid) => mark(uid, d));

    // 記録データ（ActivityTracker）
    let trackingSince: number | null = null;
    const actSnap = await db.collection("userActivity").get();
    actSnap.forEach((doc) => {
      const data = doc.data();
      (data.days as string[] | undefined)?.forEach((s) => {
        const d = dayNum(s);
        trackingSince = trackingSince === null ? d : Math.min(trackingSince, d);
        mark(doc.id, d);
      });
      const fd = (data.featureDays ?? {}) as Record<string, string[]>;
      Object.entries(fd).forEach(([f, arr]) => arr?.forEach((s) => mark(doc.id, dayNum(s), f)));
    });

    // 記録開始前の分は投稿データから推定（投稿した日＝使った日）
    const backfill: [string, string][] = [
      ["chatMessages", "plaza"],
      ["plazaPosts", "plaza"],
      ["qaPosts", "qa"],
      ["tips", "tips"],
      ["calEvents", "calendar"],
    ];
    await Promise.all(
      backfill.map(async ([col, f]) => {
        const snap = await db.collection(col).where("createdAt", ">=", backfillFrom).select("uid", "createdAt").get();
        snap.forEach((doc) => {
          const { uid, createdAt } = doc.data();
          if (typeof uid === "string" && createdAt?.toMillis) mark(uid, dayNum(jst(createdAt.toMillis())), f);
        });
      }),
    );

    // ---- 日次 ----
    const activeOn = (d: number) => {
      let c = 0;
      days.forEach((s) => s.has(d) && c++);
      return c;
    };
    const activeBetween = (from: number, to: number) => {
      let c = 0;
      days.forEach((s) => {
        for (const d of s) if (d >= from && d <= to) { c++; break; }
      });
      return c;
    };
    const signupCount = new Map<number, number>();
    signup.forEach((d) => signupCount.set(d, (signupCount.get(d) ?? 0) + 1));
    let running = 0;
    signup.forEach((d) => d < today - DAILY_DAYS + 1 && running++);
    const daily: DailyPoint[] = [];
    for (let d = today - DAILY_DAYS + 1; d <= today; d++) {
      const s = signupCount.get(d) ?? 0;
      running += s;
      daily.push({ date: numDay(d), active: activeOn(d), signups: s, total: running });
    }

    // ---- 週次の出入り（グロース・アカウンティング） ----
    const thisWeek = weekStart(today);
    const activeInWeek = (w: number) => {
      const set = new Set<string>();
      days.forEach((s, uid) => {
        for (const d of s) if (d >= w && d < w + 7) { set.add(uid); break; }
      });
      return set;
    };
    const weekly: WeekFlow[] = [];
    let prev = activeInWeek(thisWeek - WEEKS * 7);
    for (let i = WEEKS - 1; i >= 0; i--) {
      const w = thisWeek - i * 7;
      const cur = activeInWeek(w);
      let retained = 0, added = 0, resurrected = 0, churned = 0;
      cur.forEach((uid) => {
        if (prev.has(uid)) retained++;
        else if (signup.get(uid)! >= w) added++;
        else resurrected++;
      });
      prev.forEach((uid) => !cur.has(uid) && churned++);
      weekly.push({ week: numDay(w), retained, added, resurrected, churned, active: cur.size });
      prev = cur;
    }

    // ---- 定着率（登録週コホート） ----
    const cohorts: Cohort[] = [];
    for (let i = COHORT_WEEKS - 1; i >= 0; i--) {
      const w = thisWeek - i * 7;
      const members = [...signup].filter(([, d]) => d >= w && d < w + 7).map(([u]) => u);
      const rates: (number | null)[] = [];
      for (let k = 0; k < COHORT_WEEKS; k++) {
        const ws = w + k * 7;
        if (ws > thisWeek || members.length === 0) { rates.push(null); continue; }
        const n = members.filter((u) => {
          for (const d of days.get(u) ?? []) if (d >= ws && d < ws + 7) return true;
          return false;
        }).length;
        rates.push(n / members.length);
      }
      cohorts.push({ week: numDay(w), size: members.length, rates });
    }

    // ---- 機能別（ユニークユーザー数） ----
    const features: FeatureUse[] = [...feat].map(([key, m]) => {
      let u7 = 0, u30 = 0;
      m.forEach((s) => {
        let a = false, b = false;
        s.forEach((d) => { if (d > today - 7) a = true; if (d > today - 30) b = true; });
        if (a) u7++;
        if (b) u30++;
      });
      return { key, users7: u7, users30: u30 };
    }).filter((f) => f.users30 > 0).sort((a, b) => b.users7 - a.users7 || b.users30 - a.users30);

    // ---- 状態別 ----
    const segments = { active: 0, cooling: 0, dormant: 0 };
    let oneAndDone = 0;
    days.forEach((s, uid) => {
      const last = Math.max(...s);
      const gap = today - last;
      if (gap < 7) segments.active++;
      else if (gap <= 30) segments.cooling++;
      else segments.dormant++;
      if (s.size === 1 && s.has(signup.get(uid)!) && today - signup.get(uid)! >= 7) oneAndDone++;
    });

    const countSignups = (from: number, to: number) => [...signup.values()].filter((d) => d >= from && d <= to).length;

    const body: StatsResponse = {
      generatedAt: new Date().toISOString(),
      trackingSince: trackingSince === null ? null : numDay(trackingSince),
      totals: {
        registered: signup.size,
        activeToday: activeOn(today),
        active7: activeBetween(today - 6, today),
        active30: activeBetween(today - 29, today),
        new7: countSignups(today - 6, today),
        new7Prev: countSignups(today - 13, today - 7),
        active7Prev: activeBetween(today - 13, today - 7),
        oneAndDone,
      },
      segments,
      daily,
      weekly,
      cohorts,
      features,
    };
    return Response.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[admin/stats]", e);
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: `集計に失敗しました: ${msg.slice(0, 160)}` }, { status: 500 });
  }
}
