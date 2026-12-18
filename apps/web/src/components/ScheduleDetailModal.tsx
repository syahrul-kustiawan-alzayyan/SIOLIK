"use client";

import { Modal } from "./Modal";
import { fmtDate } from "@/lib/format";

const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

/** Modal detail jadwal: menampilkan informasi lengkap satu jadwal lab. */
export type ScheduleDetailItem = {
  id: string;
  mataKuliah: string;
  kelas?: string;
  hari: number;
  jamMulai: string;
  jamSelesai: string;
  lab?: { kode?: string; nama?: string };
  course?: {
    kode?: string;
    nama?: string;
    dosenNama?: string | null;
    dosen?: { nama?: string } | null;
    instruktur?: { nama?: string } | null;
  };
  semester?: string;
  jenis?: string;
  pengampuNama?: string | null;
  pengampu?: { nama?: string } | null;
  asistenNama?: string[] | null;
  asisten?: Array<{ nama?: string }> | null;
  tanggalMulai?: string | null;
  tanggalSelesai?: string | null;
};

type ScheduleDetailModalProps = {
  schedule: ScheduleDetailItem | null;
  onClose: () => void;
  canManage?: boolean;
  onDelete?: () => void;
};

export function ScheduleDetailModal({
  schedule,
  onClose,
  canManage = false,
  onDelete,
}: ScheduleDetailModalProps) {
  if (!schedule) return null;

  return (
    <Modal
      open
      onClose={onClose}
      title={schedule.mataKuliah}
      eyebrow="Detail jadwal"
      subtitle={`${HARI[schedule.hari] || "-"} · ${schedule.jamMulai}–${schedule.jamSelesai} · Kelas ${schedule.kelas || "-"}`}
      size="md"
      footer={
        <>
          {canManage && onDelete && (
            <button type="button" className="btn btn-danger" onClick={onDelete}>
              Hapus jadwal
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Tutup
          </button>
        </>
      }
    >
      <dl className="status-list">
        <div>
          <dt>Lab</dt>
          <dd>
            {schedule.lab?.kode || "-"}
            {schedule.lab?.nama ? ` - ${schedule.lab.nama}` : ""}
          </dd>
        </div>
        <div>
          <dt>Kode mata kuliah</dt>
          <dd>{schedule.course?.kode || "-"}</dd>
        </div>
        <div>
          <dt>Kelas</dt>
          <dd>{schedule.kelas || "-"}</dd>
        </div>
        <div>
          <dt>Hari</dt>
          <dd>{HARI[schedule.hari] || "-"}</dd>
        </div>
        <div>
          <dt>Jam</dt>
          <dd style={{ fontFamily: "var(--font-mono)" }}>
            {schedule.jamMulai}–{schedule.jamSelesai}
          </dd>
        </div>
        <div>
          <dt>Semester</dt>
          <dd>{schedule.semester || "-"}</dd>
        </div>
        <div>
          <dt>Jenis</dt>
          <dd>{schedule.jenis === "PRAKTIKUM_RUTIN" ? "Praktikum rutin" : "Kegiatan khusus"}</dd>
        </div>
        <div>
          <dt>Dosen Pengampu</dt>
          <dd>{schedule.course?.dosenNama || "-"}</dd>
        </div>
        <div>
          <dt>Instruktur</dt>
          <dd>
            {schedule.pengampuNama || schedule.course?.instruktur?.nama || "-"}
          </dd>
        </div>
        <div>
          <dt>Asisten</dt>
          <dd>
            {(() => {
              const names = Array.isArray(schedule.asistenNama)
                ? schedule.asistenNama
                : Array.isArray(schedule.asisten)
                  ? schedule.asisten.map((a: any) => a?.nama).filter(Boolean)
                  : [];
              return names.length ? names.join(", ") : "-";
            })()}
          </dd>
        </div>
        <div>
          <dt>Rentang tanggal</dt>
          <dd>
            {fmtDate(schedule.tanggalMulai)} – {fmtDate(schedule.tanggalSelesai)}
          </dd>
        </div>
      </dl>
    </Modal>
  );
}
