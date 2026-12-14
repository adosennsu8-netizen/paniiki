// LIFF（LINEの中のブラウザ）から呼ばれる：
//  ・LINEのIDトークンを検証
//  ・連携コード or ログイン中のFirebaseユーザーがあれば、ひもづけを保存
//  ・ひもづいていれば、Firebaseのカスタムトークンを返して自動ログインさせる
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/firebaseAdmin";
import { lineConfigured, verifyLineIdToken } from "@/lib/lineServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!lineConfigured()) return Response.json({ error: "LINE連携の準備中です" }, { status: 503 });
  try {
    const { idToken, linkCode, firebaseIdToken } = (await req.json()) as { idToken?: string; linkCode?: string; firebaseIdToken?: string };
    if (!idToken) return Response.json({ error: "bad request" }, { status: 400 });
    const lineUserId = await verifyLineIdToken(idToken);
    if (!lineUserId) return Response.json({ error: "LINEの認証に失敗しました" }, { status: 401 });

    const db = adminDb();
    // ひもづけ先のアカウント（連携コード → ログイン中のユーザー の順）
    let linkUid: string | null = null;
    if (linkCode) {
      const ref = db.collection("lineLinkCodes").doc(linkCode);
      const s = await ref.get();
      if (s.exists && (s.data()?.expiresAt ?? 0) > Date.now()) linkUid = s.data()?.uid ?? null;
      await ref.delete().catch(() => {});
      if (!linkUid) return Response.json({ error: "リンクの有効期限が切れました。アプリからもう一度お試しください。" }, { status: 410 });
    } else if (firebaseIdToken) {
      linkUid = (await adminAuth().verifyIdToken(firebaseIdToken)).uid;
    }

    const linkRef = db.collection("lineLinks").doc(lineUserId);
    if (linkUid) {
      // 1つのアカウントには1つのLINEだけ（以前のひもづけは外す）
      const old = await db.collection("lineLinks").where("uid", "==", linkUid).get();
      const batch = db.batch();
      old.docs.filter(d => d.id !== lineUserId).forEach(d => batch.delete(d.ref));
      batch.set(linkRef, { uid: linkUid, linkedAt: FieldValue.serverTimestamp() });
      batch.set(db.collection("users").doc(linkUid), { lineLinked: true }, { merge: true });
      await batch.commit();
      return Response.json({ customToken: await adminAuth().createCustomToken(linkUid), justLinked: true });
    }

    const s = await linkRef.get();
    if (!s.exists) return Response.json({ linked: false });
    return Response.json({ customToken: await adminAuth().createCustomToken(s.data()!.uid as string) });
  } catch (e) {
    console.error("[line/auth]", e);
    return Response.json({ error: "failed" }, { status: 500 });
  }
}
