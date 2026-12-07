"use client";
// 依存ライブラリなしの軽量SVGチャート群（/stats 専用）
import { useRef, useState, type ReactNode } from "react";
import type { DailyPoint, WeekFlow, Cohort, FeatureUse } from "@/lib/statsTypes";

export const C = {
  ink: "#2d4a38",
  sub: "#6f8d7a",
  grid: "#e3eee6",
  blue: "#257de0",
  blueLight: "#b6d5f8",
  aqua: "#00b894",
  violet: "#6a4ce2",
  red: "#ec4647",
  good: "#0aac23",
  warn: "#fbb315",
  crit: "#dc3c3d",
};

const W = 640;
const FONT = "'Hiragino Maru Gothic ProN','Hiragino Sans',sans-serif";
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

function niceMax(v: number) {
  if (v <= 5) return 5;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

// 共通：ホバー位置 → インデックス
function useIndexHover(n: number, padL: number, padR: number) {
  const ref = useRef<SVGSVGElement>(null);
  const [idx, setIdx] = useState<number | null>(null);
  const onMove = (e: React.PointerEvent) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const x = ((e.clientX - r.left) / r.width) * W;
    const step = (W - padL - padR) / n;
    const i = Math.floor((x - padL) / step);
    setIdx(i >= 0 && i < n ? i : null);
  };
  return { ref, idx, bind: { onPointerMove: onMove, onPointerDown: onMove, onPointerLeave: () => setIdx(null) } };
}

function Tooltip({ x, children }: { x: number; children: ReactNode }) {
  const left = Math.min(Math.max((x / W) * 100, 12), 88);
  return (
    <div style={{ position: "absolute", top: 0, left: `${left}%`, transform: "translateX(-50%)", background: "#fff", border: `1px solid ${C.grid}`, borderRadius: 10, padding: "8px 10px", fontSize: 12, color: C.ink, boxShadow: "0 4px 14px rgba(0,0,0,.10)", pointerEvents: "none", whiteSpace: "nowrap", zIndex: 2 }}>
      {children}
    </div>
  );
}

export function Legend({ items }: { items: { color: string; label: string; neg?: boolean }[] }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 14px", fontSize: 12, color: C.sub, marginBottom: 8 }}>
      {items.map((it) => (
        <span key={it.label} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <span style={{ width: 10, height: 10, borderRadius: 3, background: it.color }} />
          {it.label}
        </span>
      ))}
    </div>
  );
}

function Row({ color, label, value }: { color?: string; label: string; value: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, lineHeight: 1.7 }}>
      {color && <span style={{ width: 8, height: 8, borderRadius: 2, background: color }} />}
      <span style={{ color: C.sub }}>{label}</span>
      <b style={{ marginLeft: "auto", paddingLeft: 12 }}>{value}</b>
    </div>
  );
}

function YGrid({ max, h, padT, padL, padR, ticks = 4, fmt = (v: number) => String(v) }: { max: number; h: number; padT: number; padL: number; padR: number; ticks?: number; fmt?: (v: number) => string }) {
  return (
    <g>
      {Array.from({ length: ticks + 1 }, (_, i) => {
        const v = (max / ticks) * i;
        const y = padT + h - (v / max) * h;
        return (
          <g key={i}>
            <line x1={padL} x2={W - padR} y1={y} y2={y} stroke={C.grid} strokeWidth={1} />
            <text x={padL - 6} y={y + 4} textAnchor="end" fontSize={13} fill={C.sub} fontFamily={FONT}>{fmt(v)}</text>
          </g>
        );
      })}
    </g>
  );
}

