<?php

namespace App\Models;

use App\Models\Concerns\HasCuid;
use App\Support\UserScope;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Periode extends Model
{
    use HasCuid;

    protected $table = 'Periode';

    public $incrementing = false;

    protected $keyType = 'string';

    public const CREATED_AT = 'createdAt';

    public const UPDATED_AT = 'updatedAt';

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'tanggalMulai' => 'datetime',
            'tanggalSelesai' => 'datetime',
            'deletedAt' => 'datetime',
            'createdAt' => 'datetime',
            'updatedAt' => 'datetime',
        ];
    }

    public function scopeNotDeleted($q)
    {
        return $q->whereNull('deletedAt');
    }

    /**
     * Periode akademik yang sedang berjalan hari ini (status AKTIF dan rentang
     * tanggal mencakup kalender Jakarta hari ini). Bila ada rentang yang
     * tumpang tindih, periode dengan tanggal mulai terbaru dipakai.
     */
    public static function berjalanSekarang(): ?self
    {
        $rows = static::query()
            ->where('status', 'AKTIF')
            ->whereNull('deletedAt')
            ->orderByDesc('tanggalMulai')
            ->orderByDesc('createdAt')
            ->get();

        foreach ($rows as $periode) {
            if (UserScope::periodeBerjalan($periode)) {
                return $periode;
            }
        }

        return null;
    }

    public static function idBerjalanSekarang(): ?string
    {
        return static::berjalanSekarang()?->id;
    }

    public function schedules(): HasMany
    {
        return $this->hasMany(Schedule::class, 'periodeId');
    }

    public function mataKuliah(): HasMany
    {
        return $this->hasMany(MataKuliah::class, 'periodeId');
    }

    public function attendance(): HasMany
    {
        return $this->hasMany(Attendance::class, 'periodeId');
    }

    public function bookings(): HasMany
    {
        return $this->hasMany(Booking::class, 'periodeId');
    }

    public function recruitmentPeriods(): HasMany
    {
        return $this->hasMany(RecruitmentPeriod::class, 'periodeId');
    }

    public function users(): HasMany
    {
        return $this->hasMany(User::class, 'periodeId');
    }

    public function inventoryItems(): HasMany
    {
        return $this->hasMany(InventoryItem::class, 'periodeId');
    }

    public function labs(): HasMany
    {
        return $this->hasMany(Lab::class, 'periodeId');
    }

    public function issues(): HasMany
    {
        return $this->hasMany(Issue::class, 'periodeId');
    }

    public function incentiveRates(): HasMany
    {
        return $this->hasMany(IncentiveRate::class, 'periodeId');
    }

    public function jadwalTambahan(): HasMany
    {
        return $this->hasMany(JadwalTambahan::class, 'periodeId');
    }
}
