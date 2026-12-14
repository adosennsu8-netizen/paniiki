"use client";
// 広場（タイムライン）の共通パーツ
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, where,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { dismissLinePrompt, lineEnabled, shouldPromptLine, startLineLink } from "@/lib/lineClient";
import {
  ADMIN_UID, QUICK_STAMPS, REACTIONS, displayName, formatTime, getAnonAvatar, toggleReaction,
  type Author, type Post, type ReactionKey,
} from "@/lib/plaza";

export const C = {
  bg: "#f0f7f2", green: "#5ba872", grad: "linear-gradient(135deg,#5ba872,#7bbf8c)",
  text: "#2d4a38", sub: "#5a7a65", mute: "#8aaa95", line: "#c8e6d0", pale: "#e8f5ec",
  font: "'Hiragino Maru Gothic ProN',sans-serif",
};

export interface Me { uid: string; nickname: string; icon: string; imgSrc: string; plazaPublic: boolean; lineLinked?: boolean }

// ログイン中のユーザー情報（未ログインならログイン画面へ）
export function useMe() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => onAuthStateChanged(auth, async (user) => {
    if (!user) { router.push("/auth"); return; }
    const data = (await getDoc(doc(db, "users", user.uid))).data();
    setMe({
      uid: user.uid, nickname: data?.nickname || "", icon: data?.icon || "🍀",
      imgSrc: data?.imgSrc || "", plazaPublic: !!data?.plazaPublic, lineLinked: !!data?.lineLinked,
    });
  }), [router]);
  return me;
}

// 自分の表示名（共感スタンプの通知に使う）
export const myName = (me: Me) => (me.plazaPublic ? me.nickname : getAnonAvatar(me.uid).animal + " のひと");

export function Header({ title, onBack, right }: { title: string; onBack: () => void; right?: React.ReactNode }) {
  return (
    <div style={{ background: C.grad, padding: "16px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", boxShadow: "0 2px 12px rgba(91,168,114,0.25)", flexShrink: 0 }}>
      <div style={{ color: "#fff", fontSize: 18, fontWeight: 800 }}>{title}</div>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        {right}
        <button onClick={onBack} style={{ background: "rgba(255,255,255,0.2)", color: "#fff", border: "none", borderRadius: 20, padding: "6px 14px", fontSize: 13, cursor: "pointer" }}>← 戻る</button>
      </div>
    </div>
  );
}

export function Avatar({ a, size = 40, onClick }: { a: Author; size?: number; onClick?: () => void }) {
  const anon = !a.isPublic ? getAnonAvatar(a.uid) : null;
  return (
    <div onClick={onClick} style={{ width: size, height: size, borderRadius: "50%", background: anon ? anon.color : C.pale, display: "flex", alignItems: "center", justifyContent: "center", fontSize: size * 0.55, flexShrink: 0, overflow: "hidden", cursor: onClick ? "pointer" : "default", border: anon ? "2px solid rgba(0,0,0,0.08)" : "none" }}>
      {a.imgSrc ? <img src={a.imgSrc} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : anon ? anon.animal : a.icon}
    </div>
  );
}

const Label = ({ children, bg, color }: { children: React.ReactNode; bg: string; color: string }) => (
  <span style={{ background: bg, color, borderRadius: 10, padding: "1px 8px", fontSize: 10, fontWeight: 700 }}>{children}</span>
);