// ---- 1. 毎日の利用者数（棒）＋ 7日平均（線） ----
export function DailyChart({ data }: { data: DailyPoint[] }) {
  const H = 220, padT = 12, padB = 26, padL = 34, padR = 8;
  const h = H - padT - padB;
  const n = data.length;
  const avg = data.map((_, i) => {
    const s = data.slice(Math.max(0, i - 6), i + 1);
    return s.reduce((a, b) => a + b.active, 0) / s.length;
  });
  const max = niceMax(Math.max(1, ...data.map((d) => d.active)));
  const step = (W - padL - padR) / n;
  const bw = Math.max(1, step - 2);
  const y = (v: number) => padT + h - (v / max) * h;
  const { ref, idx, bind } = useIndexHover(n, padL, padR);
  const labelEvery = Math.ceil(n / 6);

  return (
    <div style={{ position: "relative" }}>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block", touchAction: "pan-y" }} {...bind} role="img" aria-label="毎日の利用者数">
        <YGrid max={max} h={h} padT={padT} padL={padL} padR={padR} />
        {data.map((d, i) => {
          const x = padL + i * step + 1;
          const top = y(d.active);
          const bh = padT + h - top;
          return bh > 0 ? <path key={d.date} d={roundTop(x, top, bw, bh, Math.min(4, bw / 2))} fill={C.blueLight} opacity={idx === null || idx === i ? 1 : 0.55} /> : null;
        })}
        <path d={avg.map((v, i) => `${i ? "L" : "M"}${padL + i * step + step / 2},${y(v)}`).join("")} fill="none" stroke={C.blue} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {data.map((d, i) => (i % labelEvery === 0 || i === n - 1) && (n - 1 - i >= labelEvery / 2 || i === n - 1) ? (
          <text key={d.date} x={padL + i * step + step / 2} y={H - 8} textAnchor="middle" fontSize={13} fill={C.sub} fontFamily={FONT}>{md(d.date)}</text>
        ) : null)}
        {idx !== null && <line x1={padL + idx * step + step / 2} x2={padL + idx * step + step / 2} y1={padT} y2={padT + h} stroke={C.ink} strokeOpacity={0.25} strokeWidth={1} />}
        {idx !== null && <circle cx={padL + idx * step + step / 2} cy={y(avg[idx])} r={4} fill={C.blue} stroke="#fff" strokeWidth={2} />}
      </svg>
      {idx !== null && (
        <Tooltip x={padL + idx * step + step / 2}>
          <div style={{ fontWeight: 700, marginBottom: 2 }}>{md(data[idx].date)}</div>
          <Row color={C.blueLight} label="利用者" value={`${data[idx].active}人`} />
          <Row color={C.blue} label="7日平均" value={`${avg[idx].toFixed(1)}人`} />
          <Row label="新規登録" value={`${data[idx].signups}人`} />
        </Tooltip>
      )}
    </div>
  );
}

function roundTop(x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
function roundBottom(x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, h);
  return `M${x},${y}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + w - r}Q${x + w},${y + h} ${x + w},${y + h - r}V${y}Z`;
}

// ---- 2. 週ごとの出入り（上：いる人 / 下：去った人） ----
export function FlowChart({ data }: { data: WeekFlow[] }) {
  const H = 250, padT = 10, padB = 26, padL = 34, padR = 8;
  const h = H - padT - padB;
  const n = data.length;
  const up = Math.max(1, ...data.map((d) => d.retained + d.added + d.resurrected));
  const down = Math.max(1, ...data.map((d) => d.churned));
  const zeroY = padT + (up / (up + down)) * h;
  const scale = h / (up + down);
  const step = (W - padL - padR) / n;
  const bw = Math.min(30, step * 0.6);
  const { ref, idx, bind } = useIndexHover(n, padL, padR);

  return (
    <div style={{ position: "relative" }}>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block", touchAction: "pan-y" }} {...bind} role="img" aria-label="週ごとの出入り">
        <line x1={padL} x2={W - padR} y1={zeroY} y2={zeroY} stroke={C.ink} strokeOpacity={0.35} />
        <text x={padL - 6} y={zeroY + 4} textAnchor="end" fontSize={13} fill={C.sub} fontFamily={FONT}>0</text>
        <text x={padL - 6} y={padT + 10} textAnchor="end" fontSize={13} fill={C.sub} fontFamily={FONT}>{up}</text>
        <text x={padL - 6} y={padT + h} textAnchor="end" fontSize={13} fill={C.sub} fontFamily={FONT}>-{down}</text>
        {data.map((d, i) => {
          const x = padL + i * step + (step - bw) / 2;
          const segs = [
            { v: d.retained, c: C.blue },
            { v: d.added, c: C.aqua },
            { v: d.resurrected, c: C.violet },
          ].filter((s) => s.v > 0);
          let yy = zeroY;
          const partial = i === n - 1;
          const dim = (idx === null || idx === i ? 1 : 0.5) * (partial ? 0.45 : 1);
          return (
            <g key={d.week} opacity={dim}>
              {segs.map((s, j) => {
                const sh = s.v * scale;
                yy -= sh;
                const isTop = j === segs.length - 1;
                const gap = j === 0 ? 0 : 2;
                return isTop
                  ? <path key={j} d={roundTop(x, yy, bw, Math.max(0, sh - gap), 4)} fill={s.c} />
                  : <rect key={j} x={x} y={yy} width={bw} height={Math.max(0, sh - gap)} fill={s.c} />;
              })}
              {d.churned > 0 && <path d={roundBottom(x, zeroY + 1, bw, d.churned * scale - 1, 4)} fill={C.red} />}
            </g>
          );
        })}
        {data.map((d, i) => (i % 2 === (n - 1) % 2) ? (
          <text key={d.week} x={padL + i * step + step / 2} y={H - 8} textAnchor="middle" fontSize={13} fill={C.sub} fontFamily={FONT}>{md(d.week)}〜</text>
        ) : null)}
      </svg>
      {idx !== null && (() => {
        const d = data[idx];
        const net = d.added + d.resurrected - d.churned;
        return (
          <Tooltip x={padL + idx * step + step / 2}>
            <div style={{ fontWeight: 700, marginBottom: 2 }}>{md(d.week)}〜の週{idx === n - 1 ? "（今週・途中）" : ""}（{d.active}人）</div>
            <Row color={C.blue} label="継続" value={`${d.retained}人`} />
            <Row color={C.aqua} label="新規" value={`${d.added}人`} />
            <Row color={C.violet} label="復帰" value={`${d.resurrected}人`} />
            <Row color={C.red} label="離脱" value={`${d.churned}人`} />
            <div style={{ borderTop: `1px solid ${C.grid}`, marginTop: 4, paddingTop: 4 }}>
              <Row label="差し引き" value={`${net >= 0 ? "+" : ""}${net}人`} />
            </div>
          </Tooltip>
        );
      })()}
    </div>
  );
}

