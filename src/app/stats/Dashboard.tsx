"use client";
import { useState, type ReactNode } from "react";
import type { StatsResponse } from "@/lib/statsTypes";
import { C, CohortTable, DailyChart, FeatureBars, FEATURE_LABEL, FlowChart, Legend, SegmentBar, TotalChart } from "./Charts";

const card: React.CSSProperties = { background: "#fff", borderRadius: 16, padding: "16px 16px 14px", border: "1px solid #dbeee0", boxShadow: "0 2px 10px rgba(45,74,56,.05)" };

function Card({ title, note, children, right }: { title: string; note?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section style={card}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 10 }}>
        <h2 style={{ fontSize: 15, margin: 0, color: C.ink }}>{title}</h2>
        <div style={{ marginLeft: "auto" }}>{right}</div>
      </div>
      {note && <p style={{ fontSize: 12, color: C.sub, margin: "-4px 0 10px", lineHeight: 1.6 }}>{note}</p>}
      {children}
    </section>
  );
}

function Delta({ cur, prev }: { cur: number; prev: number }) {
  const d = cur - prev;
  if (d === 0) return <span style={{ color: C.sub }}>±0</span>;
  const up = d > 0;
  return <span style={{ color: up ? "#006c10" : C.crit }}>{up ? "▲" : "▼"} {Math.abs(d)}</span>;
}

function Kpi({ label, value, unit = "人", foot }: { label: string; value: ReactNode; unit?: string; foot?: ReactNode }) {
  return (
    <div style={{ ...card, padding: "12px 14px" }}>
      <div style={{ fontSize: 12, color: C.sub }}>{label}</div>
      <div style={{ fontSize: 28, fontWeight: 800, color: C.ink, lineHeight: 1.2 }}>
        {value}<span style={{ fontSize: 13, fontWeight: 400, marginLeft: 2 }}>{unit}</span>
      </div>
      {foot && <div style={{ fontSize: 11, color: C.sub, marginTop: 2 }}>{foot}</div>}
    </div>
  );
}

// 数字から「いま何が起きているか」を一文で
function insights(s: StatsResponse): string[] {
  const t = s.totals;
  const out: string[] = [];
  const w = s.weekly[s.weekly.length - 1];
  const lw = s.weekly[s.weekly.length - 2];
  if (lw) {
    const net = lw.added + lw.resurrected - lw.churned;
    out.push(`先週は新規${lw.added}人・復帰${lw.resurrected}人が入り、${lw.churned}人が離れました（差し引き ${net >= 0 ? "+" : ""}${net}人）。`);
  }
  if (w) out.push(`今週ここまでの利用者は${w.active}人です。`);
  const prevCohort = s.cohorts[s.cohorts.length - 2];
  if (prevCohort && prevCohort.size > 0 && prevCohort.rates[1] !== null) {
    out.push(`先週登録した${prevCohort.size}人のうち、今週も使った人は${Math.round((prevCohort.rates[1] ?? 0) * 100)}%です。`);
  }
  if (t.registered > 0) out.push(`登録した日だけで止まっている人が${t.oneAndDone}人（${Math.round((t.oneAndDone / t.registered) * 100)}%）います。`);
  const top = s.features[0];
  if (top) out.push(`この7日で一番使われた機能は「${FEATURE_LABEL[top.key] ?? top.key}」（${top.users7}人）です。`);
  return out;
}

