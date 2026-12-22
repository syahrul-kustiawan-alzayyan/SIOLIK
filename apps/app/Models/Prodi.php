<?php

namespace App\Models;

use App\Models\Concerns\HasCuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Prodi extends Model
{
    use HasCuid;

    protected $table = 'Prodi';

    public $incrementing = false;

    protected $keyType = 'string';

    public const CREATED_AT = 'createdAt';

    public const UPDATED_AT = 'updatedAt';

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'deletedAt' => 'datetime',
            'createdAt' => 'datetime',
            'updatedAt' => 'datetime',
        ];
    }

    public function scopeNotDeleted($q)
    {
        return $q->whereNull('deletedAt');
    }

    public function kaprodi(): BelongsTo
    {
        return $this->belongsTo(User::class, 'kaprodiId');
    }

    public function users(): HasMany
    {
        return $this->hasMany(User::class, 'prodiId');
    }

    public function mataKuliah(): HasMany
    {
        return $this->hasMany(MataKuliah::class, 'prodiId');
    }

    public function schedules(): HasMany
    {
        return $this->hasMany(Schedule::class, 'prodiId');
    }

    public function attendance(): HasMany
    {
        return $this->hasMany(Attendance::class, 'prodiId');
    }

    public function recruitmentPeriods(): HasMany
    {
        return $this->hasMany(RecruitmentPeriod::class, 'prodiId');
    }

    public function incentiveRates(): HasMany
    {
        return $this->hasMany(IncentiveRate::class, 'prodiId');
    }
}
