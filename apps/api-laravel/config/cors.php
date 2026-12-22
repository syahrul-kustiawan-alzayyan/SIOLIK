<?php

/*
|--------------------------------------------------------------------------
| CORS (Cross-Origin Resource Sharing)
|--------------------------------------------------------------------------
|
| Frontend Inertia berjalan satu origin dengan Laravel. WEB_ORIGIN tetap
| didukung untuk skenario dev lintas origin dan cookie httpOnly.
|
*/

return [

    'paths' => ['api/*'],

    'allowed_methods' => ['*'],

    'allowed_origins' => [env('WEB_ORIGIN', env('APP_URL', 'http://localhost:8000'))],

    'allowed_origins_patterns' => [],

    'allowed_headers' => ['*'],

    'exposed_headers' => [],

    'max_age' => 0,

    'supports_credentials' => true,

];
