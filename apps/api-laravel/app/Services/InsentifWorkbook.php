<?php

namespace App\Services;

use PhpOffice\PhpSpreadsheet\Cell\Cell;
use PhpOffice\PhpSpreadsheet\Cell\Coordinate;
use PhpOffice\PhpSpreadsheet\RichText\RichText;
use PhpOffice\PhpSpreadsheet\Shared\Date as ExcelDate;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Style\Alignment;
use PhpOffice\PhpSpreadsheet\Style\Border;
use PhpOffice\PhpSpreadsheet\Style\Fill;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use PhpOffice\PhpSpreadsheet\Worksheet\PageSetup;
use PhpOffice\PhpSpreadsheet\Worksheet\Worksheet;

/**
 * Port dari apps/api/src/insentif/insentif-workbook.ts (ExcelJS → PhpSpreadsheet).
 *
 * Penyusun berkas Excel rekap insentif. Dipisahkan dari service agar aturan
 * perhitungan tetap di `InsentifService` dan tata letak berkas mudah diuji.
 *
 * Sel angka total memakai rumus Excel dengan nilai hasil perhitungan yang
 * sudah tersimpan (sama seperti `{ formula, result }` pada ExcelJS); writer
 * PhpSpreadsheet menghitung ulang rumus saat menyimpan.
 */
class InsentifWorkbook
{
    private const FONT = 'Arial';
    private const NAVY = 'FF1F3864';
    private const NAVY_SOFT = 'FF2F5597';
    private const LIGHT_BLUE = 'FFD9E2F3';
    private const PALE_BLUE = 'FFEDF2FA';
    private const PALE_AMBER = 'FFFFF2CC';
    private const LINE = 'FFB4C6E7';
    private const MUTED = 'FF595959';
    private const WHITE = 'FFFFFFFF';

    private const RP_FORMAT = '"Rp"#,##0;[Red]-"Rp"#,##0;"-"';
    private const INT_FORMAT = '#,##0;[Red]-#,##0;"-"';
    private const DATE_FORMAT = 'dd/mm/yyyy';

    private const REKAP_WIDTHS = [6, 14, 34, 27, 15, 10, 15, 16, 9, 14, 16, 17];
    private const DETAIL_WIDTHS = [5, 12, 7, 8, 10, 13, 26, 14, 14, 14, 14, 14, 34];
    private const RATE_WIDTHS = [26, 16, 14, 34, 16, 16, 16, 18];

    /** Nama bulan Indonesia (Intl id-ID, month: "long"). */
    private const BULAN_ID = [
        'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
        'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
    ];

    /**
     * Susun berkas xlsx dan kembalikan isi binernya.
     *
     * @param array<string, mixed> $data   hasil InsentifService::rekap()
     * @param array<string, mixed> $options rates/filters/kaprodiByProdi/printedAt
     */
    public static function build(array $data, array $options): string
    {
        $spreadsheet = new Spreadsheet();
        $printedAt = $options['printedAt'] ?? new \DateTime('now', new \DateTimeZone('UTC'));
        $properties = $spreadsheet->getProperties();
        $properties->setCreator('SIOLIK');
        $properties->setLastModifiedBy('SIOLIK');
        $properties->setCreated($printedAt->getTimestamp());
        $properties->setModified($printedAt->getTimestamp());

        self::buildRekapSheet($spreadsheet, $data, $options);
        self::buildDetailSheet($spreadsheet, $data, $options);
        $rates = $options['rates'] ?? [];
        if (count($rates) > 0) {
            self::buildRateSheet($spreadsheet, $data, $rates);
        }

        $spreadsheet->setActiveSheetIndex(0);

        $writer = new Xlsx($spreadsheet);
        ob_start();
        $writer->save('php://output');

        return (string) ob_get_clean();
    }

    /**
     * Nama berkas ala `insentifFilename` pada sumber.
     *
     * @param array<string, mixed> $data
     * @param array<string, mixed> $options
     */
    public static function filename(array $data, array $options): string
    {
        $prodis = $data['prodis'] ?? [];
        $filters = $options['filters'] ?? [];

        if (count($prodis) === 1) {
            $prodi = $prodis[0]['kode'] ?: $prodis[0]['nama'];
        } elseif (!empty($filters['prodiId'])) {
            $prodi = 'Prodi';
            foreach ($prodis as $item) {
                if ($item['id'] === $filters['prodiId'] && $item['kode']) {
                    $prodi = $item['kode'];
                    break;
                }
            }
        } else {
            $prodi = 'Semua-Prodi';
        }

        $bulan = !empty($filters['bulan']) ? '-' . $filters['bulan'] : '';

        $course = '';
        if (!empty($filters['mataKuliahId'])) {
            $course = '-MK';
            foreach ($data['mataKuliah'] ?? [] as $item) {
                if ($item['id'] === $filters['mataKuliahId'] && $item['kode']) {
                    $course = '-' . $item['kode'];
                    break;
                }
            }
        }

        return self::sanitizeFilename(sprintf(
            'Rekap-Insentif-%s-%s%s%s.xlsx',
            $prodi,
            $data['periode']['kode'],
            $bulan,
            $course,
        ));
    }

    /** Label bulan "YYYY-MM" menjadi "Bulan Tahun" Indonesia. */
    private static function bulanLabel(string $key): string
    {
        $parts = explode('-', $key);
        $year = (int) ($parts[0] ?? 0);
        $month = (int) ($parts[1] ?? 0);
        if (!$year || !$month) {
            return $key;
        }

        return self::BULAN_ID[$month - 1] . ' ' . $year;
    }

    /** Format tanggal pendek Indonesia untuk cell Excel ("18 Desember 2026"). */
    private static function tanggalPendek(string $value): string
    {
        $d = \DateTimeImmutable::createFromFormat('!Y-m-d', $value, new \DateTimeZone('UTC'));
        if (!$d) {
            return $value;
        }

        return sprintf(
            '%02d %s %d',
            (int) $d->format('d'),
            self::BULAN_ID[(int) $d->format('n') - 1],
            (int) $d->format('Y'),
        );
    }

    /** "YYYY-MM-DD" → DateTime UTC tengah hari, atau string asli bila tidak valid. */
    private static function excelDate(string $value): \DateTimeImmutable|string
    {
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
            return $value;
        }
        $d = \DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', $value . ' 12:00:00', new \DateTimeZone('UTC'));

