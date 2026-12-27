<?php

namespace App\Models;

use App\Models\Concerns\HasCuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Program extends Model
{
    use HasCuid;

    protected $table = 'Program';

    public $incrementing = false;

    protected $keyType = 'string';

    public const CREATED_AT = 'createdAt';

    public const UPDATED_AT = 'updatedAt';

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'tanggalMulai' => 'datetime',
            'tanggalSelesai' => 'datetime',
            'tenggatPendaftaran' => 'datetime',
            'deletedAt' => 'datetime',
            'createdAt' => 'datetime',
            'updatedAt' => 'datetime',
        ];
    }

    public function scopeNotDeleted($query)
    {
        return $query->whereNull('deletedAt');
    }

    public function fields(): HasMany
    {
        return $this->hasMany(ProgramField::class, 'programId')
            ->orderBy('urutan')
            ->orderBy('id');
    }

    public function submissions(): HasMany
    {
        return $this->hasMany(ProgramSubmission::class, 'programId');
    }
}
