import { expect, test, type Page } from "@playwright/test";
import * as ExcelJS from "exceljs";
import { readFile } from "node:fs/promises";
import { ACCOUNTS, assertNoHorizontalOverflow, login, logout, type Role } from "./helpers";

const KAPRODI: { role: Role; nama: string; prodi: string }[] = [
  { role: "kaprodiTif", nama: "Kaprodi Teknik Informatika", prodi: "Teknik Informatika" },
  { role: "kaprodiSis", nama: "Kaprodi Sistem Informasi", prodi: "Sistem Informasi" },
];

async function expectDashboard(page: Page, nama: string, prodi: string) {
  await expect(page).toHaveURL(/\/kaprodi$/);
  await expect(page.locator("h1.page-title")).toContainText(nama);
  await expect(page.locator(".page-subtitle")).toContainText(prodi);
  await expect(page.locator(".alert-danger")).toHaveCount(0);

  // Data prodi harus benar-benar termuat, bukan sekadar halaman kosong.
  await expect(page.locator("table tbody tr")).not.toHaveCount(0, { timeout: 20_000 });

  // Ringkasan operasional dari /prodi kini hidup di satu dasbor ini.
  await expect(page.getByRole("heading", { name: "Pemanfaatan lab" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ringkasan mingguan" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Perlu perhatian hari ini" })).toBeVisible();
  await expect(page.locator(".ops-stat-note", { hasText: "catatan instruktur" })).toBeVisible();
  await assertNoHorizontalOverflow(page);
}

