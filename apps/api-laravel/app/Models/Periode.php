<?php

namespace App\Models;

use App\Models\Concerns\HasCuid;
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
            'isCurrent' => 'boolean',
            'deletedAt' => 'datetime',
            'createdAt' => 'datetime',
            'updatedAt' => 'datetime',
        ];
    }

    public function scopeNotDeleted($q)
    {
        return $q->whereNull('deletedAt');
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
