// 1日1回のまとめ通知（毎晩20時）
//  ・LINE連携していて、まだ見ていない反応がある人にだけ送る（無料枠を節約）
//  ・paniiki.vercel.app と g1rb の両方で Cron が動いても、送るのは1回だけ（cronLocks で判定）
import { adminDb } from "@/lib/firebaseAdmin";
import { jstDate } from "@/lib/odai";
import { buttonMessage, lineConfigured, liffUrl, pushMessage } from "@/lib/lineServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  // LINEの設定がない環境では何もしない（ロックも取らない）
  if (!lineConfigured()) return Response.json({ ok: true, skipped: "not configured" });

  const db = adminDb();
  const date = jstDate();
  try {
    await db.collection("cronLocks").doc(`line-digest-${date}`).create({ at: Date.now() });
  } catch {
    return Response.json({ ok: true, skipped: "already sent" });
  }

  const links = await db.collection("lineLinks").get();
  let sent = 0;
  for (const link of links.docs) {
    const uid = link.data().uid as string;
    const unread = await db.collection("plazaNotifs").where("toUid", "==", uid).where("read", "==", false).count().get();
    const n = unread.data().count;
    if (n === 0) continue;
    const ok = await pushMessage(link.id, [buttonMessage(`ぱにいきに、まだ見ていない反応が${n}件あります。`, "見に行く", liffUrl("/plaza?tab=notifs"))]);
    if (ok) sent++;
  }
  return Response.json({ ok: true, date, linked: links.size, sent });
}
