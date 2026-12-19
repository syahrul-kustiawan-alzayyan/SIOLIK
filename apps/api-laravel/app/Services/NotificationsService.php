<?php

namespace App\Services;

use App\Models\Notification;

class NotificationsService
{
    public function create(string $recipientId, string $jenis, string $isi): Notification
    {
        return Notification::create(['recipientId' => $recipientId, 'jenis' => $jenis, 'isi' => $isi]);
    }

    public function listForUser(string $userId): array
    {
        return Notification::where('recipientId', $userId)
            ->orderByDesc('createdAt')
            ->take(50)
            ->get()
            ->all();
    }

    /** Mengembalikan {count} seperti Prisma updateMany. */
    public function markRead(string $id, string $userId): array
    {
        $count = Notification::where('id', $id)
            ->where('recipientId', $userId)
            ->update(['isRead' => true]);
        return ['count' => $count];
    }

    /** Mengembalikan {count} seperti Prisma updateMany. */
    public function markAllRead(string $userId): array
    {
        $count = Notification::where('recipientId', $userId)
            ->where('isRead', false)
            ->update(['isRead' => true]);
        return ['count' => $count];
    }

    public function unreadCount(string $userId): int
    {
        return Notification::where('recipientId', $userId)
            ->where('isRead', false)
            ->count();
    }
}
