<?php

namespace App\Models;

use App\Models\Concerns\HasCuid;
use App\Support\PgTextArray;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Lab extends Model
{
    use HasCuid;

    protected $table = 'Lab';

    public $incrementing = false;

    protected $keyType = 'string';

    public const CREATED_AT = 'createdAt';

    public const UPDATED_AT = 'updatedAt';

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'kapasitas' => 'integer',
            'fotoUrls' => PgTextArray::class,
            'qrVersion' => 'integer',
            'deletedAt' => 'datetime',
            'createdAt' => 'datetime',
            'updatedAt' => 'datetime',
        ];
    }

    public function scopeNotDeleted($q)
    {
        return $q->whereNull('deletedAt');
    }

    public function periode(): BelongsTo
    {
        return $this->belongsTo(Periode::class, 'periodeId');
    }

    public function schedules(): HasMany
    {
        return $this->hasMany(Schedule::class, 'labId');
    }

    public function bookings(): HasMany
    {
        return $this->hasMany(Booking::class, 'labId');
    }

    public function issues(): HasMany
    {
        return $this->hasMany(Issue::class, 'labId');
    }

    public function attendances(): HasMany
    {
        return $this->hasMany(Attendance::class, 'labId');
    }

    public function inventory(): HasMany
    {
        return $this->hasMany(InventoryItem::class, 'labId');
    }

    public function jadwalTambahan(): HasMany
    {
        return $this->hasMany(JadwalTambahan::class, 'labId');
    }
}
