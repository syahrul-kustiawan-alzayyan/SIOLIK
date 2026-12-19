<?php

namespace App\Http\Controllers;

use App\Services\InsentifService;
use Illuminate\Http\Request;

/**
 * Port dari apps/api/src/insentif/insentif.controller.ts.
 * Seluruh rute terkunci JwtAuthGuard + RolesGuard (lihat routes/api.php).
 */
class InsentifController extends Controller
{
    public function __construct(private InsentifService $insentif)
    {
    }

    public function rates(Request $request)
    {
        $actor = $request->attributes->get('authUser');

        return $this->insentif->rates($actor ?? [], $request->query() ?? []);
    }

    public function upsertRate(Request $request)
    {
        $actor = $request->attributes->get('authUser');

        return $this->insentif->upsertRate($actor ?? [], $request->all());
    }

    public function removeRate(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');

        return $this->insentif->removeRate($actor ?? [], $id);
    }

    public function rekap(Request $request)
    {
        $actor = $request->attributes->get('authUser');

        return $this->insentif->rekap($actor ?? [], $request->query() ?? []);
    }

    /**
     * Unduhan xlsx dengan header yang sama persis dengan NestJS:
     * Content-Type spreadsheet, Content-Disposition ASCII + UTF-8, dan
     * Content-Length eksplisit.
     */
    public function exportXlsx(Request $request)
    {
        $actor = $request->attributes->get('authUser');
        $result = $this->insentif->exportXlsx($actor ?? [], $request->query() ?? []);
        $buffer = $result['buffer'];
        $filename = $result['filename'];
        $asciiName = preg_replace('/[^\x20-\x7E]/', '_', $filename);

        return response()->streamDownload(
            function () use ($buffer) {
                echo $buffer;
            },
            null,
            [
                'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'Content-Disposition' => sprintf(
                    'attachment; filename="%s"; filename*=UTF-8\'\'%s',
                    $asciiName,
                    rawurlencode($filename),
                ),
                'Content-Length' => (string) strlen($buffer),
            ],
        );
    }
}