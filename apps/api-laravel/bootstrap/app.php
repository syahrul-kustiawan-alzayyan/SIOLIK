<?php

use App\Exceptions\ApiException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        apiPrefix: '',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->alias([
            'auth.jwt' => \App\Http\Middleware\AuthenticateJwt::class,
            'roles' => \App\Http\Middleware\RoleGate::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => true,
        );

        // ApiException = HttpException setara NestJS: JSON {message, statusCode}.
        $exceptions->render(function (ApiException $e, Request $request) {
            return response()->json([
                'message' => $e->getMessage(),
                'statusCode' => $e->status,
            ], $e->status);
        });

        // Validasi request ikut gaya NestJS ValidationPipe: 400 + daftar pesan.
        $exceptions->render(function (ValidationException $e, Request $request) {
            $messages = collect($e->errors())->flatten()->values()->all();
            return response()->json([
                'message' => count($messages) === 1 ? $messages[0] : $messages,
                'error' => 'Bad Request',
                'statusCode' => 400,
            ], 400);
        });
    })->create();
