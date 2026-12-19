<?php

namespace App\Models;

use App\Models\Concerns\HasCuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Notification extends Model
{
    use HasCuid;

    protected $table = 'Notification';

    public $incrementing = false;

    protected $keyType = 'string';

    /** Hanya punya createdAt (default now() dari database). */
    public $timestamps = false;

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'isRead' => 'boolean',
            'createdAt' => 'datetime',
        ];
    }

    public function recipient(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recipientId');
    }
}
