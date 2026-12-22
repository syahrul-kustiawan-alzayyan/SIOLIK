"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, router } from "@inertiajs/react";
import { api, withPeriode } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { RoleBadge } from "@/components/RoleBadge";
import { SessionQrModal, type SessionQrData } from "@/components/SessionQrModal";
import { sortPengajar } from "@/lib/sort-pengajar";
import { cleanText, initials } from "@/lib/format";
import QRCode from "qrcode";

const STATUS_OPTIONS = [
  { value: "HADIR", label: "Hadir" },
  { value: "TIDAK_HADIR", label: "Tidak hadir" },
];

type CourseOption = {
  id: string;
  kode: string;
  nama: string;
  kelas: string[];
  jadwalHariIni: Array<{
    kelas: string;
    jamMulai: string;
    jamSelesai: string;
    labKode: string | null;
  }>;
  asistenCount: number;
  team: Array<{
    id: string;
    nama: string;
    email?: string | null;
    peran: "INSTRUKTUR" | "ASISTEN_DOSEN";
  }>;
};

type Member = {
  id: string;
  nama: string;
  email?: string | null;
  peran: "INSTRUKTUR" | "ASISTEN_DOSEN";
};

type SessionItem = {
  key: string;
  sesiId: string;
  mataKuliahId: string | null;
  mataKuliah: string;
  kelas: string;
  tanggal: string | null;
  pertemuanKe: number | null;
};

type CreateResult = SessionQrData & {
  date: string;
  pertemuanKe: number | null;
  ok: boolean;
};

type ValidationStatus = {
  validated: number;
  total: number;
  fullyValidated: boolean;
};

/**
 * Halaman khusus pembuatan sesi absensi. Dipisahkan dari halaman kelas agar
 * formulir tidak langsung tampil dan QR hasil generate muncul sebagai dialog.
 */
