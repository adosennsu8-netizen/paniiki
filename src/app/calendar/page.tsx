"use client";
// 体調カレンダー：毎日の体調記録＋出来事（受診・薬変更など）＋週ごとのグラフ
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { auth, db } from "@/lib/firebase";
import { onAuthStateChanged } from "firebase/auth";
import {
  collection, addDoc, query, where, getDocs, serverTimestamp, doc, deleteDoc, updateDoc, setDoc,
} from "firebase/firestore";
import {
  COUNT_FIELDS, LEVELS, MOODS, emptyLog, levelOf, md, summarize, toLog, weeklySeries, ymd,
  type CountKey, type HealthLog,
} from "@/lib/health";
import { WeeklyBars } from "./HealthCharts";

const TYPE_CONFIG = {
  hospital:{ label:"クリニック受診",color:"#7bbf8c", bg:"#d4edda", icon:"🏥" },
  med:     { label:"薬変更",       color:"#9b7ec8", bg:"#ede7f6", icon:"💊" },
  good:    { label:"よかったこと",  color:"#4a9060", bg:"#d4edda", icon:"🌟" },
  other:   { label:"その他",       color:"#7a9ab5", bg:"#e8f0f7", icon:"📌" },
  // 以前の記録の表示用（新しく追加する選択肢には出さない。体調記録に移行）
  attack:  { label:"パニック発作", color:"#e07070", bg:"#fde8e8", icon:"⚡" },
  anxiety: { label:"予期不安",     color:"#d4a843", bg:"#fef3cd", icon:"😰" },
};
type EventType = keyof typeof TYPE_CONFIG;
const NEW_TYPES: EventType[] = ["hospital", "med", "good", "other"];
interface CalEvent { id: string; type: EventType; label: string; date: string; }

const G = { text:"#2d4a38", sub:"#5a7a65", mute:"#8aaa95", line:"#c8e6d0", pale:"#e8f5ec", green:"#5ba872", grad:"linear-gradient(135deg,#5ba872,#7bbf8c)" };
const card = { margin:"12px 16px", background:"#fff", borderRadius:16, padding:16, boxShadow:"0 2px 12px rgba(0,0,0,0.06)", border:`1px solid ${G.line}` } as const;

