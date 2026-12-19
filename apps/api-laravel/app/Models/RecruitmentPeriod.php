<?php

namespace App\Models;

use App\Models\Concerns\HasCuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class RecruitmentPeriod extends Model
{
    use HasCuid;

    protected $table = 'RecruitmentPeriod';

    public $incrementing = false;

    protected $keyType = 'string';

    public const CREATED_AT = 'createdAt';

    public const UPDATED_AT = 'updatedAt';

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'kuota' => 'integer',
            'tenggat' => 'datetime',
            'createdAt' => 'datetime',
            'updatedAt' => 'datetime',
        ];
    }

    public function prodi(): BelongsTo
    {
        return $this->belongsTo(Prodi::class, 'prodiId');
    }

    public function periode(): BelongsTo
    {
        return $this->belongsTo(Periode::class, 'periodeId');
    }

    public function applications(): HasMany
    {
        return $this->hasMany(Application::class, 'periodId');
    }
}