// ---- 3. 登録者の累計 ----
export function TotalChart({ data }: { data: DailyPoint[] }) {
  const H = 150, padT = 10, padB = 24, padL = 34, padR = 8;
  const h = H - padT - padB;
  const n = data.length;
  const min = Math.max(0, Math.floor(data[0]?.total * 0.8 / 10) * 10);
  const max = Math.max(min + 10, Math.ceil((Math.max(...data.map((d) => d.total)) * 1.05) / 10) * 10);
  const step = (W - padL - padR) / n;
  const xy = (i: number) => [padL + i * step + step / 2, padT + h - ((data[i].total - min) / (max - min)) * h];
  const line = data.map((_, i) => `${i ? "L" : "M"}${xy(i).join(",")}`).join("");
  const { ref, idx, bind } = useIndexHover(n, padL, padR);
  return (
    <div style={{ position: "relative" }}>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block", touchAction: "pan-y" }} {...bind} role="img" aria-label="登録者の累計">
        {[min, (min + max) / 2, max].map((v) => {
          const yy = padT + h - ((v - min) / (max - min)) * h;
          return <g key={v}><line x1={padL} x2={W - padR} y1={yy} y2={yy} stroke={C.grid} /><text x={padL - 6} y={yy + 4} textAnchor="end" fontSize={13} fill={C.sub} fontFamily={FONT}>{Math.round(v)}</text></g>;
        })}
        <path d={`${line}L${xy(n - 1)[0]},${padT + h}L${xy(0)[0]},${padT + h}Z`} fill={C.aqua} opacity={0.12} />
        <path d={line} fill="none" stroke={C.aqua} strokeWidth={2} strokeLinejoin="round" />
        <text x={xy(0)[0]} y={H - 6} fontSize={13} fill={C.sub} fontFamily={FONT}>{md(data[0].date)}</text>
        <text x={xy(n - 1)[0]} y={H - 6} textAnchor="end" fontSize={13} fill={C.sub} fontFamily={FONT}>{md(data[n - 1].date)}</text>
        {idx !== null && <circle cx={xy(idx)[0]} cy={xy(idx)[1]} r={4} fill={C.aqua} stroke="#fff" strokeWidth={2} />}
      </svg>
      {idx !== null && (
        <Tooltip x={xy(idx)[0]}>
          <div style={{ fontWeight: 700 }}>{md(data[idx].date)}</div>
          <Row label="累計" value={`${data[idx].total}人`} />
          <Row label="この日の登録" value={`${data[idx].signups}人`} />
        </Tooltip>
      )}
    </div>
  );
}

