"use client";

import { Modal } from "@/components/Modal";
import { Icon } from "@/components/Icon";
import { cleanText } from "@/lib/format";

export type SessionQrData = {
  sesi: {
    id?: string;
    mataKuliah: string;
    kelas: string;
    jamMulai: string;
    jamSelesai: string;
    lab?: { kode?: string | null } | null;
  };
  qrToken: string;
  qrExpiresAt: string;
  marked?: number;
  materi?: string | null;
};

type SessionQrModalProps = {
  open: boolean;
  data: SessionQrData | null;
  dataUrl: string | null;
  onClose: () => void;
  /** Status validasi KM terbaru saat halaman memantau sesi. */
  validation?: { validated: number; total: number; fullyValidated: boolean } | null;
  note?: string;
};

/** Dialog QR absensi yang dipakai saat membuat maupun menampilkan ulang sesi. */
export function SessionQrModal({
  open,
  data,
  dataUrl,
  onClose,
  validation,
  note,
}: SessionQrModalProps) {
  if (!data || !dataUrl) return null;

  const validateHref = `/attendance/validate?token=${encodeURIComponent(data.qrToken)}`;

  function downloadQr() {
    if (!dataUrl || !data) return;
    const link = document.createElement("a");
    link.download = `qr-absensi-${data.sesi.mataKuliah}-${data.sesi.kelas}.png`
      .replace(/\s+/g, "-")
      .toLowerCase();
    link.href = dataUrl;
    link.click();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow="QR absensi"
      title="QR code sesi"
      subtitle="Tampilkan di layar lab untuk dipindai KM kelas."
      size="md"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={downloadQr}>
            <Icon name="external" size={14} /> Unduh QR
          </button>
          <a
            className="btn btn-primary"
            href={validateHref}
            target="_blank"
            rel="noreferrer"
          >
            <Icon name="scan-line" size={14} /> Buka halaman validasi
          </a>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Tutup
          </button>
        </>
      }
    >
      <div className="qr-panel class-qr-panel">
        <div className="qr-wrapper">
          <img src={dataUrl} alt="QR code absensi" className="class-qr-image" />
        </div>
        <div className="qr-info">
          <p>
            <strong>{cleanText(data.sesi.mataKuliah)}</strong> · Kelas {data.sesi.kelas}
          </p>
          <p>
            {data.sesi.jamMulai}–{data.sesi.jamSelesai} ·{" "}
            {data.sesi.lab?.kode || "Lab"}
          </p>
          <p className="class-qr-expiry">
            Berlaku sampai{" "}
            {new Date(data.qrExpiresAt).toLocaleString("id-ID", {
              day: "2-digit",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
          {data.materi && (
            <p className="class-qr-expiry">
              <strong>Materi:</strong> {cleanText(data.materi)}
            </p>
          )}
          {typeof data.marked === "number" && (
            <p className="class-qr-expiry">
              {data.marked} anggota tim telah ditandai
            </p>
          )}
        </div>

        {validation && (
          <div
            className={`class-qr-status ${
              validation.fullyValidated ? "is-validated" : "is-waiting"
            }`}
            role="status"
            aria-live="polite"
          >
            {validation.fullyValidated ? (
              <>
                <Icon name="check" size={14} />
                <span>Tervalidasi KM. Mengembalikan ke halaman kelas…</span>
              </>
            ) : (
              <>
                <span className="class-qr-pulse" aria-hidden="true" />
                <span>
                  Menunggu validasi KM · {validation.validated}/{validation.total} catatan
                  tervalidasi
                </span>
              </>
            )}
          </div>
        )}

        <div className="qr-hint class-qr-hint">
          <Icon name="info" size={14} />
          {note ||
            "KM kelas memindai QR ini dengan kamera ponsel untuk membuka halaman validasi."}
        </div>
      </div>
    </Modal>
  );
}
