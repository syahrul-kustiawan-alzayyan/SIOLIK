<?php

namespace App\Models;

use App\Models\Concerns\HasCuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class JadwalTambahan extends Model
{
    use HasCuid;

    protected $table = 'JadwalTambahan';

    public $incrementing = false;

    protected $keyType = 'string';

    public const CREATED_AT = 'createdAt';

    public const UPDATED_AT = 'updatedAt';

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'hari' => 'integer',
            'tanggal' => 'datetime',
            'pertemuanKe' => 'integer',
            'deletedAt' => 'datetime',
            'createdAt' => 'datetime',
            'updatedAt' => 'datetime',
        ];
    }

    public function scopeNotDeleted($q)
    {
        return $q->whereNull('deletedAt');
    }

    public function instruktur(): BelongsTo
    {
        return $this->belongsTo(User::class, 'instrukturId');
    }

    /** Nama relasi mengikuti Prisma: `course`. */
    public function course(): BelongsTo
    {
        return $this->belongsTo(MataKuliah::class, 'mataKuliahId');
    }

    public function lab(): BelongsTo
    {
        return $this->belongsTo(Lab::class, 'labId');
    }

    public function penginjau(): BelongsTo
    {
        return $this->belongsTo(User::class, 'penginjauId');
    }

    public function periode(): BelongsTo
    {
        return $this->belongsTo(Periode::class, 'periodeId');
    }
}
