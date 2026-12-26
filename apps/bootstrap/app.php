<?php

use App\Exceptions\ApiException;
use App\Http\Middleware\AuthenticateJwt;
use App\Http\Middleware\EnsurePageAccess;
use App\Http\Middleware\HandleInertiaRequests;
use App\Http\Middleware\RoleGate;
use App\Http\Middleware\SecurityHeaders;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        apiPrefix: 'api',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->web(append: [
            HandleInertiaRequests::class,
            SecurityHeaders::class,
        ]);

        $middleware->api(append: [
            SecurityHeaders::class,
        ]);

        // access_token & refresh_token di-set manual oleh AuthController dalam
        // bentuk JWT polos, jadi middleware web tidak boleh mencoba mendekripsinya.
        $middleware->encryptCookies(except: [
            'access_token',
            'refresh_token',
        ]);

        $middleware->alias([
            'auth.jwt' => AuthenticateJwt::class,
            'roles' => RoleGate::class,
            'page.access' => EnsurePageAccess::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => true,
        );

        // Kesalahan database tidak boleh membocorkan SQL/stack ke klien,
        // bahkan ketika APP_DEBUG kebetulan true. Detail tetap masuk log.
        $exceptions->render(function (QueryException $e, Request $request) {
            report($e);

            return response()->json([
                'message' => 'Terjadi kesalahan pada server.',
                'statusCode' => 500,
            ], 500);
        });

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

        $exceptions->render(function (AuthenticationException $e, Request $request) {
            return response()->json([
                'message' => 'Silakan masuk terlebih dahulu',
                'statusCode' => 401,
            ], 401);
        });

        // Exception HTTP (404/405/429/dll) juga tidak boleh membawa trace/file.
        $exceptions->render(function (HttpExceptionInterface $e, Request $request) {
            $status = $e->getStatusCode();
            $message = $e->getMessage();

            if ($status >= 500) {
                report($e);
                $message = 'Terjadi kesalahan pada server.';
            } elseif ($message === '') {
                $message = Response::$statusTexts[$status] ?? 'Terjadi kesalahan.';
            }

            return response()->json([
                'message' => $message,
                'statusCode' => $status,
            ], $status, $e->getHeaders());
        });

        // Fallback: exception tak terduga selalu menjadi 500 generik tanpa detail internal.
        $exceptions->render(function (Throwable $e, Request $request) {
            report($e);

            return response()->json([
                'message' => 'Terjadi kesalahan pada server.',
                'statusCode' => 500,
            ], 500);
        });
    })->create();