// 投稿カード。共感の数は投稿した本人にだけ見せる
export function PostCard({ post, me, onOpen, onAvatar, highlight }: {
  post: Post; me: Me; onOpen?: () => void; onAvatar?: (a: Author) => void; highlight?: boolean;
}) {
  const isMine = post.uid === me.uid;
  const mine = post.reactions[me.uid];
  const [busy, setBusy] = useState(false);
  const counts: Record<string, number> = {};
  Object.values(post.reactions).forEach(k => { counts[k] = (counts[k] || 0) + 1; });

  const react = async (key: ReactionKey) => {
    if (busy || isMine) return;
    setBusy(true);
    try { await toggleReaction(post, me.uid, myName(me), key); } catch (e) { console.error(e); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!confirm("この投稿を削除しますか？")) return;
    try { await deleteDoc(doc(db, "plazaPosts", post.id)); } catch (e) { console.error(e); }
  };

  return (
    <div style={{ background: post.isOdai ? "#fffbea" : "#fff", borderRadius: 16, padding: "14px 14px 10px", marginBottom: 10, boxShadow: "0 2px 8px rgba(0,0,0,0.05)", border: `1px solid ${post.isOdai ? "#ffe082" : highlight ? C.green : C.line}` }}>
      <div style={{ display: "flex", gap: 10 }}>
        <Avatar a={post} onClick={!isMine && onAvatar ? () => onAvatar(post) : undefined} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{displayName(post)}</span>
            {post.isOdai && <Label bg="#ffc107" color="#fff">今日のお題</Label>}
            {post.isFirst && <Label bg="#e3f2fd" color="#1976d2">はじめての投稿</Label>}
            <span style={{ fontSize: 10, color: C.mute }}>{formatTime(post.createdAt)}</span>
          </div>
          <div onClick={onOpen} style={{ fontSize: 14, color: C.text, lineHeight: 1.7, marginTop: 4, whiteSpace: "pre-wrap", wordBreak: "break-word", cursor: onOpen ? "pointer" : "default" }}>
            {post.text}
          </div>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
        {REACTIONS.map(r => {
          const on = mine === r.key;
          return (
            <button key={r.key} onClick={() => react(r.key)} disabled={isMine}
              style={{ background: on ? C.pale : "#fff", border: `1.5px solid ${on ? C.green : C.line}`, color: on ? C.green : C.sub, borderRadius: 16, padding: "4px 10px", fontSize: 12, fontWeight: on ? 700 : 400, cursor: isMine ? "default" : "pointer", fontFamily: "inherit" }}>
              {r.emoji} {r.label}{isMine && counts[r.key] ? ` ${counts[r.key]}` : ""}
            </button>
          );
        })}
        {onOpen && (
          <button onClick={onOpen} style={{ background: "none", border: "none", color: C.sub, fontSize: 12, cursor: "pointer", marginLeft: "auto", fontFamily: "inherit" }}>
            💬 {post.isOdai ? "このお題に返信" : "返信"}{post.replyCount ? ` ${post.replyCount}` : ""}
          </button>
        )}
        {(isMine || me.uid === ADMIN_UID) && !post.isOdai && (
          <button onClick={remove} style={{ background: "none", border: "none", fontSize: 11, color: "#c8a0a0", cursor: "pointer", marginLeft: onOpen ? 0 : "auto" }}>削除</button>
        )}
      </div>
    </div>
  );
}

// 入力欄（一言スタンプと匿名切り替えつき）
export function Composer({ me, placeholder, submitLabel, onSubmit, autoFocus, extra, top, focusKey }: {
  me: Me; placeholder: string; submitLabel: string;
  onSubmit: (text: string, isPublic: boolean) => Promise<void>;
  autoFocus?: boolean; extra?: React.ReactNode; top?: React.ReactNode; focusKey?: string | null;
}) {
  const ta = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (focusKey) ta.current?.focus(); }, [focusKey]);
  const [text, setText] = useState("");
  const [isPublic, setIsPublic] = useState(me.plazaPublic);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    try { await onSubmit(t, isPublic); setText(""); }
    catch (e) { console.error(e); alert("送信できませんでした。通信状況を確認してください。"); }
    finally { setBusy(false); }
  };
  return (
    <div>
      {top}
      <textarea ref={ta} value={text} onChange={e => setText(e.target.value.slice(0, 500))} placeholder={placeholder} rows={3} autoFocus={autoFocus}
        style={{ width: "100%", boxSizing: "border-box", border: `1.5px solid ${C.line}`, borderRadius: 14, padding: "10px 14px", fontSize: 14, background: C.pale, outline: "none", resize: "none", lineHeight: 1.6, fontFamily: "inherit", color: C.text, WebkitTextFillColor: C.text }} />
      <div style={{ display: "flex", gap: 4, margin: "6px 0", flexWrap: "wrap" }}>
        {QUICK_STAMPS.map(s => (
          <button key={s} onClick={() => setText(t => (t + s).slice(0, 500))}
            style={{ background: "#fff", border: `1px solid ${C.line}`, borderRadius: 10, width: 34, height: 30, fontSize: 16, cursor: "pointer" }}>{s}</button>
        ))}
      </div>
      {extra}
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div style={{ display: "flex", background: C.pale, borderRadius: 16, padding: 2 }}>
          {[false, true].map(p => (
            <button key={String(p)} onClick={() => setIsPublic(p)}
              style={{ background: isPublic === p ? "#fff" : "transparent", border: "none", borderRadius: 14, padding: "5px 12px", fontSize: 12, color: isPublic === p ? C.green : C.mute, fontWeight: isPublic === p ? 700 : 400, cursor: "pointer", fontFamily: "inherit" }}>
              {p ? "名前を出す" : "匿名"}
            </button>
          ))}
        </div>
        <button onClick={submit} disabled={busy || !text.trim()}
          style={{ marginLeft: "auto", background: C.grad, color: "#fff", border: "none", borderRadius: 18, padding: "8px 20px", fontSize: 14, fontWeight: 700, cursor: "pointer", opacity: text.trim() && !busy ? 1 : 0.5, fontFamily: "inherit" }}>
          {busy ? "送信中…" : submitLabel}
        </button>
      </div>
    </div>
  );
}

