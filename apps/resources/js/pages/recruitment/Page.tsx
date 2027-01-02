"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { api, fileUrl, uploadFile, withPeriode, getSelectedPeriodeId } from "@/lib/api";
import { downloadExcel } from "@/lib/export";
import { Icon } from "@/components/Icon";
import { Pagination } from "@/components/Pagination";
import { Modal, useConfirm } from "@/components/Modal";
import { fmtDate } from "@/lib/format";

const STATUS = ["PROSES", "DITERIMA", "DITOLAK"] as const;
const STATUS_LABEL: Record<string, string> = {
  PROSES: "Proses",
  DITERIMA: "Diterima",
  DITOLAK: "Ditolak",
  DIBUKA: "Dibuka",
  DITUTUP: "Ditutup",
};
const STATUS_BADGE: Record<string, string> = {
  PROSES: "badge-info",
  DITERIMA: "badge-success",
  DITOLAK: "badge-danger",
  DIBUKA: "badge-success",
  DITUTUP: "badge-muted",
};

const EMPTY_PERIOD = { tipe: "ASISTEN_DOSEN", mataKuliah: "", kuota: 3, persyaratan: "", tenggat: "" };
const EMPTY_APPLY = { periodId: "", mataKuliahDilamar: "", motivasi: "", nilai: "", ketersediaan: "", cvUrl: "", transkripUrl: "" };

const APPLICANT_TYPE: Record<string, string> = {
  INSTRUKTUR: "Instruktur",
  ASISTEN_DOSEN: "Asisten Dosen",
};

function applicantName(a: any) {
  return a.pelamar?.nama || a.namaLengkap || "Pelamar";
}

function applicantEmail(a: any) {
  return a.pelamar?.email || a.emailKontak || "-";
}

function applicantTypeLabel(a: any) {
  return a.pelamarId ? "Akun kampus" : APPLICANT_TYPE[a.tipe] || "Publik";
}

type ApplicationTableProps = {
  items: any[];
  onDecide: (a: any) => void;
  onDetail: (a: any) => void;
};

function ApplicationTable({ items, onDecide, onDetail }: ApplicationTableProps) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const visible = useMemo(
    () => items.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [items, currentPage, pageSize]
  );

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  useEffect(() => {
    setPage(1);
  }, [items]);

  return (
    <Fragment>
      <div className="table-wrap app-table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Pelamar</th>
              <th>NIM</th>
              <th>Status</th>
              <th>Berkas</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((a) => (
              <tr key={a.id} className="staff-sesi-row">
                <td>
                  <div className="app-applicant-name">{applicantName(a)}</div>
                  <div className="app-applicant-email">{applicantEmail(a)}</div>
                  <div className="app-applicant-meta">
                    <span className={`badge ${a.pelamarId ? "badge-info" : "badge-warning"}`}>
                      {applicantTypeLabel(a)}
                    </span>
                    {a.gelar && <span>{a.gelar}</span>}
                    {a.noWhatsapp && <span className="num">WA {a.noWhatsapp}</span>}
                  </div>
                </td>
                <td className="num">{a.nim || "-"}</td>
                <td>
                  <span className={`badge ${STATUS_BADGE[a.status] || "badge-muted"}`}>{STATUS_LABEL[a.status] || a.status}</span>
                </td>
                <td>
                  <div className="app-file-links">
                    {a.suratLamaranUrl ? (
                      <a className="app-file-link" href={fileUrl(a.suratLamaranUrl)} target="_blank" rel="noreferrer">
                        <Icon name="external" size={12} /> Surat lamaran
                      </a>
                    ) : (
                      <span className="app-file-missing">Surat lamaran -</span>
                    )}
                    {a.cvUrl ? (
                      <a className="app-file-link" href={fileUrl(a.cvUrl)} target="_blank" rel="noreferrer">
                        <Icon name="external" size={12} /> CV
                      </a>
                    ) : (
                      <span className="app-file-missing">CV -</span>
                    )}
                    {a.transkripUrl ? (
                      <a className="app-file-link" href={fileUrl(a.transkripUrl)} target="_blank" rel="noreferrer">
                        <Icon name="external" size={12} /> Transkrip nilai
                      </a>
                    ) : (
                      <span className="app-file-missing">Transkrip -</span>
                    )}
                  </div>
                </td>
                <td>
                  <div className="table-actions">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onDetail(a)}>
                      Detail
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onDecide(a)}>
                      Ubah status
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {items.length > pageSize && (
        <Pagination
          total={items.length}
          page={currentPage}
          pageSize={pageSize}
          onChange={(nextPage, nextSize) => {
            setPage(nextPage);
            setPageSize(nextSize);
          }}
        />
      )}
    </Fragment>
  );
}

type RecruitmentGroup = {
  id: string;
  posisi: string;
  mataKuliah: string;
  status: string;
  kuota: number;
  tenggat: string | null;
  items: any[];
  counts: { PROSES: number; DITERIMA: number; DITOLAK: number };
};

