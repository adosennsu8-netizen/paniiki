"use client";
// LINEから開いたときの入口（LIFF）
//  ・LINEのIDでアカウントを確認し、つながっていれば自動ログインして目的の画面へ
//  ・アプリから「LINEで受け取る」を押して来た場合は、ここでアカウントをつなぐ
import { useEffect, useState } from "react";
import { onAuthStateChanged, signInWithCustomToken, type User } from "firebase/auth";
import { auth } from "@/lib/firebase";

type State =
  | { kind: "loading" }
  | { kind: "linked"; to: string }
  | { kind: "notLinked" }
  | { kind: "error"; message: string };

const safePath = (p: string | null) => (p && p.startsWith("/") && !p.startsWith("//") ? p : "/plaza");

function currentUser(): Promise<User | null> {
  return new Promise(resolve => { const u = onAuthStateChanged(auth, user => { u(); resolve(user); }); });
}

export default function LiffPage() {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    (async () => {
      try {
        const liffId = process.env.NEXT_PUBLIC_LIFF_ID;
        if (!liffId) { setState({ kind: "error", message: "LINE連携の準備中です。" }); return; }
        const liff = (await import("@line/liff")).default;
        await liff.init({ liffId });
        if (!liff.isLoggedIn()) { liff.login({ redirectUri: window.location.href }); return; }

        const params = new URLSearchParams(window.location.search);
        const to = safePath(params.get("to"));
        const link = params.get("link");
        const idToken = liff.getIDToken();
        if (!idToken) { setState({ kind: "error", message: "LINEの情報を取得できませんでした。もう一度開き直してください。" }); return; }

        // LINEの中でログインした人が「つなぐ」を押した場合は、ログイン中のアカウントとつなぐ
        let firebaseIdToken: string | undefined;
        if (link === "self") firebaseIdToken = await (await currentUser())?.getIdToken();

        const res = await fetch("/api/line/auth", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken, linkCode: link && link !== "self" ? link : undefined, firebaseIdToken }),
        });
        const data = await res.json();
        if (!res.ok) { setState({ kind: "error", message: data.error || "うまく開けませんでした。" }); return; }
        if (data.linked === false) { setState({ kind: "notLinked" }); return; }

        await signInWithCustomToken(auth, data.customToken);
        if (data.justLinked) setState({ kind: "linked", to });
        else window.location.replace(to);
      } catch (e) {
        console.error(e);
        setState({ kind: "error", message: "うまく開けませんでした。少し時間をおいて、もう一度お試しください。" });
      }
    })();
  }, []);

  const loginAndLink = () => {
    sessionStorage.setItem("paniiki_after_login", "/liff?link=self");
    window.location.href = "/auth";
  };

  const box = { maxWidth: 380, margin: "0 auto", textAlign: "center" as const };
  const btn = { width: "100%", background: "linear-gradient(135deg,#5ba872,#7bbf8c)", color: "#fff", border: "none", borderRadius: 14, padding: 15, fontSize: 16, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" };

  return (
    <div style={{ minHeight: "100dvh", background: "#f0f7f2", fontFamily: "'Hiragino Maru Gothic ProN',sans-serif", padding: "64px 24px", boxSizing: "border-box", color: "#2d4a38" }}>
      <div style={box}>
        <div style={{ fontSize: 44, marginBottom: 12 }}>🌿</div>
        {state.kind === "loading" && <div style={{ fontSize: 15, color: "#5a7a65" }}>ぱにいきを開いています…</div>}

        {state.kind === "linked" && (
          <>
            <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 10 }}>LINEとつながりました</div>
            <div style={{ fontSize: 14, color: "#5a7a65", lineHeight: 1.9, marginBottom: 28 }}>
              広場で反応が届いた日は、夜に1回だけLINEでお知らせします。<br />
              トーク画面のメニューから、いつでも広場を開けます。
            </div>
            <button style={btn} onClick={() => window.location.replace(state.to)}>広場へ</button>
          </>
        )}

        {state.kind === "notLinked" && (
          <>
            <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 10 }}>ぱにいきのアカウントとつなぎます</div>
            <div style={{ fontSize: 14, color: "#5a7a65", lineHeight: 1.9, marginBottom: 28 }}>
              一度ログインすると、次からはLINEからそのまま開けます。<br />
              はじめての方は、新しく登録してから広場の「LINEで受け取る」を押してください。
            </div>
            <button style={{ ...btn, marginBottom: 12 }} onClick={loginAndLink}>ログインしてつなぐ</button>
            <button onClick={() => { window.location.href = "/auth"; }}
              style={{ background: "none", border: "none", color: "#5a7a65", fontSize: 14, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit" }}>
              はじめて使う（新規登録）
            </button>
          </>
        )}

        {state.kind === "error" && (
          <>
            <div style={{ fontSize: 15, lineHeight: 1.9, marginBottom: 24 }}>{state.message}</div>
            <button style={btn} onClick={() => window.location.reload()}>もう一度試す</button>
          </>
        )}
      </div>
    </div>
  );
}
