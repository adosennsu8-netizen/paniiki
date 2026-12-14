// アプリ（Safari・ホーム画面のアプリ）から「LINEで受け取る」を押したとき：
// ログイン中のユーザーに一時コードを発行し、LINEで開くURLを返す
import { randomBytes } from "node:crypto";
import { adminAuth, adminDb } from "@/lib/firebaseAdmin";
import { lineConfigured, liffUrl } from "@/lib/lineServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!lineConfigured()) return Response.json({ error: "LINE連携の準備中です" }, { status: 503 });
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return Response.json({ error: "unauthorized" }, { status: 401 });
  try {
    const { uid } = await adminAuth().verifyIdToken(token);
    const code = randomBytes(16).toString("hex");
    await adminDb().collection("lineLinkCodes").doc(code).set({ uid, expiresAt: Date.now() + 10 * 60_000 });
    return Response.json({ url: `${liffUrl("/plaza")}&link=${code}` });
  } catch (e) {
    console.error("[line/link]", e);
    return Response.json({ error: "failed" }, { status: 500 });
  }
}
