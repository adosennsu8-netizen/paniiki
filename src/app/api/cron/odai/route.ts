// 今日のお題を自動投稿（Vercel Cron から毎朝7時に呼ばれる）
// ・投稿IDは odai-日付 なので、何度呼ばれても1日1件しか作られない
//   （paniiki.vercel.app と g1rb の両方で Cron が動いても重複しない）
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";
import { ADMIN_UID, jstDate, odaiFor, odaiId } from "@/lib/odai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  // CRON_SECRET を設定している場合だけ照合する（未設定でも、作られるのは決まったお題1件だけ）
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const date = jstDate();
  try {
    await adminDb().collection("plazaPosts").doc(odaiId(date)).create({
      uid: ADMIN_UID, nickname: "ぱにいき運営", icon: "🌿", imgSrc: "", isPublic: true,
      text: odaiFor(date), isOdai: true, isFirst: false, reactions: {}, replyCount: 0,
      createdAt: FieldValue.serverTimestamp(), lastActivityAt: FieldValue.serverTimestamp(),
    });
    return Response.json({ ok: true, date, created: true });
  } catch (e) {
    if ((e as { code?: number }).code === 6) return Response.json({ ok: true, date, created: false }); // 投稿済み
    console.error("[cron/odai]", e);
    return Response.json({ error: "failed" }, { status: 500 });
  }
}
