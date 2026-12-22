<?php

namespace App\Http\Controllers;

use App\Services\NotificationsService;
use Illuminate\Http\Request;

/** Port dari apps/api/src/notifications/notifications.controller.ts. */
class NotificationsController extends Controller
{
    public function __construct(private NotificationsService $svc)
    {
    }

    public function index(Request $request)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->listForUser($actor['sub']);
    }

    public function unreadCount(Request $request)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->unreadCount($actor['sub']);
    }

    public function markRead(Request $request, string $id)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->markRead($id, $actor['sub']);
    }

    public function markAllRead(Request $request)
    {
        $actor = $request->attributes->get('authUser');
        return $this->svc->markAllRead($actor['sub']);
    }
}
