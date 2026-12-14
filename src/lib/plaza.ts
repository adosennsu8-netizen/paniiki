// 広場（タイムライン）の共通定義
import {
  addDoc, collection, deleteField, doc, getDocs, increment, limit, query,
  serverTimestamp, updateDoc, where, type DocumentData,
} from "firebase/firestore";
import { db } from "@/lib/firebase";

import { ADMIN_UID } from "@/lib/odai";
export { ADMIN_UID, ODAI_LIST, jstDate, odaiFor, odaiId } from "@/lib/odai";

// ---- 匿名アバター（従来の広場と同じ計算なので、同じ人は同じ動物になる） ----
const ANIMALS = ["🐶","🐱","🐻","🐼","🦊","🐨","🐯","🦁","🐮","🐷","🐸","🐙","🦋","🐬","🦒","🦘","🦔","🐧","🦅","🐳"];
const COLORS  = ["#f28b82","#fb8c00","#fdd835","#81c995","#4fc3f7","#a78bfa","#f48fb1","#80cbc4","#ffb74d","#ce93d8","#ef9a9a","#80deea","#c5e1a5","#ffe082","#b0bec5","#90caf9","#ffcc80","#a5d6a7","#f8bbd0","#b39ddb"];
function hashUid(uid: string, mod: number) { let h = 0; for (let i = 0; i < uid.length; i++) h = (h * 31 + uid.charCodeAt(i)) >>> 0; return h % mod; }
export function getAnonAvatar(uid: string) {
  return { animal: ANIMALS[hashUid(uid, ANIMALS.length)], color: COLORS[hashUid(uid + "color", COLORS.length)] };
}

// ---- 共感スタンプ ----
export const REACTIONS = [
  { key: "wakaru",   emoji: "🤝", label: "わかる" },
  { key: "otsukare", emoji: "🍵", label: "おつかれさま" },
  { key: "erai",     emoji: "🌟", label: "えらい" },
] as const;
export type ReactionKey = typeof REACTIONS[number]["key"];
export const reactionOf = (k: string) => REACTIONS.find(r => r.key === k);

// ---- 投稿に添えられる一言スタンプ ----
export const QUICK_STAMPS = ["🌿", "☀️", "🌧", "😌", "😣", "💪", "🍵", "🙏"];

// ---- 型 ----
export interface Author { uid: string; nickname: string; icon: string; imgSrc: string; isPublic: boolean }
export interface Post extends Author {
  id: string; text: string; createdAt: Date;
  isOdai: boolean; isFirst: boolean;
  reactions: Record<string, ReactionKey>;
  replyCount: number;
}
export interface ReplyTo { id: string; uid: string; name: string; snippet: string }
export interface Reply extends Author { id: string; text: string; createdAt: Date; replyTo: ReplyTo | null }
export interface PlazaNotif {
  id: string; type: "reply" | "replyToReply" | "reaction" | "newcomer"; reaction?: ReactionKey;
  fromName: string; postId: string; snippet: string; createdAt: Date; read: boolean;
}

const toDate = (v: unknown) => (v && typeof (v as { toDate?: () => Date }).toDate === "function" ? (v as { toDate: () => Date }).toDate() : new Date());

export function toPost(id: string, d: DocumentData): Post {
  return {
    id, text: d.text || "", createdAt: toDate(d.createdAt),
    uid: d.uid || "", nickname: d.nickname || "匿名", icon: d.icon || "🌿", imgSrc: d.imgSrc || "",
    isPublic: !!d.isPublic, isOdai: !!d.isOdai, isFirst: !!d.isFirst,
    reactions: d.reactions || {}, replyCount: d.replyCount || 0,
  };
}
export function toReply(id: string, d: DocumentData): Reply {
  return {
    id, text: d.text || "", createdAt: toDate(d.createdAt),
    uid: d.uid || "", nickname: d.nickname || "匿名", icon: d.icon || "🌿", imgSrc: d.imgSrc || "", isPublic: !!d.isPublic,
    replyTo: d.replyTo || null,
  };
}
export function toNotif(id: string, d: DocumentData): PlazaNotif {
  return {
    id, type: d.type, reaction: d.reaction, fromName: d.fromName || "だれか",
    postId: d.postId || "", snippet: d.snippet || "", createdAt: toDate(d.createdAt), read: !!d.read,
  };
}

