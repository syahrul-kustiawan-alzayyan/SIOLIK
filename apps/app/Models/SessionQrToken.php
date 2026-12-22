<?php

namespace App\Models;

use App\Models\Concerns\HasCuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SessionQrToken extends Model
{
    use HasCuid;

    protected $table = 'SessionQrToken';

    public $incrementing = false;

    protected $keyType = 'string';

    /** Hanya punya createdAt (default now() dari database). */
    public $timestamps = false;

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'expiresAt' => 'datetime',
            'tanggal' => 'datetime',
            'pertemuanKe' => 'integer',
            'createdAt' => 'datetime',
        ];
    }

    public function schedule(): BelongsTo
    {
        return $this->belongsTo(Schedule::class, 'scheduleId');
    }
}
