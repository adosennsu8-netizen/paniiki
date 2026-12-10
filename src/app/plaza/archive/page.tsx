"use client";
// 以前の広場チャット（閲覧のみ）
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { collection, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getAnonAvatar } from "@/lib/plaza";
import { C, Header, useMe } from "../PlazaUI";

interface Message {
  id: string; text: string; createdAt: Date; uid: string;
  nickname: string; icon: string; imgSrc: string; isPublic: boolean;
  replyTo?: { nickname: string; text: string } | null;
}

export default function PlazaArchivePage() {
  const router = useRouter();
  const me = useMe();
  const [messages, setMessages] = useState<Message[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!me) return;
    const q = query(collection(db, "chatMessages"), orderBy("createdAt", "desc"), limit(100));
    return onSnapshot(q, snap => {
      setMessages(snap.docs.map(d => {
        const x = d.data();
        return {
          id: d.id, text: x.text || "", createdAt: x.createdAt?.toDate() || new Date(),
          uid: x.uid || "", nickname: x.nickname || "匿名", icon: x.icon || "🌿", imgSrc: x.imgSrc || "",
          isPublic: !!x.isPublic, replyTo: x.replyTo || null,
        };
      }).reverse());
      setTimeout(() => bottomRef.current?.scrollIntoView(), 100);
    }, console.error);
  }, [me]);

  const fmt = (d: Date) => d.toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" }) + " " + d.toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" });

  return (
    <div style={{ height: "100dvh", background: C.bg, fontFamily: C.font, display: "flex", flexDirection: "column" }}>
      <Header title="🗂 以前のチャット" onBack={() => router.push("/plaza")} />
      <div style={{ background: "#fff8e1", borderLeft: "4px solid #ffc107", margin: "12px 16px 0", borderRadius: 10, padding: "10px 14px", fontSize: 12, color: "#7a5800", lineHeight: 1.8, flexShrink: 0 }}>
        広場は投稿型に新しくなりました。以前のチャットは閲覧のみです。<br />
        <span onClick={() => router.push("/plaza")} style={{ color: C.green, textDecoration: "underline", cursor: "pointer" }}>新しい広場へ →</span>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: "12px 16px" }}>
        {messages.map(m => {
          const isMe = m.uid === me?.uid;
          const anon = !m.isPublic ? getAnonAvatar(m.uid) : null;
          const name = m.isPublic ? m.nickname : anon?.animal + " のひと";
          return (
            <div key={m.id} style={{ display: "flex", flexDirection: isMe ? "row-reverse" : "row", alignItems: "flex-end", gap: 8, marginBottom: 12 }}>
              <div style={{ width: 32, height: 32, borderRadius: "50%", background: anon ? anon.color : C.pale, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, flexShrink: 0, overflow: "hidden" }}>
                {m.imgSrc ? <img src={m.imgSrc} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : anon ? anon.animal : m.icon}
              </div>
              <div style={{ maxWidth: "72%" }}>
                {!isMe && <div style={{ fontSize: 11, color: C.mute, marginBottom: 3, paddingLeft: 4 }}>{name}</div>}
                {m.replyTo && (
                  <div style={{ background: "rgba(0,0,0,0.06)", borderLeft: `3px solid ${C.green}`, borderRadius: "8px 8px 0 0", padding: "6px 10px", fontSize: 11, color: C.sub, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    ↩ {m.replyTo.nickname}：{m.replyTo.text}
                  </div>
                )}
                <div style={{ background: isMe ? C.grad : "#fff", color: isMe ? "#fff" : C.text, borderRadius: 16, padding: "10px 14px", fontSize: 14, lineHeight: 1.6, boxShadow: "0 2px 8px rgba(0,0,0,0.08)", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                  {m.text}
                </div>
                <div style={{ fontSize: 10, color: C.mute, marginTop: 3, textAlign: isMe ? "right" : "left", padding: "0 4px" }}>{fmt(m.createdAt)}</div>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