// 表示名（匿名なら「🐶 のひと」）
export const displayName = (a: Author) => (a.isPublic ? a.nickname : getAnonAvatar(a.uid).animal + " のひと");

// 書き込み時の名前情報（匿名なら名前・画像を保存しない）
export function authorFields(me: { uid: string; nickname: string; icon: string; imgSrc: string }, isPublic: boolean) {
  return {
    uid: me.uid,
    nickname: isPublic ? me.nickname : "匿名",
    icon: isPublic ? me.icon : "🌿",
    imgSrc: isPublic ? me.imgSrc : "",
    isPublic,
  };
}

export function formatTime(d: Date) {
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return "たった今";
  if (diff < 3600) return `${Math.floor(diff / 60)}分前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}時間前`;
  return d.toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" }) + " " + d.toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" });
}

// ---- 書き込み ----
// 投稿：はじめての投稿かどうかを判定して保存
export async function createPost(author: ReturnType<typeof authorFields>, text: string) {
  const prev = await getDocs(query(collection(db, "plazaPosts"), where("uid", "==", author.uid), limit(1)));
  const ref = await addDoc(collection(db, "plazaPosts"), {
    ...author, text, isOdai: false, isFirst: prev.empty,
    reactions: {}, replyCount: 0,
    createdAt: serverTimestamp(), lastActivityAt: serverTimestamp(),
  });
  // はじめての投稿は運営に知らせて、すぐ反応できるようにする
  if (prev.empty && author.uid !== ADMIN_UID) {
    await addDoc(collection(db, "plazaNotifs"), {
      toUid: ADMIN_UID, fromUid: author.uid, fromName: displayName(author), type: "newcomer",
      postId: ref.id, snippet: text.slice(0, 40), read: false, createdAt: serverTimestamp(),
    }).catch(() => {});
  }
  return ref.id;
}

// 共感スタンプ：同じスタンプをもう一度押すと取り消し。初回だけ相手に知らせる
export async function toggleReaction(post: Post, myUid: string, myName: string, key: ReactionKey) {
  const current = post.reactions[myUid];
  const ref = doc(db, "plazaPosts", post.id);
  if (current === key) {
    await updateDoc(ref, { [`reactions.${myUid}`]: deleteField() });
    return;
  }
  await updateDoc(ref, { [`reactions.${myUid}`]: key });
  if (!current && post.uid !== myUid) {
    await addDoc(collection(db, "plazaNotifs"), {
      toUid: post.uid, fromUid: myUid, fromName: myName, type: "reaction", reaction: key,
      postId: post.id, snippet: post.text.slice(0, 40), read: false, createdAt: serverTimestamp(),
    }).catch(() => {});
  }
}

// 返信：返信数を増やし、投稿者に知らせる。コメントへの返信なら、そのコメントの人にも知らせる
export async function createReply(post: Post, author: ReturnType<typeof authorFields>, text: string, replyTo?: Reply | null) {
  const to: ReplyTo | null = replyTo
    ? { id: replyTo.id, uid: replyTo.uid, name: displayName(replyTo), snippet: replyTo.text.slice(0, 40) }
    : null;
  await addDoc(collection(db, "plazaPosts", post.id, "replies"), { ...author, text, replyTo: to, createdAt: serverTimestamp() });
  await updateDoc(doc(db, "plazaPosts", post.id), { replyCount: increment(1), lastActivityAt: serverTimestamp() }).catch(() => {});
  const notify = (toUid: string, type: string, snippet: string) =>
    addDoc(collection(db, "plazaNotifs"), {
      toUid, fromUid: author.uid, fromName: displayName(author), type,
      postId: post.id, snippet, read: false, createdAt: serverTimestamp(),
    }).catch(() => {});
  if (to && to.uid !== author.uid) await notify(to.uid, "replyToReply", to.snippet);
  if (post.uid !== author.uid && post.uid !== to?.uid) await notify(post.uid, "reply", post.text.slice(0, 40));
}