        return $d ?: $value;
    }

    private static function sanitizeFilename(string $value): string
    {
        // Perkiraan NFKD: transliterasi ke ASCII bila mungkin.
        $transliterated = @iconv('UTF-8', 'ASCII//TRANSLIT', $value);
        if (is_string($transliterated) && $transliterated !== '') {
            $value = $transliterated;
        }
        $clean = preg_replace('/[^\w.\- ]+/', '', $value) ?? '';
        $clean = trim($clean);
        $clean = preg_replace('/\s+/', '-', $clean) ?? $clean;

        return substr($clean, 0, 120);
    }

    private static function fillCell(Cell $cell, string $argb): void
    {
        $cell->getStyle()
            ->getFill()
            ->setFillType(Fill::FILL_SOLID)
            ->getStartColor()
            ->setARGB($argb);
    }

    private static function applyBorder(Cell $cell): void
    {
        $borders = $cell->getStyle()->getBorders()->getAllBorders();
        $borders->setBorderStyle(Border::BORDER_THIN);
        $borders->getColor()->setARGB(self::LINE);
    }

    private static function styleTitle(Worksheet $ws, int $row, string $text, int $size = 15): void
    {
        $cell = $ws->getCell([1, $row]);
        $cell->setValue($text);
        $cell->getStyle()
            ->getFont()
            ->setName(self::FONT)
            ->setSize($size)
            ->setBold(true)
            ->getColor()
            ->setARGB(self::NAVY);
        $cell->getStyle()
            ->getAlignment()
            ->setHorizontal(Alignment::HORIZONTAL_CENTER)
            ->setVertical(Alignment::VERTICAL_CENTER);
    }

    /**
     * @param array{fill?: string, color?: string, bold?: bool, italic?: bool, size?: int, align?: string, borderAll?: bool} $opts
     */
    private static function styleMergedCell(
        Worksheet $ws,
        int $row,
        int $fromColumn,
        int $toColumn,
        string $text,
        array $opts = [],
    ): void {
        for ($col = $fromColumn; $col <= $toColumn; $col += 1) {
            $cell = $ws->getCell([$col, $row]);
            $cell->getStyle()
                ->getFont()
                ->setName(self::FONT)
                ->setSize($opts['size'] ?? 10)
                ->setBold($opts['bold'] ?? false)
                ->setItalic($opts['italic'] ?? false)
                ->getColor()
                ->setARGB($opts['color'] ?? 'FF000000');
            $cell->getStyle()
                ->getAlignment()
                ->setHorizontal($opts['align'] ?? Alignment::HORIZONTAL_LEFT)
                ->setVertical(Alignment::VERTICAL_CENTER)
                ->setWrapText(true);
            if (!empty($opts['fill'])) {
                self::fillCell($cell, $opts['fill']);
            }
            if (!empty($opts['borderAll'])) {
                self::applyBorder($cell);
            }
        }
        $range = Coordinate::stringFromColumnIndex($fromColumn) . $row
            . ':' . Coordinate::stringFromColumnIndex($toColumn) . $row;
        $ws->mergeCells($range);
        $ws->getCell([$fromColumn, $row])->setValue($text);
    }

    private static function headerCell(Worksheet $ws, int $row, int $column, string $text): void
    {
        $cell = $ws->getCell([$column, $row]);
        $cell->setValue($text);
        $cell->getStyle()
            ->getFont()
            ->setName(self::FONT)
            ->setSize(10)
            ->setBold(true)
            ->getColor()
            ->setARGB(self::WHITE);
        $cell->getStyle()
            ->getAlignment()
            ->setHorizontal(Alignment::HORIZONTAL_CENTER)
            ->setVertical(Alignment::VERTICAL_CENTER)
            ->setWrapText(true);
        self::fillCell($cell, self::NAVY);
        self::applyBorder($cell);
    }

    /**
     * @param array{align?: string, format?: string, bold?: bool, fill?: string, wrap?: bool} $opts
     */
    private static function bodyCell(Worksheet $ws, int $row, int $column, mixed $value, array $opts = []): Cell
    {
        $cell = $ws->getCell([$column, $row]);
        $cell->setValue($value);
        $cell->getStyle()
            ->getFont()
            ->setName(self::FONT)
            ->setSize(10)
            ->setBold($opts['bold'] ?? false);
        $cell->getStyle()
            ->getAlignment()
            ->setHorizontal($opts['align'] ?? Alignment::HORIZONTAL_LEFT)
            ->setVertical(Alignment::VERTICAL_CENTER)
            ->setWrapText($opts['wrap'] ?? false);
        if (!empty($opts['format'])) {
            $cell->getStyle()->getNumberFormat()->setFormatCode($opts['format']);
        }
        if (!empty($opts['fill'])) {
            self::fillCell($cell, $opts['fill']);
        }
        self::applyBorder($cell);

        return $cell;
    }

    /**
     * Sel rumus. Nilai hasil perhitungan ditulis oleh writer (pre-calculate),
     * setara `{ formula, result }` ExcelJS.
     *
     * @param array{format?: string, bold?: bool, fill?: string} $opts
     */
    private static function formulaCell(Worksheet $ws, int $row, int $column, string $formula, array $opts = []): Cell
    {
        return self::bodyCell($ws, $row, $column, '=' . $formula, [
            'align' => Alignment::HORIZONTAL_RIGHT,
            'format' => $opts['format'] ?? self::RP_FORMAT,
            'bold' => $opts['bold'] ?? false,
            'fill' => $opts['fill'] ?? null,
        ]);
    }

    private static function noteCell(Worksheet $ws, string $coordinate, string $note): void
    {
        $rich = new RichText();
        $rich->createText($note);
        $ws->getComment($coordinate)->setText($rich)->setAuthor('SIOLIK');
    }

    /**
     * @param int[] $widths
     */
    private static function styleSheetBase(Worksheet $ws, array $widths): void
    {
        $ws->getDefaultRowDimension()->setRowHeight(18);
        $ws->setShowGridlines(false);
        foreach ($widths as $i => $width) {
            $ws->getColumnDimension(Coordinate::stringFromColumnIndex($i + 1))->setWidth($width);
        }
    }

    private static function setupPrint(Worksheet $ws, int $repeatStart, int $repeatEnd): void
    {
        $pageSetup = $ws->getPageSetup();
        $pageSetup->setPaperSize(PageSetup::PAPERSIZE_A4);
        $pageSetup->setOrientation(PageSetup::ORIENTATION_LANDSCAPE);
        $pageSetup->setFitToPage(true);
        $pageSetup->setFitToWidth(1);
        $pageSetup->setFitToHeight(0);
        $pageSetup->setHorizontalCentered(true);

        $margins = $ws->getPageMargins();
        $margins->setLeft(0.4);
        $margins->setRight(0.4);
        $margins->setTop(0.55);
        $margins->setBottom(0.55);
        $margins->setHeader(0.25);
        $margins->setFooter(0.25);

        $pageSetup->setRowsToRepeatAtTopByStartAndEnd($repeatStart, $repeatEnd);

        $ws->getHeaderFooter()->setOddFooter('&L&8SIOLIK&R&8Halaman &P dari &N');
    }

    /** Transport per instruktur per hari, dipakai sekali saja agar tidak dobel. */
    private static function transportSummary(array $rows): array
    {
        $map = [];
        $dates = [];
        foreach ($rows as $row) {
            if (($row['peran'] ?? null) !== 'INSTRUKTUR' || ($row['tarifTransportasi'] ?? 0) <= 0) {
                continue;
            }
            $key = $row['user']['id'];
            if (!isset($map[$key])) {
                $map[$key] = ['hari' => 0, 'tarif' => 0, 'total' => 0];
                $dates[$key] = [];
            }
            if ($row['tarifTransportasi'] > $map[$key]['tarif']) {
                $map[$key]['tarif'] = $row['tarifTransportasi'];
            }
            foreach ($row['pertemuan'] as $pertemuan) {
                if (!empty($pertemuan['tanggal'])) {
                    $dates[$key][$pertemuan['tanggal']] = true;
                }
            }
        }
        foreach ($map as $key => $entry) {
            $map[$key]['hari'] = count($dates[$key]);
            $map[$key]['total'] = $map[$key]['hari'] * $map[$key]['tarif'];
        }

        return $map;
    }

    private static function groupRows(array $rows): array
    {
        $groups = [];
        foreach ($rows as $row) {
            $key = $row['prodiId'] . '|' . $row['mataKuliah']['id'];
            if (!isset($groups[$key])) {
                $groups[$key] = [
                    'prodi' => $row['prodi'],
                    'mataKuliah' => $row['mataKuliah'],
                    'rows' => [],
                ];
            }
            $groups[$key]['rows'][] = $row;
        }

        return array_values($groups);
    }

    /**
     * Bagian filter yang sama untuk lembar rekap dan detail.
     *
     * @param string $order urutan bagian: 'rekap' (search sebelum pertemuan)
     *                      atau 'detail' (search setelah pertemuan)
     * @return string[]
     */
    private static function filterParts(array $data, array $options, string $order): array
    {
        $filters = $options['filters'] ?? [];
        $prodis = $data['prodis'] ?? [];
        $parts = [];

        if (!empty($filters['prodiId'])) {
            foreach ($prodis as $item) {
                if ($item['id'] === $filters['prodiId']) {
                    $parts[] = 'Prodi ' . $item['nama'];
                    break;
                }
            }
        }
        if (!empty($filters['bulan'])) {
            $parts[] = 'Bulan ' . self::bulanLabel($filters['bulan']);
        }
        if (!empty($filters['mataKuliahId'])) {
            foreach ($data['mataKuliah'] ?? [] as $item) {
                if ($item['id'] === $filters['mataKuliahId']) {
                    $parts[] = 'MK ' . $item['kode'] . ' · ' . $item['nama'];
                    break;
                }
            }
        }

        $pertemuanParts = [];
        $dari = $filters['pertemuanDari'] ?? null;
        $sampai = $filters['pertemuanSampai'] ?? null;
        if ($dari !== null && $sampai !== null) {
            $pertemuanParts[] = "Pertemuan {$dari}–{$sampai}";
        } elseif ($dari !== null) {
            $pertemuanParts[] = "Pertemuan {$dari} ke atas";
        } elseif ($sampai !== null) {
            $pertemuanParts[] = "Pertemuan hingga {$sampai}";
        }
        $searchPart = !empty($filters['search']) ? ['Pencarian "' . $filters['search'] . '"'] : [];

        if ($order === 'rekap') {
            if ($searchPart) {
                $parts[] = $searchPart[0];
            }
            $parts = array_merge($parts, $pertemuanParts);
        } else {
            $parts = array_merge($parts, $pertemuanParts);
            $parts = array_merge($parts, $searchPart);
        }

        return $parts;
    }

    /**
     * @param array<string, mixed> $data
     * @param array<string, mixed> $options
     */
    private static function buildRekapSheet(Spreadsheet $spreadsheet, array $data, array $options): Worksheet
    {
        $ws = $spreadsheet->getActiveSheet();
        $ws->setTitle('Rekap Insentif');
        $ws->getTabColor()->setARGB(self::NAVY);
        self::styleSheetBase($ws, self::REKAP_WIDTHS);

        $rows = $data['rows'] ?? [];
        $prodis = $data['prodis'] ?? [];

        $prodiNames = [];
        foreach ($rows as $row) {
            $nama = isset($row['prodi']['nama']) ? $row['prodi']['nama'] : null;
            if ($nama) {
                $prodiNames[$nama] = true;
            }
        }
        $prodiNames = array_keys($prodiNames);
        $judulProdi = count($prodiNames) > 0
            ? implode(' · ', $prodiNames)
            : implode(' · ', array_map(fn (array $p) => $p['nama'], $prodis));

        $filterParts = self::filterParts($data, $options, 'rekap');
        $printedAt = $options['printedAt'] ?? new \DateTime('now', new \DateTimeZone('UTC'));

        self::styleTitle($ws, 1, 'REKAPITULASI INSENTIF PRAKTIKUM', 16);
        $ws->mergeCells('A1:L1');
        $ws->getRowDimension(1)->setRowHeight(28);

        self::styleMergedCell($ws, 2, 1, 12, 'PRODI ' . ($judulProdi ?: '-') . '  ·  SEMESTER ' . mb_strtoupper((string) $data['periode']['nama']), [
            'bold' => true,
            'size' => 11,
            'align' => Alignment::HORIZONTAL_CENTER,
            'color' => self::NAVY,
        ]);
        $ws->getRowDimension(2)->setRowHeight(22);

        self::styleMergedCell($ws, 3, 1, 12, (count($filterParts) > 0 ? 'Filter: ' . implode(' · ', $filterParts) . ' · ' : '') . 'Dicetak ' . self::tanggalPendek($printedAt->format('Y-m-d')), [
            'italic' => true,
            'size' => 9,
            'align' => Alignment::HORIZONTAL_CENTER,
            'color' => self::MUTED,
        ]);
        $ws->getRowDimension(3)->setRowHeight(18);
        $ws->getRowDimension(4)->setRowHeight(6);

        // Header dua tingkat, mengikuti bentuk rekap praktikum.
        for ($row = 5; $row <= 6; $row += 1) {
            for ($column = 1; $column <= 12; $column += 1) {
                $cell = $ws->getCell([$column, $row]);
                $cell->getStyle()
                    ->getFont()
                    ->setName(self::FONT)
                    ->setSize(10)
                    ->setBold(true)
                    ->getColor()
                    ->setARGB(self::WHITE);
                $cell->getStyle()
                    ->getAlignment()
                    ->setHorizontal(Alignment::HORIZONTAL_CENTER)
                    ->setVertical(Alignment::VERTICAL_CENTER)
                    ->setWrapText(true);
                self::fillCell($cell, self::NAVY);
                self::applyBorder($cell);
            }
        }
        $topHeaders = [
            1 => 'NO.',
            2 => 'KODE MK',
            3 => 'MATA KULIAH',
            4 => 'NAMA',
            5 => 'JABATAN',
            6 => 'JML SESI',
            7 => 'TARIF / SESI',
            8 => 'INSENTIF',
            9 => 'TRANSPORT',
            12 => 'TOTAL',
        ];
        foreach ($topHeaders as $column => $text) {
            $ws->getCell([$column, 5])->setValue($text);
        }
        $ws->getCell([9, 6])->setValue('HARI');
        $ws->getCell([10, 6])->setValue('TARIF / HARI');
        $ws->getCell([11, 6])->setValue('JUMLAH');
        foreach (['A5:A6', 'B5:B6', 'C5:C6', 'D5:D6', 'E5:E6', 'F5:F6', 'G5:G6', 'H5:H6', 'I5:K5', 'L5:L6'] as $range) {
            $ws->mergeCells($range);
        }
        $ws->getRowDimension(5)->setRowHeight(22);
        $ws->getRowDimension(6)->setRowHeight(20);

        $transport = self::transportSummary($rows);
        $transportAssigned = [];
        $groups = self::groupRows($rows);
        $distinctProdi = array_unique(array_map(fn (array $row) => $row['prodiId'], $rows));
        $showProdiHeader = count($distinctProdi) > 1;
        $lastProdiId = null;
        $nomor = 0;
        $rowNumber = 7;
        $subtotalRows = [];
        $totalSesi = 0;
        $totalInsentif = 0;
        $totalTransport = 0;

        foreach ($groups as $group) {
            $groupProdiId = isset($group['prodi']['id']) ? $group['prodi']['id'] : null;
            if ($showProdiHeader && $groupProdiId !== $lastProdiId) {
                $lastProdiId = $groupProdiId;
                self::styleMergedCell($ws, $rowNumber, 1, 12, 'PROGRAM STUDI ' . ((isset($group['prodi']['nama']) ? $group['prodi']['nama'] : null) ?: '-'), [
                    'fill' => self::LIGHT_BLUE,
                    'bold' => true,
                    'size' => 10,
                    'color' => self::NAVY,
                    'borderAll' => true,
                ]);
                $ws->getRowDimension($rowNumber)->setRowHeight(20);
                $rowNumber += 1;
            }

            self::styleMergedCell($ws, $rowNumber, 1, 12, $group['mataKuliah']['kode'] . '  ·  ' . $group['mataKuliah']['nama'], [
                'fill' => self::PALE_BLUE,
                'bold' => true,
                'size' => 10,
                'color' => self::NAVY,
                'borderAll' => true,
            ]);
            $ws->getRowDimension($rowNumber)->setRowHeight(20);
            $rowNumber += 1;

            $firstDataRow = $rowNumber;
            $groupSesi = 0;
            $groupInsentif = 0;
            $groupTransport = 0;

            foreach ($group['rows'] as $row) {
                $nomor += 1;
                $groupSesi += $row['pertemuanCount'];

                $tarif = $row['tarif'];
                $insentif = ($tarif ?? 0) * $row['pertemuanCount'];
                $groupInsentif += $insentif;

                $hari = 0;
                $tarifTransport = 0;
                $jumlahTransport = 0;
                $personKey = $row['user']['id'];
                $personTransport = $transport[$personKey] ?? null;
                if (
                    $row['peran'] === 'INSTRUKTUR' &&
                    $personTransport &&
                    $personTransport['hari'] > 0 &&
                    !isset($transportAssigned[$personKey])
                ) {
                    $transportAssigned[$personKey] = true;
                    $hari = $personTransport['hari'];
                    $tarifTransport = $personTransport['tarif'];
                    $jumlahTransport = $personTransport['total'];
                    $groupTransport += $jumlahTransport;
                }

                self::bodyCell($ws, $rowNumber, 1, $nomor, ['align' => Alignment::HORIZONTAL_CENTER]);
                self::bodyCell($ws, $rowNumber, 2, $row['mataKuliah']['kode'], ['align' => Alignment::HORIZONTAL_CENTER]);
                self::bodyCell($ws, $rowNumber, 3, $row['mataKuliah']['nama'], ['wrap' => true]);
                self::bodyCell($ws, $rowNumber, 4, $row['user']['nama'], ['bold' => true]);
                self::bodyCell($ws, $rowNumber, 5, $row['peranLabel']);
                self::bodyCell($ws, $rowNumber, 6, $row['pertemuanCount'], ['align' => Alignment::HORIZONTAL_CENTER, 'format' => self::INT_FORMAT]);

                $tarifCell = self::bodyCell($ws, $rowNumber, 7, $tarif ?? 0, [
                    'align' => Alignment::HORIZONTAL_RIGHT,
                    'format' => self::RP_FORMAT,
                ]);
                if ($tarif === null) {
                    self::fillCell($tarifCell, self::PALE_AMBER);
                    self::noteCell($ws, $tarifCell->getCoordinate(), 'Tarif belum diatur. Baris ini dihitung Rp0.');
                }

                self::formulaCell($ws, $rowNumber, 8, "F{$rowNumber}*G{$rowNumber}");
                self::bodyCell($ws, $rowNumber, 9, $hari, ['align' => Alignment::HORIZONTAL_CENTER, 'format' => self::INT_FORMAT]);
                self::bodyCell($ws, $rowNumber, 10, $tarifTransport, ['align' => Alignment::HORIZONTAL_RIGHT, 'format' => self::RP_FORMAT]);
                self::formulaCell($ws, $rowNumber, 11, "I{$rowNumber}*J{$rowNumber}");
                self::formulaCell($ws, $rowNumber, 12, "H{$rowNumber}+K{$rowNumber}", ['bold' => true]);

                if ($tarif === null) {
                    for ($col = 1; $col <= 12; $col += 1) {
                        if ($col !== 7) {
                            self::fillCell($ws->getCell([$col, $rowNumber]), self::PALE_AMBER);
                        }
                    }
                }
                $ws->getRowDimension($rowNumber)->setRowHeight(20);
                $rowNumber += 1;
            }

            $totalSesi += $groupSesi;
            $totalInsentif += $groupInsentif;
            $totalTransport += $groupTransport;

            self::styleMergedCell($ws, $rowNumber, 1, 5, 'Subtotal ' . $group['mataKuliah']['kode'], [
                'fill' => self::PALE_BLUE,
                'bold' => true,
                'align' => Alignment::HORIZONTAL_RIGHT,
                'borderAll' => true,
            ]);
            self::bodyCell($ws, $rowNumber, 6, $groupSesi, [
                'align' => Alignment::HORIZONTAL_CENTER,
                'format' => self::INT_FORMAT,
                'bold' => true,
                'fill' => self::PALE_BLUE,
            ]);
            self::bodyCell($ws, $rowNumber, 7, '', ['fill' => self::PALE_BLUE]);
            self::formulaCell($ws, $rowNumber, 8, "SUM(H{$firstDataRow}:H" . ($rowNumber - 1) . ')', [
                'bold' => true,
                'fill' => self::PALE_BLUE,
            ]);
            self::bodyCell($ws, $rowNumber, 9, '', ['fill' => self::PALE_BLUE]);
            self::bodyCell($ws, $rowNumber, 10, '', ['fill' => self::PALE_BLUE]);
            self::formulaCell($ws, $rowNumber, 11, "SUM(K{$firstDataRow}:K" . ($rowNumber - 1) . ')', [
                'bold' => true,
                'fill' => self::PALE_BLUE,
            ]);
            self::formulaCell($ws, $rowNumber, 12, "SUM(L{$firstDataRow}:L" . ($rowNumber - 1) . ')', [
                'bold' => true,
                'fill' => self::PALE_BLUE,
            ]);
            $subtotalRows[] = $rowNumber;
            $ws->getRowDimension($rowNumber)->setRowHeight(20);
            $rowNumber += 1;
        }

        if (count($groups) === 0) {
            self::styleMergedCell($ws, $rowNumber, 1, 12, 'Tidak ada pertemuan tervalidasi pada filter ini.', [
                'italic' => true,
                'align' => Alignment::HORIZONTAL_CENTER,
                'borderAll' => true,
            ]);
            $rowNumber += 1;
        }

        $sumSubtotal = static function (string $column) use ($subtotalRows): string {
            return count($subtotalRows) > 0
                ? implode('+', array_map(static fn (int $r) => $column . $r, $subtotalRows))
                : '0';
        };

        self::styleMergedCell($ws, $rowNumber, 1, 5, 'TOTAL KESELURUHAN', [
            'fill' => self::NAVY,
            'color' => self::WHITE,
            'bold' => true,
            'align' => Alignment::HORIZONTAL_RIGHT,
            'borderAll' => true,
        ]);
        $cell = self::bodyCell($ws, $rowNumber, 6, $totalSesi, [
            'align' => Alignment::HORIZONTAL_CENTER,
            'format' => self::INT_FORMAT,
            'bold' => true,
            'fill' => self::NAVY,
        ]);
        $cell->getStyle()->getFont()->getColor()->setARGB(self::WHITE);
        self::bodyCell($ws, $rowNumber, 7, '', ['fill' => self::NAVY]);
        $cell = self::formulaCell($ws, $rowNumber, 8, $sumSubtotal('H'), ['bold' => true, 'fill' => self::NAVY]);
        $cell->getStyle()->getFont()->getColor()->setARGB(self::WHITE);
        self::bodyCell($ws, $rowNumber, 9, '', ['fill' => self::NAVY]);
        self::bodyCell($ws, $rowNumber, 10, '', ['fill' => self::NAVY]);
        $cell = self::formulaCell($ws, $rowNumber, 11, $sumSubtotal('K'), ['bold' => true, 'fill' => self::NAVY]);
        $cell->getStyle()->getFont()->getColor()->setARGB(self::WHITE);
        $cell = self::formulaCell($ws, $rowNumber, 12, $sumSubtotal('L'), ['bold' => true, 'fill' => self::NAVY]);
        $cell->getStyle()->getFont()->getColor()->setARGB(self::WHITE);
        $ws->getRowDimension($rowNumber)->setRowHeight(24);
        $rowNumber += 2;

        $catatan = [
            '* Hanya pertemuan berstatus HADIR yang divalidasi KM dan disetujui kaprodi yang dihitung.',
            '* Transport instruktur dihitung sekali per hari mengajar; asisten dosen tidak menerima transport.',
        ];
        $instrukturUsers = [];
        $instrukturTransportRows = 0;
        foreach ($rows as $row) {
            if ($row['peran'] === 'INSTRUKTUR') {
                $instrukturUsers[$row['user']['id']] = true;
                if ($row['tarifTransportasi'] > 0) {
                    $instrukturTransportRows += 1;
                }
            }
        }
        if (count($instrukturUsers) < $instrukturTransportRows) {
            $catatan[] = '* Bila instruktur mengajar beberapa mata kuliah, transport dibebankan pada baris mata kuliah pertama.';
        }
        if (($data['summary']['belumDiaturCount'] ?? 0) > 0) {
            $catatan[] = '* ' . $data['summary']['belumDiaturCount'] . ' baris belum memiliki tarif dan dihitung Rp0 (ditandai kuning).';
        }
        foreach ($catatan as $note) {
            self::styleMergedCell($ws, $rowNumber, 1, 12, $note, [
                'italic' => true,
                'size' => 9,
                'color' => self::MUTED,
            ]);
            $rowNumber += 1;
        }

        $rowNumber += 1;
        $signatureRow = $rowNumber;
        $kaprodiName = count($prodis) === 1
            ? ($options['kaprodiByProdi'][$prodis[0]['id']] ?? null)
            : null;
        self::styleMergedCell($ws, $signatureRow, 1, 4, 'Mengetahui,', ['size' => 10]);
        self::styleMergedCell($ws, $signatureRow, 9, 12, 'Dicetak,', ['size' => 10]);
        self::styleMergedCell($ws, $signatureRow + 1, 1, 4, 'Kepala Program Studi', ['size' => 10]);
        self::styleMergedCell($ws, $signatureRow + 1, 9, 12, 'Sistem Informasi Laboratorium', ['size' => 10]);
        $ws->getRowDimension($signatureRow + 4)->setRowHeight(10);
        self::styleMergedCell($ws, $signatureRow + 5, 1, 4, $kaprodiName ?: '(...................................)', [
            'bold' => (bool) $kaprodiName,
            'size' => 10,
        ]);
        self::styleMergedCell($ws, $signatureRow + 5, 9, 12, self::tanggalPendek($printedAt->format('Y-m-d')), ['size' => 10]);

        $ws->freezePane('A7');
        self::setupPrint($ws, 5, 6);

        return $ws;
    }

    /**
     * @param array<string, mixed> $data
     * @param array<string, mixed> $options
     */
    private static function buildDetailSheet(Spreadsheet $spreadsheet, array $data, array $options): Worksheet
    {
        $ws = $spreadsheet->createSheet();
        $ws->setTitle('Detail Kehadiran');
        $ws->getTabColor()->setARGB(self::NAVY_SOFT);
        self::styleSheetBase($ws, self::DETAIL_WIDTHS);
        $ws->setShowGridlines(false);

        $rows = $data['rows'] ?? [];
        $prodis = $data['prodis'] ?? [];

        $prodiNames = [];
        foreach ($rows as $row) {
            $nama = isset($row['prodi']['nama']) ? $row['prodi']['nama'] : null;
            if ($nama) {
                $prodiNames[$nama] = true;
            }
        }
        $prodiNames = array_keys($prodiNames);
        $judulProdi = count($prodiNames) > 0
            ? implode(' · ', $prodiNames)
            : implode(' · ', array_map(fn (array $p) => $p['nama'], $prodis));

        $filterParts = self::filterParts($data, $options, 'detail');
        $printedAt = $options['printedAt'] ?? new \DateTime('now', new \DateTimeZone('UTC'));

        self::styleTitle($ws, 1, 'DETAIL KEHADIRAN PENGAJAR PRAKTIKUM', 15);
        $ws->mergeCells('A1:M1');
        $ws->getRowDimension(1)->setRowHeight(24);

        self::styleMergedCell($ws, 2, 1, 13, 'PRODI ' . ($judulProdi ?: '-') . '  ·  SEMESTER ' . mb_strtoupper((string) $data['periode']['nama']), [
            'bold' => true,
            'size' => 11,
            'align' => Alignment::HORIZONTAL_CENTER,
            'color' => self::NAVY,
        ]);
        $ws->getRowDimension(2)->setRowHeight(20);

        self::styleMergedCell($ws, 3, 1, 13, (count($filterParts) > 0 ? 'Filter: ' . implode(' · ', $filterParts) . ' · ' : '') . 'Dicetak ' . self::tanggalPendek($printedAt->format('Y-m-d')), [
            'italic' => true,
            'size' => 9,
            'align' => Alignment::HORIZONTAL_CENTER,
            'color' => self::MUTED,
        ]);
        $ws->getRowDimension(3)->setRowHeight(18);
        $ws->getRowDimension(4)->setRowHeight(6);

        // Header tabel (dua baris).
        $topHeader = [
            'NO.',
            'TANGGAL',
            'PERT.',
            'KELAS',
            'LAB',
            'JAM',
            'NAMA PENGAJAR',
            'JABATAN',
            'TARIF / PERT.',
            'INSENTIF',
            'TRANSPORT / HARI',
            'TOTAL BARIS',
            'MATERI',
        ];
        for ($column = 1; $column <= 13; $column += 1) {
            self::headerCell($ws, 5, $column, $topHeader[$column - 1]);
        }
        $ws->getRowDimension(5)->setRowHeight(30);

        // Bangun daftar detail: satu baris = satu pertemuan pengajar.
        $detailRows = [];
        foreach ($rows as $row) {
            foreach ($row['pertemuan'] as $pertemuan) {
                $detailRows[] = ['row' => $row, 'pertemuan' => $pertemuan];
            }
        }
        usort($detailRows, static function (array $a, array $b): int {
            $byTanggal = strcmp($a['pertemuan']['tanggal'], $b['pertemuan']['tanggal']);
            if ($byTanggal !== 0) {
                return $byTanggal;
            }
            $byKode = strcmp($a['row']['mataKuliah']['kode'], $b['row']['mataKuliah']['kode']);
            if ($byKode !== 0) {
                return $byKode;
            }
            $ci = strcasecmp($a['row']['user']['nama'], $b['row']['user']['nama']);

            return $ci !== 0 ? $ci : strcmp($a['row']['user']['nama'], $b['row']['user']['nama']);
        });

        // Transport per instruktur per hari (tampilkan sekali pada baris pertama per hari).
        $transportMap = self::transportSummary($rows);
        $transportShown = []; // "userId|tanggal"

        $rowNumber = 6;
        $nomor = 0;
        $totalSesi = 0;
        $totalInsentif = 0;
        $totalTransport = 0;
        $subtotalRows = [];

        if (count($detailRows) === 0) {
            self::styleMergedCell($ws, $rowNumber, 1, 13, 'Tidak ada pertemuan tervalidasi pada filter ini.', [
                'italic' => true,
                'align' => Alignment::HORIZONTAL_CENTER,
                'borderAll' => true,
            ]);
            $ws->getRowDimension($rowNumber)->setRowHeight(20);
            $rowNumber += 1;
        } else {
            // Kelompokkan per mata kuliah untuk subtotal.
            $mkGroups = [];
            foreach ($detailRows as $item) {
                $key = $item['row']['prodiId'] . '|' . $item['row']['mataKuliah']['id'];
                if (!isset($mkGroups[$key])) {
                    $mkGroups[$key] = [
                        'prodi' => $item['row']['prodi'],
                        'mataKuliah' => $item['row']['mataKuliah'],
                        'items' => [],
                    ];
                }
                $mkGroups[$key]['items'][] = $item;
            }

            $distinctProdi = array_unique(array_map(fn (array $row) => $row['prodiId'], $rows));
            $showProdiHeader = count($distinctProdi) > 1;
            $lastProdiId = null;

            foreach ($mkGroups as $group) {
                $groupProdiId = isset($group['prodi']['id']) ? $group['prodi']['id'] : null;
                if ($showProdiHeader && $groupProdiId !== $lastProdiId) {
                    $lastProdiId = $groupProdiId;
                    self::styleMergedCell($ws, $rowNumber, 1, 13, 'PROGRAM STUDI ' . ((isset($group['prodi']['nama']) ? $group['prodi']['nama'] : null) ?: '-'), [
                        'fill' => self::LIGHT_BLUE,
                        'bold' => true,
                        'size' => 10,
                        'color' => self::NAVY,
                        'borderAll' => true,
                    ]);
                    $ws->getRowDimension($rowNumber)->setRowHeight(18);
                    $rowNumber += 1;
                }

                // Header mata kuliah.
                self::styleMergedCell($ws, $rowNumber, 1, 13, $group['mataKuliah']['kode'] . '  ·  ' . $group['mataKuliah']['nama'], [
                    'fill' => self::PALE_BLUE,
                    'bold' => true,
                    'size' => 10,
                    'color' => self::NAVY,
                    'borderAll' => true,
                ]);
                $ws->getRowDimension($rowNumber)->setRowHeight(18);
                $rowNumber += 1;

                $mkSesi = 0;
                $mkInsentif = 0;
                $mkTransport = 0;

                foreach ($group['items'] as $item) {
                    $nomor += 1;
                    $row = $item['row'];
                    $pertemuan = $item['pertemuan'];
                    $mkSesi += 1;
                    $totalSesi += 1;

                    $tarif = $row['tarif'] ?? 0;
                    $insentif = $tarif * 1;
                    $mkInsentif += $insentif;
                    $totalInsentif += $insentif;

                    $transportJumlah = 0;
                    if ($row['peran'] === 'INSTRUKTUR') {
                        $personTransport = $transportMap[$row['user']['id']] ?? null;
                        if ($personTransport && $personTransport['hari'] > 0) {
                            $transportKey = $row['user']['id'] . '|' . $pertemuan['tanggal'];
                            if (!isset($transportShown[$transportKey])) {
                                $transportShown[$transportKey] = true;
                                $transportJumlah = $personTransport['tarif'];
                                $mkTransport += $transportJumlah;
                                $totalTransport += $transportJumlah;
                            }
                        }
                    }

                    self::bodyCell($ws, $rowNumber, 1, $nomor, ['align' => Alignment::HORIZONTAL_CENTER]);
                    $dateValue = self::excelDate($pertemuan['tanggal']);
                    self::bodyCell($ws, $rowNumber, 2, $dateValue instanceof \DateTimeInterface
                        ? ExcelDate::PHPToExcel($dateValue)
                        : $dateValue, [
                        'align' => Alignment::HORIZONTAL_CENTER,
                        'format' => self::DATE_FORMAT,
                    ]);
                    self::bodyCell($ws, $rowNumber, 3, $pertemuan['pertemuanKe'] ?? '-', ['align' => Alignment::HORIZONTAL_CENTER]);
                    self::bodyCell($ws, $rowNumber, 4, $pertemuan['kelas'], ['align' => Alignment::HORIZONTAL_CENTER]);
                    self::bodyCell($ws, $rowNumber, 5, $pertemuan['labKode'] ?: '-', ['align' => Alignment::HORIZONTAL_CENTER]);
                    self::bodyCell($ws, $rowNumber, 6, $pertemuan['jamMulai'] . '–' . $pertemuan['jamSelesai'], [
                        'align' => Alignment::HORIZONTAL_CENTER,
                    ]);
                    self::bodyCell($ws, $rowNumber, 7, $row['user']['nama'], ['bold' => true]);
                    self::bodyCell($ws, $rowNumber, 8, $row['peranLabel']);
                    $tarifCell = self::bodyCell($ws, $rowNumber, 9, $tarif, [
                        'align' => Alignment::HORIZONTAL_RIGHT,
                        'format' => self::RP_FORMAT,
                    ]);
                    if ($row['tarif'] === null) {
                        self::fillCell($tarifCell, self::PALE_AMBER);
                        self::noteCell($ws, $tarifCell->getCoordinate(), 'Tarif belum diatur. Dihitung Rp0.');
                    }
                    self::bodyCell($ws, $rowNumber, 10, $insentif, [
                        'align' => Alignment::HORIZONTAL_RIGHT,
                        'format' => self::RP_FORMAT,
                    ]);
                    self::bodyCell($ws, $rowNumber, 11, $transportJumlah, [
                        'align' => Alignment::HORIZONTAL_RIGHT,
                        'format' => self::RP_FORMAT,
                    ]);
                    self::formulaCell($ws, $rowNumber, 12, "J{$rowNumber}+K{$rowNumber}");
                    self::bodyCell($ws, $rowNumber, 13, $pertemuan['materi'] ?: '-', ['wrap' => true]);
                    if ($row['tarif'] === null) {
                        for ($col = 1; $col <= 13; $col += 1) {
                            if ($col !== 9) {
                                self::fillCell($ws->getCell([$col, $rowNumber]), self::PALE_AMBER);
                            }
                        }
                    }
                    $ws->getRowDimension($rowNumber)->setRowHeight(20);
                    $rowNumber += 1;
                }

                // Subtotal per mata kuliah.
                self::styleMergedCell($ws, $rowNumber, 1, 8, 'Subtotal ' . $group['mataKuliah']['kode'], [
                    'fill' => self::PALE_BLUE,
                    'bold' => true,
                    'align' => Alignment::HORIZONTAL_RIGHT,
                    'borderAll' => true,
                ]);
                self::bodyCell($ws, $rowNumber, 9, '', ['fill' => self::PALE_BLUE]);
                self::bodyCell($ws, $rowNumber, 10, $mkInsentif, [
                    'align' => Alignment::HORIZONTAL_RIGHT,
                    'format' => self::RP_FORMAT,
                    'bold' => true,
                    'fill' => self::PALE_BLUE,
                ]);
                self::bodyCell($ws, $rowNumber, 11, $mkTransport, [
                    'align' => Alignment::HORIZONTAL_RIGHT,
                    'format' => self::RP_FORMAT,
                    'bold' => true,
                    'fill' => self::PALE_BLUE,
                ]);
                self::bodyCell($ws, $rowNumber, 12, $mkInsentif + $mkTransport, [
                    'align' => Alignment::HORIZONTAL_RIGHT,
                    'format' => self::RP_FORMAT,
                    'bold' => true,
                    'fill' => self::PALE_BLUE,
                ]);
                self::bodyCell($ws, $rowNumber, 13, '', ['fill' => self::PALE_BLUE]);
                $ws->getRowDimension($rowNumber)->setRowHeight(20);
                $subtotalRows[] = $rowNumber;
                $rowNumber += 1;
            }
        }

        // Total keseluruhan.
        $sumSubtotal = static function (string $column) use ($subtotalRows): string {
            return count($subtotalRows) > 0
                ? implode('+', array_map(static fn (int $r) => $column . $r, $subtotalRows))
                : '0';
        };

        self::styleMergedCell($ws, $rowNumber, 1, 8, 'TOTAL KESELURUHAN', [
            'fill' => self::NAVY,
            'color' => self::WHITE,
            'bold' => true,
            'align' => Alignment::HORIZONTAL_RIGHT,
            'borderAll' => true,
        ]);
        self::bodyCell($ws, $rowNumber, 9, '', ['fill' => self::NAVY]);
        $cell = self::formulaCell($ws, $rowNumber, 10, $sumSubtotal('J'), ['bold' => true, 'fill' => self::NAVY]);
        $cell->getStyle()->getFont()->getColor()->setARGB(self::WHITE);
        $cell = self::bodyCell($ws, $rowNumber, 11, $totalTransport, [
            'align' => Alignment::HORIZONTAL_RIGHT,
            'format' => self::RP_FORMAT,
            'bold' => true,
            'fill' => self::NAVY,
        ]);
        $cell->getStyle()->getFont()->getColor()->setARGB(self::WHITE);
        $cell = self::formulaCell($ws, $rowNumber, 12, $sumSubtotal('L'), ['bold' => true, 'fill' => self::NAVY]);
        $cell->getStyle()->getFont()->getColor()->setARGB(self::WHITE);
        self::bodyCell($ws, $rowNumber, 13, '', ['fill' => self::NAVY]);
        $ws->getRowDimension($rowNumber)->setRowHeight(24);
        $rowNumber += 2;

        // Catatan.
        $catatan = [
            '* Satu baris = satu pertemuan pengajar yang berstatus HADIR, divalidasi KM, dan disetujui kaprodi.',
            '* Transport instruktur dihitung sekali per hari mengajar (ditampilkan pada baris pertama instruktur pada tanggal tersebut); asisten dosen tidak menerima transport.',
            '* Bila instruktur mengajar beberapa mata kuliah pada hari yang sama, transport hanya dihitung sekali.',
        ];
        if (($data['summary']['belumDiaturCount'] ?? 0) > 0) {
            $catatan[] = '* ' . $data['summary']['belumDiaturCount'] . ' baris belum memiliki tarif dan dihitung Rp0 (ditandai kuning).';
        }
        foreach ($catatan as $note) {
            self::styleMergedCell($ws, $rowNumber, 1, 13, $note, [
                'italic' => true,
                'size' => 9,
                'color' => self::MUTED,
            ]);
            $rowNumber += 1;
        }

        $rowNumber += 1;
        $signatureRow = $rowNumber;
        $kaprodiName = count($prodis) === 1
            ? ($options['kaprodiByProdi'][$prodis[0]['id']] ?? null)
            : null;
        self::styleMergedCell($ws, $signatureRow, 1, 5, 'Mengetahui,', ['size' => 10]);
        self::styleMergedCell($ws, $signatureRow, 9, 13, 'Dicetak,', ['size' => 10]);
        self::styleMergedCell($ws, $signatureRow + 1, 1, 5, 'Kepala Program Studi', ['size' => 10]);
        self::styleMergedCell($ws, $signatureRow + 1, 9, 13, 'Sistem Informasi Laboratorium', ['size' => 10]);
        $ws->getRowDimension($signatureRow + 4)->setRowHeight(10);
        self::styleMergedCell($ws, $signatureRow + 5, 1, 5, $kaprodiName ?: '(...................................)', [
            'bold' => (bool) $kaprodiName,
            'size' => 10,
        ]);
        self::styleMergedCell($ws, $signatureRow + 5, 9, 13, self::tanggalPendek($printedAt->format('Y-m-d')), ['size' => 10]);

        $ws->freezePane('A6');
        if (count($detailRows) > 0) {
            $ws->setAutoFilter('A5:M5');
        }
        self::setupPrint($ws, 5, 5);

        return $ws;
    }

    /**
     * @param array<string, mixed> $data
     * @param array<int, array<string, mixed>> $rates
     */
    private static function buildRateSheet(Spreadsheet $spreadsheet, array $data, array $rates): Worksheet
    {
        $ws = $spreadsheet->createSheet();
        $ws->setTitle('Tarif');
        $ws->getTabColor()->setARGB('FF7F7F7F');
        $ws->getDefaultRowDimension()->setRowHeight(18);
        $ws->setShowGridlines(false);
        foreach (self::RATE_WIDTHS as $i => $width) {
            $ws->getColumnDimension(Coordinate::stringFromColumnIndex($i + 1))->setWidth($width);
        }

        self::styleTitle($ws, 1, 'STANDAR TARIF INSENTIF PRAKTIKUM', 15);
        $ws->mergeCells('A1:H1');
        self::styleMergedCell($ws, 2, 1, 8, 'Periode ' . $data['periode']['nama'], [
            'bold' => true,
            'size' => 11,
            'align' => Alignment::HORIZONTAL_CENTER,
            'color' => self::NAVY,
        ]);
        $ws->getRowDimension(3)->setRowHeight(6);

        $headers = ['PRODI', 'CAKUPAN', 'KODE MK', 'MATA KULIAH', 'PERAN', 'TARIF / SESI', 'TRANSPORT / HARI', 'DIPERBARUI'];
        foreach ($headers as $index => $text) {
            self::headerCell($ws, 4, $index + 1, $text);
        }
        $ws->getRowDimension(4)->setRowHeight(24);

        $rowNumber = 5;
        foreach ($rates as $rate) {
            $hasMk = !empty($rate['mataKuliah']);
            self::bodyCell($ws, $rowNumber, 1, !empty($rate['prodi']['nama']) ? $rate['prodi']['nama'] : '-');
            self::bodyCell($ws, $rowNumber, 2, $hasMk ? 'Mata kuliah' : 'Default prodi');
            self::bodyCell($ws, $rowNumber, 3, !empty($rate['mataKuliah']['kode']) ? $rate['mataKuliah']['kode'] : '*', ['align' => Alignment::HORIZONTAL_CENTER]);
            self::bodyCell($ws, $rowNumber, 4, !empty($rate['mataKuliah']['nama']) ? $rate['mataKuliah']['nama'] : 'Semua mata kuliah prodi');
            self::bodyCell($ws, $rowNumber, 5, $rate['peranLabel']);
            self::bodyCell($ws, $rowNumber, 6, $rate['nominalPerPertemuan'], [
                'align' => Alignment::HORIZONTAL_RIGHT,
                'format' => self::RP_FORMAT,
            ]);
            self::bodyCell($ws, $rowNumber, 7, $rate['nominalTransportasi'], [
                'align' => Alignment::HORIZONTAL_RIGHT,
                'format' => self::RP_FORMAT,
            ]);
            $updatedAt = substr((string) $rate['updatedAt'], 0, 10);
            $dateValue = self::excelDate($updatedAt);
            self::bodyCell($ws, $rowNumber, 8, $dateValue instanceof \DateTimeInterface
                ? ExcelDate::PHPToExcel($dateValue)
                : $dateValue, [
                'align' => Alignment::HORIZONTAL_CENTER,
                'format' => self::DATE_FORMAT,
            ]);
            $rowNumber += 1;
        }

        if (count($rates) === 0) {
            self::styleMergedCell($ws, $rowNumber, 1, 8, 'Belum ada tarif pada periode ini.', [
                'italic' => true,
                'align' => Alignment::HORIZONTAL_CENTER,
                'borderAll' => true,
            ]);
        }
        $ws->freezePane('A5');
        self::setupPrint($ws, 4, 4);

        return $ws;
    }
}