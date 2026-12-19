<?php

namespace App\Models;

use App\Models\Concerns\HasCuid;
use App\Support\PgTextArray;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class User extends Model
{
    use HasCuid;

    protected $table = 'User';

    public $incrementing = false;

    protected $keyType = 'string';

    public const CREATED_AT = 'createdAt';

    public const UPDATED_AT = 'updatedAt';

    protected $guarded = [];

    protected $hidden = ['passwordHash'];

    protected function casts(): array
    {
        return [
            'subRoles' => PgTextArray::class,
            'periodeNonaktifAt' => 'datetime',
            'deletedAt' => 'datetime',
            'createdAt' => 'datetime',
            'updatedAt' => 'datetime',
        ];
    }

    /** Soft delete manual: baris tidak pernah dihapus fisik (deletedAt). */
    public function scopeNotDeleted($query)
    {
        return $query->whereNull('deletedAt');
    }

    public function prodi(): BelongsTo
    {
        return $this->belongsTo(Prodi::class, 'prodiId');
    }

    public function periode(): BelongsTo
    {
        return $this->belongsTo(Periode::class, 'periodeId');
    }

    public function notifications(): HasMany
    {
        return $this->hasMany(Notification::class, 'recipientId');
    }

    public function auditLogs(): HasMany
    {
        return $this->hasMany(AuditLog::class, 'actorId');
    }

    public function bookings(): HasMany
    {
        return $this->hasMany(Booking::class, 'peminjamId');
    }

    public function processedBookings(): HasMany
    {
        return $this->hasMany(Booking::class, 'pemrosesId');
    }

    public function issues(): HasMany
    {
        return $this->hasMany(Issue::class, 'pelaporId');
    }

    public function assignedIssues(): HasMany
    {
        return $this->hasMany(Issue::class, 'penanggungJawabId');
    }

    public function enrollments(): HasMany
    {
        return $this->hasMany(ClassEnrollment::class, 'userId');
    }

    public function attendances(): HasMany
    {
        return $this->hasMany(Attendance::class, 'userId');
    }

    public function applications(): HasMany
    {
        return $this->hasMany(Application::class, 'pelamarId');
    }

    public function coursesAsInstruktur(): HasMany
    {
        return $this->hasMany(MataKuliah::class, 'instrukturId');
    }

    public function jadwalTambahan(): HasMany
    {
        return $this->hasMany(JadwalTambahan::class, 'instrukturId');
    }

    public function penginjauanJadwal(): HasMany
    {
        return $this->hasMany(JadwalTambahan::class, 'penginjauId');
    }

    public function reportedBugs(): HasMany
    {
        return $this->hasMany(SystemBug::class, 'reportedBy');
    }

    public function resolvedBugs(): HasMany
    {
        return $this->hasMany(SystemBug::class, 'resolvedBy');
    }

    public function isPerPeriode(): bool
    {
        return $this->scope === 'PER_PERIODE' || $this->role === 'INSTRUKTUR';
    }

    /**
     * Apakah akun masih aktif berdasarkan periodenya.
     * Akun per-periode hanya boleh mengakses saat periodenya berjalan.
     */
    public function isPeriodeAkunAktif(): bool
    {
        if (!$this->isPerPeriode()) {
            return true;
        }
        return \App\Support\UserScope::periodeBerjalan($this->periode);
    }
}
