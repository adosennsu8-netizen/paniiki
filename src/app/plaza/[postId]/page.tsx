"use client";
// 広場：投稿の詳細と返信
import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { collection, doc, onSnapshot, orderBy, query } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { authorFields, createReply, displayName, formatTime, toPost, toReply, type Author, type Post, type Reply } from "@/lib/plaza";
import { Avatar, C, Composer, Header, PostCard, UserSheet, useLinePromptAfterPost, useMe } from "../PlazaUI";

export default function PlazaThreadPage() {
  const router = useRouter();
  const { postId } = useParams<{ postId: string }>();
  const me = useMe();
  const [post, setPost] = useState<Post | null>(null);
  const [missing, setMissing] = useState(false);
  const [replies, setReplies] = useState<Reply[]>([]);
  const [sheet, setSheet] = useState<Author | null>(null);
  const [replyTo, setReplyTo] = useState<Reply | null>(null);
  const linePrompt = useLinePromptAfterPost(me);
  const [flash, setFlash] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!me || !postId) return;
    const u1 = onSnapshot(doc(db, "plazaPosts", postId), s => {
      if (!s.exists()) { setMissing(true); return; }
      setPost(toPost(s.id, s.data({ serverTimestamps: "estimate" })));
    }, () => setMissing(true));
    const u2 = onSnapshot(query(collection(db, "plazaPosts", postId, "replies"), orderBy("createdAt", "asc")), s => {
      setReplies(s.docs.map(d => toReply(d.id, d.data({ serverTimestamps: "estimate" }))));
    }, console.error);
    return () => { u1(); u2(); };
  }, [me, postId]);

  // 引用をタップしたら、元のコメントへ移動して少し光らせる
  const jumpTo = (id: string) => {
    document.getElementById(`r-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    setFlash(id);
    setTimeout(() => setFlash(null), 1500);
  };

  const back = () => (window.history.length > 1 ? router.back() : router.push("/plaza"));

  if (!me) return <div style={{ minHeight: "100dvh", background: C.bg }} />;

  return (
    <div style={{ minHeight: "100dvh", background: C.bg, fontFamily: C.font, display: "flex", flexDirection: "column" }}>
      <Header title={post?.isOdai ? "💡 今日のお題" : "💬 投稿"} onBack={back} />

      <div style={{ flex: 1, padding: "12px 16px 16px" }}>
        {missing && <div style={{ textAlign: "center", padding: 40, color: C.mute, fontSize: 14 }}>この投稿は削除されました</div>}
        {post && (
          <>
            <PostCard post={post} me={me} onAvatar={setSheet} />
            <div style={{ fontSize: 12, fontWeight: 700, color: C.mute, margin: "14px 4px 8px" }}>
              {post.isOdai ? `みんなの答え ${replies.length}` : `返信 ${replies.length}`}
            </div>
            {replies.length === 0 && (
              <div style={{ textAlign: "center", padding: 20, color: C.mute, fontSize: 13 }}>
                {post.isOdai ? "一番乗りで答えてみませんか？" : "まだ返信はありません"}
              </div>
            )}
            {replies.map(r => (
              <div key={r.id} id={`r-${r.id}`} style={{ display: "flex", gap: 10, background: flash === r.id ? "#f1faf3" : "#fff", border: `1px solid ${flash === r.id ? C.green : C.line}`, borderRadius: 14, padding: "10px 12px", marginBottom: 8, transition: "background .3s" }}>
                <Avatar a={r} size={32} onClick={r.uid !== me.uid ? () => setSheet(r) : undefined} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: C.text }}>{displayName(r)}</span>
                    {r.uid === post.uid && !post.isOdai && <span style={{ fontSize: 10, color: C.green }}>投稿者</span>}
                    <span style={{ fontSize: 10, color: C.mute }}>{formatTime(r.createdAt)}</span>
                  </div>
                  {r.replyTo && (
                    <div onClick={() => jumpTo(r.replyTo!.id)}
                      style={{ marginTop: 4, background: C.pale, borderLeft: `3px solid ${C.green}`, borderRadius: 6, padding: "4px 8px", fontSize: 11, color: C.sub, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", cursor: "pointer" }}>
                      ↩ {r.replyTo.name}：{r.replyTo.snippet}
                    </div>
                  )}
                  <div style={{ fontSize: 14, color: C.text, lineHeight: 1.7, marginTop: 2, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{r.text}</div>
                  <button onClick={() => setReplyTo(r)}
                    style={{ background: "none", border: "none", padding: "4px 0 0", fontSize: 11, color: C.sub, cursor: "pointer", fontFamily: "inherit" }}>
                    ↩ 返信する
                  </button>
                </div>
              </div>
            ))}
            <div ref={bottomRef} />
          </>
        )}
      </div>

      {post && (
        <div style={{ position: "sticky", bottom: 0, background: "#fff", borderTop: `1px solid ${C.line}`, padding: "12px 16px 24px" }}>
          <Composer me={me} placeholder={replyTo ? `${displayName(replyTo)} に返信` : post.isOdai ? "お題に一言で答える" : "あたたかい一言を"} submitLabel="返信"
            focusKey={replyTo?.id ?? null}
            top={replyTo ? (
              <div style={{ display: "flex", alignItems: "center", gap: 8, background: C.pale, borderLeft: `3px solid ${C.green}`, borderRadius: 8, padding: "6px 10px", marginBottom: 8, fontSize: 12, color: C.sub }}>
                <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>↩ {displayName(replyTo)}：{replyTo.text}</span>
                <button onClick={() => setReplyTo(null)} style={{ background: "none", border: "none", color: C.mute, fontSize: 16, cursor: "pointer", lineHeight: 1 }}>×</button>
              </div>
            ) : null}
            onSubmit={async (text, isPublic) => {
              await createReply(post, authorFields(me, isPublic), text, replyTo);
              setReplyTo(null);
              linePrompt.trigger();
              setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 200);
            }} />
        </div>
      )}

      {sheet && <UserSheet target={sheet} me={me} onClose={() => setSheet(null)} />}
      {linePrompt.sheet}
    </div>
  );
}
