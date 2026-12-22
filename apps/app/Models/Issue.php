<?php

namespace App\Models;

use App\Models\Concerns\HasCuid;
use App\Support\PgTextArray;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Issue extends Model
{
    use HasCuid;

    protected $table = 'Issue';

    public $incrementing = false;

    protected $keyType = 'string';

    public const CREATED_AT = 'createdAt';

    public const UPDATED_AT = 'updatedAt';

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'fotoUrls' => PgTextArray::class,
            'dueAt' => 'datetime',
            'resolvedAt' => 'datetime',
            'deletedAt' => 'datetime',
            'createdAt' => 'datetime',
            'updatedAt' => 'datetime',
        ];
    }

    public function scopeNotDeleted($q)
    {
        return $q->whereNull('deletedAt');
    }

    public function pelapor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'pelaporId');
    }

    public function lab(): BelongsTo
    {
        return $this->belongsTo(Lab::class, 'labId');
    }

    public function item(): BelongsTo
    {
        return $this->belongsTo(InventoryItem::class, 'itemId');
    }

    public function penanggungJawab(): BelongsTo
    {
        return $this->belongsTo(User::class, 'penanggungJawabId');
    }

    public function periode(): BelongsTo
    {
        return $this->belongsTo(Periode::class, 'periodeId');
    }

    public function history(): HasMany
    {
        return $this->hasMany(IssueHistory::class, 'issueId');
    }
}
