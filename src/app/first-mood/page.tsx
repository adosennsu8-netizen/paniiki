"use client";
// 登録直後：今日の気分を1タップで選び、そのまま広場の最初の投稿にする
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { authorFields, createPost } from "@/lib/plaza";

const MOODS = [
  { emoji: "☀️", label: "晴れ" },
  { emoji: "🌤", label: "ときどき晴れ" },
  { emoji: "☁️", label: "くもり" },
  { emoji: "🌧", label: "雨" },
  { emoji: "⛈", label: "嵐" },
];

export default function FirstMoodPage() {
  const router = useRouter();
  const [me, setMe] = useState<{ uid: string; nickname: string; icon: string; imgSrc: string } | null>(null);
  const [mood, setMood] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [share, setShare] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => onAuthStateChanged(auth, async user => {
    if (!user) { router.push("/auth"); return; }
    const d = (await getDoc(doc(db, "users", user.uid))).data();
    setMe({ uid: user.uid, nickname: d?.nickname || "", icon: d?.icon || "🍀", imgSrc: d?.imgSrc || "" });
  }), [router]);

  const next = () => router.push("/add-to-home");

  const submit = async () => {
    if (mood === null || !me || busy) return;
    if (!share) { next(); return; }
    setBusy(true);
    try {
      const m = MOODS[mood];
      const text = `${m.emoji} 今日の気分は「${m.label}」` + (note.trim() ? `\n${note.trim()}` : "");
      await createPost(authorFields(me, false), text);
    } catch (e) { console.error(e); }
    next();
  };

  return (
    <div style={{ minHeight: "100dvh", background: "#f0f7f2", fontFamily: "'Hiragino Maru Gothic ProN',sans-serif", padding: "48px 20px 32px", boxSizing: "border-box" }}>
      <div style={{ maxWidth: 420, margin: "0 auto", textAlign: "center" }}>
        <div style={{ fontSize: 40, marginBottom: 8 }}>🌿</div>
        <div style={{ fontSize: 18, fontWeight: 800, color: "#2d4a38", marginBottom: 6 }}>
          ようこそ{me?.nickname ? `、${me.nickname}さん` : ""}
        </div>
        <div style={{ fontSize: 14, color: "#5a7a65", lineHeight: 1.8, marginBottom: 24 }}>
          今日の気分を天気で表すと？<br />ひとつ選ぶだけで大丈夫です。
        </div>

        <div style={{ display: "flex", justifyContent: "center", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
          {MOODS.map((m, i) => (
            <button key={m.label} onClick={() => setMood(i)}
              style={{ width: 64, padding: "10px 0 8px", background: mood === i ? "#e8f5ec" : "#fff", border: `2px solid ${mood === i ? "#5ba872" : "#c8e6d0"}`, borderRadius: 16, cursor: "pointer", fontFamily: "inherit" }}>
              <div style={{ fontSize: 28 }}>{m.emoji}</div>
              <div style={{ fontSize: 10, color: "#5a7a65", marginTop: 2 }}>{m.label}</div>
            </button>
          ))}
        </div>

        {mood !== null && (
          <>
            <input value={note} onChange={e => setNote(e.target.value.slice(0, 100))} placeholder="ひとこと添えるなら（なくてもOK）"
              style={{ width: "100%", boxSizing: "border-box", border: "1.5px solid #c8e6d0", borderRadius: 12, padding: "10px 14px", fontSize: 14, background: "#fff", outline: "none", fontFamily: "inherit", color: "#2d4a38", marginBottom: 14 }} />
            <label style={{ display: "flex", alignItems: "flex-start", gap: 8, textAlign: "left", fontSize: 13, color: "#2d4a38", background: "#fff", border: "1px solid #c8e6d0", borderRadius: 12, padding: "12px 14px", marginBottom: 20, lineHeight: 1.6, cursor: "pointer" }}>
              <input type="checkbox" checked={share} onChange={e => setShare(e.target.checked)} style={{ marginTop: 3 }} />
              <span>
                匿名で広場に残す<br />
                <span style={{ fontSize: 11, color: "#8aaa95" }}>名前は出ません。仲間から「わかる」などの反応が届きます</span>
              </span>
            </label>
          </>
        )}

        <button onClick={submit} disabled={mood === null || busy}
          style={{ width: "100%", background: "linear-gradient(135deg,#5ba872,#7bbf8c)", color: "#fff", border: "none", borderRadius: 14, padding: 15, fontSize: 16, fontWeight: 700, cursor: "pointer", opacity: mood === null || busy ? 0.5 : 1, fontFamily: "inherit", marginBottom: 12 }}>
          {busy ? "送信中…" : share && mood !== null ? "広場に残してはじめる" : "はじめる"}
        </button>
        <button onClick={next} style={{ background: "none", border: "none", color: "#8aaa95", fontSize: 13, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit" }}>
          スキップ
        </button>
      </div>
    </div>
  );
}
