"use client";
// 体調記録の週ごとグラフ（依存ライブラリなしのSVG）
import { useEffect, useRef, useState } from "react";
import { md, type Week } from "@/lib/health";

const INK = "#2d4a38", SUB = "#6f8d7a", GRID = "#e3eee6", NOREC = "#eef2ef";
const EVENT_ICON: Record<string, string> = { hospital: "🏥", med: "💊" };

export interface Series { key: keyof Week | ((w: Week) => number); label: string; color: string }
const val = (w: Week, s: Series) => (typeof s.key === "function" ? s.key(w) : (w[s.key] as number));

function niceMax(v: number) {
  if (v <= 4) return 4;
  for (const m of [5, 8, 10, 15, 20, 30, 40, 50, 100]) if (m >= v) return m;
  return Math.ceil(v / 50) * 50;
}

export function WeeklyBars({ title, weeks, series, unit, max: fixedMax, fmt }: {
  title: string; weeks: Week[]; series: Series[]; unit: string; max?: number; fmt?: (v: number) => string;
}) {
  const [sel, setSel] = useState<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { scroller.current?.scrollTo({ left: 99999 }); }, [weeks.length]);

  // 週数が少ないときは横幅いっぱいに広げ、多いときは横スクロール
  const H = 150, padT = 22, padB = 24, padL = 30, FIT = 340;
  const fits = (FIT - padL - 8) / Math.max(1, weeks.length) >= 20; // 3か月（13週）まで収める
  const step = fits ? Math.min(60, (FIT - padL - 8) / Math.max(1, weeks.length)) : 30;
  const barW = Math.min(26, step * 0.6);
  const W = fits ? FIT : padL + weeks.length * step + 8;
  const totals = weeks.map(w => series.reduce((s, x) => s + val(w, x), 0));
  const max = fixedMax ?? niceMax(Math.max(0, ...totals));
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / max);
  const ticks = [0, max / 2, max];
  const show = fmt ?? ((v: number) => `${v}`);
  const showLabelEvery = weeks.length > 12 ? 4 : weeks.length > 6 ? 2 : 1;

  return (
    <div style={{ background: "#fff", borderRadius: 16, padding: "14px 12px 10px", border: "1px solid #c8e6d0", marginBottom: 12 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: INK, marginBottom: 6 }}>{title}</div>
      {series.length > 1 && (
        <div style={{ display: "flex", gap: 12, fontSize: 11, color: SUB, marginBottom: 4 }}>
          {series.map(s => (
            <span key={s.label} style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <span style={{ width: 10, height: 10, borderRadius: 3, background: s.color, display: "inline-block" }} />{s.label}
            </span>
          ))}
        </div>
      )}
      <div ref={scroller} style={{ overflowX: "auto" }}>
        <svg width={fits ? "100%" : W} height={fits ? undefined : H} viewBox={`0 0 ${W} ${H}`} style={{ display: "block", fontFamily: "inherit" }}>
          {ticks.map(t => (
            <g key={t}>
              <line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke={GRID} />
              <text x={padL - 6} y={y(t) + 3} fontSize={9} fill={SUB} textAnchor="end">{show(t)}</text>
            </g>
          ))}
          {weeks.map((w, i) => {
            const x = padL + i * step + (step - barW) / 2;
            const active = sel === i;
            let acc = 0;
            return (
              <g key={w.start} onClick={() => setSel(active ? null : i)} style={{ cursor: "pointer" }}>
                <rect x={padL + i * step} y={padT} width={step} height={H - padT - padB} fill={active ? "#f1faf3" : "transparent"} />
                {w.recorded === 0 ? (
                  <rect x={x} y={y(max) } width={barW} height={y(0) - y(max)} rx={4} fill={NOREC} />
                ) : series.map(s => {
                  const v = val(w, s);
                  if (!v) return null;
                  const y1 = y(acc + v), y0 = y(acc);
                  acc += v;
                  return <rect key={s.label} x={x} y={y1 + 1} width={barW} height={Math.max(0, y0 - y1 - 2)} rx={3} fill={s.color} />;
                })}
                {w.events.length > 0 && (
                  <text x={x + barW / 2} y={12} fontSize={11} textAnchor="middle">{EVENT_ICON[w.events[0].type] ?? "📌"}</text>
                )}
                {(i % showLabelEvery === 0 || i === weeks.length - 1) && (
                  <text x={x + barW / 2} y={H - 8} fontSize={9} fill={SUB} textAnchor="middle">{md(w.start)}</text>
                )}
              </g>
            );
          })}
          <line x1={padL} x2={W} y1={y(0)} y2={y(0)} stroke="#c8d8cd" />
        </svg>
      </div>
      <div style={{ minHeight: 34, fontSize: 12, color: INK, background: "#f6faf7", borderRadius: 10, padding: "8px 10px", marginTop: 6, lineHeight: 1.6 }}>
        {sel === null ? (
          <span style={{ color: SUB }}>棒をタップすると、その週の内容が見られます（灰色＝記録なし）</span>
        ) : (() => {
          const w = weeks[sel];
          return (
            <>
              <b>{md(w.start)}〜の週</b>（記録 {w.recorded}日）
              {w.recorded > 0 && <>：{series.map(s => `${s.label} ${show(val(w, s))}${unit}`).join("・")}</>}
              {w.events.map((e, k) => <div key={k}>{EVENT_ICON[e.type] ?? "📌"} {md(e.date)} {e.label}</div>)}
            </>
          );
        })()}
      </div>
    </div>
  );
}
