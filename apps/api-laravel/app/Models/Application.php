<?php

namespace App\Models;

use App\Models\Concerns\HasCuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Application extends Model
{
    use HasCuid;

    protected $table = 'Application';

    public $incrementing = false;

    protected $keyType = 'string';

    public const CREATED_AT = 'createdAt';

    public const UPDATED_AT = 'updatedAt';

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'nilai' => 'float',
            'pernyataan' => 'boolean',
            'deletedAt' => 'datetime',
            'createdAt' => 'datetime',
            'updatedAt' => 'datetime',
        ];
    }

    public function scopeNotDeleted($q)
    {
        return $q->whereNull('deletedAt');
    }

    /** Nama relasi mengikuti Prisma: `period`. */
    public function period(): BelongsTo
    {
        return $this->belongsTo(RecruitmentPeriod::class, 'periodId');
    }

    public function pelamar(): BelongsTo
    {
        return $this->belongsTo(User::class, 'pelamarId');
    }
}
