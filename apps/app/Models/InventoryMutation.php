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

    public function actor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'actorId');
    }
}
