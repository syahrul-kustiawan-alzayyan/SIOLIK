<?php

namespace App\Models;

use App\Models\Concerns\HasCuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Attendance extends Model
{
    use HasCuid;

    protected $table = 'Attendance';

    public $incrementing = false;

    protected $keyType = 'string';

    public const CREATED_AT = 'createdAt';

    public const UPDATED_AT = 'updatedAt';

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'pertemuanKe' => 'integer',
            'tanggal' => 'datetime',
            'scannedAt' => 'datetime',
            'validatedAt' => 'datetime',
            'kaprodiValidatedAt' => 'datetime',
            'deletedAt' => 'datetime',
            'createdAt' => 'datetime',
            'updatedAt' => 'datetime',
        ];
    }

    public function scopeNotDeleted($q)
    {
        return $q->whereNull('deletedAt');
    }

    /** Nama relasi mengikuti Prisma: `sesi`. */
    public function sesi(): BelongsTo
    {
        return $this->belongsTo(Schedule::class, 'sesiId');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'userId');
    }

    public function lab(): BelongsTo
    {
        return $this->belongsTo(Lab::class, 'labId');
    }

    public function prodi(): BelongsTo
    {
        return $this->belongsTo(Prodi::class, 'prodiId');
    }

    public function periode(): BelongsTo
    {
        return $this->belongsTo(Periode::class, 'periodeId');
    }
}
