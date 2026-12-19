<?php

namespace App\Models;

use App\Models\Concerns\HasCuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class InventoryMutation extends Model
{
    use HasCuid;

    protected $table = 'InventoryMutation';

    public $incrementing = false;

    protected $keyType = 'string';

    /** Hanya punya createdAt (default now() dari database). */
    public $timestamps = false;

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'tanggal' => 'datetime',
        ];
    }

    public function item(): BelongsTo
    {
        return $this->belongsTo(InventoryItem::class, 'itemId');
    }

    public function labAsal(): BelongsTo
    {
        return $this->belongsTo(Lab::class, 'labAsalId');
    }

    public function labTujuan(): BelongsTo
    {
        return $this->belongsTo(Lab::class, 'labTujuanId');
    }

    public function actor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'actorId');
    }
}
