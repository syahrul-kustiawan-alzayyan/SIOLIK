"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, api, withPeriode, getSelectedPeriodeId } from "@/lib/api";
import { downloadApiFile } from "@/lib/export";
import { Icon } from "@/components/Icon";
import { RoleBadge } from "@/components/RoleBadge";
import { Modal, useConfirm } from "@/components/Modal";
import { Pagination } from "@/components/Pagination";
import { handleTabKeyDown } from "@/lib/a11y";

type Peran = "INSTRUKTUR" | "ASISTEN_DOSEN";
type Tab = "tarif" | "rekap";

type Prodi = { id: string; kode: string; nama: string };
type MataKuliah = { id: string; kode: string; nama: string; prodiId?: string };
type Periode = { id: string; kode: string; nama: string; isCurrent?: boolean };
type Rate = {
  id: string;
  prodiId: string;
  prodi: Prodi | null;
  mataKuliahId: string | null;
  mataKuliah: { id: string; kode: string; nama: string } | null;
  periodeId: string;
  periode: Periode | null;
  peran: Peran;
  peranLabel: string;
  nominalPerPertemuan: number;
  nominalTransportasi: number;
  scope: string;
  scopeKey: string;
  updatedAt: string;
};
type Pertemuan = {
  id: string;
  tanggal: string;
  pertemuanKe: number | null;
  kelas: string;
  labKode: string;
  jamMulai: string;
  jamSelesai: string;
  materi: string | null;
  validatedAt: string | null;
  kaprodiValidatedAt: string | null;
};
type RekapRow = {
  key: string;
  prodiId: string;
  prodi: Prodi | null;
  user: { id: string; nama: string; email: string };
  peran: Peran;
  peranLabel: string;
  mataKuliah: { id: string; kode: string; nama: string };
  pertemuanCount: number;
  tarif: number | null;
  tarifSumber: "override" | "default" | null;
  belumDiatur: boolean;
  /** Tarif transportasi per hari untuk instruktur; 0 untuk asisten dosen. */
  tarifTransportasi: number;
  total: number;
  pertemuan: Pertemuan[];
};
type CommonData = {
  prodis: Prodi[];
  prodiId: string | null;
  periodes: Periode[];
  periodeId: string;
  periode: Periode;
  mataKuliah: MataKuliah[];
  canWrite: boolean;
  peranLabel: Record<Peran, string>;
};
type RatesData = CommonData & { rates: Rate[] };
type RekapData = CommonData & {
  summary: {
    totalPertemuan: number;
    totalNominal: number;
    totalTransportasi: number;
    pengajarCount: number;
    mataKuliahCount: number;
    belumDiaturCount: number;
  };
  rows: RekapRow[];
};

type RekapCourseRow = RekapRow & {
  /** Pertemuan setelah filter bulan diterapkan. */
  pertemuan: Pertemuan[];
  pertemuanCount: number;
  total: number;
};
type RekapPerson = {
  key: string;
  user: RekapRow["user"];
  peran: Peran;
  peranLabel: string;
  prodi: Prodi | null;
  courses: RekapCourseRow[];
  pertemuanCount: number;
  /** Transport dihitung sekali per hari mengajar, khusus instruktur. */
  transportHari: number;
  transportTarif: number;
  transportTotal: number;
  total: number;
  belumDiaturCount: number;
};

const PERAN: Peran[] = ["INSTRUKTUR", "ASISTEN_DOSEN"];
const PERAN_LABEL: Record<Peran, string> = { INSTRUKTUR: "Instruktur", ASISTEN_DOSEN: "Asisten Dosen" };