test.describe("Dasbor kaprodi", () => {
  for (const { role, nama, prodi } of KAPRODI) {
    test(`${ACCOUNTS[role].email} dapat membuka dasbor prodi miliknya`, async ({ page }) => {
      test.setTimeout(90_000);
      const forbidden: string[] = [];
      page.on("response", (res) => {
        if (res.status() === 403) forbidden.push(new URL(res.url()).pathname);
      });

      await login(page, role);
      await expectDashboard(page, nama, prodi);

      // Filter mingguan tersimpan di URL agar kembali dari detail tidak hilang.
      await page.locator("#kaprodi-week").fill("2026-11-16");
      await expect(page).toHaveURL(/weekStart=2026-11-16/);

      // Menu yang dipakai kaprodi harus tampil dan tidak mengarah ke redirect loop.
      await expect(
        page.locator(
          '.rail-link[href="/kaprodi"], .rail-link[href="/schedules"], .rail-link[href="/attendance"], .rail-link[href="/courses"], .rail-link[href="/staff"]',
        ),
      ).toHaveCount(5);
      await expect(page.locator('.rail-link[href="/prodi"]')).toHaveCount(0);
      await expect(page.locator('.rail-link[href="/attendance"]')).toContainText("Rekap Absensi");
      // Dasbor instruktur dan Mata Kuliah Saya bukan menu kaprodi; keduanya
      // membuat sidebar tampak duplikat dengan Dasbor Kaprodi dan Mata Kuliah.
      await expect(page.locator('.rail-link[href="/instruktur"]')).toHaveCount(0);
      await expect(page.locator('.rail-link[href="/instruktur/matakuliah"]')).toHaveCount(0);
      // Menu instruktur & asisten dari /staff tampil untuk kaprodi.
      await expect(page.locator('.rail-link[href="/staff"]')).toContainText("Instruktur & Asisten");
      const railHrefs = await page.locator(".rail-link").evaluateAll((links) =>
        links.map((a) => a.getAttribute("href") || ""),
      );
      expect(new Set(railHrefs).size, "menu sidebar kaprodi tidak boleh duplikat").toBe(railHrefs.length);
      await expect(page.locator('.rail-link[href="/attendance"]')).toContainText("Rekap Absensi");
      // Halaman validasi KM tidak ada di menu kaprodi, tetapi tetap publik:
      // KM kelas membukanya dari hasil pindai QR tanpa login.
      await expect(page.locator('.rail-link[href="/attendance/validate"]')).toHaveCount(0);
      await page.goto("/attendance/validate");
      await expect(page).toHaveURL(/\/attendance\/validate$/);
      await expect(page.getByRole("heading", { name: "Pindai QR dari instruktur" })).toBeVisible();

      // Fokus verifikasi dua halaman yang berubah: rekap absensi dan mata kuliah prodi.
      for (const href of ["/attendance", "/courses"]) {
        await page.goto(href);
        await expect(page).toHaveURL(new RegExp(`${href}$`));
        if (href === "/attendance") {
          // Absensi kaprodi adalah rekap sesi instruktur, bukan form scan QR.
          await expect(page.getByRole("heading", { name: "Rekap Absensi Instruktur" })).toBeVisible();
          await expect(page.getByRole("heading", { name: /Rekap per Mata Kuliah/ })).toBeVisible();
          await expect(page.locator(".krec-tools")).toBeVisible();
          await expect(page.locator("#krec-mk")).toBeVisible();
          await expect(page.locator("#krec-kelas")).toBeVisible();
          await expect(page.locator("#qr")).toHaveCount(0);
          await expect(page.locator(".alert-danger")).toHaveCount(0);

          // Halaman utama memakai kartu per mata kuliah, bukan tabel.
          await expect(page.locator(".krec-course-card").first()).toBeVisible({ timeout: 20_000 });
          await expect(page.locator("table tbody tr")).toHaveCount(0);
          await assertNoHorizontalOverflow(page);

          const kodeSendiri = role === "kaprodiTif" ? "GK" : "TLKD";
          const kodeProdiLain = role === "kaprodiTif" ? "TLKD" : "GK";
          const kodeCards = page.locator(".krec-card-kode");
          const codes = (await kodeCards.allInnerTexts()).map((s) => s.trim());
          expect(codes.length, "mata kuliah prodi harus tampil sebagai kartu").toBeGreaterThan(0);
          expect(codes, "mata kuliah prodi sendiri harus tampil").toContain(kodeSendiri);
          expect(codes, "mata kuliah prodi lain tidak boleh tampil").not.toContain(kodeProdiLain);

          // Filter kelas tetap tersedia di atas kartu dan tidak memecah tampilan.
          const kelasOptions = await page.locator("#krec-kelas option").evaluateAll((els) =>
            els.map((e) => (e as HTMLOptionElement).value).filter(Boolean),
          );
          expect(kelasOptions.length).toBeGreaterThan(0);
          await page.locator("#krec-kelas").selectOption(kelasOptions[0]);
          await expect(page.locator(".krec-filter-note")).toContainText("Menampilkan");
          await expect(page.locator(".krec-course-card").first()).toBeVisible();
          await assertNoHorizontalOverflow(page);
          await page.locator("#krec-kelas").selectOption("");

          // Rekap dapat diunduh sebagai Excel untuk keperluan akreditasi.
          const downloadPromise = page.waitForEvent("download");
          await page.getByRole("button", { name: /ekspor excel/i }).click();
          const download = await downloadPromise;
          expect(download.suggestedFilename()).toMatch(/^rekap-absensi-.+\.xlsx$/);
          const rekapPath = await download.path();
          expect(rekapPath, "berkas Excel harus tersedia").toBeTruthy();
          const rekapWb = new ExcelJS.Workbook();
          await rekapWb.xlsx.load(await readFile(rekapPath!));
          const rekapTeks = rekapWb.worksheets[0]
            .getSheetValues()
            .flat()
            .filter(Boolean)
            .map(String)
            .join(" | ");
          expect(rekapTeks).toContain("Rekap Kehadiran per Mata Kuliah");
          expect(rekapTeks).toContain("Kode MK");

          // Kartu mata kuliah menuju halaman detail per kelas.
          const ownCard = kodeCards
            .filter({ hasText: new RegExp(`^${kodeSendiri}$`) })
            .first()
            .locator("xpath=ancestor::a");
          const hrefDetail = await ownCard.getAttribute("href");
          expect(hrefDetail, "kartu harus menuju detail rekap").toMatch(/\/attendance\/rekap\//);
          await ownCard.click();
          await expect(page).toHaveURL(/\/attendance\/rekap\//);
          await expect(page.getByRole("heading", { name: new RegExp(kodeSendiri) })).toBeVisible();
          await expect(page.locator(".krec-class-card").first()).toBeVisible();
          await assertNoHorizontalOverflow(page);

          // Kartu kelas membuka modal berisi SELURUH riwayat pertemuan kelas.
          const totalPertemuan = Number(
            (await page.locator(".krec-class-card").first().locator(".krec-card-stats > div").nth(1).locator("strong").innerText()).trim(),
          );
          await page.locator(".krec-class-card").first().click();
          await expect(page.locator(".ui-modal")).toBeVisible();
          await expect(page.locator(".ui-modal-title")).toContainText(kodeSendiri);
          await expect(page.locator(".ui-modal-sub")).toContainText(`seluruh ${totalPertemuan} pertemuan`);
          await expect(page.locator(".ui-modal-sub")).not.toContainText("pertemuan terakhir");
          await expect(page.locator(".krec-modal-summary")).toBeVisible();
          if (totalPertemuan > 0) {
            await expect(page.locator(".krec-session")).toHaveCount(totalPertemuan);
            await expect(page.locator(".krec-member").first()).toBeVisible();
          } else {
            await expect(page.getByText("Belum ada catatan untuk kelas ini")).toBeVisible();
          }
          await assertNoHorizontalOverflow(page);
          await page.locator(".ui-modal-footer button").click();
          await expect(page.locator(".ui-modal")).toHaveCount(0);
        }

        if (href === "/courses") {
          // Daftar mata kuliah untuk kaprodi hanya berisi prodi sendiri.
          await expect(page.getByRole("heading", { name: "Mata Kuliah Prodi" })).toBeVisible();
          await expect(page.locator(".course-card-enhanced:not(.is-skeleton)").first()).toBeVisible();
          await expect(page.getByText("Program studi", { exact: true })).toHaveCount(0);
          // Kaprodi hanya membaca: tidak ada aksi tambah, edit, atau hapus mata kuliah.
          await expect(page.getByRole("button", { name: /tambah mata kuliah/i })).toHaveCount(0);
          await expect(page.locator(".course-icon-btn")).toHaveCount(0);
          const codes = (await page.locator(".course-kode-badge").allInnerTexts()).map((s) => s.trim());
          const ownCodes =
            role === "kaprodiTif"
              ? ["ADBO", "DP", "GK", "JK", "PW", "SM", "STI"]
              : ["AP", "APSI", "KISE", "MPS", "RABD", "TLKD"];
          const foreignCodes =
            role === "kaprodiTif"
              ? ["AP", "APSI", "KISE", "MPS", "RABD", "TLKD"]
              : ["ADBO", "DP", "GK", "JK", "PW", "SM", "STI"];
          expect(codes.length, "mata kuliah prodi harus tampil").toBeGreaterThan(0);
          for (const code of codes) expect(ownCodes, `kode asing ${code} tidak boleh tampil`).toContain(code);
          for (const code of foreignCodes) expect(codes).not.toContain(code);
        }
      }

      // Dasbor lama tidak lagi dipakai kaprodi; akses langsung ditolak ke /kaprodi.
      await page.goto("/prodi");
      await expect(page).toHaveURL(/\/kaprodi/);

      expect(forbidden, "tidak boleh ada endpoint yang ditolak untuk kaprodi").toEqual([]);
      await page.goto("/kaprodi");
      await logout(page);
    });
  }

  test("API kaprodi hanya membaca mata kuliah prodi sendiri", async ({ browser }) => {
    test.setTimeout(60_000);
    const api = process.env.E2E_API_URL || "http://127.0.0.1:8000/api";
    const ownContext = await browser.newContext();
    const otherContext = await browser.newContext();
    const adminContext = await browser.newContext();
    try {
      // Masuk lewat API agar pengujian scoping tidak bergantung pada kecepatan UI login.
      for (const [context, role] of [
        [ownContext, "kaprodiTif"],
        [otherContext, "kaprodiSis"],
      ] as const) {
        const res = await context.request.post(`${api}/auth/login`, { data: ACCOUNTS[role] });
        expect(res.ok(), `login ${ACCOUNTS[role].email} gagal`).toBeTruthy();
      }
      const adminLogin = await adminContext.request.post(`${api}/auth/login`, { data: ACCOUNTS.admin });
      expect(adminLogin.ok(), "login admin gagal").toBeTruthy();

      const ownRes = await ownContext.request.get(`${api}/auth/me`);
      const ownCoursesRes = await ownContext.request.get(`${api}/courses`);
      const ownRecapRes = await ownContext.request.get(`${api}/attendance/kaprodi/recap`);
      const otherRes = await otherContext.request.get(`${api}/auth/me`);
      const otherCoursesRes = await otherContext.request.get(`${api}/courses`);
      for (const res of [ownRes, ownCoursesRes, ownRecapRes, otherRes, otherCoursesRes]) {
        expect(res.ok()).toBeTruthy();
      }
      const ownMe = (await ownRes.json()).user;
      const ownCourses = await ownCoursesRes.json();
      const ownRecap = await ownRecapRes.json();
      const otherMe = (await otherRes.json()).user;
      const otherCourses = await otherCoursesRes.json();

      const tifCodes = ["ADBO", "DP", "GK", "JK", "PW", "SM", "STI"];
      const sisCodes = ["AP", "APSI", "KISE", "MPS", "RABD", "TLKD"];
      expect(ownMe.prodiId).not.toBe(otherMe.prodiId);
      expect(ownCourses.length).toBeGreaterThan(0);
      expect(otherCourses.length).toBeGreaterThan(0);
      for (const course of ownCourses) expect(tifCodes).toContain(course.kode);
      for (const course of otherCourses) expect(sisCodes).toContain(course.kode);
      for (const course of ownRecap.courses) expect(tifCodes).toContain(course.kode);

      // Kaprodi tidak boleh menambah mata kuliah; hanya koordinator/admin sistem.
      const createCourseRes = await ownContext.request.post(`${api}/courses`, {
        data: {
          kode: "E2E-KAPRODI",
          nama: "Mata kuliah tidak boleh dibuat kaprodi",
          sks: 2,
          semester: 4,
          prodiId: ownMe.prodiId,
        },
      });
      expect(createCourseRes.status(), "kaprodi tidak boleh menambah mata kuliah").toBe(403);

      // Memaksa prodi lain lewat query tidak boleh membuka data prodi tersebut.
      const forcedRes = await ownContext.request.get(`${api}/courses?prodiId=${encodeURIComponent(otherMe.prodiId)}`);
      expect(forcedRes.status()).toBe(200);
      for (const course of await forcedRes.json()) expect(tifCodes).toContain(course.kode);

      // ID mata kuliah prodi lain juga tidak boleh dibaca lewat endpoint detail.
      const detailRes = await ownContext.request.get(`${api}/courses/${otherCourses[0].id}`);
      expect(detailRes.status(), "detail prodi lain harus ditolak").toBe(404);

      // Tiket kendala juga terikat prodi: kaprodi tidak melihat tiket prodi lain.
      const allIssues = await (await adminContext.request.get(`${api}/issues?limit=500`)).json();
      const ownIssuesRes = await ownContext.request.get(`${api}/issues?limit=500`);
      expect(ownIssuesRes.ok()).toBeTruthy();
      const ownIssues = await ownIssuesRes.json();
      // Data uji dapat berisi tiket yang seluruhnya milik prodi sendiri, sehingga
      // cukup memastikan tidak ada id tiket prodi lain yang bocor.
      const ownIssueIds = new Set(ownIssues.map((i: any) => i.id));
      const foreignIssue = allIssues.find((i: any) => !ownIssueIds.has(i.id));
      if (foreignIssue) {
        const foreignDetail = await ownContext.request.get(`${api}/issues/${foreignIssue.id}`);
        expect(foreignDetail.status(), "detail tiket prodi lain harus ditolak").toBe(403);
      } else {
        expect(ownIssues.length).toBeLessThanOrEqual(allIssues.length);
      }
    } finally {
      await adminContext.close();
      await otherContext.close();
      await ownContext.close();
    }
  });
});
