// LINE連携（ブラウザ側）
import { auth } from "@/lib/firebase";

const DISMISS_KEY = "paniiki_line_prompt_dismissed_at";
const QUIET_DAYS = 7;

export const lineEnabled = () => !!process.env.NEXT_PUBLIC_LIFF_ID;

// 「あとで」を押してから7日間は誘わない
export function shouldPromptLine(linked: boolean) {
  if (linked || !lineEnabled()) return false;
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return Date.now() - at > QUIET_DAYS * 86400_000;
  } catch { return true; }
}
export function dismissLinePrompt() {
  try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch {}
}

// LINEを開いてアカウントをつなぐ
export async function startLineLink() {
  const liffId = process.env.NEXT_PUBLIC_LIFF_ID;
  // すでにLINEの中で開いているなら、そのままつなぐ
  if (/ Line\//i.test(navigator.userAgent)) {
    window.location.href = `https://liff.line.me/${liffId}?link=self&to=${encodeURIComponent("/plaza")}`;
    return;
  }
  const token = await auth.currentUser?.getIdToken();
  const res = await fetch("/api/line/link", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "failed");
  window.location.href = data.url;
}