/** Halaman manajemen rekrutmen: periode lamaran, data pelamar, dan keputusan seleksi. */
export default function RecruitmentPage() {
  const [periods, setPeriods] = useState<any[]>([]);
  const [courses, setCourses] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [mine, setMine] = useState<any[]>([]);
  const [me, setMe] = useState<any>(null);
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [tab, setTab] = useState<"periods" | "apply" | "mine" | "manage" | "applications">("periods");
  const [periodForm, setPeriodForm] = useState<any>(EMPTY_PERIOD);
  const [applyForm, setApplyForm] = useState<any>(EMPTY_APPLY);
  const [statusApp, setStatusApp] = useState<any>(null);
  const [detailApp, setDetailApp] = useState<any>(null);
  const [appQuery, setAppQuery] = useState("");
  const [appStatus, setAppStatus] = useState("SEMUA");
  const [selectedPeriodId, setSelectedPeriodId] = useState<string | null>(null);
  const [statusVal, setStatusVal] = useState<(typeof STATUS)[number]>("PROSES");
  const [catatan, setCatatan] = useState("");
  const [editPeriodId, setEditPeriodId] = useState<string | null>(null);
  const [editPeriodOpen, setEditPeriodOpen] = useState(false);
  const [editPeriodForm, setEditPeriodForm] = useState<any>({ tipe: "", mataKuliah: "", kuota: "", persyaratan: "", tenggat: "", status: "" });
  const [uploading, setUploading] = useState("");
  const [loading, setLoading] = useState(true);
  const { confirm, dialog: confirmDialog } = useConfirm();

  const isCoord = me && ["COORDINATOR", "ADMIN_SYSTEM"].includes(me.role);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // Data rekrutmen mengikuti periode akademik yang dipilih di sidebar.
      const params = new URLSearchParams(withPeriode({}) as Record<string, string>);
      const query = params.toString();
      const suffix = query ? `?${query}` : "";
      const [p, m] = await Promise.all([api<any[]>(`/recruitment/periods${suffix}`), api<{ user: any }>("/auth/me")]);
      setPeriods(p);
      setMe(m.user);
      const mineRes = await api<any[]>("/recruitment/applications/mine").catch(() => []);
      setMine(mineRes);
      if (["COORDINATOR", "ADMIN_SYSTEM", "KAPRODI"].includes(m.user.role)) {
        setApplications(await api<any[]>(`/recruitment/applications${suffix}`).catch(() => []));
      }
      // Pilihan mata kuliah untuk membuka lowongan diambil dari data mata kuliah.
      if (["COORDINATOR", "ADMIN_SYSTEM"].includes(m.user.role)) {
        setCourses(await api<any[]>(`/courses${suffix}`).catch(() => []));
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

  // Muat ulang rekrutmen saat periode diganti dari sidebar
  useEffect(() => {
    const handler = () => load();
    window.addEventListener("labops:periode-changed", handler);
    return () => window.removeEventListener("labops:periode-changed", handler);
  }, [load]);

  // Tautan langsung: ?tab=kelola membuka menu lowongan, ?tab=lamaran membuka antrean lamaran.
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("tab");
    if (isCoord) {
      setTab(requested === "lamaran" || requested === "applications" ? "applications" : "manage");
      return;
    }
    if (requested === "kelola" || requested === "manage") setTab("manage");
    else if (requested === "lama" || requested === "mine") setTab("mine");
    else if (requested === "lamar" || requested === "apply") setTab("apply");
  }, [isCoord]);

  const openPeriods = useMemo(() => periods.filter((p) => p.status === "DIBUKA" && new Date(p.tenggat) >= new Date(new Date().toDateString())), [periods]);
  const pendingApps = applications.filter((a) => a.status === "PROSES");

  /** Satu kartu per periode rekrutmen; lamaran dikelompokkan berdasarkan periodId. */
  const periodGroups = useMemo<RecruitmentGroup[]>(() => {
    const map = new Map<string, RecruitmentGroup>();
    for (const p of periods) {
      map.set(p.id, {
        id: p.id,
        posisi: p.posisi || "-",
        mataKuliah: p.mataKuliah || "-",
        status: p.status || "DITUTUP",
        kuota: Number(p.kuota) || 0,
        tenggat: p.tenggat || null,
        items: [],
        counts: { PROSES: 0, DITERIMA: 0, DITOLAK: 0 },
      });
    }
    for (const a of applications) {
      if (!a.periodId) continue;
      let group = map.get(a.periodId);
      if (!group) {
        group = {
          id: a.periodId,
          posisi: a.period?.posisi || "-",
          mataKuliah: a.mataKuliahDilamar || a.period?.mataKuliah || "-",
          status: "-",
          kuota: 0,
          tenggat: null,
          items: [],
          counts: { PROSES: 0, DITERIMA: 0, DITOLAK: 0 },
        };
        map.set(a.periodId, group);
      }
      group.items.push(a);
      if (a.status in group.counts) group.counts[a.status as keyof RecruitmentGroup["counts"]] += 1;
    }
    const list = [...map.values()];
    for (const g of list) {
      g.items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    return list.sort((a, b) => {
      const openA = a.status === "DIBUKA" ? 0 : 1;
      const openB = b.status === "DIBUKA" ? 0 : 1;
      if (openA !== openB) return openA - openB;
      return a.mataKuliah.localeCompare(b.mataKuliah);
    });
  }, [periods, applications]);

  const selectedGroup = useMemo(
    () => (selectedPeriodId ? periodGroups.find((g) => g.id === selectedPeriodId) || null : null),
    [periodGroups, selectedPeriodId]
  );

  const periodApplications = useMemo(() => (selectedGroup ? selectedGroup.items : []), [selectedGroup]);

  /** Pencarian dan filter status dipakai koordinator untuk menyusutkan antrean. */
  const filteredApplications = useMemo(() => {
    const q = appQuery.trim().toLowerCase();
    return periodApplications.filter((a) => {
      if (appStatus !== "SEMUA" && a.status !== appStatus) return false;
      if (!q) return true;
      return [
        applicantName(a),
        applicantEmail(a),
        a.nim,
        a.mataKuliahDilamar,
        a.period?.mataKuliah,
        a.period?.posisi,
        a.catatanPenilaian,
      ].some((value) => String(value || "").toLowerCase().includes(q));
    });
  }, [periodApplications, appQuery, appStatus]);

  // Kembali ke daftar kartu bila rekrutmen yang dibuka tidak lagi tersedia.
  useEffect(() => {
    if (selectedPeriodId && !loading && !selectedGroup) setSelectedPeriodId(null);
  }, [selectedPeriodId, loading, selectedGroup]);

  function openRecruitment(group: RecruitmentGroup) {
    setAppQuery("");
    setAppStatus("SEMUA");
    setSelectedPeriodId(group.id);
  }

  function closeRecruitment() {
    setAppQuery("");
    setAppStatus("SEMUA");
    setSelectedPeriodId(null);
  }

  function exportApplications(g: RecruitmentGroup) {
    const rows = g.items.map((a) => ({
      "Nama Pelamar": applicantName(a),
      Email: applicantEmail(a),
      NIM: a.nim || "",
      "Jenis Pelamar": a.pelamarId ? "Akun kampus" : APPLICANT_TYPE[a.tipe] || "Publik",
      Gelar: a.gelar || "",
      "No. WhatsApp": a.noWhatsapp || "",
      "Mata Kuliah": a.mataKuliahDilamar || "",
      Nilai: a.nilai != null ? a.nilai : "",
      "Ketersediaan Waktu": a.ketersediaan || "",
      Status: STATUS_LABEL[a.status] || a.status,
      "Catatan Penilaian": a.catatanPenilaian || "",
      "Surat Lamaran": a.suratLamaranUrl ? fileUrl(a.suratLamaranUrl) : "",
      CV: a.cvUrl ? fileUrl(a.cvUrl) : "",
      "Transkrip Nilai": a.transkripUrl ? fileUrl(a.transkripUrl) : "",
      Tanggal: new Date(a.createdAt).toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
    }));
    const safeMk = String(g.mataKuliah).replace(/[^\w\s-]/gi, "_").trim();
    void downloadExcel(`lamaran-${safeMk}.xlsx`, rows, {
      title: `Lamaran Asisten - ${g.mataKuliah}`,
      subtitle: `${rows.length} pelamar · diunduh ${new Date().toLocaleDateString("id-ID")}`,
      columns: [
        { key: "Nama Pelamar", header: "Nama Pelamar", width: 28 },
        { key: "Email", header: "Email", width: 30 },
        { key: "NIM", header: "NIM", width: 16 },
        { key: "Jenis Pelamar", header: "Jenis Pelamar", width: 16 },
        { key: "Gelar", header: "Gelar", width: 14 },
        { key: "No. WhatsApp", header: "No. WhatsApp", width: 16 },
        { key: "Mata Kuliah", header: "Mata Kuliah", width: 26 },
        { key: "Nilai", header: "Nilai", width: 9 },
        { key: "Ketersediaan Waktu", header: "Ketersediaan Waktu", width: 30 },
        { key: "Status", header: "Status", width: 12 },
        { key: "Catatan Penilaian", header: "Catatan Penilaian", width: 36 },
        { key: "Surat Lamaran", header: "Surat Lamaran", width: 46, link: true },
        { key: "CV", header: "CV", width: 46, link: true },
        { key: "Transkrip Nilai", header: "Transkrip Nilai", width: 46, link: true },
        { key: "Tanggal", header: "Tanggal", width: 14 },
      ],
    });
  }

  // Opsi dropdown mata kuliah: unik per nama, diurutkan alfabetis.
  const courseOptions = useMemo(() => {
    const seen = new Set<string>();
    return courses
      .filter((c) => {
        if (!c?.nama || seen.has(c.nama)) return false;
        seen.add(c.nama);
        return true;
      })
      .sort((a, b) => String(a.nama).localeCompare(String(b.nama)));
  }, [courses]);

  function pickPeriod(periodId: string) {
    const p = periods.find((x) => x.id === periodId);
    setApplyForm((prev: any) => ({ ...prev, periodId, mataKuliahDilamar: p?.mataKuliah || prev.mataKuliahDilamar }));
  }

  async function createPeriod(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      await api("/recruitment/periods", {
        method: "POST",
        body: { ...periodForm, kuota: Number(periodForm.kuota), periodeId: getSelectedPeriodeId() || undefined },
      });
      setMsg({ type: "success", text: "Periode rekrutmen dibuka." });
      setPeriodForm(EMPTY_PERIOD);
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  function openEditPeriod(p: any) {
    setEditPeriodId(p.id);
    setEditPeriodForm({
      tipe: p.tipe || "",
      mataKuliah: p.mataKuliah || "",
      kuota: String(p.kuota || ""),
      persyaratan: p.persyaratan || "",
      tenggat: p.tenggat ? new Date(p.tenggat).toISOString().split("T")[0] : "",
      status: p.status || "",
    });
    setEditPeriodOpen(true);
  }

  async function saveEditPeriod() {
    if (!editPeriodId) return;
    try {
      await api(`/recruitment/periods/${editPeriodId}`, {
        method: "PATCH",
        body: {
          tipe: editPeriodForm.tipe || undefined,
          mataKuliah: editPeriodForm.mataKuliah || undefined,
          kuota: editPeriodForm.kuota ? Number(editPeriodForm.kuota) : undefined,
          persyaratan: editPeriodForm.persyaratan || undefined,
          tenggat: editPeriodForm.tenggat || undefined,
          status: editPeriodForm.status || undefined,
        },
      });
      setMsg({ type: "success", text: "Periode rekrutmen diperbarui." });
      setEditPeriodOpen(false);
      setEditPeriodId(null);
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  async function apply(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      const body: any = { ...applyForm };
      if (body.nilai) body.nilai = Number(body.nilai);
      if (!body.cvUrl) delete body.cvUrl;
      if (!body.transkripUrl) delete body.transkripUrl;
      await api("/recruitment/applications", { method: "POST", body });
      setMsg({ type: "success", text: "Lamaran terkirim. Pantau statusnya di tab Lamaran Saya." });
      setApplyForm(EMPTY_APPLY);
      setTab("mine");
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  async function onFile(kind: "cvUrl" | "transkripUrl", e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(kind);
    setMsg(null);
    try {
      const res = await uploadFile(file);
      setApplyForm((prev: any) => ({ ...prev, [kind]: res.url }));
      setMsg({ type: "success", text: "Berkas terunggah." });
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    } finally {
      setUploading("");
      e.target.value = "";
    }
  }

  async function saveStatus() {
    if (!statusApp) return;
    try {
      await api(`/recruitment/applications/${statusApp.id}/status`, { method: "PATCH", body: { status: statusVal, catatan } });
      setMsg({ type: "success", text: `Status lamaran ${applicantName(statusApp)} diperbarui.` });
      setStatusApp(null);
      setCatatan("");
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  async function closePeriod(p: any) {
    const ok = await confirm({
      title: "Tutup periode rekrutmen",
      message: `Tutup periode ${p.posisi} - ${p.mataKuliah}? Lamaran yang masih diproses tetap dapat dikaji.`,
      confirmLabel: "Tutup periode",
    });
    if (!ok) return;
    try {
      await api(`/recruitment/periods/${p.id}/close`, { method: "PATCH" });
      setMsg({ type: "success", text: "Periode ditutup." });
      load();
    } catch (err: any) {
      setMsg({ type: "danger", text: err.message });
    }
  }

  return (
    <>
      <div className="page-header">
        <div>
          <p className="hero-eyebrow">Manajemen pengajar</p>
          <h1 className="page-title">Rekrutmen Asisten</h1>
          <p className="page-subtitle">Periode, lamaran, dan tahapan seleksi instruktur serta asisten dosen.</p>
        </div>
      </div>

      {msg && (
        <div className={`alert alert-${msg.type}`} role="status">
          {msg.text}
        </div>
      )}

      <div className="ops-strip reveal">
        <div className="ops-stat">
          <span className="ops-stat-label">
            <Icon name="recruitment" size={14} /> Periode dibuka
          </span>
          <span className="ops-stat-value">{openPeriods.length}</span>
          <span className="ops-stat-note">dari {periods.length} periode</span>
        </div>
        {isCoord ? (
          <>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <Icon name="users" size={14} /> Total pelamar
              </span>
              <span className="ops-stat-value">{periods.reduce((sum, p) => sum + (p._count?.applications || 0), 0)}</span>
              <span className="ops-stat-note">seluruh periode</span>
            </div>
            <div className={`ops-stat ${pendingApps.length ? "is-alert" : ""}`}>
              <span className="ops-stat-label">
                <Icon name="clock" size={14} /> Perlu diproses
              </span>
              <span className="ops-stat-value">{pendingApps.length}</span>
              <span className="ops-stat-note">lamaran menunggu keputusan</span>
            </div>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <Icon name="check" size={14} /> Diterima
              </span>
              <span className="ops-stat-value">{applications.filter((a) => a.status === "DITERIMA").length}</span>
              <span className="ops-stat-note">dari {applications.length} lamaran</span>
            </div>
          </>
        ) : (
          <>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <Icon name="users" size={14} /> Lamaran saya
              </span>
              <span className="ops-stat-value">{mine.length}</span>
              <span className="ops-stat-note">periode berjalan</span>
            </div>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <Icon name="check" size={14} /> Sudah final
              </span>
              <span className="ops-stat-value">
                {mine.filter((a) => ["DITERIMA", "DITOLAK"].includes(a.status)).length}
              </span>
              <span className="ops-stat-note">diterima atau ditolak</span>
            </div>
            <div className="ops-stat">
              <span className="ops-stat-label">
                <Icon name="clock" size={14} /> Periode tutup
              </span>
              <span className="ops-stat-value">{periods.filter((p) => p.status !== "DIBUKA").length}</span>
              <span className="ops-stat-note">tidak menerima lamaran</span>
            </div>
          </>
        )}
      </div>

      <div className="chip-row" style={{ marginBottom: 16 }}>
        {isCoord ? (
          <>
            <button
              key="manage"
              type="button"
              className={`chip ${tab === "manage" ? "is-active" : ""}`}
              onClick={() => setTab("manage")}
            >
              Kelola Buka Rekrutmen
            </button>
            <button
              key="applications"
              type="button"
              className={`chip ${tab === "applications" ? "is-active" : ""}`}
              onClick={() => {
                setSelectedPeriodId(null);
                setAppQuery("");
                setAppStatus("SEMUA");
                setTab("applications");
              }}
            >
              Kelola Lamaran
              <span className="chip-count">{applications.length}</span>
            </button>
          </>
        ) : (
          [
            ["periods", "Periode"],
            ["apply", "Lamar"],
            ["mine", "Lamaran saya"],
          ].map(([value, label]) => (
            <button key={value} type="button" className={`chip ${tab === value ? "is-active" : ""}`} onClick={() => setTab(value as any)}>
              {label}
            </button>
          ))
        )}
      </div>

      {!isCoord && tab === "periods" && (
        <div className="rec-grid">
          {loading ? (
            <div className="card">
              <div className="skeleton" style={{ width: "40%" }} />
              <div className="skeleton" style={{ width: "80%", marginTop: 10 }} />
            </div>
          ) : periods.length === 0 ? (
            <div className="card">
              <div className="empty">
                <Icon name="recruitment" size={24} />
                <p className="empty-title">Belum ada periode rekrutmen</p>
                <p className="empty-text">Koordinator dapat membuka periode baru dari menu Kelola Buka Rekrutmen.</p>
              </div>
            </div>
          ) : (
            periods.map((p) => {
              const closed = p.status !== "DIBUKA";
              const remaining = Math.ceil((new Date(p.tenggat).getTime() - Date.now()) / 86400000);
              return (
                <article className="card rec-card" key={p.id}>
                  <div className="card-head">
                    <div>
                      <h2 className="card-title">{p.posisi}</h2>
                      <p className="card-note">{p.mataKuliah}</p>
                    </div>
                    <span className={`badge ${STATUS_BADGE[p.status] || "badge-muted"}`}>{STATUS_LABEL[p.status] || p.status}</span>
                  </div>
                  <div className="rec-meta-grid">
                    <div>
                      <div className="stat-label">Kuota</div>
                      <div className="rec-meta-value">{p.kuota} asisten</div>
                    </div>
                    <div>
                      <div className="stat-label">Pelamar</div>
                      <div className="rec-meta-value">{p._count?.applications ?? 0}</div>
                    </div>
                    <div>
                      <div className="stat-label">Tenggat</div>
                      <div className="rec-meta-note">{new Date(p.tenggat).toLocaleDateString("id-ID", { day: "2-digit", month: "long", year: "numeric" })}</div>
                    </div>
                    <div>
                      <div className="stat-label">Sisa waktu</div>
                      <div className="rec-meta-note" style={{ color: !closed && remaining <= 3 ? "var(--signal)" : undefined }}>
                        {closed ? "ditutup" : remaining >= 0 ? `${remaining} hari` : "lewat tenggat"}
                      </div>
                    </div>
                  </div>
                  {p.persyaratan && <p className="rec-meta-note">{p.persyaratan}</p>}
                  {!closed && (
                    <button className="btn btn-sm" style={{ marginTop: "auto" }} onClick={() => { setTab("apply"); pickPeriod(p.id); }}>
                      <Icon name="recruitment" size={14} /> Lamar posisi ini
                    </button>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {!isCoord && tab === "apply" && (
        <div className="card">
          <div className="card-head">
            <div>
              <h2 className="card-title">Formulir lamaran</h2>
              <p className="card-note">Hanya periode berstatus dibuka dan belum lewat tenggat yang dapat dilamar.</p>
            </div>
            <span className="badge badge-plain">{openPeriods.length} periode tersedia</span>
          </div>
          {openPeriods.length === 0 ? (
            <div className="empty">
              <Icon name="clock" size={24} />
              <p className="empty-title">Belum ada periode terbuka</p>
              <p className="empty-text">Tunggu pengumuman rekrutmen berikutnya.</p>
            </div>
          ) : (
            <form onSubmit={apply} className="form-grid">
              <div className="form-row">
                <div className="field">
                  <label htmlFor="rec-period">Periode</label>
                  <select id="rec-period" value={applyForm.periodId} onChange={(e) => pickPeriod(e.target.value)} required>
                    <option value="">Pilih periode</option>
                    {openPeriods.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.posisi} - {p.mataKuliah}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="rec-mk">Mata kuliah dilamar</label>
                  <input id="rec-mk" className="input" value={applyForm.mataKuliahDilamar} onChange={(e) => setApplyForm({ ...applyForm, mataKuliahDilamar: e.target.value })} required />
                </div>
                <div className="field">
                  <label htmlFor="rec-nilai">IPK / nilai</label>
                  <input id="rec-nilai" className="input" type="number" step="0.01" min={0} max={4} placeholder="3.45" value={applyForm.nilai} onChange={(e) => setApplyForm({ ...applyForm, nilai: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="rec-waktu">Ketersediaan waktu</label>
                  <input id="rec-waktu" className="input" placeholder="Senin–Kamis, 13.00–17.00" value={applyForm.ketersediaan} onChange={(e) => setApplyForm({ ...applyForm, ketersediaan: e.target.value })} />
                </div>
              </div>
              <div className="field">
                <label htmlFor="rec-motivasi">Motivasi</label>
                <textarea id="rec-motivasi" rows={3} placeholder="Mengapa Anda ingin menjadi asisten dosen?" value={applyForm.motivasi} onChange={(e) => setApplyForm({ ...applyForm, motivasi: e.target.value })} />
              </div>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="rec-cv">CV (PDF, opsional)</label>
                  <input id="rec-cv" className="input" type="file" accept="application/pdf" onChange={(e) => onFile("cvUrl", e)} disabled={uploading === "cvUrl"} />
                  {applyForm.cvUrl && (
                    <a href={fileUrl(applyForm.cvUrl)} target="_blank" rel="noreferrer" className="field-hint">
                      CV terunggah - buka berkas
                    </a>
                  )}
                </div>
                <div className="field">
                  <label htmlFor="rec-transkrip">Transkrip nilai (PDF, opsional)</label>
                  <input id="rec-transkrip" className="input" type="file" accept="application/pdf" onChange={(e) => onFile("transkripUrl", e)} disabled={uploading === "transkripUrl"} />
                  {applyForm.transkripUrl && (
                    <a href={fileUrl(applyForm.transkripUrl)} target="_blank" rel="noreferrer" className="field-hint">
                      Transkrip terunggah - buka berkas
                    </a>
                  )}
                </div>
              </div>
              <div>
                <button className="btn" type="submit" disabled={!!uploading || !applyForm.periodId}>
                  <Icon name="recruitment" size={15} /> Kirim lamaran
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {!isCoord && tab === "mine" && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Posisi</th>
                <th>Mata kuliah</th>
                <th>Status</th>
                <th>Catatan</th>
                <th>Tanggal</th>
              </tr>
            </thead>
            <tbody>
              {mine.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <div className="empty">
                      <Icon name="recruitment" size={24} />
                      <p className="empty-title">Belum ada lamaran</p>
                      <p className="empty-text">Lamaran yang dikirim akan tampil di sini.</p>
                    </div>
                  </td>
                </tr>
              ) : (
                mine.map((a) => (
                  <tr key={a.id}>
                    <td>{a.period?.posisi}</td>
                    <td>{a.mataKuliahDilamar}</td>
                    <td>
                      <span className={`badge ${STATUS_BADGE[a.status] || "badge-muted"}`}>{STATUS_LABEL[a.status] || a.status}</span>
                    </td>
                    <td style={{ fontSize: 15 }}>{a.catatanPenilaian || "-"}</td>
                    <td className="num" style={{ fontSize: 14.5 }}>
                      {new Date(a.createdAt).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === "manage" && isCoord && (
        <>
          <div className="card" style={{ marginBottom: 16 }}>
            <div className="card-head">
              <div>
                <h2 className="card-title">Buka rekrutmen</h2>
                <p className="card-note">Lowongan dibuka per jenis rekrutmen dan mata kuliah praktikum.</p>
              </div>
            </div>
            <form onSubmit={createPeriod} className="form-grid">
              <div className="form-row">
                <div className="field">
                  <label htmlFor="np-tipe">Jenis rekrutmen</label>
                  <select
                    id="np-tipe"
                    value={periodForm.tipe}
                    onChange={(e) => setPeriodForm({ ...periodForm, tipe: e.target.value })}
                    required
                  >
                    <option value="ASISTEN_DOSEN">Asisten Dosen</option>
                    <option value="INSTRUKTUR">Instruktur</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="np-mk">Mata kuliah</label>
                  <select
                    id="np-mk"
                    value={periodForm.mataKuliah}
                    onChange={(e) => setPeriodForm({ ...periodForm, mataKuliah: e.target.value })}
                    required
                  >
                    <option value="">Pilih mata kuliah…</option>
                    {courseOptions.map((c) => (
                      <option key={c.id} value={c.nama}>
                        {c.kode ? `${c.kode} - ${c.nama}` : c.nama}
                      </option>
                    ))}
                  </select>
                  {courseOptions.length === 0 && (
                    <p className="card-note" style={{ margin: "4px 0 0" }}>
                      Belum ada data mata kuliah. Tambahkan dulu di menu Mata Kuliah.
                    </p>
                  )}
                </div>
                <div className="field">
                  <label htmlFor="np-kuota">Kuota</label>
                  <input id="np-kuota" className="input" type="number" min={1} value={periodForm.kuota} onChange={(e) => setPeriodForm({ ...periodForm, kuota: e.target.value })} required />
                </div>
                <div className="field">
                  <label htmlFor="np-tenggat">Tenggat</label>
                  <input id="np-tenggat" className="input" type="date" value={periodForm.tenggat} onChange={(e) => setPeriodForm({ ...periodForm, tenggat: e.target.value })} required />
                </div>
              </div>
              <div className="field">
                <label htmlFor="np-syarat">Persyaratan</label>
                <textarea id="np-syarat" rows={2} placeholder="Mahasiswa aktif semester 3 ke atas, IPK minimal 3.0." value={periodForm.persyaratan} onChange={(e) => setPeriodForm({ ...periodForm, persyaratan: e.target.value })} />
              </div>
              <div>
                <button className="btn" type="submit">
                  Buka rekrutmen
                </button>
              </div>
            </form>
          </div>

          <div className="card card-flush" style={{ marginBottom: 16 }}>
            <div className="card-head">
              <h2 className="card-title">Kelola periode ({periods.length})</h2>
            </div>
            <div className="table-wrap" style={{ border: "none", borderRadius: 0 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Posisi</th>
                    <th>Mata kuliah</th>
                    <th>Pelamar</th>
                    <th>Tenggat</th>
                    <th>Status</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {periods.map((p) => {
                    const accepted = applications.filter((a) => a.periodId === p.id && a.status === "DITERIMA").length;
                    const waiting = applications.filter((a) => a.periodId === p.id && a.status === "PROSES").length;
                    const sisa = Math.ceil((new Date(p.tenggat).getTime() - Date.now()) / 86400000);
                    return (
                      <tr key={p.id}>
                        <td>{p.posisi}</td>
                        <td>{p.mataKuliah}</td>
                        <td>
                          <div className="app-period-cell">
                            <span className="num">{p._count?.applications ?? 0} pelamar</span>
                            <span className="app-period-quota">
                              {accepted} diterima · {waiting} menunggu (kuota {p.kuota})
                            </span>
                          </div>
                        </td>
                        <td>
                          <span className="num">{fmtDate(p.tenggat)}</span>
                          <span className="app-period-note">
                            {p.status !== "DIBUKA" ? "ditutup" : sisa >= 0 ? `${sisa} hari lagi` : "lewat tenggat"}
                          </span>
                        </td>
                        <td>
                          <span className={`badge ${STATUS_BADGE[p.status] || "badge-muted"}`}>{STATUS_LABEL[p.status] || p.status}</span>
                        </td>
                        <td>
                          <div className="table-actions">
                            {p.status === "DIBUKA" && (
                              <>
                                <button className="btn btn-secondary btn-sm" onClick={() => openEditPeriod(p)}>
                                  Edit
                                </button>
                                <button className="btn btn-danger btn-sm" onClick={() => closePeriod(p)}>
                                  Tutup
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {editPeriodOpen && editPeriodId && (
            <Modal
              open
              onClose={() => setEditPeriodOpen(false)}
              title="Edit Periode Rekrutmen"
              eyebrow="Lowongan"
              subtitle="Ubah data lowongan rekrutmen yang sudah dibuka."
              footer={
                <>
                  <button type="button" className="btn btn-secondary" onClick={() => setEditPeriodOpen(false)}>
                    Batal
                  </button>
                  <button type="button" className="btn" onClick={saveEditPeriod}>
                    Simpan perubahan
                  </button>
                </>
              }
            >
              <div className="ui-modal-section">
                <span className="ui-modal-section-title">Data Lowongan</span>
                <div className="ui-modal-field">
                  <label className="ui-modal-label" htmlFor="ep-tipe">Jenis rekrutmen</label>
                  <select
                    id="ep-tipe"
                    data-autofocus
                    className="ui-modal-input"
                    value={editPeriodForm.tipe}
                    onChange={(e) => setEditPeriodForm({ ...editPeriodForm, tipe: e.target.value })}
                  >
                    <option value="ASISTEN_DOSEN">Asisten Dosen</option>
                    <option value="INSTRUKTUR">Instruktur</option>
                  </select>
                </div>
                <div className="ui-modal-field">
                  <label className="ui-modal-label" htmlFor="ep-mk">Mata kuliah</label>
                  <select
                    id="ep-mk"
                    className="ui-modal-input"
                    value={editPeriodForm.mataKuliah}
                    onChange={(e) => setEditPeriodForm({ ...editPeriodForm, mataKuliah: e.target.value })}
                  >
                    <option value="">Pilih mata kuliah…</option>
                    {courseOptions.map((c) => (
                      <option key={c.id} value={c.nama}>
                        {c.kode ? `${c.kode} - ${c.nama}` : c.nama}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="ui-modal-field">
                  <label className="ui-modal-label" htmlFor="ep-kuota">Kuota</label>
                  <input
                    id="ep-kuota"
                    className="ui-modal-input"
                    type="number"
                    min={1}
                    value={editPeriodForm.kuota}
                    onChange={(e) => setEditPeriodForm({ ...editPeriodForm, kuota: e.target.value })}
                  />
                </div>
                <div className="ui-modal-field">
                  <label className="ui-modal-label" htmlFor="ep-tenggat">Tenggat</label>
                  <input
                    id="ep-tenggat"
                    className="ui-modal-input"
                    type="date"
                    value={editPeriodForm.tenggat}
                    onChange={(e) => setEditPeriodForm({ ...editPeriodForm, tenggat: e.target.value })}
                  />
                </div>
                <div className="ui-modal-field">
                  <label className="ui-modal-label" htmlFor="ep-status">Status</label>
                  <select
                    id="ep-status"
                    className="ui-modal-input"
                    value={editPeriodForm.status}
                    onChange={(e) => setEditPeriodForm({ ...editPeriodForm, status: e.target.value })}
                  >
                    <option value="DIBUKA">Dibuka</option>
                    <option value="DITUTUP">Ditutup</option>
                  </select>
                </div>
                <div className="ui-modal-field">
                  <label className="ui-modal-label" htmlFor="ep-syarat">Persyaratan</label>
                  <textarea
                    id="ep-syarat"
                    className="ui-modal-input"
                    rows={2}
                    placeholder="Mahasiswa aktif semester 3 ke atas, IPK minimal 3.0."
                    value={editPeriodForm.persyaratan}
                    onChange={(e) => setEditPeriodForm({ ...editPeriodForm, persyaratan: e.target.value })}
                  />
                </div>
              </div>
            </Modal>
          )}
        </>
      )}

      {tab === "applications" && isCoord && (
        <>
          {!selectedGroup ? (
            <section className="rec-periods" aria-label="Daftar rekrutmen">
              <div className="rec-periods-head">
                <div>
                  <h2 className="card-title">Data rekrutmen ({periodGroups.length})</h2>
                  <p className="card-note">Pilih salah satu rekrutmen untuk melihat dan mengelola data pelamarnya.</p>
                </div>
                <span className="badge badge-plain">{applications.length} lamaran masuk</span>
              </div>
              {loading ? (
                <div className="rec-period-grid">
                  {[0, 1, 2].map((i) => (
                    <div className="card" key={i}>
                      <div className="skeleton" style={{ width: "45%" }} />
                      <div className="skeleton" style={{ width: "80%", marginTop: 10 }} />
                      <div className="skeleton" style={{ width: "60%", marginTop: 10 }} />
                    </div>
                  ))}
                </div>
              ) : periodGroups.length === 0 ? (
                <div className="card">
                  <div className="empty">
                    <Icon name="recruitment" size={24} />
                    <p className="empty-title">Belum ada data rekrutmen</p>
                    <p className="empty-text">Buka periode rekrutmen terlebih dahulu dari menu Kelola Buka Rekrutmen.</p>
                  </div>
                </div>
              ) : (
                <div className="rec-period-grid">
                  {periodGroups.map((g) => (
                    <article
                      key={g.id}
                      className="rec-period-card"
                      role="button"
                      tabIndex={0}
                      aria-label={`Lihat data pelamar ${g.mataKuliah}`}
                      onClick={() => openRecruitment(g)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          openRecruitment(g);
                        }
                      }}
                    >
                      <div className="rec-period-card-head">
                        <span className="badge badge-plain">{g.posisi}</span>
                        <span className={`badge ${STATUS_BADGE[g.status] || "badge-muted"}`}>
                          {STATUS_LABEL[g.status] || g.status}
                        </span>
                      </div>
                      <h3 className="rec-period-card-title">{g.mataKuliah}</h3>
                      <div className="rec-period-card-meta">
                        <span>
                          <strong>{g.items.length}</strong> pelamar
                        </span>
                        <span>kuota {g.kuota}</span>
                        <span>{g.tenggat ? `tenggat ${fmtDate(g.tenggat)}` : "tanpa tenggat"}</span>
                      </div>
                      <div className="app-group-counts rec-period-card-counts" aria-label="Distribusi status lamaran">
                        <span className="rec-count-proses">Proses {g.counts.PROSES}</span>
                        <span className="rec-count-diterima">Diterima {g.counts.DITERIMA}</span>
                        <span className="rec-count-ditolak">Ditolak {g.counts.DITOLAK}</span>
                      </div>
                      <span className="rec-period-card-link">
                        Lihat data pelamar <Icon name="chevron" size={14} />
                      </span>
                    </article>
                  ))}
                </div>
              )}
            </section>
          ) : (
            <>
              <div className="rec-detail-bar">
                <button type="button" className="btn btn-secondary btn-sm" onClick={closeRecruitment}>
                  <Icon name="chevron" size={14} className="rec-back-icon" /> Kembali ke daftar
                </button>
                <span className="rec-detail-crumb">Rekrutmen / {selectedGroup.mataKuliah}</span>
              </div>
              <div className="card card-flush">
                <div className="rec-detail-head">
                  <div className="rec-detail-identity">
                    <span className="badge badge-plain">{selectedGroup.posisi}</span>
                    <h2 className="rec-detail-title">{selectedGroup.mataKuliah}</h2>
                    <div className="rec-detail-meta">
                      <span className={`badge ${STATUS_BADGE[selectedGroup.status] || "badge-muted"}`}>
                        {STATUS_LABEL[selectedGroup.status] || selectedGroup.status}
                      </span>
                      <span>{selectedGroup.items.length} pelamar</span>
                      <span>
                        {selectedGroup.counts.DITERIMA}/{selectedGroup.kuota || "-"} kuota terisi
                      </span>
                      <span>{selectedGroup.tenggat ? `tenggat ${fmtDate(selectedGroup.tenggat)}` : "tanpa tenggat"}</span>
                      <span className="app-group-counts" aria-label="Distribusi status lamaran">
                        <span className="rec-count-proses">Proses {selectedGroup.counts.PROSES}</span>
                        <span className="rec-count-diterima">Diterima {selectedGroup.counts.DITERIMA}</span>
                        <span className="rec-count-ditolak">Ditolak {selectedGroup.counts.DITOLAK}</span>
                      </span>
                    </div>
                  </div>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => exportApplications(selectedGroup)} disabled={selectedGroup.items.length === 0}>
                    <Icon name="report" size={14} /> Export Excel
                  </button>
                </div>
                <div className="card-head rec-manage-head rec-app-toolbar-head">
                  <div>
                    <h3 className="card-title">Data pelamar</h3>
                    <p className="card-note">
                      {filteredApplications.length !== selectedGroup.items.length
                        ? `Menampilkan ${filteredApplications.length} dari ${selectedGroup.items.length} lamaran`
                        : `${selectedGroup.counts.PROSES} lamaran menunggu keputusan`}
                    </p>
                  </div>
                  <div className="rec-toolbar">
                    <div className="rec-search">
                      <Icon name="search" size={14} />
                      <input
                        id="rec-app-search"
                        type="search"
                        value={appQuery}
                        onChange={(e) => setAppQuery(e.target.value)}
                        placeholder="Cari nama, NIM, atau mata kuliah"
                        aria-label="Cari lamaran"
                      />
                    </div>
                    <select
                      id="rec-app-status"
                      value={appStatus}
                      onChange={(e) => setAppStatus(e.target.value)}
                      aria-label="Filter status lamaran"
                    >
                      <option value="SEMUA">Semua status</option>
                      {STATUS.map((s) => (
                        <option key={s} value={s}>
                          {STATUS_LABEL[s]}
                        </option>
                      ))}
                    </select>
                    <span className="rec-toolbar-count">
                      {filteredApplications.length !== selectedGroup.items.length
                        ? `${filteredApplications.length} dari ${selectedGroup.items.length}`
                        : `${selectedGroup.items.length} lamaran`}
                    </span>
                    {(appQuery || appStatus !== "SEMUA") && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setAppQuery("");
                          setAppStatus("SEMUA");
                        }}
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
                <div className="table-wrap" style={{ border: "none", borderRadius: 0 }}>
                  {loading ? (
                    <div className="rec-loading">
                      {[0, 1, 2].map((i) => (
                        <div className="skeleton" key={i} style={{ height: 34, marginBottom: 8 }} />
                      ))}
                    </div>
                  ) : filteredApplications.length === 0 ? (
                    <div className="empty rec-app-empty">
                      <Icon name="recruitment" size={24} />
                      <p className="empty-title">
                        {appQuery || appStatus !== "SEMUA" ? "Tidak ada lamaran cocok" : "Belum ada lamaran masuk"}
                      </p>
                      <p className="empty-text">
                        {appQuery || appStatus !== "SEMUA"
                          ? "Ubah kata kunci atau filter status untuk melihat lamaran lain."
                          : "Lamaran untuk rekrutmen ini akan tampil di sini."}
                      </p>
                    </div>
                  ) : (
                    <ApplicationTable
                      items={filteredApplications}
                      onDecide={(a) => {
                        setStatusApp(a);
                        setStatusVal(a.status);
                        setCatatan(a.catatanPenilaian || "");
                      }}
                      onDetail={setDetailApp}
                    />
                  )}
                </div>
              </div>
            </>
          )}

          {/* Modal: detail pelamar */}
          {detailApp && (
            <Modal
              open
              onClose={() => setDetailApp(null)}
              title={applicantName(detailApp)}
              eyebrow="Berkas pelamar"
              subtitle={`${applicantEmail(detailApp)} · ${detailApp.mataKuliahDilamar || "-"}`}
              size="lg"
              footer={
                <>
                  <button type="button" className="btn btn-secondary" onClick={() => setDetailApp(null)}>
                    Tutup
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      const a = detailApp;
                      setDetailApp(null);
                      setStatusApp(a);
                      setStatusVal(a.status);
                      setCatatan(a.catatanPenilaian || "");
                    }}
                  >
                    Ubah status
                  </button>
                </>
              }
            >
              <dl className="app-detail-grid">
                <div>
                  <dt>NIM</dt>
                  <dd>{detailApp.nim || "-"}</dd>
                </div>
                <div>
                  <dt>Jenis pelamar</dt>
                  <dd>{applicantTypeLabel(detailApp)}</dd>
                </div>
                <div>
                  <dt>Gelar</dt>
                  <dd>{detailApp.gelar || "-"}</dd>
                </div>
                <div>
                  <dt>WhatsApp</dt>
                  <dd>{detailApp.noWhatsapp || "-"}</dd>
                </div>
                <div>
                  <dt>Posisi</dt>
                  <dd>{detailApp.period?.posisi || "-"}</dd>
                </div>
                <div>
                  <dt>Status</dt>
                  <dd>
                    <span className={`badge ${STATUS_BADGE[detailApp.status] || "badge-muted"}`}>
                      {STATUS_LABEL[detailApp.status] || detailApp.status}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>Nilai / IPK</dt>
                  <dd>{detailApp.nilai ?? "-"}</dd>
                </div>
                <div>
                  <dt>Ketersediaan</dt>
                  <dd>{detailApp.ketersediaan || "-"}</dd>
                </div>
                <div>
                  <dt>Tanggal daftar</dt>
                  <dd>{fmtDate(detailApp.createdAt)}</dd>
                </div>
                <div>
                  <dt>Catatan penilaian</dt>
                  <dd>{detailApp.catatanPenilaian || "-"}</dd>
                </div>
              </dl>
              <div className="ui-modal-section">
                <span className="ui-modal-section-title">Motivasi</span>
                <p className="app-detail-note">{detailApp.motivasi || "Tidak diisi."}</p>
              </div>
              <div className="ui-modal-section">
                <span className="ui-modal-section-title">Berkas</span>
                <div className="app-file-links">
                  {detailApp.suratLamaranUrl ? (
                    <a className="app-file-link" href={fileUrl(detailApp.suratLamaranUrl)} target="_blank" rel="noreferrer">
                      <Icon name="external" size={12} /> Surat lamaran
                    </a>
                  ) : (
                    <span className="app-file-missing">Surat lamaran -</span>
                  )}
                  {detailApp.cvUrl ? (
                    <a className="app-file-link" href={fileUrl(detailApp.cvUrl)} target="_blank" rel="noreferrer">
                      <Icon name="external" size={12} /> CV
                    </a>
                  ) : (
                    <span className="app-file-missing">CV -</span>
                  )}
                  {detailApp.transkripUrl ? (
                    <a className="app-file-link" href={fileUrl(detailApp.transkripUrl)} target="_blank" rel="noreferrer">
                      <Icon name="external" size={12} /> Transkrip nilai
                    </a>
                  ) : (
                    <span className="app-file-missing">Transkrip -</span>
                  )}
                </div>
              </div>
              <p className="app-detail-hint">
                Untuk mengubah status, pilih <strong>Ubah status</strong> pada baris lamaran di atas.
              </p>
            </Modal>
          )}

          {/* Modal: keputusan lamaran */}
          {statusApp && (
            <Modal
              open
              onClose={() => setStatusApp(null)}
              title="Keputusan lamaran"
              eyebrow="Seleksi"
              subtitle={`${applicantName(statusApp)} · ${statusApp.mataKuliahDilamar}`}
              footer={
                <>
                  <button type="button" className="btn btn-secondary" onClick={() => setStatusApp(null)}>
                    Batal
                  </button>
                  <button type="button" className="btn" onClick={saveStatus}>
                    Simpan keputusan
                  </button>
                </>
              }
            >
              <dl className="app-detail-grid">
                <div>
                  <dt>NIM</dt>
                  <dd>{statusApp.nim || "-"}</dd>
                </div>
                <div>
                  <dt>Kontak</dt>
                  <dd>{applicantEmail(statusApp)}</dd>
                </div>
                <div>
                  <dt>Status saat ini</dt>
                  <dd>
                    <span className={`badge ${STATUS_BADGE[statusApp.status] || "badge-muted"}`}>
                      {STATUS_LABEL[statusApp.status] || statusApp.status}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>Tanggal daftar</dt>
                  <dd>{fmtDate(statusApp.createdAt)}</dd>
                </div>
              </dl>
              <div className="ui-modal-section">
                <label className="ui-modal-section-title" htmlFor="as-status">Keputusan baru</label>
                <div className="ui-modal-field">
                  <select
                    id="as-status"
                    data-autofocus
                    className="ui-modal-input"
                    value={statusVal}
                    onChange={(e) => setStatusVal(e.target.value as (typeof STATUS)[number])}
                  >
                    {STATUS.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABEL[s]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="ui-modal-section">
                <span className="ui-modal-section-title">Catatan penilaian</span>
                <div className="ui-modal-field">
                  <textarea
                    id="as-catatan"
                    className="ui-modal-input"
                    rows={3}
                    value={catatan}
                    onChange={(e) => setCatatan(e.target.value)}
                    placeholder="Ringkasan hasil seleksi"
                  />
                  <p className="ui-modal-hint">Status Diterima otomatis menambahkan sub-peran asisten/instruktur.</p>
                </div>
              </div>
            </Modal>
          )}
        </>
      )}
      {confirmDialog}
    </>
  );
}
