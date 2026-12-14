// LINE連携を解除する
import { adminAuth, adminDb } from "@/lib/firebaseAdmin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return Response.json({ error: "unauthorized" }, { status: 401 });
  try {
    const { uid } = await adminAuth().verifyIdToken(token);
    const db = adminDb();
    const links = await db.collection("lineLinks").where("uid", "==", uid).get();
    const batch = db.batch();
    links.docs.forEach(d => batch.delete(d.ref));
    batch.set(db.collection("users").doc(uid), { lineLinked: false }, { merge: true });
    await batch.commit();
    return Response.json({ ok: true });
  } catch (e) {
    console.error("[line/unlink]", e);
    return Response.json({ error: "failed" }, { status: 500 });
  }
}
