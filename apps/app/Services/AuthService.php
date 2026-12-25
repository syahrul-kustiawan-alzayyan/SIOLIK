<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\User;
use App\Support\UserScope;

/**
 * Port dari apps/api/src/auth/auth.service.ts.
 * Login memakai username pendek (tanpa domain) yang dinormalisasi ke
 * `@labops.local`, sama seperti implementasi NestJS.
 */
class AuthService
{
    public function __construct(private JwtService $jwt) {}

    /**
     * Normalisasi identifier masuk: username pendek (mis. "gilang.ramadhan")
     * diterima tanpa domain, domain labops.local ditambahkan otomatis.
     */
    private function normalizeIdentifier(string $identifier): string
    {
        $value = strtolower(trim($identifier));
        if ($value === '') {
            throw ApiException::badRequest('Username atau email wajib diisi');
        }
        $email = str_contains($value, '@') ? $value : $value.'@labops.local';
        if (! preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]+$/', $email)) {
            throw ApiException::badRequest('Format username atau email tidak valid');
        }

        return $email;
    }

    private function toSessionUser(User $user): array
    {
        $periode = $user->periode;

        return [
            'id' => $user->id,
            'nama' => $user->nama,
            'email' => $user->email,
            'role' => $user->role,
            'subRoles' => $user->subRoles ?? [],
            'scope' => $user->scope ?: 'TETAP',
            'periode' => $periode ? [
                'id' => $periode->id,
                'nama' => $periode->nama,
                'kode' => $periode->kode,
                'status' => $periode->status,
                'tanggalMulai' => $periode->tanggalMulai,
                'tanggalSelesai' => $periode->tanggalSelesai,
            ] : null,
            'prodiId' => $user->prodiId,
        ];
    }

    public function validateUser(string $email, string $password): User
    {
        $emailAddress = $this->normalizeIdentifier($email);
        $user = User::query()
            ->where(function ($q) use ($emailAddress) {
                $q->where('email', $emailAddress)
                    ->orWhere('username', $emailAddress);
            })
            ->with('periode:id,nama,kode,status,tanggalMulai,tanggalSelesai,deletedAt')
            ->first();
        if (! $user || $user->deletedAt || $user->status !== 'ACTIVE') {
            throw ApiException::unauthorized('Email atau kata sandi salah');
        }
        if (! password_verify($password, $user->passwordHash)) {
            throw ApiException::unauthorized('Email atau kata sandi salah');
        }
        // Akun per-periode otomatis tidak dapat masuk begitu periodenya berakhir.
        if (! UserScope::isPeriodeAkunAktif($user)) {
            $user->forceFill(['status' => 'INACTIVE', 'periodeNonaktifAt' => now()])->save();
            throw ApiException::unauthorized('Periode akun Anda telah berakhir. Hubungi admin sistem.');
        }

        return $user;
    }

    public function login(string $email, string $password): array
    {
        $user = $this->validateUser($email, $password);
        $payload = [
            'sub' => $user->id,
            'email' => $user->email,
            'role' => $user->role,
            'subRoles' => $user->subRoles ?? [],
            'nama' => $user->nama,
            'prodiId' => $user->prodiId,
        ];
        $accessToken = $this->jwt->sign($payload, 'ACCESS');
        $refreshToken = $this->jwt->sign($payload, 'REFRESH');

        return ['accessToken' => $accessToken, 'refreshToken' => $refreshToken, 'user' => $this->toSessionUser($user)];
    }

    /** Data pengguna selalu diambil dari database, bukan dari klaim token. */
    public function me(string $userId): array
    {
        $user = User::query()
            ->where('id', $userId)
            ->with('periode:id,nama,kode,status,tanggalMulai,tanggalSelesai,deletedAt')
            ->first();
        if (! $user || $user->deletedAt || $user->status !== 'ACTIVE') {
            throw ApiException::unauthorized('Akun tidak aktif');
        }
        if (! UserScope::isPeriodeAkunAktif($user)) {
            $user->forceFill(['status' => 'INACTIVE', 'periodeNonaktifAt' => now()])->save();
            throw ApiException::unauthorized('Periode akun Anda telah berakhir. Hubungi admin sistem.');
        }

        return $this->toSessionUser($user);
    }

    public function refreshUser(string $userId): string
    {
        $user = User::query()->find($userId);
        if (! $user) {
            throw ApiException::unauthorized('Akun tidak ditemukan');
        }
        $this->me($userId);

        return $this->jwt->sign([
            'sub' => $user->id,
            'email' => $user->email,
            'role' => $user->role,
            'subRoles' => $user->subRoles ?? [],
            'nama' => $user->nama,
            'prodiId' => $user->prodiId,
        ], 'ACCESS');
    }

    /** Data lengkap untuk halaman profil pengguna yang sedang masuk. */
    public function profile(string $userId): array
    {
        $user = User::query()->with('prodi:id,nama')->find($userId);
        if (! $user) {
            throw ApiException::unauthorized('Akun tidak ditemukan');
        }

        return [
            'id' => $user->id,
            'nama' => $user->nama,
            'email' => $user->email,
            'nim' => $user->nim,
            'role' => $user->role,
            'subRoles' => $user->subRoles ?? [],
            'status' => $user->status,
            'createdAt' => $user->createdAt,
            'prodi' => $user->prodi ? ['id' => $user->prodi->id, 'nama' => $user->prodi->nama] : null,
        ];
    }

    /** Ubah nama tampilan dan username/email akun sendiri. */
    public function updateProfile(string $userId, array $data): array
    {
        $before = User::query()->find($userId);
        if (! $before) {
            throw ApiException::unauthorized('Akun tidak ditemukan');
        }

        $patch = [];
        if (isset($data['nama']) && is_string($data['nama'])) {
            $nama = trim($data['nama']);
            if (mb_strlen($nama) < 2) {
                throw ApiException::badRequest('Nama minimal 2 karakter');
            }
            if ($nama !== $before->nama) {
                $patch['nama'] = $nama;
            }
        }
        if (isset($data['email']) && is_string($data['email'])) {
            $email = $this->normalizeIdentifier($data['email']);
            if ($email !== $before->email) {
                $exists = User::query()->where('email', $email)->first();
                if ($exists) {
                    throw ApiException::badRequest('Username atau email sudah dipakai akun lain');
                }
                $patch['email'] = $email;
            }
        }
        if (count($patch) === 0) {
            throw ApiException::badRequest('Tidak ada perubahan yang disimpan');
        }

        $before->fill($patch)->save();

        return $this->toSessionUser($before->refresh()->load('periode'));
    }

    /** Ubah kata sandi akun sendiri; sandi lama harus dikonfirmasi. */
    public function changePassword(string $userId, ?string $currentPassword, ?string $newPassword): array
    {
        $user = User::query()->find($userId);
        if (! $user) {
            throw ApiException::unauthorized('Akun tidak ditemukan');
        }
        if (! password_verify($currentPassword ?? '', $user->passwordHash)) {
            throw ApiException::badRequest('Kata sandi saat ini salah');
        }
        if (! $newPassword || mb_strlen($newPassword) < 6) {
            throw ApiException::badRequest('Kata sandi baru minimal 6 karakter');
        }
        if ($newPassword === $currentPassword) {
            throw ApiException::badRequest('Kata sandi baru harus berbeda dari kata sandi lama');
        }
        $user->passwordHash = password_hash($newPassword, PASSWORD_BCRYPT);
        $user->save();

        return ['ok' => true];
    }
}
