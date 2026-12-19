<?php

namespace App\Models;

use App\Models\Concerns\HasCuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ClassEnrollment extends Model
{
    use HasCuid;

    protected $table = 'ClassEnrollment';

    public $incrementing = false;

    protected $keyType = 'string';

    /** Hanya punya createdAt (default now() dari database). */
    public $timestamps = false;

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'deletedAt' => 'datetime',
            'createdAt' => 'datetime',
        ];
    }

    public function scopeNotDeleted($q)
    {
        return $q->whereNull('deletedAt');
    }

    public function schedule(): BelongsTo
    {
        return $this->belongsTo(Schedule::class, 'scheduleId');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'userId');
    }
}
