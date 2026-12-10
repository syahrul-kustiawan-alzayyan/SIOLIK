import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Validasi KM",
  description: "Validasi kehadiran tim pengajar dengan memindai QR code sesi praktikum.",
};

export default function ValidateLayout({ children }: { children: ReactNode }) {
  return children;
}