export default function Dashboard({ data, onReload, loading }: { data: StatsResponse; onReload?: () => void; loading?: boolean }) {
  const [range, setRange] = useState<30 | 90>(30);
  const t = data.totals;
  const daily = data.daily.slice(-range);
  const stickiness = t.active30 ? Math.round((t.active7 / t.active30) * 100) : 0;
  const updated = new Date(data.generatedAt).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

  return (
    <div style={{ minHeight: "100vh", background: "#f0f7f2", fontFamily: "'Hiragino Maru Gothic ProN','Hiragino Sans',sans-serif", color: C.ink }}>
      <div style={{ maxWidth: 760, margin: "0 auto", padding: "20px 14px 48px", display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 14 }}>
        <header style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 26 }}>🌿</span>
          <div>
            <h1 style={{ fontSize: 18, margin: 0 }}>ぱにいき 利用状況</h1>
            <div style={{ fontSize: 11, color: C.sub }}>管理者のみ閲覧可 · {updated} 更新 · 管理者本人は集計から除外</div>
          </div>
          {onReload && (
            <button onClick={onReload} disabled={loading} style={{ marginLeft: "auto", background: "#e8f5ec", color: "#3d6b4f", border: "none", borderRadius: 10, padding: "8px 12px", fontSize: 12, cursor: "pointer" }}>
              {loading ? "更新中…" : "↻ 更新"}
            </button>
          )}
        </header>

        <section style={{ ...card, background: "#2d4a38", color: "#fff", border: "none" }}>
          <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 6 }}>いま起きていること</div>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.8 }}>
            {insights(data).map((s) => <li key={s}>{s}</li>)}
          </ul>
        </section>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 10 }}>
          <Kpi label="登録ユーザー" value={t.registered} foot={<>7日の新規 {t.new7}人 <Delta cur={t.new7} prev={t.new7Prev} /></>} />
          <Kpi label="今日の利用者" value={t.activeToday} />
          <Kpi label="7日間の利用者" value={t.active7} foot={<>前の7日比 <Delta cur={t.active7} prev={t.active7Prev} /></>} />
          <Kpi label="30日間の利用者" value={t.active30} foot={`登録者の${t.registered ? Math.round((t.active30 / t.registered) * 100) : 0}%`} />
          <Kpi label="定着度（7日÷30日）" value={stickiness} unit="%" foot="高いほど毎週戻ってくる" />
        </div>

        <Card
          title="毎日の利用者数"
          right={
            <div style={{ display: "flex", gap: 4 }}>
              {([30, 90] as const).map((r) => (
                <button key={r} onClick={() => setRange(r)} style={{ border: "none", borderRadius: 8, padding: "4px 10px", fontSize: 12, cursor: "pointer", background: range === r ? C.ink : "#e8f5ec", color: range === r ? "#fff" : "#3d6b4f" }}>{r}日</button>
              ))}
            </div>
          }
        >
          <Legend items={[{ color: C.blueLight, label: "その日の利用者" }, { color: C.blue, label: "7日平均" }]} />
          <DailyChart data={daily} />
        </Card>

        <Card title="週ごとの出入り" note="0の線より上がその週に使った人（継続＝前の週も使った人／新規＝その週に登録／復帰＝前の週は来なかった人）、下が前の週は使ったのにその週は来なかった人です。一番右（薄い棒）は今週の途中経過です。">
          <Legend items={[{ color: C.blue, label: "継続" }, { color: C.aqua, label: "新規" }, { color: C.violet, label: "復帰" }, { color: C.red, label: "離脱" }]} />
          <FlowChart data={data.weekly} />
        </Card>

        <Card title="ユーザーの状態" note="最後に使った日で分けています。">
          <SegmentBar seg={data.segments} />
        </Card>

        <Card title="定着率（登録した週ごと）" note="その週に登録した人のうち、何週後にも使っているかの割合です。右に行くほど色が薄くなるなら、そこが離れやすいタイミングです。">
          <CohortTable cohorts={data.cohorts} />
        </Card>

        <Card title="機能別の利用者数">
          <Legend items={[{ color: C.blue, label: "直近7日" }, { color: C.blueLight, label: "直近30日" }]} />
          {data.features.length ? <FeatureBars features={data.features} /> : <div style={{ fontSize: 12, color: C.sub }}>まだデータがありません</div>}
        </Card>

        <Card title="登録者の累計">
          <TotalChart data={daily} />
        </Card>

        <p style={{ fontSize: 11, color: C.sub, lineHeight: 1.7, margin: 0 }}>
          {data.trackingSince
            ? `アプリを開いた記録は ${data.trackingSince} から。それより前は、広場・質問箱・豆知識・カレンダーへの投稿日と登録日から推定しています（見るだけの人は数えられていません）。`
            : "アプリを開いた記録はまだありません。いまは広場・質問箱・豆知識・カレンダーへの投稿日と登録日からの推定値です（見るだけの人は数えられていません）。"}
        </p>
      </div>
    </div>
  );
}
