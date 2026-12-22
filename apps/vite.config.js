import { defineConfig } from 'vite';
import laravel from 'laravel-vite-plugin';
import { bunny } from 'laravel-vite-plugin/fonts';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
    plugins: [
        laravel({
            input: ['resources/css/app.css', 'resources/js/app.tsx'],
            refresh: true,
            fonts: [
                bunny('Archivo', { weights: [400, 500, 600, 700] }),
                bunny('IBM Plex Sans', { weights: [400, 500, 600] }),
                bunny('IBM Plex Mono', { weights: [400, 500] }),
            ],
        }),
        react(),
    ],
    resolve: {
        alias: {
            '@': path.resolve(import.meta.dirname, 'resources/js'),
            '@labops/shared': path.resolve(import.meta.dirname, '../../packages/shared/src'),
        },
    },
    server: {
        // IPv4 eksplisit agar hot file memakai http://127.0.0.1:5173.
        // Host IPv6 literal sulit dinyatakan di CSP dan browser bisa
        // memblokir aset Vite ketika halaman dibuka lewat 127.0.0.1.
        host: '127.0.0.1',
        watch: {
            ignored: ['**/storage/framework/views/**'],
        },
    },
});
