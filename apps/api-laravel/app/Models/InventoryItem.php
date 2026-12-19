<?php

namespace App\Models;

use App\Models\Concerns\HasCuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class InventoryItem extends Model
{
    use HasCuid;

    protected $table = 'InventoryItem';

    public $incrementing = false;

    protected $keyType = 'string';

    public const CREATED_AT = 'createdAt';

    public const UPDATED_AT = 'updatedAt';

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'tanggalPerolehan' => 'datetime',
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

    public function periode(): BelongsTo
    {
        return $this->belongsTo(Periode::class, 'periodeId');
    }

    public function issues(): HasMany
    {
        return $this->hasMany(Issue::class, 'itemId');
    }

    public function mutations(): HasMany
    {
        return $this->hasMany(InventoryMutation::class, 'itemId');
    }
}
