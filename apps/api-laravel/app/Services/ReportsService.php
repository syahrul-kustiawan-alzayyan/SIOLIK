<?php

namespace App\Services;

use App\Models\Attendance;
use App\Models\Booking;
use App\Models\ClassEnrollment;
use App\Models\InventoryItem;
use App\Models\Issue;
use App\Models\Lab;
use App\Models\Schedule;
use App\Models\User;
use App\Support\Time;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/**
 * Port dari apps/api/src/reports/reports.service.ts.
 *
 * Ringkasan operasional (hari ini), dasbor, laporan mingguan, dan pemanfaatan
 * lab. Filter periode opsional mengikuti query `periodeId`.
 */
class ReportsService
{
    /**
     * Parse tanggal ala `new Date(value)` JavaScript: string "YYYY-MM-DD"
     * dimaknai sebagai tengah malam UTC; lainnya mengikuti timezone aplikasi.
     * Mengembalikan null bila tidak dapat diuraikan (setara Invalid Date).
     */
    private function parseJsDate(?string $value): ?\DateTime
    {
        if ($value === null || $value === '') {
            return null;
        }
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $value) === 1) {
            return new \DateTime($value . 'T00:00:00.000Z');
        }
        $timestamp = strtotime($value);
        if ($timestamp === false) {
            return null;
        }

        return (new \DateTime())->setTimestamp($timestamp);
    }

    /** Filter periode bersama (Prisma `...perFilter`). */
    private function applyPeriode(Builder $query, ?string $periodeId): Builder
    {
        return $periodeId ? $query->where('periodeId', $periodeId) : $query;
    }

    /** Epoch dalam milidetik (presisi ala `Date.getTime()`). */
    private function timestampMillis(\DateTimeInterface $date): float
    {
        return (float) $date->format('U.v') * 1000;
    }

    /** Ringkasan operasional untuk papan triage hari ini. */
    public function today(?string $periodeId): array
    {
        $today = Time::todayJakarta();
        $tomorrow = Time::addDays($today, 1);
        $hari = Time::dayOfWeekJakarta($today);

        $pendingBookings = $this->applyPeriode(
            Booking::query()->where('status', 'DIAJUKAN')->whereNull('deletedAt'),
            $periodeId,
        )->count();

        $approvedToday = $this->applyPeriode(
            Booking::query()
                ->where('status', 'DISETUJUI')
                ->whereNull('deletedAt')
                ->where('tanggal', '>=', $today)
                ->where('tanggal', '<', $tomorrow),
            $periodeId,
        )->count();

        $openIssues = $this->applyPeriode(
            Issue::query()
                ->whereNull('deletedAt')
                ->whereIn('status', ['BARU', 'DIVERIFIKASI', 'DALAM_PENANGANAN']),
            $periodeId,
        )->count();

        $overdueIssues = $this->applyPeriode(
            Issue::query()
                ->whereNull('deletedAt')
                ->whereNotIn('status', ['SELESAI', 'DITOLAK'])
                ->where('dueAt', '<', $today),
            $periodeId,
        )->count();

        $sessions = $this->applyPeriode(
            Schedule::query()
                ->where('hari', $hari)
                ->whereNull('deletedAt')
                ->where('status', 'AKTIF')
                ->where('tanggalMulai', '<=', $today)
                ->where('tanggalSelesai', '>=', $today),
            $periodeId,
        )
            ->with(['lab' => fn ($q) => $q->select(['id', 'kode', 'nama'])])
            ->orderBy('jamMulai')
            ->get();

        $attendanceToday = $this->applyPeriode(
            Attendance::query()
                ->whereNull('deletedAt')
                ->where('scannedAt', '>=', $today)
                ->where('scannedAt', '<', $tomorrow),
            $periodeId,
        )->count();

        // Lab adalah infrastruktur global; jumlahnya tidak berubah antar periode.
        $labsActive = Lab::query()->where('status', 'AKTIF')->whereNull('deletedAt')->count();

        $enrolled = $sessions->isNotEmpty()
            ? ClassEnrollment::query()
                ->whereIn('scheduleId', $sessions->modelKeys())
                ->whereNull('deletedAt')
                ->count()
            : 0;

        return [
            'date' => Time::isoDate($today),
            'pendingBookings' => $pendingBookings,
            'approvedToday' => $approvedToday,
            'openIssues' => $openIssues,
            'overdueIssues' => $overdueIssues,
            'sessionsToday' => $sessions->count(),
            'attendanceToday' => $attendanceToday,
            'labsActive' => $labsActive,
            'enrolledToday' => $enrolled,
            'sessions' => $sessions,
        ];
    }

    public function dashboard(?string $periodeId): array
    {
        // Akun, lab, dan inventaris bersifat global (tidak di-scope periode).
        // Hanya data akademik/operasional yang difilter periode.
        $users = User::query()->whereNull('deletedAt')->where('status', 'ACTIVE')->count();
        $labs = Lab::query()->whereNull('deletedAt')->where('status', 'AKTIF')->count();

        // Jadwal sekali pakai yang tanggalnya lewat tidak dihitung aktif.
        $schedules = $this->applyPeriode(
            Schedule::query()
                ->whereNull('deletedAt')
                ->where('status', 'AKTIF')
                ->where(function (Builder $q) {
                    $q->where('jenis', 'PRAKTIKUM_RUTIN')
                        ->orWhere('tanggalSelesai', '>=', Time::todayJakarta());
                }),
            $periodeId,
        )->count();

        $bookingMap = [];
        $bookingRows = $this->applyPeriode(
            Booking::query()->whereNull('deletedAt'),
            $periodeId,
        )->select('status')->selectRaw('COUNT(*) as total')->groupBy('status')->get();
        foreach ($bookingRows as $row) {
            $bookingMap[$row->status] = (int) $row->total;
        }

        $issueMap = [];
        $issueRows = $this->applyPeriode(
            Issue::query()->whereNull('deletedAt'),
            $periodeId,
        )->select('status')->selectRaw('COUNT(*) as total')->groupBy('status')->get();
        foreach ($issueRows as $row) {
            $issueMap[$row->status] = (int) $row->total;
        }

        $attMap = [];
        $attRows = $this->applyPeriode(
            Attendance::query()->whereNull('deletedAt'),
            $periodeId,
        )->select('status')->selectRaw('COUNT(*) as total')->groupBy('status')->get();
        foreach ($attRows as $row) {
            $attMap[$row->status] = (int) $row->total;
        }

        $invMap = [];
        $invRows = InventoryItem::query()
            ->whereNull('deletedAt')
            ->select('kondisi')
            ->selectRaw('COUNT(*) as total')
            ->groupBy('kondisi')
            ->get();
        foreach ($invRows as $row) {
            $invMap[$row->kondisi] = (int) $row->total;
        }

        // avg handling hours for completed issues
        $completed = $this->applyPeriode(
            Issue::query()->where('status', 'SELESAI')->whereNull('deletedAt'),
            $periodeId,
        )->get(['createdAt', 'updatedAt']);
        $avgHours = 0.0;
        if ($completed->isNotEmpty()) {
            $sum = 0.0;
            foreach ($completed as $issue) {
                $sum += ($this->timestampMillis($issue->updatedAt) - $this->timestampMillis($issue->createdAt)) / 3600000;
            }
            $avgHours = $sum / $completed->count();
        }
        $avgIssueHandlingHours = round($avgHours * 10) / 10;
        if (floor($avgIssueHandlingHours) == $avgIssueHandlingHours) {
            $avgIssueHandlingHours = (int) $avgIssueHandlingHours;
        }

        return [
            'users' => $users,
            'labs' => $labs,
            'schedules' => $schedules,
            'bookings' => $bookingMap,
            'issues' => $issueMap,
            'attendance' => $attMap,
            'inventory' => $invMap,
            'avgIssueHandlingHours' => $avgIssueHandlingHours,
        ];
    }

    public function weekly(?string $weekStart, ?string $labId, ?string $mataKuliah, ?string $periodeId): array
    {
        $start = $this->parseJsDate($weekStart);
        $end = null;
        if ($start !== null) {
            $end = clone $start;
            $end->modify('+6 days');
            // setHours(23, 59, 59, 999) — timezone aplikasi (UTC).
            $end->setTime(23, 59, 59);
            $end->modify('+999 milliseconds');
        }
        $validRange = $start !== null && $end !== null;

        $scheduleWhere = Schedule::query()
            ->whereNull('deletedAt')
            ->where('status', 'AKTIF');
        $scheduleWhere = $this->applyPeriode($scheduleWhere, $periodeId);
        if ($labId) {
            $scheduleWhere->where('labId', $labId);
        }
        if ($mataKuliah) {
            $scheduleWhere->where('mataKuliah', 'ilike', '%' . $mataKuliah . '%');
        }
        $schedules = $scheduleWhere->get();

        // sessions whose date range intersects the week
        $weekSessions = $schedules->filter(function (Schedule $s) use ($start, $end, $validRange) {
            if (!$validRange) {
                return false;
            }

            return $s->tanggalMulai <= $end && $s->tanggalSelesai >= $start;
        });

        // attendance in this week (tanpa filter deletedAt, sama seperti sumber)
        if ($validRange) {
            $attWhere = Attendance::query()
                ->where('scannedAt', '>=', $start)
                ->where('scannedAt', '<=', $end);
            $attWhere = $this->applyPeriode($attWhere, $periodeId);
            if ($labId) {
                $attWhere->where('labId', $labId);
            }
            $atts = $attWhere->get();
        } else {
            $atts = new Collection();
        }

        $attCounts = ['HADIR' => 0, 'TIDAK_HADIR' => 0];
        foreach ($atts as $a) {
            $status = (string) $a->status;
            $attCounts[$status] = ($attCounts[$status] ?? 0) + 1;
        }

        // bookings cancelled in this week
        $cancelledQuery = Booking::query()
            ->where('status', 'DIBATALKAN')
            ->whereNull('deletedAt');
        $cancelledQuery = $this->applyPeriode($cancelledQuery, $periodeId);
        if ($labId) {
            $cancelledQuery->where('labId', $labId);
        }
        if ($validRange) {
            $cancelledQuery->where('updatedAt', '>=', $start)->where('updatedAt', '<=', $end);
        } else {
            $cancelledQuery->whereRaw('1 = 0');
        }
        $cancelledBookings = $cancelledQuery->count();

        // issues created this week
        $issuesQuery = Issue::query()->whereNull('deletedAt');
        $issuesQuery = $this->applyPeriode($issuesQuery, $periodeId);
        if ($labId) {
            $issuesQuery->where('labId', $labId);
        }
        if ($validRange) {
            $issuesQuery->where('createdAt', '>=', $start)->where('createdAt', '<=', $end);
        } else {
            $issuesQuery->whereRaw('1 = 0');
        }
        $issuesCreated = $issuesQuery->count();

        // Set<sesiId> — null ikut dihitung sebagai satu anggota.
        $uniqueSesi = [];
        foreach ($atts as $a) {
            $uniqueSesi[$a->sesiId === null ? '__null__' : $a->sesiId] = true;
        }

        return [
            'weekStart' => $start !== null ? $start->format('Y-m-d') : null,
            'weekEnd' => $end !== null ? $end->format('Y-m-d') : null,
            'sessionsScheduled' => $weekSessions->count(),
            'sessionsWithAttendance' => count($uniqueSesi),
            'attendance' => $attCounts,
            'cancelledBookings' => $cancelledBookings,
            'issuesCreated' => $issuesCreated,
        ];
    }

    public function usage(?string $from, ?string $to, ?string $labId, ?string $periodeId): array
    {
        $start = $this->parseJsDate($from);
        $end = $this->parseJsDate($to);
        if ($end !== null) {
            $end->setTime(23, 59, 59);
            $end->modify('+999 milliseconds');
        }

        // Tanpa filter deletedAt, sama seperti sumber.
        if ($start === null || $end === null) {
            $atts = new Collection();
        } else {
            $query = Attendance::query()
                ->where('scannedAt', '>=', $start)
                ->where('scannedAt', '<=', $end);
            if ($labId) {
                $query->where('labId', $labId);
            }
            if ($periodeId) {
                $query->where('periodeId', $periodeId);
            }
            $atts = $query->with(['lab' => fn ($q) => $q->select(['id', 'kode'])])->get();
        }

        $byLab = [];
        foreach ($atts as $a) {
            $kode = $a->lab?->kode ?: $a->labId;
            if (!isset($byLab[$kode])) {
                $byLab[$kode] = ['total' => 0, 'hadir' => 0];
            }
            $byLab[$kode]['total']++;
            if ($a->status === 'HADIR') {
                $byLab[$kode]['hadir']++;
            }
        }

        return ['from' => $from, 'to' => $to, 'byLab' => $byLab];
    }
}