import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

// サーバー専用（API Route からのみ import すること）
// 推奨：Firebaseからダウンロードした鍵JSONを丸ごと FIREBASE_SERVICE_ACCOUNT に貼る
// 互換：FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY
function credential() {
  const json = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (json) {
    // 貼り付け時に { } が欠けたり余計な文字が入っても読めるよう、必要な値だけ抜き出す
    const pick = (k: string) => json.match(new RegExp(`"${k}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`))?.[1];
    const clientEmail = pick("client_email");
    const privateKey = pick("private_key")?.replace(/\\n/g, "\n");
    const projectId = pick("project_id") ?? process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    if (!clientEmail || !privateKey) throw new Error("FIREBASE_SERVICE_ACCOUNT に client_email / private_key が見つかりません");
    return cert({ projectId, clientEmail, privateKey });
  }
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim().replace(/^"|"$/g, "");
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.trim().replace(/^"|"$/g, "").replace(/\\n/g, "\n");
  if (!clientEmail) throw new Error("FIREBASE_CLIENT_EMAIL が未設定");
  if (!privateKey) throw new Error("FIREBASE_PRIVATE_KEY が未設定");
  if (!privateKey.includes("BEGIN PRIVATE KEY")) throw new Error("FIREBASE_PRIVATE_KEY の形式が不正（-----BEGIN PRIVATE KEY----- から始まる値が必要）");
  return cert({ projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID, clientEmail, privateKey });
}

function getAdminApp(): App {
  if (getApps().length) return getApps()[0];
  return initializeApp({ credential: credential() });
}

export const adminAuth = () => getAuth(getAdminApp());
export const adminDb = () => getFirestore(getAdminApp());
