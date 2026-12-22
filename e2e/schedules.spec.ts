import { expect, test } from "@playwright/test";
import * as fs from "node:fs";
import * as path from "node:path";
import { PrismaClient } from "@prisma/client";
import { login } from "./helpers";

/** Muat DATABASE_URL dari .env agar uji dapat menanam jadwal sekali pakai. */
(function muatEnv() {
  if (process.env.DATABASE_URL) return;
  try {
    const envPath = path.join(__dirname, "..", ".env");
    if (fs.existsSync(envPath)) {
      for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
        const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
        if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
      }
    }
  } catch {
    /* abaikan */
  }
})();

test.describe("Detail jadwal", () => {
  test.beforeEach(async ({ page }) => {
    await login(page, "admin");
    await page.goto("/schedules");
  });

  test("card pada tampilan grid membuka detail jadwal", async ({ page }) => {
    const card = page.locator("button.tt-block").first();
    await expect(card).toBeVisible();
    await card.click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    await expect(dialog).toContainText(/detail jadwal/i);
    await expect(dialog).toContainText(/lab/i);
    await expect(dialog).toContainText(/jam/i);
    await expect(dialog).toContainText(/pengampu/i);
    await expect(dialog).toContainText(/rentang tanggal/i);

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });

  test("nama mata kuliah pada tampilan daftar membuka detail yang sama", async ({ page }) => {
    await page.getByRole("button", { name: "Daftar" }).click();

    const trigger = page.locator("button.schedule-course-btn").first();
    await expect(trigger).toBeVisible();
    await trigger.click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(/detail jadwal/i);
    await dialog.locator(".ui-modal-footer button").last().click();
    await expect(dialog).toHaveCount(0);
  });
});

test.describe("Detail jadwal publik", () => {
  test("card pada informasi jadwal membuka detail tanpa keluar halaman", async ({ page }) => {
    await page.goto("/informasi/jadwal");
    await expect(page.locator("#landing-lab")).toBeVisible();

    let card = page.locator("button.tt-block").first();
    for (let i = 0; i < 7; i++) {
      await page.locator(".chip").nth(i).click();
      if ((await page.locator("button.tt-block").count()) > 0) break;
    }
    card = page.locator("button.tt-block").first();
    await expect(card).toBeVisible();
    await card.click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    await expect(dialog).toContainText(/detail jadwal/i);
    await expect(dialog).toContainText(/rentang tanggal/i);
    await expect(page).toHaveURL(/\/informasi\/jadwal$/);

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });
});

test.describe("Jadwal sekali pakai", () => {
  const prisma = new PrismaClient();
  const namaLewat = `E2E Lewat ${Date.now().toString(36)}`;
  const namaDepan = `E2E Depan ${Date.now().toString(36)}`;
  const ids: string[] = [];

  /** Jadwal sekali pakai (kegiatan khusus) pada satu tanggal tertentu. */
  async function tanam(nama: string, tanggal: Date) {
    const lab = await prisma.lab.findFirst({
      where: { kode: "D-II-02" },
      select: { id: true },
    });
    expect(lab, "lab uji D-II-02 harus ada").not.toBeNull();
    // Periode berjalan = status AKTIF dan tanggal kalender Jakarta hari ini
    // berada di dalam rentang tanggalMulai..tanggalSelesai (inklusif).
    const todayWib = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const activePeriods = await prisma.periode.findMany({
      where: { status: "AKTIF", deletedAt: null },
      orderBy: { tanggalMulai: "desc" },
      select: { id: true, tanggalMulai: true, tanggalSelesai: true },
    });
    const periode =
      activePeriods.find(
        (p) =>
          p.tanggalMulai.toISOString().slice(0, 10) <= todayWib &&
          todayWib <= p.tanggalSelesai.toISOString().slice(0, 10),
      ) ?? activePeriods[0];
    const day = new Date(
      Date.UTC(tanggal.getFullYear(), tanggal.getMonth(), tanggal.getDate()),
    );
    const jadwal = await prisma.schedule.create({
      data: {
        labId: lab!.id,
        mataKuliah: nama,
        kelas: "E2E",
        hari: day.getUTCDay(),
        jamMulai: "19:00",
        jamSelesai: "20:00",
        tanggalMulai: day,
        tanggalSelesai: day,
        semester: "E2E",
        jenis: "KEGIATAN_KHUSUS",
        status: "AKTIF",
        periodeId: periode?.id ?? null,
      },
    });
    ids.push(jadwal.id);
  }

  test.beforeAll(async () => {
    const lewat = new Date();
    lewat.setDate(lewat.getDate() - 7);
    const depan = new Date();
    depan.setDate(depan.getDate() + 3);
    await tanam(namaLewat, lewat);
    await tanam(namaDepan, depan);
  });

  test.afterAll(async () => {
    if (ids.length) {
      await prisma.schedule.deleteMany({ where: { id: { in: ids } } });
    }
    await prisma.$disconnect();
  });

  test("jadwal tambahan yang sudah lewat hilang, yang belum lewat tetap tampil", async ({ page }) => {
    await login(page, "admin");
    await page.goto("/schedules");
    await page.getByRole("button", { name: "Daftar" }).click();
    await expect(page.locator("button.schedule-course-btn").first()).toBeVisible();

    // Jadwal sekali pakai yang tanggalnya sudah lewat tidak boleh tampil lagi.
    await expect(page.getByText(namaLewat)).toHaveCount(0);

    // Jadwal sekali pakai yang belum lewat tetap tampil dan ditandai sekali pakai.
    const depan = page.getByText(namaDepan).first();
    await expect(depan).toBeVisible();
    await expect(page.getByText(/sekali pakai/i).first()).toBeVisible();
  });
});
