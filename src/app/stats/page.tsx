"use client";
import { useCallback, useEffect, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { auth } from "@/lib/firebase";
import type { StatsResponse } from "@/lib/statsTypes";
import Dashboard from "./Dashboard";

const ADMIN_UID = "tYMe5rMBWRbPk8etZl1NbQSwARs1";

export default function StatsPage() {
  const [user, setUser] = useState<User | null>(null);
  const [data, setData] = useState<StatsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      if (!u || u.uid !== ADMIN_UID) {
        window.location.replace("/");
        return;
      }
      setUser(u);
    });
  }, []);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/admin/stats", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { load(); }, [load]);

  if (!user) return null;

  if (!data) {
    return (
      <div style={{ minHeight: "100vh", background: "#f0f7f2", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'Hiragino Maru Gothic ProN',sans-serif", color: "#6f8d7a", fontSize: 14, padding: 24, textAlign: "center" }}>
        {error ? (
          <div>
            <div style={{ color: "#dc3c3d", marginBottom: 12 }}>読み込みに失敗しました：{error}</div>
            <button onClick={load} style={{ background: "#e8f5ec", color: "#3d6b4f", border: "none", borderRadius: 10, padding: "8px 16px", cursor: "pointer" }}>もう一度</button>
          </div>
        ) : "集計中…"}
      </div>
    );
  }

  return <Dashboard data={data} onReload={load} loading={loading} />;
}
