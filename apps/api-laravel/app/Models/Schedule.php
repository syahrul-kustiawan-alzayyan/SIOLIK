<?php

namespace App\Models;

use App\Models\Concerns\HasCuid;
use App\Support\PgTextArray;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Schedule extends Model
{
    use HasCuid;

    protected $table = 'Schedule';

    public $incrementing = false;

    protected $keyType = 'string';

    public const CREATED_AT = 'createdAt';

    public const UPDATED_AT = 'updatedAt';

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'asistenNama' => PgTextArray::class,
            'hari' => 'integer',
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

    public function lab(): BelongsTo
    {
        return $this->belongsTo(Lab::class, 'labId');
    }

    /** Nama relasi mengikuti Prisma: `course`. */
    public function course(): BelongsTo
    {
        return $this->belongsTo(MataKuliah::class, 'mataKuliahId');
    }

    public function prodi(): BelongsTo
    {
        return $this->belongsTo(Prodi::class, 'prodiId');
    }

    public function periode(): BelongsTo
    {
        return $this->belongsTo(Periode::class, 'periodeId');
    }

    public function bookings(): HasMany
    {
        return $this->hasMany(Booking::class, 'scheduleId');
    }

    public function attendances(): HasMany
    {
        return $this->hasMany(Attendance::class, 'sesiId');
    }

    public function enrollments(): HasMany
    {
        return $this->hasMany(ClassEnrollment::class, 'scheduleId');
    }

    public function qrTokens(): HasMany
    {
        return $this->hasMany(SessionQrToken::class, 'scheduleId');
    }
}
