"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, withPeriode } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { Pagination } from "@/components/Pagination";
import { RoleBadge } from "@/components/RoleBadge";
import { urutanPeran } from "@/lib/sort-pengajar";
import InstrukturSessionCreate from "@/components/InstrukturSessionCreate";
import KaprodiAttendanceRecap from "@/components/KaprodiAttendanceRecap";
import { useRouter } from "next/navigation";
import { BarChart } from "@/components/charts/BarChart";
import { ChartCard } from "@/components/charts/ChartCard";
import { DonutGauge } from "@/components/charts/DonutGauge";
import { attendanceSegments } from "@/lib/dashboard-charts";

const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const STATUS_BADGE: Record<string, string> = {
  HADIR: "badge-success",
  TIDAK_HADIR: "badge-danger",
};

export default function AttendancePage() {
  const router = useRouter();
  const [me, setMe] = useState<any>(null);
  const [token, setToken] = useState("");
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [result, setResult] = useState<any>(null);
  const [list, setList] = useState<any[]>([]);
  const [today, setToday] = useState<any>(null);
  const [sessionToken, setSessionToken] = useState<any>(null);
  const [enrollSesi, setEnrollSesi] = useState<any>(null);
  const [enrollments, setEnrollments] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [pickUser, setPickUser] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(10);
  const [loading, setLoading] = useState(true);

  const isCoord = me && ["ADMIN_SYSTEM", "COORDINATOR"].includes(me?.role);
  const isInstruktur = me && ["INSTRUKTUR", "ASISTEN_DOSEN"].includes(me?.role);
  const isKaprodi = me && me?.role === "KAPRODI";
  const isDekan = me && me?.role === "DEKAN";

  // Mahasiswa (USER tanpa role INSTRUKTUR/ASISTEN_DOSEN) tidak boleh mengakses halaman ini.
  // Dekan memiliki tampilan rekap lintas prodi pada halaman ini (baca-saja).
  useEffect(() => {
    if (me && me?.role === "USER" && !isInstruktur) {
      router.replace("/dashboard?denied=1");
    }
  }, [me, isInstruktur, router]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const m = await api<{ user: any }>("/auth/me");
      setMe(m?.user);
      // Kaprodi dan dekan memakai panel rekap tersendiri; tidak perlu riwayat scan umum.
      if (m?.user?.role === "KAPRODI" || m?.user?.role === "DEKAN") {
        setLoading(false);
        return;
      }
      const historyParams = withPeriode({ limit: "500" });
      const attUrl =
        "/attendance" +
        (Object.keys(historyParams).length
          ? "?" + new URLSearchParams(historyParams as Record<string, string>).toString()
          : "");
      const history = await api<any[]>(attUrl);
      setList(history);
      if (["ADMIN_SYSTEM", "COORDINATOR", "LEADER"].includes(m?.user?.role)) {
        api<any>("/reports/today").then(setToday).catch(() => {});
      }
      if (["ADMIN_SYSTEM", "COORDINATOR"].includes(m?.user?.role)) {
        api<any[]>("/users?pageSize=100").then(setUsers).catch(() => {});
      }
    } catch (e: any) {
      setMsg({ type: "danger", text: e.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Muat ulang data saat periode diganti dari sidebar
  useEffect(() => {
    const handler = () => load();
    window.addEventListener("labops:periode-changed", handler);
    return () => window.removeEventListener("labops:periode-changed", handler);
  }, [load]);

  const historyTotalPages = Math.max(1, Math.ceil(list.length / historyPageSize));
  const currentHistoryPage = Math.min(historyPage, historyTotalPages);
  const visibleHistory = useMemo(
    () =>
      list.slice(
        (currentHistoryPage - 1) * historyPageSize,
        currentHistoryPage * historyPageSize,
      ),
    [list, currentHistoryPage, historyPageSize],
  );

  useEffect(() => {
    if (historyPage > historyTotalPages) setHistoryPage(historyTotalPages);
  }, [historyPage, historyTotalPages]);

  const historyByCourse = useMemo(() => {
    const map = new Map<string, { key: string; mataKuliah: string; kelas: string; lab: string | null; records: any[] }>();
    for (const a of visibleHistory) {
      const mk = a.sesi?.mataKuliah || "-";
      const kl = a.sesi?.kelas || "-";
      const key = `${mk}|${kl}`;
      if (!map.has(key)) {
        map.set(key, { key, mataKuliah: mk, kelas: kl, lab: a.lab?.kode ?? "-", records: [] });
      }
      map.get(key)!.records.push(a);
    }
    return Array.from(map.values())
      .map((group) => ({
        ...group,
        records: group.records.sort(
          (a, b) => urutanPeran(a.user?.peran) - urutanPeran(b.user?.peran),
        ),
      }))
      .sort((a, b) => a.mataKuliah.localeCompare(b.mataKuliah));
  }, [visibleHistory]);

  async function scan(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setResult(null);
    try {
      const data = await api<any>("/attendance/scan", { method: "POST", body: { qrToken: token.trim() } });
      setResult(data);
      setMsg({ type: "success", text: `Absensi tercatat: ${data.status.toLowerCase()}.` });
      setToken("");
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  async function makeToken(sesiId: string) {
    try {
      const data = await api<any>("/attendance/session-token", { method: "POST", body: { sesiId } });
      setSessionToken(data);
      setMsg({ type: "success", text: "Token QR sesi dibuat. Berlaku 15 menit." });
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  async function openEnrollments(sesi: any) {
    setEnrollSesi(sesi);
    try {
      const data = await api<any>(`/attendance/enrollments/${sesi.id}`);
      setEnrollments(data.enrolled || []);
      setUsers(data.users || []);
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  async function addEnrollment() {
    if (!pickUser || !enrollSesi) return;
    try {
      await api("/attendance/enrollments", { method: "POST", body: { sesiId: enrollSesi.id, userId: pickUser } });
      setPickUser("");
      const data = await api<any>(`/attendance/enrollments/${enrollSesi.id}`);
      setEnrollments(data.enrolled || []);
      setUsers(data.users || []);
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  async function removeEnrollment(id: string) {
    try {
      await api(`/attendance/enrollments/${id}`, { method: "DELETE" });
      setEnrollments((prev) => prev.filter((e) => e.id !== id));
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  // Dekan: tampilkan rekap kehadiran lintas prodi (baca-saja).
  if (isDekan) {
    const hadir = list.filter((a) => a.status === "HADIR").length;
    const total = list.length;
    const tidakHadir = Math.max(0, total - hadir);
    const rate = total ? Math.round((hadir / total) * 100) : 0;
    const segments = attendanceSegments({ hadir, tidakHadir });

    // Group by mata kuliah (computed inline, not via useMemo, to keep hooks
    // unconditional at the top level of the component).
    const byMk = (() => {
      const map = new Map<string, { kode: string; nama: string; hadir: number; total: number }>();
      for (const a of list) {
        const mk = a.sesi?.mataKuliah || "-";
        if (!map.has(mk)) map.set(mk, { kode: mk, nama: mk, hadir: 0, total: 0 });
        const cur = map.get(mk)!;
        cur.total += 1;
        if (a.status === "HADIR") cur.hadir += 1;
      }
      return Array.from(map.values()).map((m) => ({
        ...m,
        rate: m.total ? Math.round((m.hadir / m.total) * 100) : 0,
      }));
    })();

    return (
      <>
        <div className="page-header">
          <div>
            <h1 className="page-title">Rekap Absensi</h1>
            <p className="page-subtitle">
              Kehadiran instruktur dan asisten dosen di seluruh program studi (baca-saja).
            </p>
          </div>
        </div>

        <div className="ops-strip reveal">
          <div className="ops-stat">
            <span className="ops-stat-label">
              <Icon name="calendar" size={14} /> Total catatan
            </span>
            <span className="ops-stat-value">{total}</span>
            <span className="ops-stat-note">catatan kehadiran</span>
          </div>
          <div className="ops-stat">
            <span className="ops-stat-label">
              <Icon name="check" size={14} /> Hadir
            </span>
            <span className="ops-stat-value">{hadir}</span>
            <span className="ops-stat-note">{rate}% tingkat kehadiran</span>
          </div>
          <div className="ops-stat">
            <span className="ops-stat-label">
              <Icon name="alert" size={14} /> Tidak hadir
            </span>
            <span className="ops-stat-value">{tidakHadir}</span>
            <span className="ops-stat-note">{total ? Math.round((tidakHadir / total) * 100) : 0}%</span>
          </div>
          <div className="ops-stat">
            <span className="ops-stat-label">
              <Icon name="book" size={14} /> Mata kuliah
            </span>
            <span className="ops-stat-value">{byMk.length}</span>
            <span className="ops-stat-note">mata kuliah tercatat</span>
          </div>
        </div>

        <div className="chart-grid" style={{ marginBottom: 20 }}>
          <ChartCard title="Distribusi kehadiran" note="Perbandingan hadir dan tidak hadir lintas prodi.">
            <DonutGauge
              segments={segments}
              label="Status kehadiran"
              centerValue={String(total)}
              centerLabel="catatan"
            />
          </ChartCard>
          <ChartCard title="Kehadiran per mata kuliah" note="Tingkat kehadiran menurut mata kuliah.">
            <BarChart
              items={byMk.map((m) => ({ key: m.kode, label: m.kode, value: m.rate, valueLabel: `${m.rate}%`, color: m.rate < 80 ? "var(--signal)" : "var(--ok)" }))}
              label="Tingkat kehadiran per mata kuliah"
              max={100}
            />
          </ChartCard>
        </div>

        <div className="card reveal reveal-2">
          <div className="card-head">
            <div>
              <h2 className="card-title">Riwayat Kehadiran</h2>
              <p className="card-note">Semua catatan kehadiran instruktur dan asisten dosen (baca-saja).</p>
            </div>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Mata kuliah</th>
                  <th>Kelas</th>
                  <th>Pengajar</th>
                  <th>Peran</th>
                  <th>Tanggal</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {visibleHistory.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <div className="empty" style={{ padding: 24 }}>
                        <Icon name="calendar" size={24} />
                        <p className="empty-title">Belum ada catatan kehadiran</p>
                        <p className="empty-text">Data akan tampil setelah instruktur mencatat pertemuan.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  visibleHistory.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <span className="badge badge-muted mono">{a.sesi?.mataKuliah || "-"}</span>
                      </td>
                      <td className="num">{a.sesi?.kelas || "-"}</td>
                      <td>{a.user?.nama || "-"}</td>
                      <td>
                        <RoleBadge peran={a.user?.peran || a.user?.role || ""} />
                      </td>
                      <td className="num">{a.tanggal ? new Date(a.tanggal).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" }) : "-"}</td>
                      <td>
                        <span className={`badge ${a.status === "HADIR" ? "badge-success" : "badge-danger"}`}>
                          {a.status === "HADIR" ? "Hadir" : "Tidak hadir"}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {!loading && visibleHistory.length > historyPageSize && (
          <Pagination
            total={list.length}
            page={currentHistoryPage}
            pageSize={historyPageSize}
            onChange={(nextPage, nextSize) => {
              setHistoryPage(nextPage);
              setHistoryPageSize(nextSize);
            }}
          />
        )}
      </>
    );
  }

  // Kaprodi: tampilkan rekap absensi instruktur per mata kuliah prodi.
  if (isKaprodi) {
    return <KaprodiAttendanceRecap />;
  }

  // Instruktur: tampilkan dashboard instruktur penuh
  if (isInstruktur) {
    return <InstrukturSessionCreate />;
  }

  // Admin / Koordinator: tampilkan form scan QR + sesi hari ini
  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Absensi</h1>
          <p className="page-subtitle">
            Buka QR per sesi, kelola peserta, dan koreksi kehadiran dengan alasan tercatat.
          </p>
        </div>
      </div>

      {msg && <div className={`alert alert-${msg.type}`}>{msg.text}</div>}

      <div className="split-even">
        <div className="card">
          <h2 className="card-title">Scan kehadiran</h2>
          <p className="card-note" style={{ marginBottom: 12 }}>
            Masukkan token dari QR sesi yang ditampilkan koordinator. Absensi hanya berlaku bagi peserta terdaftar.
          </p>
          <form onSubmit={scan} className="form-grid">
            <div className="field">
              <label htmlFor="qr">Token QR sesi</label>
              <input
                id="qr"
                className="input"
                placeholder="mis. 8fK2pQ9xLmA"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                style={{ fontFamily: "var(--font-mono)" }}
                required
              />
            </div>
            <button className="btn" type="submit">
              <Icon name="qr" size={16} /> Catat kehadiran
            </button>
          </form>
          {result && (
            <div className="alert alert-success" style={{ marginTop: 12 }}>
              <strong>{result.session?.mataKuliah}</strong> · kelas {result.session?.kelas}
              <div style={{ marginTop: 3 }}>
                {result.session?.jamMulai}–{result.session?.jamSelesai} · status <strong>{result.status}</strong>
              </div>
            </div>
          )}
          {sessionToken && (
            <div className="panel" style={{ marginTop: 14 }}>
              <div className="card-note" style={{ marginBottom: 6 }}>
                QR sesi aktif · {sessionToken.sesi?.mataKuliah} ({sessionToken.sesi?.kelas})
              </div>
              <div style={{ fontFamily: "var(--font-mono)", fontSize: 18, letterSpacing: ".04em", wordBreak: "break-all" }}>
                {sessionToken.token}
              </div>
              <div className="field-hint" style={{ marginTop: 6 }}>
                Berlaku sampai {new Date(sessionToken.expiresAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}.
                Tampilkan token ini di layar lab.
              </div>
            </div>
          )}
        </div>

        <div className="card card-flush">
          <div className="card-head">
            <div>
              <h2 className="card-title">Sesi hari ini</h2>
              <p className="card-note">{today ? `${today.sessionsToday} sesi · ${today.attendanceToday} absensi tercatat` : "Memuat…"}</p>
            </div>
          </div>
          <div className="popover-list" style={{ maxHeight: 360 }}>
            {!today ? (
              <div style={{ padding: 20 }}>
                {[0, 1, 2].map((i) => (
                  <div key={i} className="skeleton" style={{ height: 40, marginBottom: 10 }} />
                ))}
              </div>
            ) : today.sessionsToday === 0 ? (
              <div className="empty">
                <Icon name="calendar" size={22} />
                <p className="empty-title">Tidak ada sesi hari ini</p>
                <p className="empty-text">QR sesi hanya dapat dibuat saat hari pelaksanaan.</p>
              </div>
            ) : (
              today.sessions.map((s: any) => (
                <div key={s.id} className="notif" style={{ cursor: "default" }}>
                  <div className="session-item">
                    <div className="session-main">
                      <strong>{s.mataKuliah}</strong>
                      <div className="notif-meta">
                        <span>
                          {s.lab?.kode} · {s.jamMulai}–{s.jamSelesai}
                        </span>
                        <span>kelas {s.kelas}</span>
                      </div>
                    </div>
                    {isCoord && (
                      <div className="session-actions">
                        <button className="btn btn-sm" onClick={() => makeToken(s.id)}>
                          <Icon name="qr" size={13} /> QR
                        </button>
                        <button className="btn btn-secondary btn-sm" onClick={() => openEnrollments(s)}>
                          Peserta
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {enrollSesi && (
        <div className="panel reveal">
          <div className="card-head">
            <div>
              <h3 className="panel-title" style={{ margin: 0 }}>
                Peserta · {enrollSesi.mataKuliah} ({enrollSesi.kelas})
              </h3>
              <p className="card-note">{enrollments.length} mahasiswa terdaftar. Hanya mereka yang dapat absen.</p>
            </div>
            <button className="icon-btn" onClick={() => setEnrollSesi(null)} aria-label="Tutup">
              <Icon name="close" size={16} />
            </button>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            <select className="input" style={{ maxWidth: 320 }} value={pickUser} onChange={(e) => setPickUser(e.target.value)}>
              <option value="">Pilih mahasiswa…</option>
              {users
                .filter((u) => !enrollments.some((e) => e.user?.id === u.id))
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nama} - {u.email}
                  </option>
                ))}
            </select>
            <button className="btn" onClick={addEnrollment} disabled={!pickUser}>
              <Icon name="plus" size={15} /> Tambah peserta
            </button>
          </div>

          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Nama</th>
                  <th>Email</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {enrollments.map((e) => (
                  <tr key={e.id}>
                    <td>{e.user?.nama}</td>
                    <td>{e.user?.email}</td>
                    <td style={{ textAlign: "right" }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => removeEnrollment(e.id)}>
                        Keluarkan
                      </button>
                    </td>
                  </tr>
                ))}
                {enrollments.length === 0 && (
                  <tr>
                    <td colSpan={3}>
                      <div className="empty" style={{ padding: 20 }}>
                        <p className="empty-text">Belum ada peserta terdaftar.</p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div style={{ margin: "22px 0 10px", display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
        <h2 className="section-title" style={{ fontSize: 17 }}>
          Riwayat absensi
        </h2>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setHistoryOpen(!historyOpen)}
        >
          <Icon name={historyOpen ? "close" : "attendance"} size={13} />
          {historyOpen ? "Sembunyikan" : "Tampilkan"} riwayat
        </button>
        <span className="badge badge-plain">{list.length} catatan</span>
      </div>

      {historyOpen && (
        <>
          <div className="table-wrap">
          {loading ? (
            <table className="table">
              <thead>
                <tr>
                  <th>Mata kuliah</th>
                  <th>Kelas</th>
                  <th>Lab</th>
                  <th>Waktu</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td colSpan={5}>
                    <div className="skeleton" style={{ height: 28 }} />
                  </td>
                </tr>
              </tbody>
            </table>
          ) : list.length === 0 ? (
            <div className="empty">
              <Icon name="attendance" size={24} />
              <p className="empty-title">Belum ada absensi</p>
              <p className="empty-text">Catatan kehadiran akan muncul setelah QR sesi dipindai.</p>
            </div>
          ) : (
            <>
              {historyByCourse.map((group) => (
                <div key={group.key} className="card card-flush" style={{ marginBottom: 12 }}>
                  <div className="card-head">
                    <div>
                      <h3 className="card-title" style={{ margin: 0, fontSize: 15 }}>
                        {group.mataKuliah} <span className="badge badge-plain" style={{ marginLeft: 8 }}>{group.kelas}</span>
                      </h3>
                      <p className="card-note">{group.records.length} catatan · Lab {group.lab}</p>
                    </div>
                  </div>
                  <table className="table" style={{ marginTop: 8 }}>
                    <thead>
                      <tr>
                        <th>Pengguna</th>
                        <th>Waktu</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.records.map((a) => (
                        <tr key={a.id}>
                          <td>
                            <span className="attendance-person">
                              <span>{a.user?.nama}</span>
                              {a.user?.peran && (
                                <RoleBadge peran={a.user.peran} />
                              )}
                            </span>
                          </td>
                          <td className="num">
                            {new Date(a.scannedAt).toLocaleString("id-ID", {
                              day: "2-digit",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </td>
                          <td>
                            <span className={`badge ${STATUS_BADGE[a.status] || "badge-muted"}`}>
                              {a.status.replace("_", " ").toLowerCase()}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </>
          )}
          </div>
          {!loading && list.length > historyPageSize && (
            <Pagination
              total={list.length}
              page={currentHistoryPage}
              pageSize={historyPageSize}
              onChange={(nextPage, nextSize) => {
                setHistoryPage(nextPage);
                setHistoryPageSize(nextSize);
              }}
              className="attendance-history-pagination"
            />
          )}
        </>
      )}
    </>
  );
}
