// LINE公式アカウントのWebhook
//  ・友だち追加されたとき：あいさつと、アプリを開くボタン
//  ・メッセージが送られたとき（リッチメニューの「今日の反応」など）：未読の反応の件数を返信
//  返信（Reply API）は通数にカウントされないので、何度使われても無料
import { lineConfigured, liffUrl, reactionsMessage, replyMessage, buttonMessage, verifySignature } from "@/lib/lineServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface LineEvent { type: string; replyToken?: string; source?: { userId?: string }; message?: { type: string; text?: string } }

export async function POST(req: Request) {
  if (!lineConfigured()) return Response.json({ ok: true });
  const body = await req.text();
  if (!verifySignature(body, req.headers.get("x-line-signature"))) {
    return Response.json({ error: "invalid signature" }, { status: 401 });
  }
  const { events = [] } = JSON.parse(body) as { events?: LineEvent[] };

  await Promise.all(events.map(async ev => {
    const userId = ev.source?.userId;
    if (!ev.replyToken || !userId) return;
    try {
      if (ev.type === "follow") {
        await replyMessage(ev.replyToken, [
          { type: "text", text: "友だち追加ありがとうございます🌿\n広場で反応が届いたときに、1日1回まとめてお知らせします。" },
          buttonMessage("下のボタンから、いつでも広場を開けます。", "広場を開く", liffUrl("/plaza")),
        ]);
      } else if (ev.type === "message") {
        await replyMessage(ev.replyToken, await reactionsMessage(userId));
      }
    } catch (e) { console.error("[line/webhook]", e); }
  }));

  return Response.json({ ok: true });
}