function rupiah(value: number | null) {
  if (value === null) return "Belum diatur";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

function tanggalPendek(value: string) {
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? "-"
    : new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric" }).format(d);
}

function bulanLabel(key: string) {
  const [year, month] = key.split("-").map(Number);
  if (!year || !month) return key;
  return new Intl.DateTimeFormat("id-ID", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

function pesan(error: unknown) {
  return error instanceof ApiError ? error.message : "Data insentif belum dapat dimuat.";
}

/** Kelompokkan pertemuan rincian insentif per kelas, urut pertemuan naik. */
function grupPerKelas(pertemuan: Pertemuan[]): Map<string, Pertemuan[]> {
  const map = new Map<string, Pertemuan[]>();
  for (const p of pertemuan) {
    const kunci = p.kelas || "-";
    const list = map.get(kunci) || [];
    list.push(p);
    map.set(kunci, list);
  }
  for (const list of map.values()) {
    list.sort((a, b) => {
      if (a.tanggal !== b.tanggal) return a.tanggal < b.tanggal ? -1 : 1;
      return (a.pertemuanKe ?? 0) - (b.pertemuanKe ?? 0);
    });
  }
  return map;
}

export default function InsentifPage() {
  const [tab, setTab] = useState<Tab>("tarif");
  const [me, setMe] = useState<any>(null);
  const [prodiId, setProdiId] = useState("");
  const [bulan, setBulan] = useState("");
  const [pertemuanDari, setPertemuanDari] = useState("");
  const [pertemuanSampai, setPertemuanSampai] = useState("");
  const [courseFilter, setCourseFilter] = useState("");
  const [search, setSearch] = useState("");
  const [ratesData, setRatesData] = useState<RatesData | null>(null);
  const [rekapData, setRekapData] = useState<RekapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [msg, setMsg] = useState<{ type: "success" | "danger"; text: string } | null>(null);
  const [editor, setEditor] = useState<{ peran: Peran; mataKuliahId: string; nominal: string } | null>(null);
  const [detail, setDetail] = useState<RekapCourseRow | null>(null);
  const [peranTab, setPeranTab] = useState<Peran>("INSTRUKTUR");
  const [instrukturPage, setInstrukturPage] = useState(1);
  const [instrukturPageSize, setInstrukturPageSize] = useState(10);
  const [asistenPage, setAsistenPage] = useState(1);
  const [asistenPageSize, setAsistenPageSize] = useState(10);
  /**
   * Fallback ke periode aktif saat tidak ada periode yang tersimpan di perangkat.
   * Ini memastikan insentif selalu menampilkan data pertemuan terbaru yang
   * divalidasi (periode berjalan), bukan periode lama yang masih tersimpan.
   */
  const [autoPeriode, setAutoPeriode] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();

  const isPengajar =
    me?.user?.role === "INSTRUKTUR" || me?.user?.role === "ASISTEN_DOSEN";

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initial = params.get("tab");
    if (initial === "tarif" || initial === "rekap") setTab(initial);
    const selectedProdi = params.get("prodiId");
    if (selectedProdi) setProdiId(selectedProdi);
    api<any>("/auth/me")
      .then((res) => setMe(res))
      .catch(() => setMe({ user: null }));
  }, []);

  const queryOf = useCallback(
    (withFilters = true) => {
      const base = withPeriode({});
      // Bila perangkat tidak menyimpan periode, pakai periode aktif yang
      // dilaporkan server agar rekap ikut pertemuan terbaru yang divalidasi.
      if (!base.periodeId && autoPeriode) base.periodeId = rekapData?.periodeId;
      const params = new URLSearchParams(base);
      if (prodiId) params.set("prodiId", prodiId);
      if (withFilters) {
        if (courseFilter) params.set("mataKuliahId", courseFilter);
        if (pertemuanDari) params.set("pertemuanDari", pertemuanDari);
        if (pertemuanSampai) params.set("pertemuanSampai", pertemuanSampai);
        if (search.trim()) params.set("search", search.trim());
      }
      const query = params.toString();
      return query ? `?${query}` : "";
    },
    [prodiId, courseFilter, pertemuanDari, pertemuanSampai, search, autoPeriode, rekapData?.periodeId],
  );

  const load = useCallback(async () => {
    if (!me) return;
    setLoading(true);
    setMsg(null);
    try {
      const rekap = await api<RekapData>(`/insentif/rekap${queryOf()}`);
      setRekapData(rekap);
      if (!isPengajar) {
        const rates = await api<RatesData>(`/insentif/rates${queryOf(false)}`);
        setRatesData(rates);
      }
    } catch (error) {
      setMsg({ type: "danger", text: pesan(error) });
    } finally {
      setLoading(false);
    }
  }, [me, isPengajar, queryOf]);

  // Tanpa periode yang tersimpan di perangkat, kuncikan ke periode aktif
  // (yang dilaporkan server) agar rekap menampilkan pertemuan terbaru.
  useEffect(() => {
    if (rekapData && !getSelectedPeriodeId()) setAutoPeriode(true);
  }, [rekapData]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const handler = () => void load();
    window.addEventListener("labops:periode-changed", handler);
    return () => window.removeEventListener("labops:periode-changed", handler);
  }, [load]);

  // Muat ulang rekap insentif begitu validasi kaprodi dilakukan di halaman
  // rekap (rekap kaprodi / panel admin), agar data pertemuan terbaru yang
  // divalidasi langsung terlihat tanpa menunggu klik "Muat ulang".
  useEffect(() => {
    const handler = () => void load();
    window.addEventListener("labops:insentif-updated", handler);
    return () => window.removeEventListener("labops:insentif-updated", handler);
  }, [load]);

  const changeTab = (next: Tab) => {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    window.history.replaceState({}, "", url);
  };

  const changeProdi = (id: string) => {
    setProdiId(id);
    setCourseFilter("");
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("prodiId", id);
    else url.searchParams.delete("prodiId");
    window.history.replaceState({}, "", url);
  };

  const effectivePeriodeId = getSelectedPeriodeId() || rekapData?.periodeId || ratesData?.periodeId || "";

  const bulanOptions = useMemo(() => {
    const keys = new Set<string>();
    for (const row of rekapData?.rows || []) {
      for (const p of row.pertemuan) {
        const key = (p.tanggal || "").slice(0, 7);
        if (key) keys.add(key);
      }
    }
    return Array.from(keys).sort((a, b) => b.localeCompare(a));
  }, [rekapData]);

  useEffect(() => {
    if (bulan && bulanOptions.length > 0 && !bulanOptions.includes(bulan)) {
      setBulan("");
    }
  }, [bulan, bulanOptions]);

  const saveRate = async (payload: {
    peran: Peran;
    mataKuliahId?: string | null;
    nominalPerPertemuan?: string;
    nominalTransportasi?: string;
  }) => {
    const body: Record<string, unknown> = {
      periodeId: effectivePeriodeId,
      mataKuliahId: payload.mataKuliahId || undefined,
      peran: payload.peran,
    };
    if (payload.nominalPerPertemuan !== undefined) {
      const value = Number(payload.nominalPerPertemuan);
      if (!Number.isInteger(value) || value < 0) {
        setMsg({ type: "danger", text: "Nominal harus bilangan bulat tidak negatif." });
        return false;
      }
      body.nominalPerPertemuan = value;
    }
    if (payload.nominalTransportasi !== undefined) {
      const value = Number(payload.nominalTransportasi);
      if (!Number.isInteger(value) || value < 0) {
        setMsg({ type: "danger", text: "Nominal transportasi harus bilangan bulat tidak negatif." });
        return false;
      }
      body.nominalTransportasi = value;
    }
    setSaving(true);
    setMsg(null);
    try {
      await api("/insentif/rates", { method: "PUT", body });
      if (payload.mataKuliahId !== undefined) setEditor(null);
      await load();
      setMsg({ type: "success", text: "Tarif insentif disimpan." });
      return true;
    } catch (error) {
      setMsg({ type: "danger", text: pesan(error) });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const deleteRate = async (rate: Rate) => {
    const ok = await confirm({
      title: "Hapus tarif insentif",
      message: `Hapus tarif ${rate.peranLabel} untuk ${rate.mataKuliah ? rate.mataKuliah.nama : "default prodi"}?`,
      detail: "Perhitungan rekap akan kembali memakai tarif default prodi bila tersedia.",
      confirmLabel: "Hapus tarif",
    });
    if (!ok) return;
    try {
      await api(`/insentif/rates/${rate.id}`, { method: "DELETE" });
      await load();
      setMsg({ type: "success", text: "Tarif insentif dihapus." });
    } catch (error) {
      setMsg({ type: "danger", text: pesan(error) });
    }
  };

  const people = useMemo(() => {
    const map = new Map<string, RekapPerson>();
    const hariPerPerson = new Map<string, Set<string>>();
    for (const row of rekapData?.rows || []) {
      if (courseFilter && row.mataKuliah.id !== courseFilter) continue;
      const pertemuan = row.pertemuan.filter((p) => {
        const key = (p.tanggal || "").slice(0, 7);
        return !!key && (!bulan || key === bulan);
      });
      if (!pertemuan.length) continue;

      // Pisahkan peran sejak awal: satu orang yang pernah menjadi instruktur
      // dan asisten tidak digabung dalam satu grup.
      const key = `${row.user.id}|${row.peran}`;
      let person = map.get(key);
      if (!person) {
        person = {
          key,
          user: row.user,
          peran: row.peran,
          peranLabel: row.peranLabel,
          prodi: row.prodi,
          courses: [],
          pertemuanCount: 0,
          transportHari: 0,
          transportTarif: 0,
          transportTotal: 0,
          total: 0,
          belumDiaturCount: 0,
        };
        map.set(key, person);
      }
      if (!person.prodi && row.prodi) person.prodi = row.prodi;

      const pertemuanCount = pertemuan.length;
      const total = (row.tarif ?? 0) * pertemuanCount;
      person.courses.push({
        ...row,
        pertemuan,
        pertemuanCount,
        total,
      });
      person.pertemuanCount += pertemuanCount;
      person.total += total;
      if (row.tarif === null) person.belumDiaturCount += 1;

      // Transport hanya untuk instruktur dan dihitung dari tanggal unik.
      if (row.peran === "INSTRUKTUR") {
        if (row.tarifTransportasi > person.transportTarif) {
          person.transportTarif = row.tarifTransportasi;
        }
        let hari = hariPerPerson.get(key);
        if (!hari) {
          hari = new Set<string>();
          hariPerPerson.set(key, hari);
        }
        for (const p of pertemuan) if (p.tanggal) hari.add(p.tanggal);
      }
    }

    const result = Array.from(map.values());
    for (const person of result) {
      if (person.peran === "INSTRUKTUR") {
        person.transportHari = hariPerPerson.get(person.key)?.size ?? 0;
        person.transportTotal = person.transportHari * person.transportTarif;
        person.total += person.transportTotal;
      }
      person.courses.sort(
        (a, b) =>
          a.mataKuliah.kode.localeCompare(b.mataKuliah.kode) ||
          a.mataKuliah.nama.localeCompare(b.mataKuliah.nama),
      );
    }
    return result.sort(
      (a, b) =>
        PERAN.indexOf(a.peran) - PERAN.indexOf(b.peran) ||
        a.user.nama.localeCompare(b.user.nama, "id"),
    );
  }, [rekapData, courseFilter, bulan]);

  const peopleByPeran = useMemo(() => {
    const map: Record<Peran, RekapPerson[]> = { INSTRUKTUR: [], ASISTEN_DOSEN: [] };
    for (const person of people) {
      map[person.peran].push(person);
    }
    return map;
  }, [people]);

  const ringkasan = useMemo(() => {
    const courseIds = new Set<string>();
    const userIds = new Set<string>();
    let totalPertemuan = 0;
    let totalNominal = 0;
    let totalTransport = 0;
    let belumDiaturCount = 0;
    for (const person of people) {
      userIds.add(person.user.id);
      totalPertemuan += person.pertemuanCount;
      totalNominal += person.total;
      totalTransport += person.transportTotal;
      belumDiaturCount += person.belumDiaturCount;
      for (const row of person.courses) courseIds.add(row.mataKuliah.id);
    }
    return {
      totalPertemuan,
      totalNominal,
      totalTransport,
      pengajarCount: userIds.size,
      mataKuliahCount: courseIds.size,
      belumDiaturCount,
    };
  }, [people]);

  const tabInstrukturId = "insentif-tab-instruktur";
  const tabAsistenId = "insentif-tab-asisten";
  const panelInstrukturId = "insentif-panel-instruktur";
  const panelAsistenId = "insentif-panel-asisten";

  function renderPersonTable(
    peran: Peran,
    list: RekapPerson[],
    pageState: number,
    pageSizeState: number,
    onPage: (next: number, nextSize: number) => void,
  ) {
    const visible = list.slice((pageState - 1) * pageSizeState, pageState * pageSizeState);
    const groupTotal = visible.reduce((sum, p) => sum + p.total, 0);

    if (visible.length === 0) {
      return (
        <div key={peran} className="insentif-role-block">
          <div className="table-wrap insentif-role-wrap">
            <table className="table insentif-table">
              <thead>
                <tr>
                  <th scope="col">Mata kuliah</th>
                  {showProdiFilter && <th scope="col">Prodi</th>}
                  <th scope="col" className="num">Hadir</th>
                  <th scope="col" className="num">Tarif</th>
                  <th scope="col" className="num">Total</th>
                  <th scope="col">Aksi</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td colSpan={tableColspan}>
                    <div className="empty">
                      <div className="empty-title">Belum ada data</div>
                      <div className="empty-text">
                        Tidak ada pengajar {PERAN_LABEL[peran].toLowerCase()} yang cocok dengan filter saat ini.
                      </div>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    return (
      <div key={peran} className="insentif-role-block">
        <div className="table-wrap insentif-role-wrap">
          <table className="table insentif-table">
            <thead>
              <tr>
                <th scope="col">Mata kuliah</th>
                {showProdiFilter && <th scope="col">Prodi</th>}
                <th scope="col" className="num">Hadir</th>
                <th scope="col" className="num">Tarif</th>
                <th scope="col" className="num">Total</th>
                <th scope="col">Aksi</th>
              </tr>
            </thead>
            <tbody className={`insentif-role-body insentif-role-${peran.toLowerCase()}`}>
              <tr className="insentif-role-row">
                <td colSpan={tableColspan}>
                  <div className="insentif-role-head">
                    <RoleBadge peran={peran} />
                    <span className="insentif-role-meta">
                      {visible.length} pengajar · {rupiah(groupTotal)}
                    </span>
                  </div>
                </td>
              </tr>
              {visible.flatMap((person) => [
                <tr key={`${person.key}-head`} className="insentif-person-row">
                  <td colSpan={tableColspan}>
                    <div className="insentif-person-head">
                      <span className="insentif-avatar" aria-hidden="true">
                        {person.user.nama.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="insentif-person-id">
                        <strong>{person.user.nama}</strong>
                        <span className="krec-sub">{person.user.email}</span>
                      </span>
                      {showProdiFilter && (
                        <span className="insentif-person-prodi">{person.prodi?.nama || "-"}</span>
                      )}
                      <span className="insentif-person-sum">
                        <strong>{rupiah(person.total)}</strong>
                        <span>
                          {person.pertemuanCount} pertemuan
                          {person.transportHari > 0 && person.transportTarif > 0
                            ? ` · transport ${person.transportHari} hari`
                            : ""}
                        </span>
                      </span>
                    </div>
                  </td>
                </tr>,
                ...person.courses.map((row) => (
                  <Fragment key={`${person.key}-${row.key}`}>
                    <tr className="insentif-course-row">
                      <td className="insentif-course-cell" data-label="Mata kuliah">
                        <span className="insentif-course-kode">{row.mataKuliah.kode}</span>
                        <span className="insentif-course-name">{row.mataKuliah.nama}</span>
                      </td>
                      {showProdiFilter && (
                        <td data-label="Prodi">{row.prodi?.nama || "-"}</td>
                      )}
                      <td className="num" data-label="Hadir">{row.pertemuanCount}</td>
                      <td className="num" data-label="Tarif">
                        {rupiah(row.tarif)}
                        {row.tarifSumber === "override" && (
                          <div className="field-hint">Tarif MK</div>
                        )}
                      </td>
                      <td className="num" data-label="Total">{rupiah(row.total)}</td>
                      <td data-label="Aksi">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setDetail(row)}
                        >
                          Detail
                        </button>
                      </td>
                    </tr>
                  </Fragment>
                )),
                ...(person.transportHari > 0 && person.transportTarif > 0
                  ? [
                      <tr
                        key={`${person.key}-transport`}
                        className="insentif-course-row insentif-transport-row"
                      >
                        <td className="insentif-course-cell" data-label="Mata kuliah">
                          <span className="insentif-course-kode">TRANS</span>
                          <span className="insentif-course-name">
                            Transportasi (sekali per hari)
                          </span>
                        </td>
                        {showProdiFilter && (
                          <td data-label="Prodi">{person.prodi?.nama || "-"}</td>
                        )}
                        <td className="num" data-label="Hadir">{person.transportHari} hari</td>
                        <td className="num" data-label="Tarif">
                          {rupiah(person.transportTarif)}
                          <div className="field-hint">per hari</div>
                        </td>
                        <td className="num" data-label="Total">{rupiah(person.transportTotal)}</td>
                        <td className="insentif-transport-aksi" aria-hidden="true" />
                      </tr>,
                    ]
                  : []),
              ])}
            </tbody>
          </table>
        </div>
        <Pagination
          total={list.length}
          page={pageState}
          pageSize={pageSizeState}
          onChange={(nextPage, nextSize) => {
            onPage(nextPage, nextSize);
          }}
        />
      </div>
    );
  }

  const exportExcel = async () => {
    if (!people.length) return;
    setExporting(true);
    setMsg(null);
    try {
      const base = withPeriode({});
      if (!base.periodeId && autoPeriode) base.periodeId = rekapData?.periodeId;
      const params = new URLSearchParams(base);
      if (prodiId) params.set("prodiId", prodiId);
      if (courseFilter) params.set("mataKuliahId", courseFilter);
      if (pertemuanDari) params.set("pertemuanDari", pertemuanDari);
      if (pertemuanSampai) params.set("pertemuanSampai", pertemuanSampai);
      if (search.trim()) params.set("search", search.trim());
      if (bulan) params.set("bulan", bulan);
      const periode = rekapData?.periode?.kode || "periode";
      await downloadApiFile(
        `/insentif/export?${params.toString()}`,
        `Rekap-Insentif-${periode}.xlsx`,
      );
      setMsg({ type: "success", text: "Rekap Excel berhasil diunduh." });
    } catch (error) {
      setMsg({
        type: "danger",
        text: error instanceof ApiError ? error.message : "Berkas Excel gagal diunduh.",
      });
    } finally {
      setExporting(false);
    }
  };

  const defaultRates = useMemo(
    () => (ratesData?.rates || []).filter((rate) => !rate.mataKuliahId),
    [ratesData],
  );
  const transportRate = useMemo(
    () =>
      defaultRates.find((rate) => rate.peran === "INSTRUKTUR")?.nominalTransportasi ?? 0,
    [defaultRates],
  );
  const overrideRates = useMemo(
    () => (ratesData?.rates || []).filter((rate) => !!rate.mataKuliahId),
    [ratesData],
  );
  const showProdiFilter = (rekapData?.prodis?.length || 0) > 1;
  const tableColspan = showProdiFilter ? 7 : 6;

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <p className="hero-eyebrow" style={{ marginBottom: 6 }}>
            {isPengajar ? "Insentif Saya" : "Keuangan Prodi"}
          </p>
          <h1 className="page-title">Insentif Instruktur &amp; Asisten</h1>
          <p className="page-subtitle">
            Tarif per pertemuan dihitung dari kehadiran tim pengajar yang berstatus hadir, divalidasi KM, dan disetujui
            kaprodi. Instruktur juga menerima transport sekali per hari; asisten dosen tidak.
          </p>
        </div>
      </div>

      {msg && <div className={`alert alert-${msg.type}`}>{msg.text}</div>}

      <div className="card reveal insentif-scope-card">
        <div className="card-head">
          <div>
            <div className="card-title">Cakupan insentif</div>
            <div className="card-note">
              Periode {rekapData?.periode?.nama || ratesData?.periode?.nama || "-"} ·{" "}
              {showProdiFilter ? "seluruh prodi yang dapat Anda lihat" : rekapData?.prodis?.[0]?.nama || "-"}
            </div>
          </div>
        </div>
        <div className="krec-tools">
          {!isPengajar && (
            <div className="chip-row insentif-section-tabs" role="tablist" aria-label="Bagian insentif">
              <button
                type="button"
                id="insentif-tab-tarif"
                role="tab"
                aria-selected={tab === "tarif"}
                className={`chip insentif-section-tab ${tab === "tarif" ? "is-active" : ""}`}
                onClick={() => changeTab("tarif")}
              >
                Tarif
              </button>
              <button
                type="button"
                id="insentif-tab-rekap"
                role="tab"
                aria-selected={tab === "rekap"}
                className={`chip insentif-section-tab ${tab === "rekap" ? "is-active" : ""}`}
                onClick={() => changeTab("rekap")}
              >
                Rekap
              </button>
            </div>
          )}
        </div>
      </div>

      {loading && !rekapData && (
        <div className="card reveal reveal-2">
          <div className="skeleton" style={{ height: 180 }} />
        </div>
      )}

      {!isPengajar && tab === "tarif" && (
        <>
          <div className="ops-strip reveal reveal-2">
            <div className="ops-stat">
              <div className="ops-stat-label">Periode aktif</div>
              <div className="ops-stat-value" style={{ fontSize: "16px", fontWeight: 600 }}>
                {rekapData?.periode?.nama || ratesData?.periode?.nama || "-"}
              </div>
              <div className="ops-stat-note">Diikuti dari navigasi samping</div>
            </div>
            <div className="ops-stat">
              <div className="ops-stat-label">Tarif instruktur</div>
              <div className="ops-stat-value">
                {rupiah(defaultRates.find((r) => r.peran === "INSTRUKTUR")?.nominalPerPertemuan ?? null)}
              </div>
              <div className="ops-stat-note">
                Per pertemuan{transportRate > 0 ? ` · transport ${rupiah(transportRate)}/hari` : ""}
              </div>
            </div>
            <div className="ops-stat">
              <div className="ops-stat-label">Tarif asisten dosen</div>
              <div className="ops-stat-value">
                {rupiah(defaultRates.find((r) => r.peran === "ASISTEN_DOSEN")?.nominalPerPertemuan ?? null)}
              </div>
              <div className="ops-stat-note">Per pertemuan, tanpa transport</div>
            </div>
            <div className="ops-stat">
              <div className="ops-stat-label">Tarif khusus MK</div>
              <div className="ops-stat-value">{overrideRates.length}</div>
              <div className="ops-stat-note">Override mengalahkan default</div>
            </div>
          </div>

          <div className="card reveal reveal-2">
            <div className="card-head">
              <div>
                <div className="card-title">Tarif default prodi</div>
                <div className="card-note">
                  Dipakai untuk semua mata kuliah yang belum memiliki tarif khusus. Transport instruktur
                  dihitung terpisah sekali per hari.
                </div>
              </div>
            </div>
            <div className="insentif-rate-grid">
              {PERAN.map((peran) => {
                const rate = defaultRates.find((r) => r.peran === peran);
                const badgeClass =
                  peran === "INSTRUKTUR" ? "badge-info" : "badge-warning";
                const sudahDiatur =
                  rate?.nominalPerPertemuan !== null && rate?.nominalPerPertemuan !== 0;
                return (
                  <div className="insentif-rate-card" key={peran}>
                    <div className="insentif-rate-head">
                      <div>
                        <label className="insentif-rate-label" htmlFor={`rate-default-${peran}`}>
                          {PERAN_LABEL[peran]}
                        </label>
                        <p className="insentif-rate-note">Default prodi per pertemuan tervalidasi</p>
                      </div>
                      <span className={`badge ${badgeClass}`}>
                        {sudahDiatur ? rupiah(rate?.nominalPerPertemuan ?? null) : "Belum diatur"}
                      </span>
                    </div>
                    <div className="insentif-rate-control">
                      <span className="insentif-rate-currency" aria-hidden="true">
                        Rp
                      </span>
                      <input
                        id={`rate-default-${peran}`}
                        className="input"
                        type="number"
                        min={0}
                        step={1000}
                        defaultValue={rate?.nominalPerPertemuan ?? 0}
                        key={`${peran}-${rate?.id || "none"}`}
                        disabled={!ratesData?.canWrite || saving}
                      />
                      <button
                        type="button"
                        className="btn btn-secondary"
                        id={`rate-save-${peran}`}
                        disabled={!ratesData?.canWrite || saving}
                        onClick={() =>
                          saveRate({
                            peran,
                            nominalPerPertemuan:
                              (document.getElementById(`rate-default-${peran}`) as HTMLInputElement)?.value ||
                              "0",
                          })
                        }
                      >
                        Simpan
                      </button>
                    </div>
                    <p className="field-hint">Nominal rupiah per pertemuan tervalidasi.</p>
                  </div>
                );
              })}
              <div className="insentif-rate-card insentif-rate-card-transport">
                <div className="insentif-rate-head">
                  <div>
                    <label className="insentif-rate-label" htmlFor="rate-transport-INSTRUKTUR">
                      Transport instruktur
                    </label>
                    <p className="insentif-rate-note">
                      Sekali per hari mengajar. Beberapa sesi pada hari yang sama tetap dihitung satu.
                    </p>
                  </div>
                  <span className="badge badge-info">
                    {transportRate > 0 ? `${rupiah(transportRate)} / hari` : "Belum diatur"}
                  </span>
                </div>
                <div className="insentif-rate-control">
                  <span className="insentif-rate-currency" aria-hidden="true">
                    Rp
                  </span>
                  <input
                    id="rate-transport-INSTRUKTUR"
                    className="input"
                    type="number"
                    min={0}
                    step={1000}
                    defaultValue={transportRate}
                    key={`transport-${defaultRates.find((r) => r.peran === "INSTRUKTUR")?.id || "none"}`}
                    disabled={!ratesData?.canWrite || saving}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    id="rate-transport-save-INSTRUKTUR"
                    disabled={!ratesData?.canWrite || saving}
                    onClick={() =>
                      saveRate({
                        peran: "INSTRUKTUR",
                        nominalTransportasi:
                          (document.getElementById("rate-transport-INSTRUKTUR") as HTMLInputElement)
                            ?.value || "0",
                      })
                    }
                  >
                    Simpan
                  </button>
                </div>
                <p className="field-hint">
                  Hanya untuk instruktur. Asisten dosen tidak menerima insentif transportasi.
                </p>
              </div>
            </div>
          </div>

          <div className="card reveal reveal-3">
            <div className="card-head">
              <div>
                <div className="card-title">Tarif khusus mata kuliah</div>
                <div className="card-note">Atur pengecualian untuk mata kuliah tertentu pada periode ini.</div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={!ratesData?.canWrite}
                onClick={() => setEditor({ peran: "INSTRUKTUR", mataKuliahId: "", nominal: "" })}
              >
                <Icon name="plus" size={14} /> Atur tarif
              </button>
            </div>
            <div className="table-wrap insentif-override-wrap">
              <table className="table insentif-override-table">
                <thead>
                  <tr>
                    <th>Mata kuliah</th>
                    <th>Peran</th>
                    <th className="num">Tarif</th>
                    <th>Sumber</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {overrideRates.length === 0 && (
                    <tr>
                      <td colSpan={5}>
                        <div className="empty">
                          <div className="empty-title">Belum ada tarif khusus</div>
                          <div className="empty-text">Semua mata kuliah masih memakai tarif default prodi.</div>
                        </div>
                      </td>
                    </tr>
                  )}
                  {overrideRates.map((rate) => (
                    <tr key={rate.id}>
                      <td data-label="Mata kuliah">
                        <span className="mono" style={{ fontFamily: "var(--font-mono)" }}>
                          {rate.mataKuliah?.kode || "-"}
                        </span>{" "}
                        {rate.mataKuliah?.nama || "-"}
                      </td>
                      <td data-label="Peran">{rate.peranLabel}</td>
                      <td className="num" data-label="Tarif">{rupiah(rate.nominalPerPertemuan)}</td>
                      <td data-label="Sumber">
                        <span className="badge badge-info">Override MK</span>
                      </td>
                      <td data-label="Aksi">
                        <div className="table-actions">
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={!ratesData?.canWrite}
                            onClick={() =>
                              setEditor({
                                peran: rate.peran,
                                mataKuliahId: rate.mataKuliahId || "",
                                nominal: String(rate.nominalPerPertemuan),
                              })
                            }
                          >
                            <Icon name="edit" size={14} /> Ubah
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={!ratesData?.canWrite}
                            onClick={() => deleteRate(rate)}
                          >
                            <Icon name="trash" size={14} /> Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {(isPengajar || tab === "rekap") && (
        <>
          <div className="ops-strip reveal reveal-2">
            <div className="ops-stat">
              <div className="ops-stat-label">Pertemuan tervalidasi</div>
              <div className="ops-stat-value">{ringkasan.totalPertemuan}</div>
              <div className="ops-stat-note">Hadir · KM &amp; kaprodi</div>
            </div>
            <div className="ops-stat">
              <div className="ops-stat-label">Total insentif</div>
              <div className="ops-stat-value">{rupiah(ringkasan.totalNominal)}</div>
              <div className="ops-stat-note">
                {ringkasan.totalTransport > 0
                  ? `Termasuk transport ${rupiah(ringkasan.totalTransport)}`
                  : "Sesuai tarif berlaku"}
              </div>
            </div>
            <div className="ops-stat">
              <div className="ops-stat-label">Pengajar</div>
              <div className="ops-stat-value">{ringkasan.pengajarCount}</div>
              <div className="ops-stat-note">{ringkasan.mataKuliahCount} mata kuliah</div>
            </div>
            <div className={`ops-stat ${ringkasan.belumDiaturCount > 0 ? "is-alert" : ""}`}>
              <div className="ops-stat-label">Belum ada tarif</div>
              <div className="ops-stat-value">{ringkasan.belumDiaturCount}</div>
              <div className="ops-stat-note">Baris belum dihitung</div>
            </div>
          </div>

          <div className="card reveal reveal-2 insentif-rekap-card">
            <div className="card-head">
              <div>
                <div className="card-title">Rekap insentif</div>
                <div className="card-note">
                  Dikelompokkan berdasarkan peran, lalu per pengajar. Gunakan filter Bulan untuk membatasi periode.
                  Hanya pertemuan hadir yang divalidasi KM dan disetujui kaprodi yang dihitung. Transport instruktur
                  dihitung sekali per hari, bukan per sesi.
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => void exportExcel()}
                  disabled={!people.length || exporting}
                >
                  <Icon name="report" size={14} />{" "}
                  {exporting ? "Menyiapkan..." : "Ekspor Excel"}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => void load()}
                  disabled={loading}
                >
                  <Icon name="refresh" size={14} /> Muat ulang
                </button>
              </div>
            </div>
            <div className="krec-tools">
              {showProdiFilter && (
                <div className="field krec-filter">
                  <label className="field-label" htmlFor="insentif-prodi">
                    Program studi
                  </label>
                  <select
                    id="insentif-prodi"
                    className="input"
                    value={prodiId}
                    onChange={(e) => changeProdi(e.target.value)}
                  >
                    <option value="">Semua prodi</option>
                    {(rekapData?.prodis || []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nama}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="field krec-filter">
                <label className="field-label" htmlFor="insentif-mk">
                  Mata kuliah
                </label>
                <select
                  id="insentif-mk"
                  className="input"
                  value={courseFilter}
                  onChange={(e) => {
                    setCourseFilter(e.target.value);
                  }}
                >
                  <option value="">Semua mata kuliah</option>
                  {(rekapData?.mataKuliah || []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.kode} · {c.nama}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field krec-filter">
                <label className="field-label" htmlFor="insentif-bulan">
                  Bulan
                </label>
                <select
                  id="insentif-bulan"
                  className="input"
                  value={bulan}
                  onChange={(e) => {
                    setBulan(e.target.value);
                  }}
                >
                  <option value="">Semua bulan</option>
                  {bulanOptions.map((key) => (
                    <option key={key} value={key}>
                      {bulanLabel(key)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field krec-filter" style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
                <label className="field-label" style={{ marginBottom: 6, width: 100 }}>
                  Pertemuan
                </label>
                <div style={{ display: "flex", gap: 6, flex: 1 }}>
                  <input
                    id="insentif-pertemuan-dari"
                    className="input"
                    type="number"
                    min={1}
                    placeholder="Dari"
                    value={pertemuanDari}
                    onChange={(e) => setPertemuanDari(e.target.value)}
                  />
                  <span style={{ alignSelf: "center", fontSize: 12, color: "var(--ink-soft)" }}>–</span>
                  <input
                    id="insentif-pertemuan-sampai"
                    className="input"
                    type="number"
                    min={1}
                    placeholder="Sampai"
                    value={pertemuanSampai}
                    onChange={(e) => setPertemuanSampai(e.target.value)}
                  />
                </div>
              </div>
              <div className="field krec-search">
                <label className="field-label" htmlFor="insentif-search">
                  Cari pengajar
                </label>
                <input
                  id="insentif-search"
                  className="input"
                  placeholder="Nama, email, atau kode MK"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                  }}
                />
              </div>
            </div>
            <div className="staff-role-switch">
              <div
                className="staff-role-tabs"
                role="tablist"
                aria-label="Pilih data pengajar insentif"
                onKeyDown={handleTabKeyDown}
              >
                <button
                  type="button"
                  role="tab"
                  id={tabInstrukturId}
                  aria-selected={peranTab === "INSTRUKTUR"}
                  aria-controls={panelInstrukturId}
                  tabIndex={peranTab === "INSTRUKTUR" ? 0 : -1}
                  className={`staff-role-tab${peranTab === "INSTRUKTUR" ? " is-active" : ""}`}
                  onClick={() => setPeranTab("INSTRUKTUR")}
                >
                  <Icon name="staff" size={15} />
                  Instruktur
                  <span className="staff-role-tab-count">{peopleByPeran.INSTRUKTUR.length}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  id={tabAsistenId}
                  aria-selected={peranTab === "ASISTEN_DOSEN"}
                  aria-controls={panelAsistenId}
                  tabIndex={peranTab === "ASISTEN_DOSEN" ? 0 : -1}
                  className={`staff-role-tab${peranTab === "ASISTEN_DOSEN" ? " is-active" : ""}`}
                  onClick={() => setPeranTab("ASISTEN_DOSEN")}
                >
                  <Icon name="users" size={15} />
                  Asisten Dosen
                  <span className="staff-role-tab-count">{peopleByPeran.ASISTEN_DOSEN.length}</span>
                </button>
              </div>
            </div>
            <div id={panelInstrukturId} role="tabpanel" aria-labelledby={tabInstrukturId} hidden={peranTab !== "INSTRUKTUR"}>
              {peranTab === "INSTRUKTUR" ? (
                renderPersonTable(
                  "INSTRUKTUR",
                  peopleByPeran.INSTRUKTUR,
                  instrukturPage,
                  instrukturPageSize,
                  (nextPage, nextSize) => {
                    setInstrukturPage(nextPage);
                    setInstrukturPageSize(nextSize);
                  },
                )
              ) : null}
            </div>
            <div id={panelAsistenId} role="tabpanel" aria-labelledby={tabAsistenId} hidden={peranTab !== "ASISTEN_DOSEN"}>
              {peranTab === "ASISTEN_DOSEN" ? (
                renderPersonTable(
                  "ASISTEN_DOSEN",
                  peopleByPeran.ASISTEN_DOSEN,
                  asistenPage,
                  asistenPageSize,
                  (nextPage, nextSize) => {
                    setAsistenPage(nextPage);
                    setAsistenPageSize(nextSize);
                  },
                )
              ) : null}
            </div>
          </div>
        </>
      )}

      <Modal
        open={!!editor}
        onClose={() => setEditor(null)}
        title="Atur tarif mata kuliah"
        subtitle="Tarif khusus mengalahkan tarif default prodi pada periode yang sama."
        eyebrow="Insentif"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setEditor(null)}>
              Batal
            </button>
            <button
              type="button"
              className="btn"
              disabled={saving || !editor?.mataKuliahId}
              onClick={() => {
                if (!editor) return;
                void saveRate({
                  peran: editor.peran,
                  mataKuliahId: editor.mataKuliahId,
                  nominalPerPertemuan: editor.nominal,
                });
              }}
            >
              Simpan tarif
            </button>
          </>
        }
      >
        {editor && (
          <div className="ui-modal-section">
            <div className="ui-modal-field">
              <label className="ui-modal-label" htmlFor="insentif-editor-mk">
                Mata kuliah
              </label>
              <select
                id="insentif-editor-mk"
                className="ui-modal-input"
                value={editor.mataKuliahId}
                onChange={(e) => setEditor({ ...editor, mataKuliahId: e.target.value })}
              >
                <option value="">Pilih mata kuliah</option>
                {(rekapData?.mataKuliah || ratesData?.mataKuliah || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.kode} · {c.nama}
                  </option>
                ))}
              </select>
            </div>
            <div className="ui-modal-field">
              <label className="ui-modal-label" htmlFor="insentif-editor-peran">
                Peran
              </label>
              <select
                id="insentif-editor-peran"
                className="ui-modal-input"
                value={editor.peran}
                onChange={(e) => setEditor({ ...editor, peran: e.target.value as Peran })}
              >
                {PERAN.map((peran) => (
                  <option key={peran} value={peran}>
                    {PERAN_LABEL[peran]}
                  </option>
                ))}
              </select>
            </div>
            <div className="ui-modal-field">
              <label className="ui-modal-label" htmlFor="insentif-editor-nominal">
                Nominal per pertemuan (Rp)
              </label>
              <input
                id="insentif-editor-nominal"
                className="ui-modal-input"
                type="number"
                min={0}
                step={1000}
                value={editor.nominal}
                onChange={(e) => setEditor({ ...editor, nominal: e.target.value })}
              />
              <div className="ui-modal-hint">Isi 0 untuk tarif tanpa nominal.</div>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={!!detail}
        onClose={() => setDetail(null)}
        title={detail ? `${detail.user.nama} · ${detail.mataKuliah.kode}` : "Detail insentif"}
        subtitle={detail ? `${detail.peranLabel} · ${detail.mataKuliah.nama}` : undefined}
        eyebrow="Rincian pertemuan"
        size="xl"
        footer={
          <button type="button" className="btn btn-secondary" onClick={() => setDetail(null)}>
            Tutup
          </button>
        }
      >
        {detail && (
          <div className="ins-detail">
            {/* Ringkasan pengajar */}
            <div className="ins-detail-hero">
              <div className="ins-detail-hero-id">
                <span className="insentif-avatar" aria-hidden="true">
                  {detail.user.nama.slice(0, 1).toUpperCase()}
                </span>
                <div className="ins-detail-hero-text">
                  <strong>{detail.user.nama}</strong>
                  <span>{detail.user.email}</span>
                </div>
              </div>
              <div className="ins-detail-hero-stats">
                <div className="ins-detail-hero-stat">
                  <span className="ins-detail-hero-value">{detail.pertemuanCount}</span>
                  <span className="ins-detail-hero-label">Pertemuan</span>
                </div>
                <div className="ins-detail-hero-stat">
                  <span className="ins-detail-hero-value">{rupiah(detail.tarif)}</span>
                  <span className="ins-detail-hero-label">Tarif / pertemuan</span>
                </div>
                <div className="ins-detail-hero-stat is-total">
                  <span className="ins-detail-hero-value">{rupiah(detail.total)}</span>
                  <span className="ins-detail-hero-label">Total insentif</span>
                </div>
              </div>
            </div>

            {/* Rincian per kelas */}
            <div className="ins-detail-grouped">
              {Array.from(grupPerKelas(detail.pertemuan).entries()).map(([kelas, list]) => {
                const lab = list[0].labKode || "—";
                return (
                  <section key={kelas} className="ins-class-group">
                    <header className="ins-class-group-head">
                      <div className="ins-class-group-id">
                        <span className="ins-class-badge">Kelas {kelas}</span>
                        <span className="ins-class-group-count">{list.length} pertemuan</span>
                      </div>
                      <span className="ins-class-group-sub">
                        {detail.mataKuliah.kode} · {lab}
                      </span>
                    </header>
                    <div className="ins-class-table-wrap">
                      <table className="table ins-class-table">
                        <thead>
                          <tr>
                            <th>Tanggal</th>
                            <th className="num">No.</th>
                            <th>Jam</th>
                            <th>Validasi</th>
                          </tr>
                        </thead>
                        <tbody>
                          {list.map((p) => (
                            <tr key={p.id}>
                              <td>{tanggalPendek(p.tanggal)}</td>
                              <td className="num ins-class-meet-no">
                                {p.pertemuanKe != null ? `P${p.pertemuanKe}` : "—"}
                              </td>
                              <td className="ins-class-time">
                                {p.jamMulai}–{p.jamSelesai}
                              </td>
                              <td>
                                <span className="ins-class-validated">
                                  <span className="badge badge-success">KM</span>
                                  <span className="badge badge-success">Kaprodi</span>
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        )}
      </Modal>

      {confirmDialog}
    </div>
  );
}
