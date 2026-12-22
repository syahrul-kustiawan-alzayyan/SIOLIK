"use client";

import { useEffect, useState } from "react";
import { getSiteContent } from "./site";

export type PageCopy = { eyebrow: string; title: string; note: string };

/**
 * Ambil judul/pengantar halaman informasi dari konten yang diatur Admin
 * System, dengan teks bawaan agar halaman tetap tampil saat API belum siap.
 */
export function usePageCopy(key: string, fallback: PageCopy): PageCopy {
  const [copy, setCopy] = useState<PageCopy>(fallback);

  useEffect(() => {
    let alive = true;
    getSiteContent().then((content) => {
      const page = content?.pages?.[key];
      if (alive && page) {
        setCopy({
          eyebrow: page.eyebrow || fallback.eyebrow,
          title: page.title || fallback.title,
          note: page.note || fallback.note,
        });
      }
    });
    return () => {
      alive = false;
    };
    // Fallback hanya dipakai saat konten belum termuat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return copy;
}
