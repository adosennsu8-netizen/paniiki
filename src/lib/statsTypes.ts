// /api/admin/stats のレスポンス型（集計値のみ。個人を特定する情報は含めない）
export type DailyPoint = { date: string; active: number; signups: number; total: number };
export type WeekFlow = { week: string; retained: number; added: number; resurrected: number; churned: number; active: number };
export type Cohort = { week: string; size: number; rates: (number | null)[] };
export type FeatureUse = { key: string; users7: number; users30: number };

export type StatsResponse = {
  generatedAt: string;
  trackingSince: string | null; // 記録開始日（それ以前は投稿データからの推定）
  totals: {
    registered: number;
    activeToday: number;
    active7: number;
    active30: number;
    new7: number;
    new7Prev: number;
    active7Prev: number;
    oneAndDone: number; // 登録日しか使っていない人
  };
  segments: { active: number; cooling: number; dormant: number }; // 7日以内 / 8〜30日 / 31日以上
  daily: DailyPoint[];
  weekly: WeekFlow[];
  cohorts: Cohort[];
  features: FeatureUse[];
};