// ---- 4. ユーザーの状態（100%横棒） ----
export function SegmentBar({ seg }: { seg: { active: number; cooling: number; dormant: number } }) {
  const total = seg.active + seg.cooling + seg.dormant || 1;
  const parts = [
    { label: "アクティブ", sub: "7日以内に利用", v: seg.active, c: C.good, icon: "●" },
    { label: "休眠ぎみ", sub: "8〜30日 利用なし", v: seg.cooling, c: C.warn, icon: "▲" },
    { label: "離脱", sub: "31日以上 利用なし", v: seg.dormant, c: C.crit, icon: "■" },
  ];
  return (
    <div>
      <div style={{ display: "flex", gap: 2, height: 22, borderRadius: 6, overflow: "hidden" }}>
        {parts.map((p) => p.v > 0 && <div key={p.label} title={`${p.label} ${p.v}人`} style={{ flex: p.v, background: p.c }} />)}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, marginTop: 10 }}>
        {parts.map((p) => (
          <div key={p.label}>
            <div style={{ fontSize: 12, color: C.sub }}><span style={{ color: p.c }}>{p.icon}</span> {p.label}</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: C.ink }}>{p.v}<span style={{ fontSize: 12, fontWeight: 400 }}>人 · {Math.round((p.v / total) * 100)}%</span></div>
            <div style={{ fontSize: 11, color: C.sub }}>{p.sub}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---- 5. 定着率ヒートマップ ----
const SEQ = ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"];
export function CohortTable({ cohorts }: { cohorts: Cohort[] }) {
  const cols = cohorts[0]?.rates.length ?? 0;
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ borderCollapse: "separate", borderSpacing: 2, fontSize: 12, width: "100%", minWidth: 420 }}>
        <thead>
          <tr style={{ color: C.sub }}>
            <th style={{ textAlign: "left", fontWeight: 400, padding: "2px 4px" }}>登録週</th>
            <th style={{ fontWeight: 400 }}>人数</th>
            {Array.from({ length: cols }, (_, k) => <th key={k} style={{ fontWeight: 400 }}>{k === 0 ? "登録週" : `${k}週後`}</th>)}
          </tr>
        </thead>
        <tbody>
          {cohorts.map((c) => (
            <tr key={c.week}>
              <td style={{ color: C.ink, padding: "2px 4px", whiteSpace: "nowrap" }}>{md(c.week)}〜</td>
              <td style={{ textAlign: "center", color: C.sub }}>{c.size}</td>
              {c.rates.map((r, k) => {
                if (r === null || c.size === 0) return <td key={k} style={{ background: "#f6f9f7", borderRadius: 4 }} />;
                const bg = SEQ[Math.min(SEQ.length - 1, Math.floor(r * SEQ.length))];
                const dark = r >= 3 / SEQ.length;
                return (
                  <td key={k} title={`${Math.round(r * c.size)}/${c.size}人`} style={{ background: bg, color: dark ? "#fff" : C.ink, textAlign: "center", borderRadius: 4, padding: "6px 2px", fontWeight: 600 }}>
                    {Math.round(r * 100)}%
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---- 6. 機能別の利用者数 ----
export const FEATURE_LABEL: Record<string, string> = {
  home: "ホーム", plaza: "広場", map: "近くの仲間", calendar: "カレンダー", medicine: "薬管理", qa: "質問箱",
  tips: "豆知識", sos: "SOS", "fake-call": "偽電話", places: "場所情報", dm: "DM", notices: "お知らせ",
  profile: "プロフィール", help: "ヘルプ", premium: "プレミアム",
};
export function FeatureBars({ features }: { features: FeatureUse[] }) {
  const max = Math.max(1, ...features.map((f) => f.users30));
  return (
    <div style={{ display: "grid", gap: 8 }}>
      {features.map((f) => (
        <div key={f.key} style={{ display: "grid", gridTemplateColumns: "84px 1fr 64px", alignItems: "center", gap: 8, fontSize: 12 }}>
          <span style={{ color: C.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{FEATURE_LABEL[f.key] ?? f.key}</span>
          <div style={{ position: "relative", height: 14 }} title={`7日: ${f.users7}人 / 30日: ${f.users30}人`}>
            <div style={{ position: "absolute", inset: 0, width: `${(f.users30 / max) * 100}%`, background: C.blueLight, borderRadius: "0 4px 4px 0" }} />
            <div style={{ position: "absolute", top: 3, bottom: 3, left: 0, width: `${(f.users7 / max) * 100}%`, background: C.blue, borderRadius: "0 4px 4px 0" }} />
          </div>
          <span style={{ color: C.sub, textAlign: "right" }}><b style={{ color: C.ink }}>{f.users7}</b> / {f.users30}人</span>
        </div>
      ))}
    </div>
  );
}
