import { Link } from "@inertiajs/react";

/**
 * Halaman fallback untuk rute halaman yang tidak dikenal.
 */
export default function BelumDimigrasi({ path }: { path: string }) {
  return (
    <div className="card" style={{ maxWidth: 560, margin: "48px auto", padding: 28 }}>
      <h1 style={{ marginTop: 0 }}>Halaman tidak ditemukan</h1>
      <p>
        Rute <code>{path}</code> tidak tersedia di SIOLIK.
      </p>
      <div style={{ display: "flex", gap: 12, marginTop: 20 }}>
        <Link href="/courses" className="btn btn-primary">
          Ke Mata Kuliah
        </Link>
        <Link href="/login" className="btn btn-sm">
          Halaman Masuk
        </Link>
      </div>
    </div>
  );
}
