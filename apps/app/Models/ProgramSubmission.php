<?php

namespace App\Models;

use App\Models\Concerns\HasCuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ProgramSubmission extends Model
{
    use HasCuid;

    protected $table = 'ProgramSubmission';

    public $incrementing = false;

    protected $keyType = 'string';

    public $timestamps = false;

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'createdAt' => 'datetime',
        ];
    }

    public function program(): BelongsTo
    {
        return $this->belongsTo(Program::class, 'programId');
    }

    public function values(): HasMany
    {
        return $this->hasMany(ProgramSubmissionValue::class, 'submissionId')
            ->orderBy('urutan')
            ->orderBy('id');
    }
}