// アイコンをタップしたときのプロフィール（従来の広場と同じ友達申請）
export function UserSheet({ target, me, onClose }: { target: Author; me: Me; onClose: () => void }) {
  const [bio, setBio] = useState("");
  const [name, setName] = useState(displayName(target));
  const [img, setImg] = useState(target.imgSrc);
  const [icon, setIcon] = useState(target.isPublic ? target.icon : getAnonAvatar(target.uid).animal);
  const [status, setStatus] = useState<"none" | "pending" | "friend">("none");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const data = (await getDoc(doc(db, "users", target.uid))).data();
      setBio(data?.bio || "");
      if (target.isPublic) { setName(data?.nickname || target.nickname); setImg(data?.imgSrc || ""); setIcon(data?.icon || target.icon); }
      if ((await getDoc(doc(db, "friends", me.uid, "list", target.uid))).exists()) { setStatus("friend"); return; }
      const sent = await getDocs(query(collection(db, "friendRequests"), where("fromUid", "==", me.uid), where("toUid", "==", target.uid), where("status", "==", "pending")));
      if (!sent.empty) { setStatus("pending"); return; }
      const recv = await getDocs(query(collection(db, "friendRequests"), where("fromUid", "==", target.uid), where("toUid", "==", me.uid), where("status", "==", "pending")));
      setStatus(recv.empty ? "none" : "pending");
    })().catch(console.error);
  }, [target, me.uid]);

  const request = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await addDoc(collection(db, "friendRequests"), {
        fromUid: me.uid, fromNickname: me.nickname, fromIcon: me.icon, fromImgSrc: me.imgSrc,
        toUid: target.uid, status: "pending", createdAt: serverTimestamp(),
      });
      setStatus("pending");
    } catch (e) { console.error(e); } finally { setBusy(false); }
  };

  const anon = !target.isPublic ? getAnonAvatar(target.uid) : null;
  return (
    <>
      <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", zIndex: 100 }} />
      <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, background: "#fff", borderRadius: "20px 20px 0 0", padding: "24px 20px 40px", zIndex: 101, boxShadow: "0 -4px 24px rgba(0,0,0,0.15)" }}>
        <div style={{ width: 40, height: 4, background: C.line, borderRadius: 2, margin: "0 auto 20px" }} />
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 16 }}>
          <div style={{ width: 56, height: 56, borderRadius: "50%", background: anon ? anon.color : C.pale, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 30, overflow: "hidden", flexShrink: 0, border: `3px solid ${C.line}` }}>
            {img ? <img src={img} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : icon}
          </div>
          <div>
            <div style={{ fontSize: 17, fontWeight: 800, color: C.text }}>{name}</div>
            <div style={{ fontSize: 11, color: C.mute, marginTop: 2 }}>{target.isPublic ? "公開アカウント" : "匿名ユーザー"}</div>
          </div>
        </div>
        {target.isPublic && bio
          ? <div style={{ background: C.pale, borderRadius: 12, padding: "10px 14px", fontSize: 13, color: C.sub, lineHeight: 1.8, marginBottom: 16 }}>{bio}</div>
          : <div style={{ color: "#b0c4b8", fontSize: 13, marginBottom: 16, textAlign: "center" }}>自己紹介はありません</div>}
        {status === "none" && (
          <button onClick={request} disabled={busy} style={{ width: "100%", background: C.grad, color: "#fff", border: "none", borderRadius: 12, padding: 14, fontSize: 15, fontWeight: 700, cursor: "pointer" }}>
            {busy ? "送信中…" : "👋 友達申請を送る"}
          </button>
        )}
        {status === "pending" && <div style={{ background: C.pale, color: C.mute, borderRadius: 12, padding: 14, fontSize: 14, fontWeight: 700, textAlign: "center" }}>⏳ 申請中…</div>}
        {status === "friend" && <div style={{ background: C.pale, color: C.green, borderRadius: 12, padding: 14, fontSize: 14, fontWeight: 700, textAlign: "center" }}>✅ 友達です</div>}
      </div>
    </>
  );
}

