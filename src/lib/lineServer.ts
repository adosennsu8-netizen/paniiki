// LINE連携（サーバー専用。API Route からのみ import すること）
//
// Firestore（クライアントからは読み書き不可。管理者SDKのみ）
//   lineLinks/{LINEユーザーID}   … { uid, linkedAt }
//   lineLinkCodes/{コード}       … { uid, expiresAt }   アプリ→LINEへ移るときの一時コード（10分）
//   cronLocks/{名前-日付}         … 2つのVercelで Cron が重複実行されないための印
//   users/{uid}.lineLinked       … アプリ側の表示用
import { createHmac, timingSafeEqual } from "node:crypto";
import { adminDb } from "@/lib/firebaseAdmin";

export const lineConfigured = () =>
  !!(process.env.LINE_CHANNEL_SECRET && process.env.LINE_CHANNEL_ACCESS_TOKEN && process.env.LINE_LOGIN_CHANNEL_ID && process.env.NEXT_PUBLIC_LIFF_ID);

// LIFFで開くURL（to にアプリ内のパスを入れる）
export const liffUrl = (to = "/plaza") => `https://liff.line.me/${process.env.NEXT_PUBLIC_LIFF_ID}?to=${encodeURIComponent(to)}`;

// LIFFから送られたIDトークンを検証して、LINEユーザーIDを返す
export async function verifyLineIdToken(idToken: string): Promise<string | null> {
  const res = await fetch("https://api.line.me/oauth2/v2.1/verify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ id_token: idToken, client_id: process.env.LINE_LOGIN_CHANNEL_ID || "" }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { sub?: string };
  return data.sub || null;
}

// Webhookの署名を確認
export function verifySignature(body: string, signature: string | null) {
  if (!signature) return false;
  const expected = createHmac("sha256", process.env.LINE_CHANNEL_SECRET || "").update(body).digest();
  const given = Buffer.from(signature, "base64");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

type LineMessage = Record<string, unknown>;
async function callLine(path: string, payload: unknown) {
  const res = await fetch(`https://api.line.me/v2/bot/message/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.LINE_CHANNEL_ACCESS_TOKEN}` },
    body: JSON.stringify(payload),
  });
  if (!res.ok) console.error(`[line ${path}]`, res.status, await res.text().catch(() => ""));
  return res.ok;
}
// 返信（通数にカウントされない）
export const replyMessage = (replyToken: string, messages: LineMessage[]) => callLine("reply", { replyToken, messages });
// こちらから送る（通数にカウントされる）
export const pushMessage = (to: string, messages: LineMessage[]) => callLine("push", { to, messages });

// ボタン付きのメッセージ（通知に表示される文面は altText。中立的な言葉にする）
export const buttonMessage = (text: string, label: string, uri: string): LineMessage => ({
  type: "template",
  altText: text,
  template: { type: "buttons", text: text.slice(0, 160), actions: [{ type: "uri", label, uri }] },
});

export async function uidForLineUser(lineUserId: string): Promise<string | null> {
  const s = await adminDb().collection("lineLinks").doc(lineUserId).get();
  return s.exists ? (s.data()?.uid as string) : null;
}

export async function unreadReactions(uid: string): Promise<number> {
  const s = await adminDb().collection("plazaNotifs").where("toUid", "==", uid).where("read", "==", false).count().get();
  return s.data().count;
}

// 今日の反応の案内（リッチメニューやメッセージへの返信で使う）
export async function reactionsMessage(lineUserId: string): Promise<LineMessage[]> {
  const uid = await uidForLineUser(lineUserId);
  if (!uid) {
    return [buttonMessage(
      "まだアプリとLINEがつながっていません。下のボタンから開いて、ログインするとつながります。",
      "ぱにいきを開く", liffUrl("/plaza"),
    )];
  }
  const n = await unreadReactions(uid);
  return [buttonMessage(
    n > 0 ? `まだ見ていない反応が${n}件あります。` : "新しい反応はまだありません。広場をのぞいてみませんか？",
    "広場を開く", liffUrl(n > 0 ? "/plaza?tab=notifs" : "/plaza"),
  )];
}
