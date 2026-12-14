import React from "react";
import type { Metadata, Viewport } from "next";
import { Archivo, IBM_Plex_Sans, IBM_Plex_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import Chrome from "@/components/Chrome";

const archivo = Archivo({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-archivo",
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

const plexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-sans",
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "SIOLIK - Sistem Informasi Operasional Laboratorium Ilmu Komputer",
    template: "%s · SIOLIK Ilkom ITG",
  },
  description:
    "Sistem Informasi Operasional Laboratorium Ilmu Komputer Institut Teknologi Garut: jadwal, peminjaman, kendala, absensi, inventaris, dan rekrutmen.",
  manifest: "/manifest.webmanifest",
  applicationName: "SIOLIK",
  authors: [{ name: "Laboratorium Ilmu Komputer ITG" }],
  openGraph: {
    title: "SIOLIK - Sistem Informasi Operasional Laboratorium Ilmu Komputer",
    description: "Jadwal, peminjaman, kendala, absensi, dan inventaris laboratorium dalam satu tempat.",
    type: "website",
    locale: "id_ID",
  },
};

export const viewport: Viewport = {
  themeColor: "#071F4D",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${archivo.variable} ${plexSans.variable} ${plexMono.variable} ${jakarta.variable}`}>
      <body>
        <a href="#konten" className="skip-link">
          Lompat ke konten
        </a>
        <Chrome>{children}</Chrome>
      </body>
    </html>
  );
}
