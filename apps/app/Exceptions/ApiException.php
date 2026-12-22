<?php

namespace App\Exceptions;

use RuntimeException;

/**
 * Exception HTTP API dengan status code eksplisit, setara HttpException
 * milik NestJS. Dirender sebagai JSON {"message": ...} oleh bootstrap.
 */
class ApiException extends RuntimeException
{
    public function __construct(string $message, public readonly int $status = 400)
    {
        parent::__construct($message);
    }

    public static function badRequest(string $message): self
    {
        return new self($message, 400);
    }

    public static function unauthorized(string $message = 'Silakan masuk terlebih dahulu'): self
    {
        return new self($message, 401);
    }

    public static function forbidden(string $message = 'Anda tidak memiliki akses ke sumber daya ini.'): self
    {
        return new self($message, 403);
    }

    public static function notFound(string $message = 'Data tidak ditemukan'): self
    {
        return new self($message, 404);
    }

    public static function conflict(string $message): self
    {
        return new self($message, 409);
    }
}
