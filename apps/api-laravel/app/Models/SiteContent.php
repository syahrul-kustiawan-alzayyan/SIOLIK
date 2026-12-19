<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SiteContent extends Model
{
    protected $table = 'SiteContent';

    /** Primary key string `key`, bukan auto-increment. */
    protected $primaryKey = 'key';

    public $incrementing = false;

    protected $keyType = 'string';

    /** Hanya punya updatedAt. */
    public const CREATED_AT = null;

    public const UPDATED_AT = 'updatedAt';

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'value' => 'array',
            'updatedAt' => 'datetime',
        ];
    }
}
