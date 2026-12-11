"use client";
// 利用状況の記録（画面には何も表示しない）
// ・1ユーザー × 1日 × 1機能 につき最大1回だけ Firestore に書き込む
// ・記録するのは「どの日に・どの機能を開いたか」だけ（内容や位置情報は記録しない）
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { arrayUnion, doc, serverTimestamp, setDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

// 記録しないページ（ログイン前・規約・管理画面など）
const IGNORE = new Set(["auth", "landing", "privacy", "terms", "stats", "add-to-home", "pledge", "profile-setup", "first-mood"]);
// 同じ機能のページをまとめる
const ALIAS: Record<string, string> = { meds: "medicine", "profile-edit": "profile", user: "profile" };

function jstDate(d = new Date()) {
  return new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

export default function ActivityTracker() {
  const pathname = usePathname();
  const [uid, setUid] = useState<string | null>(null);

  useEffect(() => onAuthStateChanged(auth, (u) => setUid(u?.uid ?? null)), []);

  useEffect(() => {
    if (!uid || !pathname) return;
    const seg = pathname.split("/")[1] || "home";
    if (IGNORE.has(seg)) return;
    const feature = ALIAS[seg] ?? seg;
    const date = jstDate();
    const key = `act:${uid}:${date}:${feature}`;
    try {
      if (localStorage.getItem(key)) return;
    } catch {}
    setDoc(
      doc(db, "userActivity", uid),
      { days: arrayUnion(date), featureDays: { [feature]: arrayUnion(date) }, lastSeenAt: serverTimestamp() },
      { merge: true },
    )
      .then(() => {
        try { localStorage.setItem(key, "1"); } catch {}
      })
      .catch(() => {}); // 記録失敗はアプリの動作に影響させない
  }, [uid, pathname]);

  return null;
}
