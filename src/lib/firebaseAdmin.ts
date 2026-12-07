import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

// サーバー専用（API Route からのみ import すること）
// 推奨：Firebaseからダウンロードした鍵JSONを丸ごと FIREBASE_SERVICE_ACCOUNT に貼る
// 互換：FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY
function credential() {
  const json = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (json) {
    const sa = JSON.parse(json);
    return cert({ projectId: sa.project_id, clientEmail: sa.client_email, privateKey: String(sa.private_key).replace(/\\n/g, "\n") });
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