export default function InstrukturSessionNew({
  courseId,
  kelas,
}: {
  courseId: string;
  kelas: string;
}) {
  const [me, setMe] = useState<any>(null);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [history, setHistory] = useState<SessionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [date, setDate] = useState("");
  const [pertemuanKe, setPertemuanKe] = useState(1);
  const [materi, setMateri] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [qr, setQr] = useState<CreateResult | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [validation, setValidation] = useState<ValidationStatus | null>(null);
  const pertemuanInit = useRef(false);
  const redirectScheduled = useRef(false);

  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const baseHref = `/attendance/class/${courseId}/${encodeURIComponent(kelas)}`;
  const course = courses.find((c) => c.id === courseId) ?? null;
  const canCreate =
    me?.role === "INSTRUKTUR" || me?.role === "ADMIN_SYSTEM";

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const per = withPeriode({ limit: "500" });
      const query =
        "?" + new URLSearchParams(per as Record<string, string>).toString();
      const [m, cs, hs] = await Promise.all([
        api<{ user: any }>("/auth/me"),
        api<CourseOption[]>("/attendance/instruktur/courses"),
        api<SessionItem[]>("/attendance/instruktur/sessions" + query).catch(() => []),
      ]);
      setMe(m.user);
      setCourses(cs);
      setHistory(hs);
      setError("");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (me && !["INSTRUKTUR", "ADMIN_SYSTEM"].includes(me?.role)) {
      const role = me?.role;
      router.visit(role === "KAPRODI" ? "/kaprodi?denied=1" : "/dashboard?denied=1", { replace: true });
    }
  }, [me, router]);

  const classHistory = useMemo(() => {
    if (!course) return [];
    return history.filter(
      (h) =>
        h.kelas === kelas &&
        (h.mataKuliahId === course.id ||
          (!h.mataKuliahId && h.mataKuliah === course.nama)),
    );
  }, [history, course, kelas]);

  const nextPertemuan = useMemo(() => {
    const max = classHistory.reduce(
      (acc, h) => Math.max(acc, h.pertemuanKe ?? 0),
      0,
    );
    return max + 1;
  }, [classHistory]);

  useEffect(() => {
    if (pertemuanInit.current || loading || !course) return;
    setPertemuanKe(nextPertemuan);
    pertemuanInit.current = true;
  }, [loading, course, nextPertemuan]);

  // Pastikan instruktur yang login selalu ada di daftar tim.
  useEffect(() => {
    if (!course || !me) return;
    const teamMap = new Map<string, Member>();
    for (const t of course.team) {
      teamMap.set(t.id, { id: t.id, nama: t.nama, email: t.email, peran: t.peran });
    }
    if (me.id && !teamMap.has(me.id) && canCreate) {
      teamMap.set(me.id, {
        id: me.id,
        nama: me.nama,
        email: me.email,
        peran: "INSTRUKTUR",
      });
    }
    setMembers(sortPengajar([...teamMap.values()]));
  }, [course, me, canCreate]);

  const todaySchedule = course?.jadwalHariIni.find((j) => j.kelas === kelas);
  const hadirDraft = members.filter((m) => (drafts[m.id] || "HADIR") === "HADIR").length;
  const tidakDraft = members.length - hadirDraft;

  async function createSession() {
    if (!course || !kelas || !me) return;
    setSaving(true);
    setMsg(null);
    try {
      // Asisten dosen adalah data teks (bukan akun pengguna), jadi dicatat
      // dengan asistenNama (bukan userId) saat membuat sesi absensi.
      const records = members.map((m) => {
        const base: Record<string, string> = {
          status: drafts[m.id] || "HADIR",
        };
        if (m.peran === "ASISTEN_DOSEN") {
          base.asistenNama = m.nama;
        } else {
          base.userId = m.id;
        }
        return base;
      });
      const data = await api<CreateResult>("/attendance/instruktur/session", {
        method: "POST",
        body: {
          mataKuliahId: course.id,
          kelas,
          tanggal: date || today,
          pertemuanKe,
          materi: materi || null,
          records,
        },
      });
      const baseUrl = typeof window !== "undefined" ? window.location.origin : "";
      const validateUrl = `${baseUrl}/attendance/validate?token=${encodeURIComponent(
        data.qrToken,
      )}`;
      const dataUrl = await QRCode.toDataURL(validateUrl, {
        width: 320,
        margin: 2,
        color: { dark: "#071F4D", light: "#ffffff" },
      });
      setQr(data);
      setQrDataUrl(dataUrl);
      setValidation({ validated: 0, total: records.length, fullyValidated: false });
      setQrOpen(true);
    } catch (e: any) {
      setMsg({ type: "danger", text: e.message });
    } finally {
      setSaving(false);
    }
  }

  // Pantau validasi KM selama dialog QR terbuka. Setelah semua catatan
  // tervalidasi, kembali ke halaman kelas tempat tombol buat sesi ditekan.
  useEffect(() => {
    if (!qr || !qrOpen) return;
    let alive = true;
    let timer: number | undefined;

    const poll = async () => {
      try {
        const params = new URLSearchParams({ tanggal: qr.date });
        if (qr.pertemuanKe != null) params.set("pertemuanKe", String(qr.pertemuanKe));
        const status = await api<ValidationStatus>(
          `/attendance/instruktur/sessions/${qr.sesi.id}/status?${params.toString()}`,
        );
        if (!alive) return;
        setValidation(status);
        if (status.fullyValidated) {
          if (!redirectScheduled.current) {
            redirectScheduled.current = true;
            window.setTimeout(() => {
              if (alive) router.visit(`${baseHref}?validated=1`, { replace: true });
            }, 1400);
          }
          return;
        }
      } catch {
        /* jaringan sementara: coba lagi pada jadwal berikutnya */
      }
      if (alive) timer = window.setTimeout(poll, 5000);
    };

    timer = window.setTimeout(poll, 3500);
    return () => {
      alive = false;
      if (timer) window.clearTimeout(timer);
    };
  }, [qr, qrOpen, router, baseHref]);

  function closeQr() {
    setQrOpen(false);
    router.visit(`${baseHref}?created=1`);
  }

  if (loading) {
    return (
      <div className="instruktur-attendance class-page">
        <div className="class-page-skeleton">
          <div className="skeleton" style={{ height: 96, borderRadius: 14 }} />
          <div className="skeleton" style={{ height: 320, borderRadius: 14 }} />
        </div>
      </div>
    );
  }

  if (!course) {
    return (
      <div className="instruktur-attendance class-page">
        <div className="empty" style={{ padding: 48, textAlign: "center" }}>
          <Icon name="book" size={24} />
          <p className="empty-title">Kelas tidak ditemukan</p>
          <p className="empty-text">
            Kelas ini tidak termasuk mata kuliah yang Anda ampu pada periode berjalan.
          </p>
          <Link href="/attendance" className="btn btn-secondary" style={{ marginTop: 14 }}>
            <Icon name="chevron" size={14} /> Kembali ke daftar kelas
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="instruktur-attendance class-page">
      <nav className="class-breadcrumb" aria-label="Breadcrumb">
        <Link href="/attendance">Absensi Instruktur</Link>
        <Icon name="chevron" size={12} />
        <Link href={baseHref}>Kelas {kelas}</Link>
        <Icon name="chevron" size={12} />
        <span>Buat sesi</span>
      </nav>

      <div className="page-header">
        <div>
          <p className="hero-eyebrow class-eyebrow">Sesi absensi baru</p>
          <h1 className="page-title">Buat sesi absensi</h1>
          <p className="page-subtitle">
            {cleanText(course.nama)} · Kelas {kelas}
          </p>
        </div>
        <div className="page-actions">
          <Link href={baseHref} className="btn btn-secondary">
            <Icon name="chevron" size={14} /> Kembali ke kelas
          </Link>
        </div>
      </div>

      {msg && <div className={`alert alert-${msg.type}`}>{msg.text}</div>}
      {error && <div className="alert alert-danger">{error}</div>}

      {!canCreate ? (
        <div className="alert alert-warning">
          Hanya instruktur pengampu mata kuliah ini yang dapat membuat sesi absensi.
        </div>
      ) : (
        <section className="card class-form-card">
          <div className="card-head">
            <div>
              <h2 className="card-title">Detail pertemuan</h2>
              <p className="card-note">
                Tandai kehadiran tim pengajar, lalu buat QR untuk dipindai KM kelas.
              </p>
            </div>
            {todaySchedule && (
              <span className="badge badge-info">
                <Icon name="clock" size={12} /> {todaySchedule.jamMulai}–
                {todaySchedule.jamSelesai}
              </span>
            )}
          </div>

          <div className="class-form-grid">
            <div className="field">
              <label htmlFor="instruktur-date">Tanggal pertemuan</label>
              <input
                id="instruktur-date"
                type="date"
                className="input"
                value={date || today}
                max={today}
                onChange={(e) => setDate(e.target.value || today)}
              />
            </div>
            <div className="field">
              <label htmlFor="instruktur-pertemuan-ke">Pertemuan ke-</label>
              <input
                id="instruktur-pertemuan-ke"
                type="number"
                className="input"
                min="1"
                max="50"
                value={pertemuanKe}
                onChange={(e) =>
                  setPertemuanKe(Math.max(1, parseInt(e.target.value) || 1))
                }
              />
            </div>
          </div>
          <p className="field-hint class-form-hint">
            Pertemuan terisi otomatis dari sesi terakhir kelas ini. Ubah bila perlu
            mengoreksi sesi yang sudah ada.
          </p>

          {(date || today) === today &&
            (todaySchedule ? (
              <div className="class-form-schedule">
                <Icon name="calendar" size={14} />
                <span>
                  Jadwal hari ini {todaySchedule.jamMulai}-{todaySchedule.jamSelesai}
                  {todaySchedule.labKode ? ` · ${todaySchedule.labKode}` : ""}
                </span>
              </div>
            ) : (
              <div className="alert alert-warning class-form-warning">
                Tidak ada jadwal kelas ini hari ini. Pilih tanggal yang sesuai jadwal
                praktikum.
              </div>
            ))}

          <div className="field">
            <label htmlFor="instruktur-materi">Materi ajar</label>
            <textarea
              id="instruktur-materi"
              className="input"
              rows={3}
              value={materi}
              onChange={(e) => setMateri(e.target.value)}
              placeholder="Deskripsi materi atau tautan ke materi ajar"
            />
          </div>

          <div className="class-form-team">
            <div className="class-form-team-head">
              <h3>Tim pengajar</h3>
              <span>
                {hadirDraft} hadir · {tidakDraft} tidak hadir
              </span>
            </div>
            <div className="team-member-list">
              {members.map((m) => (
                <div key={m.id} className="team-member-row">
                  <span className="team-avatar" aria-hidden="true">
                    {initials(m.nama)}
                  </span>
                  <div className="team-member-info">
                    <strong>{m.nama}</strong>
                    <RoleBadge peran={m.peran} />
                  </div>
                  <select
                    className="input team-status-select"
                    aria-label={`Status ${m.nama}`}
                    value={drafts[m.id] || "HADIR"}
                    onChange={(e) =>
                      setDrafts((prev) => ({ ...prev, [m.id]: e.target.value }))
                    }
                  >
                    {STATUS_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>

          <button
            className="btn btn-full class-generate"
            onClick={createSession}
            disabled={saving || members.length === 0}
          >
            <Icon name="qr" size={15} />
            {saving ? "Membuat sesi…" : "Generate QR Code"}
          </button>
        </section>
      )}

      <SessionQrModal
        open={qrOpen}
        data={qr}
        dataUrl={qrDataUrl}
        onClose={closeQr}
        validation={validation}
        note="Biarkan halaman ini terbuka. Setelah KM memvalidasi, Anda akan kembali ke halaman kelas secara otomatis."
      />
    </div>
  );
}