// 「LINEで受け取る」カード（あなたへの反応タブの上）
export function LineCard({ me }: { me: Me }) {
  const [linked, setLinked] = useState(!!me.lineLinked);
  const [busy, setBusy] = useState(false);
  if (!lineEnabled()) return null;

  const connect = async () => {
    if (busy) return;
    setBusy(true);
    try { await startLineLink(); }
    catch (e) { console.error(e); alert("LINEを開けませんでした。少し時間をおいてお試しください。"); }
    finally { setBusy(false); }
  };
  const disconnect = async () => {
    if (!confirm("LINEでのお知らせを止めますか？")) return;
    const token = await auth.currentUser?.getIdToken();
    const res = await fetch("/api/line/unlink", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) setLinked(false);
  };

  if (linked) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 8, background: "#fff", border: `1px solid ${C.line}`, borderRadius: 12, padding: "10px 14px", marginBottom: 12, fontSize: 12, color: C.sub }}>
        <span style={{ flex: 1 }}>✅ 反応はLINEでもお知らせします（1日1回まで）</span>
        <button onClick={disconnect} style={{ background: "none", border: "none", color: C.mute, fontSize: 11, textDecoration: "underline", cursor: "pointer" }}>止める</button>
      </div>
    );
  }
  return (
    <div style={{ background: "#fff", border: "1.5px solid #06c755", borderRadius: 14, padding: "14px 16px", marginBottom: 12 }}>
      <div style={{ fontSize: 14, fontWeight: 700, color: C.text, marginBottom: 4 }}>反応をLINEで受け取る</div>
      <div style={{ fontSize: 12, color: C.sub, lineHeight: 1.7, marginBottom: 10 }}>
        反応が届いた日だけ、夜に1回お知らせします。LINEからワンタップで広場を開けるようになります。
      </div>
      <button onClick={connect} disabled={busy}
        style={{ width: "100%", background: "#06c755", color: "#fff", border: "none", borderRadius: 10, padding: 11, fontSize: 14, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", opacity: busy ? 0.6 : 1 }}>
        {busy ? "LINEを開いています…" : "LINEでつなぐ"}
      </button>
    </div>
  );
}

// 投稿・返信した直後に一度だけ出す「反応をLINEで受け取りませんか？」
export function useLinePromptAfterPost(me: Me | null) {
  const [show, setShow] = useState(false);
  const trigger = () => { if (me && shouldPromptLine(!!me.lineLinked)) setShow(true); };
  const sheet = show ? (
    <LinePromptSheet onClose={() => { dismissLinePrompt(); setShow(false); }} />
  ) : null;
  return { trigger, sheet };
}

function LinePromptSheet({ onClose }: { onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <>
      <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.35)", zIndex: 120 }} />
      <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, background: "#fff", borderRadius: "20px 20px 0 0", padding: "24px 20px 32px", zIndex: 121, textAlign: "center", boxShadow: "0 -4px 24px rgba(0,0,0,0.15)" }}>
        <div style={{ fontSize: 30, marginBottom: 6 }}>💬</div>
        <div style={{ fontSize: 16, fontWeight: 800, color: C.text, marginBottom: 6 }}>反応が届いたら、LINEでお知らせしましょうか？</div>
        <div style={{ fontSize: 13, color: C.sub, lineHeight: 1.8, marginBottom: 18 }}>
          反応があった日だけ、夜に1回だけ届きます。<br />LINEからワンタップで広場を開けるようになります。
        </div>
        <button disabled={busy} onClick={async () => {
          setBusy(true);
          try { await startLineLink(); } catch (e) { console.error(e); alert("LINEを開けませんでした。"); setBusy(false); }
        }} style={{ width: "100%", background: "#06c755", color: "#fff", border: "none", borderRadius: 12, padding: 14, fontSize: 15, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", marginBottom: 10, opacity: busy ? 0.6 : 1 }}>
          {busy ? "LINEを開いています…" : "LINEで受け取る"}
        </button>
        <button onClick={onClose} style={{ background: "none", border: "none", color: C.mute, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>あとで</button>
      </div>
    </>
  );
}
