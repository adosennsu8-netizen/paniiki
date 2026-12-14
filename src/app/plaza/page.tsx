"use client";
// 広場（タイムライン）
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  collection, doc, getDoc, limit, onSnapshot, orderBy, query, serverTimestamp,
  setDoc, updateDoc, where, writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import {
  ADMIN_UID, authorFields, createPost, formatTime, jstDate, odaiId, odaiFor, reactionOf,
  toNotif, toPost, type Author, type PlazaNotif, type Post,
} from "@/lib/plaza";
import { Avatar, C, Composer, Header, LineCard, PostCard, UserSheet, useLinePromptAfterPost, useMe } from "./PlazaUI";

const PAGE = 30;

export default function PlazaPage() {
  const router = useRouter();
  const me = useMe();
  const [tab, setTab] = useState<"all" | "notifs">("all");
  const [posts, setPosts] = useState<Post[]>([]);
  const [count, setCount] = useState(PAGE);
  const [loaded, setLoaded] = useState(false);
  const [odai, setOdai] = useState<Post | null>(null);
  const [notifs, setNotifs] = useState<PlazaNotif[]>([]);
  const [composing, setComposing] = useState(false);
  const [asOdai, setAsOdai] = useState(false);
  const [sheet, setSheet] = useState<Author | null>(null);
  const linePrompt = useLinePromptAfterPost(me);

  // 広場を開いた時刻を記録（ホームの未読マーク用）
  useEffect(() => {
    if (!me) return;
    updateDoc(doc(db, "users", me.uid), { lastSeenPlaza: serverTimestamp() }).catch(() => {});
  }, [me]);

  // タイムライン
  useEffect(() => {
    if (!me) return;
    const q = query(collection(db, "plazaPosts"), orderBy("createdAt", "desc"), limit(count));
    return onSnapshot(q, snap => {
      setPosts(snap.docs.map(d => toPost(d.id, d.data({ serverTimestamps: "estimate" }))));
      setLoaded(true);
    }, e => { console.error(e); setLoaded(true); });
  }, [me, count]);

  // 今日のお題（朝7時の自動投稿前は前日のお題）
  useEffect(() => {
    if (!me) return;
    const today = jstDate();
    const yesterday = jstDate(new Date(Date.now() - 86400_000));
    let unsub = () => {};
    (async () => {
      const id = (await getDoc(doc(db, "plazaPosts", odaiId(today)))).exists() ? odaiId(today) : odaiId(yesterday);
      unsub = onSnapshot(doc(db, "plazaPosts", id), s => setOdai(s.exists() ? toPost(s.id, s.data({ serverTimestamps: "estimate" })) : null));
    })().catch(console.error);
    return () => unsub();
  }, [me]);

  // あなたへの反応
  useEffect(() => {
    if (!me) return;
    const q = query(collection(db, "plazaNotifs"), where("toUid", "==", me.uid), limit(100));
    return onSnapshot(q, snap => {
      const list = snap.docs.map(d => toNotif(d.id, d.data({ serverTimestamps: "estimate" })));
      list.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      setNotifs(list);
    }, console.error);
  }, [me]);

  const unread = notifs.filter(n => !n.read);

  // LINEの通知から来たときは反応タブを開く
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (new URLSearchParams(window.location.search).get("tab") === "notifs") setTab("notifs");
  }, []);

  // 反応タブを開いている間に届いた反応は既読にする
  const unreadIds = unread.map(n => n.id).join(",");
  useEffect(() => {
    if (tab !== "notifs" || !unreadIds) return;
    const batch = writeBatch(db);
    unreadIds.split(",").slice(0, 400).forEach(id => batch.update(doc(db, "plazaNotifs", id), { read: true }));
    batch.commit().catch(console.error);
  }, [tab, unreadIds]);
  const openNotifs = () => setTab("notifs");

  const submit = async (text: string, isPublic: boolean) => {
    if (!me) return;
    if (asOdai && me.uid === ADMIN_UID) {
      // 管理者がお題を手動で投稿（今日のお題を上書き）
      const id = odaiId(jstDate());
      if ((await getDoc(doc(db, "plazaPosts", id))).exists() && !confirm("今日のお題を上書きしますか？（返信と共感はリセットされます）")) return;
      await setDoc(doc(db, "plazaPosts", id), {
        uid: me.uid, nickname: "ぱにいき運営", icon: "🌿", imgSrc: "", isPublic: true,
        text, isOdai: true, isFirst: false, reactions: {}, replyCount: 0,
        createdAt: serverTimestamp(), lastActivityAt: serverTimestamp(),
      });
      setOdai(null);
    } else {
      await createPost(authorFields(me, isPublic), text);
      linePrompt.trigger();
    }
    setComposing(false);
    setAsOdai(false);
  };

  if (!me) return <div style={{ minHeight: "100dvh", background: C.bg }} />;

  const list = posts.filter(p => p.id !== odai?.id);

  return (
    <div style={{ minHeight: "100dvh", background: C.bg, fontFamily: C.font, display: "flex", flexDirection: "column" }}>
      <Header title="💬 広場" onBack={() => router.push("/")} />

      {/* タブ */}
      <div style={{ display: "flex", background: "#fff", borderBottom: `1px solid ${C.line}`, flexShrink: 0 }}>
        {([["all", "みんな"], ["notifs", "あなたへの反応"]] as const).map(([k, label]) => (
          <button key={k} onClick={() => (k === "notifs" ? openNotifs() : setTab("all"))}
            style={{ flex: 1, background: "none", border: "none", borderBottom: `3px solid ${tab === k ? C.green : "transparent"}`, padding: "12px 0 9px", fontSize: 14, fontWeight: tab === k ? 700 : 400, color: tab === k ? C.green : C.mute, cursor: "pointer", fontFamily: "inherit", position: "relative" }}>
            {label}
            {k === "notifs" && unread.length > 0 && (
              <span style={{ marginLeft: 6, background: "#e07070", color: "#fff", borderRadius: 10, padding: "1px 7px", fontSize: 11, fontWeight: 700 }}>{unread.length > 99 ? "99+" : unread.length}</span>
            )}
          </button>
        ))}
      </div>

      <div style={{ flex: 1, padding: "12px 16px 110px" }}>
        {tab === "all" && (
          <>
            {odai && <PostCard post={odai} me={me} onOpen={() => router.push(`/plaza/${odai.id}`)} />}

            {list.map(p => (
              <PostCard key={p.id} post={p} me={me} onOpen={() => router.push(`/plaza/${p.id}`)} onAvatar={setSheet} />
            ))}

            {loaded && list.length === 0 && (
              <div style={{ textAlign: "center", padding: 32, color: C.mute }}>
                <div style={{ fontSize: 32, marginBottom: 8 }}>🌱</div>
                <div style={{ fontSize: 14 }}>まだ投稿はありません。<br />一言目、どうぞ。</div>
              </div>
            )}
            {posts.length >= count && (
              <button onClick={() => setCount(c => c + PAGE)} style={{ width: "100%", background: "#fff", border: `1px solid ${C.line}`, borderRadius: 12, padding: 11, fontSize: 13, color: C.sub, cursor: "pointer", fontFamily: "inherit" }}>
                もっと見る
              </button>
            )}
            <div onClick={() => router.push("/plaza/archive")} style={{ textAlign: "center", fontSize: 12, color: C.mute, marginTop: 16, textDecoration: "underline", cursor: "pointer" }}>
              以前のチャットを見る（閲覧のみ）
            </div>
          </>
        )}

        {tab === "notifs" && (
          <>
            <LineCard me={me} />
            {notifs.length === 0 && (
              <div style={{ textAlign: "center", padding: 32, color: C.mute, fontSize: 14, lineHeight: 1.8 }}>
                まだ反応はありません。<br />投稿すると、ここに「わかる」や返信が届きます。
              </div>
            )}
            {notifs.map(n => {
              const r = n.reaction ? reactionOf(n.reaction) : null;
              return (
                <div key={n.id} onClick={() => router.push(`/plaza/${n.postId}`)}
                  style={{ background: n.read ? "#fff" : "#f1faf3", border: `1px solid ${C.line}`, borderRadius: 14, padding: "12px 14px", marginBottom: 8, cursor: "pointer" }}>
                  <div style={{ fontSize: 13, color: C.text, lineHeight: 1.6 }}>
                    {n.type === "reply"
                      ? <>💬 <b>{n.fromName}</b> が返信しました</>
                      : n.type === "replyToReply"
                      ? <>↩ <b>{n.fromName}</b> があなたのコメントに返信しました</>
                      : n.type === "newcomer"
                      ? <>🌱 <b>{n.fromName}</b> がはじめて投稿しました。反応してあげてください</>
                      : <>{r?.emoji} <b>{n.fromName}</b> が「{r?.label}」を送りました</>}
                  </div>
                  <div style={{ fontSize: 12, color: C.mute, marginTop: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>『{n.snippet}』</div>
                  <div style={{ fontSize: 10, color: C.mute, marginTop: 4 }}>{formatTime(n.createdAt)}</div>
                </div>
              );
            })}
          </>
        )}
      </div>

      {/* 投稿ボタン */}
      {!composing && (
        <button onClick={() => setComposing(true)}
          style={{ position: "fixed", left: 16, right: 16, bottom: 24, maxWidth: 600, margin: "0 auto", background: "#fff", border: `1.5px solid ${C.green}`, borderRadius: 24, padding: "12px 16px", display: "flex", alignItems: "center", gap: 10, boxShadow: "0 4px 16px rgba(91,168,114,0.25)", cursor: "pointer", fontFamily: "inherit" }}>
          <Avatar a={{ uid: me.uid, nickname: me.nickname, icon: me.icon, imgSrc: me.imgSrc, isPublic: me.plazaPublic }} size={30} />
          <span style={{ fontSize: 14, color: C.mute }}>いまの気持ちを一言…</span>
        </button>
      )}

      {composing && (
        <>
          <div onClick={() => setComposing(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.35)", zIndex: 90 }} />
          <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, background: "#fff", borderRadius: "20px 20px 0 0", padding: "18px 16px 28px", zIndex: 91, boxShadow: "0 -4px 24px rgba(0,0,0,0.15)" }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: C.text, marginBottom: 8 }}>投稿する</div>
            {odai && !asOdai && (
              <div style={{ fontSize: 12, color: "#7a5800", background: "#fff8e1", borderRadius: 10, padding: "8px 12px", marginBottom: 8 }}>
                💡 今日のお題：{odai.text}<br />
                <span onClick={() => router.push(`/plaza/${odai.id}`)} style={{ textDecoration: "underline", cursor: "pointer" }}>お題に返信する →</span>
              </div>
            )}
            <Composer me={me} placeholder={asOdai ? `今日のお題（例：${odaiFor(jstDate())}）` : "いまの気持ちを一言。スタンプだけでもOKです"} submitLabel="投稿" onSubmit={submit} autoFocus
              extra={me.uid === ADMIN_UID ? (
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#7a5800", marginBottom: 8 }}>
                  <input type="checkbox" checked={asOdai} onChange={e => setAsOdai(e.target.checked)} /> 今日のお題として投稿（管理者のみ）
                </label>
              ) : null} />
          </div>
        </>
      )}

      {sheet && <UserSheet target={sheet} me={me} onClose={() => setSheet(null)} />}
      {linePrompt.sheet}
    </div>
  );
}
