"use client";

import { useCallback, useEffect, useState } from "react";
import { Link } from "@inertiajs/react";
import { api, withPeriode } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { loadDekanRecap, type DekanRecapData, hadirRate } from "@/lib/dekan-recap";

export default function DekanDashboardPage() {
  const [recap, setRecap] = useState<DekanRecapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setMsg(null);
    try {
      const per = withPeriode({});
      const data = await loadDekanRecap(per.periodeId).catch(() => null);
      setRecap(data);
    } catch (e: any) {
      setMsg(e?.message || "Tidak dapat memuat data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (!recap) {
    return (
      <>
        <h1 className="page-title">Rekap Kehadiran</h1>
        <p>Sedang memuat ringkasan kehadiran...</p>
      </>
    );
  }

  const sc = recap.summary;
  const gt = sc.total || 0;
  const gh = sc.hadir || 0;
  const gr = gt ? Math.round((gh / gt) * 100) : 0;

  return (
    <>
      <h1 className="page-title">Rekap Kehadiran</h1>
      <p>Total: {sc.total} · Hadir: {gh} · Tingkat: {hadirRate(gt, gh)}%</p>
    </>
  );
}