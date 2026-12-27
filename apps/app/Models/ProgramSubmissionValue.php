<?php

namespace App\Models;

use App\Models\Concerns\HasCuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProgramSubmissionValue extends Model
{
    use HasCuid;

    protected $table = 'ProgramSubmissionValue';

    public $incrementing = false;

    protected $keyType = 'string';

    public $timestamps = false;

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'urutan' => 'integer',
        ];
    }

    public function submission(): BelongsTo
    {
        return $this->belongsTo(ProgramSubmission::class, 'submissionId');
    }

    public function field(): BelongsTo
    {
        return $this->belongsTo(ProgramField::class, 'fieldId');
    }
}