export default function CalendarPage() {
  const router = useRouter();
  const [uid, setUid] = useState("");
  const [tab, setTab] = useState<"record" | "graph">("record");
  const [events, setEvents] = useState<CalEvent[]>([]);
  const [logs, setLogs] = useState<Record<string, HealthLog>>({});
  const [selected, setSelected] = useState(ymd(new Date()));
  const [viewDate, setViewDate] = useState(new Date());
  const [period, setPeriod] = useState<4 | 13 | "all">(4);

  const [draft, setDraft] = useState<HealthLog>(emptyLog(selected));
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");

  const [showAdd, setShowAdd] = useState(false);
  const [newType, setNewType] = useState<EventType>("hospital");
  const [newLabel, setNewLabel] = useState("");
  const [loading, setLoading] = useState(false);
  const [editEvent, setEditEvent] = useState<CalEvent | null>(null);
  const [editType, setEditType] = useState<EventType>("hospital");
  const [editLabel, setEditLabel] = useState("");

  const todayStr = ymd(new Date());
  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDay = new Date(year, month, 1).getDay();
  const monthStr = `${year}-${String(month + 1).padStart(2, "0")}`;
  const dayNames = ["日","月","火","水","木","金","土"];
  const dk = (d: number) => `${monthStr}-${String(d).padStart(2, "0")}`;

  const prevMonth = () => { const d = new Date(viewDate); d.setDate(1); d.setMonth(d.getMonth() - 1); setViewDate(d); };
  const nextMonth = () => { const d = new Date(viewDate); d.setDate(1); d.setMonth(d.getMonth() + 1); setViewDate(d); };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) { router.push("/auth"); return; }
      setUid(user.uid);
      await Promise.all([loadEvents(user.uid), loadLogs(user.uid)]);
    });
    return () => unsub();
  }, [router]);

  // 選んだ日の記録をフォームに入れる
  useEffect(() => { setDraft(logs[selected] ?? emptyLog(selected)); }, [selected, logs]);
  useEffect(() => { setSavedMsg(""); }, [selected]);

  const loadEvents = async (userId: string) => {
    const snap = await getDocs(query(collection(db, "calEvents"), where("uid", "==", userId)));
    setEvents(snap.docs.map(d => ({ ...d.data(), id: d.id }) as CalEvent));
  };
  const loadLogs = async (userId: string) => {
    try {
      const snap = await getDocs(collection(db, "users", userId, "healthLogs"));
      const map: Record<string, HealthLog> = {};
      snap.forEach(d => { map[d.id] = toLog(d.id, d.data()); });
      setLogs(map);
    } catch (e) { console.error("healthLogs", e); }
  };

  const eventsOn = (date: string) => events.filter(e => e.date === date);

  // ---- 体調記録 ----
  const setCount = (k: CountKey, delta: number) => setDraft(d => ({ ...d, [k]: Math.max(0, Math.min(99, d[k] + delta)) }));
  const hasInput = draft.mood !== null || COUNT_FIELDS.some(f => draft[f.key] > 0) || draft.memo.trim() !== "";
  const saveLog = async () => {
    if (!uid || !hasInput || saving) return;
    setSaving(true);
    try {
      const data = { ...draft, memo: draft.memo.trim(), date: selected, updatedAt: serverTimestamp() };
      await setDoc(doc(db, "users", uid, "healthLogs", selected), data);
      setLogs(l => ({ ...l, [selected]: { ...draft, memo: draft.memo.trim(), date: selected } }));
      setSavedMsg("保存しました");
    } catch (e) { console.error(e); alert("保存できませんでした。通信状況を確認してください。"); }
    finally { setSaving(false); }
  };
  const deleteLog = async () => {
    if (!uid || !logs[selected] || !confirm("この日の体調記録を消しますか？")) return;
    await deleteDoc(doc(db, "users", uid, "healthLogs", selected));
    setLogs(l => { const n = { ...l }; delete n[selected]; return n; });
  };

  // ---- 出来事 ----
  const handleAdd = async () => {
    if (!uid || !selected) return;
    setLoading(true);
    try {
      await addDoc(collection(db, "calEvents"), {
        uid, type: newType, label: newLabel || TYPE_CONFIG[newType].label, date: selected, createdAt: serverTimestamp(),
      });
      await loadEvents(uid);
      setShowAdd(false); setNewLabel("");
    } finally { setLoading(false); }
  };
  const handleDelete = async (ev: CalEvent) => {
    if (!confirm("この記録を削除しますか？")) return;
    await deleteDoc(doc(db, "calEvents", ev.id));
    await loadEvents(uid);
  };
  const openEdit = (ev: CalEvent) => { setEditEvent(ev); setEditType(ev.type); setEditLabel(ev.label); };
  const handleEdit = async () => {
    if (!editEvent) return;
    setLoading(true);
    try {
      await updateDoc(doc(db, "calEvents", editEvent.id), { type: editType, label: editLabel || TYPE_CONFIG[editType].label });
      await loadEvents(uid);
      setEditEvent(null);
    } finally { setLoading(false); }
  };

  const isFuture = selected > todayStr;
  const markerEvents = events.filter(e => e.type === "hospital" || e.type === "med");
  const weeks = weeklySeries(logs, markerEvents, period);
  const summary = summarize(logs);

  const eventPicker = (value: EventType, set: (t: EventType) => void, types: EventType[]) => (
    <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:8, marginBottom:16 }}>
      {types.map(k => { const v = TYPE_CONFIG[k]; return (
        <button key={k} onClick={() => set(k)}
          style={{ background:value===k?v.bg:G.pale, border:value===k?`2px solid ${v.color}`:"2px solid transparent", borderRadius:10, padding:"8px 12px", cursor:"pointer", fontSize:13, color:G.text, textAlign:"left" }}>
          {v.icon} {v.label}
        </button>
      ); })}
    </div>
  );

  return (
    <div style={{ minHeight:"100vh", background:"#f0f7f2", fontFamily:"'Hiragino Maru Gothic ProN',sans-serif", paddingBottom:40 }}>
      <div style={{ background:G.grad, padding:"16px 20px", display:"flex", alignItems:"center", justifyContent:"space-between", boxShadow:"0 2px 12px rgba(91,168,114,0.25)" }}>
        <div>
          <div style={{ color:"#fff", fontSize:20, fontWeight:800 }}>📅 体調カレンダー</div>
          <div style={{ color:"rgba(255,255,255,0.75)", fontSize:9 }}>記録は自分にしか見えません</div>
        </div>
        <button onClick={() => router.push("/")} style={{ background:"rgba(255,255,255,0.2)", color:"#fff", border:"none", borderRadius:20, padding:"6px 14px", fontSize:13, cursor:"pointer" }}>← 戻る</button>
      </div>

      <div style={{ display:"flex", background:"#fff", borderBottom:`1px solid ${G.line}` }}>
        {([["record","記録する"],["graph","グラフで見る"]] as const).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)}
            style={{ flex:1, background:"none", border:"none", borderBottom:`3px solid ${tab===k?G.green:"transparent"}`, padding:"12px 0 9px", fontSize:14, fontWeight:tab===k?700:400, color:tab===k?G.green:G.mute, cursor:"pointer", fontFamily:"inherit" }}>
            {label}
          </button>
        ))}
      </div>

      {tab === "record" && (
        <>
          {/* カレンダー */}
          <div style={card}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:12 }}>
              <button onClick={prevMonth} style={{ background:G.pale, color:"#4a9060", border:"none", borderRadius:8, padding:"4px 12px", fontSize:16, cursor:"pointer" }}>‹</button>
              <span style={{ fontSize:14, fontWeight:700, color:"#4a9060" }}>{year}年 {month + 1}月</span>
              <button onClick={nextMonth} style={{ background:G.pale, color:"#4a9060", border:"none", borderRadius:8, padding:"4px 12px", fontSize:16, cursor:"pointer" }}>›</button>
            </div>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(7,1fr)", gap:3 }}>
              {dayNames.map((d, i) => (
                <div key={d} style={{ textAlign:"center", fontSize:11, color:i===0?"#e07070":i===6?"#5b8fcc":G.sub, padding:"4px 0", fontWeight:600 }}>{d}</div>
              ))}
              {Array(firstDay).fill(null).map((_, i) => <div key={"e"+i}/>)}
              {Array(daysInMonth).fill(null).map((_, i) => {
                const key = dk(i + 1);
                const lv = logs[key] ? levelOf(logs[key]) : null;
                const isSel = selected === key, isToday = key === todayStr;
                return (
                  <div key={key} onClick={() => setSelected(key)}
                    style={{ textAlign:"center", padding:"5px 0 3px", borderRadius:8, cursor:"pointer", background: lv ? lv.color : "transparent", outline: isSel ? `2.5px solid ${G.text}` : isToday ? `1.5px solid ${G.green}` : "none", outlineOffset:-1 }}>
                    <div style={{ fontSize:13, fontWeight:isToday?800:500, color: lv ? lv.text : key > todayStr ? "#c0cfc5" : G.text }}>{i + 1}</div>
                    <div style={{ height:8, fontSize:7, lineHeight:"8px" }}>
                      {eventsOn(key).slice(0, 2).map(e => TYPE_CONFIG[e.type]?.icon ?? "📌").join("")}
                    </div>
                  </div>
                );
              })}
            </div>
            <div style={{ display:"flex", flexWrap:"wrap", gap:"4px 10px", marginTop:12, fontSize:10, color:G.sub }}>
              {LEVELS.slice().reverse().map(l => (
                <span key={l.key} style={{ display:"flex", alignItems:"center", gap:3 }}>
                  <span style={{ width:10, height:10, borderRadius:3, background:l.color, display:"inline-block" }}/>{l.label}
                </span>
              ))}
            </div>
          </div>

          {/* 体調記録 */}
          <div style={card}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:12 }}>
              <div style={{ fontSize:14, fontWeight:700, color:"#4a9060" }}>📝 {md(selected)}{selected === todayStr ? "（今日）" : ""} の体調</div>
              {logs[selected] && <button onClick={deleteLog} style={{ background:"none", border:"none", fontSize:11, color:"#c8a0a0", cursor:"pointer" }}>記録を消す</button>}
            </div>
            {isFuture ? (
              <p style={{ color:G.mute, fontSize:13, textAlign:"center", margin:0 }}>未来の日は記録できません</p>
            ) : (
              <>
                <div style={{ display:"flex", gap:6, marginBottom:14 }}>
                  {MOODS.map(m => { const on = draft.mood === m.key; return (
                    <button key={m.key} onClick={() => setDraft(d => ({ ...d, mood: on ? null : m.key }))}
                      style={{ flex:1, background:on?G.pale:"#fff", border:`2px solid ${on?G.green:G.line}`, borderRadius:12, padding:"8px 0", cursor:"pointer", fontFamily:"inherit" }}>
                      <div style={{ fontSize:22 }}>{m.emoji}</div>
                      <div style={{ fontSize:11, color:on?G.green:G.sub, fontWeight:on?700:400 }}>{m.label}</div>
                    </button>
                  ); })}
                </div>

                {COUNT_FIELDS.map(f => (
                  <div key={f.key} style={{ display:"flex", alignItems:"center", padding:"7px 0", borderTop:`1px solid ${G.pale}` }}>
                    <span style={{ fontSize:14, color:G.text, flex:1 }}>{f.icon} {f.label}</span>
                    <button onClick={() => setCount(f.key, -1)} disabled={!draft[f.key]}
                      style={{ width:34, height:34, borderRadius:"50%", border:`1.5px solid ${G.line}`, background:"#fff", fontSize:18, color:G.sub, cursor:"pointer", opacity:draft[f.key]?1:0.4 }}>−</button>
                    <span style={{ width:44, textAlign:"center", fontSize:16, fontWeight:700, color:draft[f.key]?G.text:"#b0c4b8" }}>{draft[f.key]}回</span>
                    <button onClick={() => setCount(f.key, 1)}
                      style={{ width:34, height:34, borderRadius:"50%", border:"none", background:G.grad, fontSize:18, color:"#fff", cursor:"pointer" }}>＋</button>
                  </div>
                ))}

                <input placeholder="ひとことメモ（任意）" value={draft.memo} onChange={e => setDraft(d => ({ ...d, memo: e.target.value.slice(0, 200) }))}
                  style={{ width:"100%", border:`1.5px solid ${G.line}`, borderRadius:10, padding:"10px 12px", fontSize:14, background:G.pale, outline:"none", boxSizing:"border-box", margin:"10px 0 12px", fontFamily:"inherit", color:G.text }}/>
                <button onClick={saveLog} disabled={!hasInput || saving}
                  style={{ width:"100%", background:G.grad, color:"#fff", border:"none", borderRadius:12, padding:13, fontSize:15, fontWeight:700, cursor:"pointer", opacity:hasInput && !saving ? 1 : 0.5, fontFamily:"inherit" }}>
                  {saving ? "保存中…" : logs[selected] ? "記録を更新する" : "記録する"}
                </button>
                {savedMsg && <div style={{ textAlign:"center", fontSize:12, color:G.green, marginTop:8 }}>✓ {savedMsg}</div>}
              </>
            )}
          </div>

          {/* 出来事 */}
          <div style={card}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:10 }}>
              <div style={{ fontSize:14, fontWeight:700, color:"#4a9060" }}>📌 {md(selected)} の出来事</div>
              <button onClick={() => setShowAdd(true)} style={{ background:G.green, color:"#fff", border:"none", borderRadius:8, padding:"4px 12px", fontSize:12, cursor:"pointer" }}>＋ 追加</button>
            </div>
            {eventsOn(selected).length === 0 ? (
              <p style={{ color:G.mute, fontSize:12, margin:0, lineHeight:1.7 }}>受診や薬の変更を記録すると、グラフに印が付きます</p>
            ) : eventsOn(selected).map(ev => {
              const cfg = TYPE_CONFIG[ev.type] || TYPE_CONFIG.other;
              return (
                <div key={ev.id} style={{ display:"flex", alignItems:"center", gap:10, background:cfg.bg, borderRadius:10, padding:"10px 14px", marginBottom:8 }}>
                  <span style={{ fontSize:20 }}>{cfg.icon}</span>
                  <div style={{ flex:1 }}>
                    <div style={{ fontSize:13, fontWeight:600, color:cfg.color }}>{cfg.label}</div>
                    <div style={{ fontSize:12, color:G.sub }}>{ev.label}</div>
                  </div>
                  <button onClick={() => openEdit(ev)} style={{ background:"rgba(255,255,255,0.7)", border:"none", borderRadius:8, padding:"4px 10px", fontSize:12, cursor:"pointer", color:G.sub }}>編集</button>
                  <button onClick={() => handleDelete(ev)} style={{ background:"rgba(255,255,255,0.7)", border:"none", borderRadius:8, padding:"4px 10px", fontSize:12, cursor:"pointer", color:"#e07070" }}>削除</button>
                </div>
              );
            })}
          </div>
        </>
      )}

      {tab === "graph" && (
        <div style={{ padding:"12px 16px" }}>
          <div style={{ display:"flex", gap:6, marginBottom:12 }}>
            {([[4,"4週間"],[13,"3か月"],["all","全期間"]] as const).map(([k, label]) => (
              <button key={String(k)} onClick={() => setPeriod(k)}
                style={{ flex:1, background:period===k?G.green:"#fff", color:period===k?"#fff":G.sub, border:`1px solid ${period===k?G.green:G.line}`, borderRadius:16, padding:"7px 0", fontSize:13, cursor:"pointer", fontFamily:"inherit" }}>
                {label}
              </button>
            ))}
          </div>

          <div style={{ background:"#fff", borderRadius:16, padding:"14px 16px", border:`1px solid ${G.line}`, marginBottom:12 }}>
            <div style={{ fontSize:13, fontWeight:700, color:G.text, marginBottom:6 }}>🌿 最近のようす</div>
            {summary.lines.map((l, i) => <div key={i} style={{ fontSize:13, color:G.text, lineHeight:1.8 }}>{l}</div>)}
            <div style={{ fontSize:11, color:G.mute, marginTop:6 }}>直近4週間の記録：{summary.recentDays}日分（記録のない日は数えていません）</div>
          </div>

          <WeeklyBars title="⚡ 発作の回数（週ごと）" weeks={weeks} unit="回"
            series={[{ key:"lightAtk", label:"軽い発作", color:"#e88080" }, { key:"strongAtk", label:"強い発作", color:"#b83232" }]} />
          <WeeklyBars title="😰 予期不安の回数（週ごと）" weeks={weeks} unit="回"
            series={[{ key:"lightAnx", label:"軽い予期不安", color:"#e8b84a" }, { key:"strongAnx", label:"強い予期不安", color:"#a8700a" }]} />
          <WeeklyBars title="😊 元気だった日の割合（週ごと）" weeks={weeks} unit="" max={100} fmt={v => `${Math.round(v)}%`}
            series={[{ key: w => (w.recorded ? (w.genki / w.recorded) * 100 : 0), label:"元気だった日", color:G.green }]} />
          <WeeklyBars title="💊 頓服の回数（週ごと）" weeks={weeks} unit="回"
            series={[{ key:"tonpuku", label:"頓服", color:"#8a6fc4" }]} />

          <div style={{ fontSize:11, color:G.mute, lineHeight:1.8, padding:"0 4px" }}>
            🏥＝受診　💊＝薬変更 の週に印が付きます。<br/>
            このグラフは記録を整理したもので、診断ではありません。気になる変化は主治医に相談してください。
          </div>
        </div>
      )}

      {showAdd && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.45)", zIndex:300, display:"flex", alignItems:"flex-end", justifyContent:"center" }}>
          <div style={{ background:"#fff", borderRadius:"20px 20px 0 0", padding:24, width:"100%", maxWidth:430 }}>
            <div style={{ fontWeight:700, fontSize:16, color:G.text, marginBottom:16 }}>📌 {md(selected)} の出来事を追加</div>
            {eventPicker(newType, setNewType, NEW_TYPES)}
            <input placeholder="メモ（任意）" value={newLabel} onChange={e => setNewLabel(e.target.value)}
              style={{ width:"100%", border:`1.5px solid ${G.line}`, borderRadius:10, padding:"10px 12px", fontSize:14, background:G.pale, outline:"none", boxSizing:"border-box", marginBottom:12 }}/>
            <button onClick={handleAdd} disabled={loading} style={{ width:"100%", background:G.grad, color:"#fff", border:"none", borderRadius:12, padding:13, fontSize:15, fontWeight:700, cursor:"pointer", marginBottom:8 }}>
              {loading ? "保存中…" : "保存する"}
            </button>
            <button onClick={() => setShowAdd(false)} style={{ width:"100%", background:G.pale, color:"#4a9060", border:"none", borderRadius:12, padding:13, fontSize:15, fontWeight:600, cursor:"pointer" }}>キャンセル</button>
          </div>
        </div>
      )}

      {editEvent && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.45)", zIndex:300, display:"flex", alignItems:"flex-end", justifyContent:"center" }}>
          <div style={{ background:"#fff", borderRadius:"20px 20px 0 0", padding:24, width:"100%", maxWidth:430 }}>
            <div style={{ fontWeight:700, fontSize:16, color:G.text, marginBottom:16 }}>✏️ 出来事を編集</div>
            {eventPicker(editType, setEditType, NEW_TYPES.includes(editEvent.type) ? NEW_TYPES : [...NEW_TYPES, editEvent.type])}
            <input placeholder="メモ（任意）" value={editLabel} onChange={e => setEditLabel(e.target.value)}
              style={{ width:"100%", border:`1.5px solid ${G.line}`, borderRadius:10, padding:"10px 12px", fontSize:14, background:G.pale, outline:"none", boxSizing:"border-box", marginBottom:12 }}/>
            <button onClick={handleEdit} disabled={loading} style={{ width:"100%", background:G.grad, color:"#fff", border:"none", borderRadius:12, padding:13, fontSize:15, fontWeight:700, cursor:"pointer", marginBottom:8 }}>
              {loading ? "保存中…" : "保存する"}
            </button>
            <button onClick={() => setEditEvent(null)} style={{ width:"100%", background:G.pale, color:"#4a9060", border:"none", borderRadius:12, padding:13, fontSize:15, fontWeight:600, cursor:"pointer" }}>キャンセル</button>
          </div>
        </div>
      )}
    </div>
  );
}
