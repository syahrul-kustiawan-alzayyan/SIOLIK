<?php

namespace Tests\Feature;

use App\Services\JwtService;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/**
 * Menjaga aturan akses halaman web berdasarkan peran pengguna.
 * Halaman web kini dilayani langsung oleh Laravel + Inertia.
 */
class PageAccessTest extends TestCase
{
    private function tokenFor(string $role): string
    {
        return app(JwtService::class)->sign([
            'sub' => 'test-user',
            'email' => 'test@labops.local',
            'role' => $role,
            'subRoles' => [],
            'nama' => 'Test User',
            'prodiId' => null,
        ]);
    }

    public function test_guest_is_redirected_to_login_with_next_path(): void
    {
        $this->get('/courses')
            ->assertRedirect('/login?next=%2Fcourses');
    }

    public function test_kaprodi_can_open_courses_page(): void
    {
        $this->withUnencryptedCookie('access_token', $this->tokenFor('KAPRODI'))
            ->get('/courses')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('courses/Page'));
    }

    public function test_instruktur_is_redirected_away_from_courses_page(): void
    {
        $this->withUnencryptedCookie('access_token', $this->tokenFor('INSTRUKTUR'))
            ->get('/courses')
            ->assertRedirect('/instruktur?denied=1');
    }

    public function test_dashboard_pages_render_for_each_role(): void
    {
        $this->withUnencryptedCookie('access_token', $this->tokenFor('ADMIN_SYSTEM'))
            ->get('/dashboard')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('dashboard/Page'));

        $this->withUnencryptedCookie('access_token', $this->tokenFor('COORDINATOR'))
            ->get('/koordinator')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('koordinator/Page'));

        $this->withUnencryptedCookie('access_token', $this->tokenFor('KAPRODI'))
            ->get('/kaprodi')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('kaprodi/Page'));

        $this->withUnencryptedCookie('access_token', $this->tokenFor('INSTRUKTUR'))
            ->get('/instruktur')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('instruktur/Page'));
    }

    public function test_cross_role_dashboard_access_is_redirected(): void
    {
        $this->withUnencryptedCookie('access_token', $this->tokenFor('INSTRUKTUR'))
            ->get('/kaprodi')
            ->assertRedirect('/instruktur?denied=1');

        $this->withUnencryptedCookie('access_token', $this->tokenFor('KAPRODI'))
            ->get('/koordinator')
            ->assertRedirect('/kaprodi?denied=1');

        $this->withUnencryptedCookie('access_token', $this->tokenFor('COORDINATOR'))
            ->get('/instruktur')
            ->assertRedirect('/dashboard?denied=1');
    }

    public function test_dekan_can_open_dekan_and_operational_pages(): void
    {
        $dekan = $this->tokenFor('DEKAN');

        foreach ([
            '/dekan/dashboard' => 'dekan/dashboard/Page',
            '/dekan/attendance' => 'dekan/attendance/Page',
            '/schedules' => 'schedules/Page',
            '/courses' => 'courses/Page',
            '/dosen' => 'dosen/Page',
            '/staff' => 'staff/Page',
            '/bookings' => 'bookings/Page',
            '/issues' => 'issues/Page',
            '/labs' => 'labs/Page',
            '/inventory' => 'inventory/Page',
        ] as $path => $component) {
            $this->withUnencryptedCookie('access_token', $dekan)
                ->get($path)
                ->assertOk()
                ->assertInertia(fn (Assert $page) => $page->component($component));
        }
    }

    public function test_kaprodi_attendance_page_is_scoped_to_kaprodi_role(): void
    {
        $this->withUnencryptedCookie('access_token', $this->tokenFor('KAPRODI'))
            ->get('/kaprodi/attendance')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('kaprodi/attendance/Page'));

        $this->withUnencryptedCookie('access_token', $this->tokenFor('INSTRUKTUR'))
            ->get('/kaprodi/attendance')
            ->assertRedirect('/instruktur?denied=1');

        $this->withUnencryptedCookie('access_token', $this->tokenFor('COORDINATOR'))
            ->get('/kaprodi/attendance')
            ->assertRedirect('/dashboard?denied=1');

        $this->withUnencryptedCookie('access_token', $this->tokenFor('DEKAN'))
            ->get('/kaprodi/attendance')
            ->assertRedirect('/dekan/dashboard?denied=1');
    }

    public function test_dekan_is_redirected_from_unlisted_pages_to_dekan_dashboard(): void
    {
        foreach (['/recruitment', '/attendance/admin', '/insentif'] as $path) {
            $this->withUnencryptedCookie('access_token', $this->tokenFor('DEKAN'))
                ->get($path)
                ->assertRedirect('/dekan/dashboard?denied=1');
        }
    }

    public function test_operational_pages_render_for_admin(): void
    {
        $admin = $this->tokenFor('ADMIN_SYSTEM');

        foreach ([
            '/schedules' => 'schedules/Page',
            '/labs' => 'labs/Page',
            '/inventory' => 'inventory/Page',
            '/bookings' => 'bookings/Page',
            '/issues' => 'issues/Page',
        ] as $path => $component) {
            $this->withUnencryptedCookie('access_token', $admin)
                ->get($path)
                ->assertOk()
                ->assertInertia(fn (Assert $page) => $page->component($component));
        }
    }

    public function test_operational_pages_respect_role_rules(): void
    {
        $this->withUnencryptedCookie('access_token', $this->tokenFor('INSTRUKTUR'))
            ->get('/labs')
            ->assertRedirect('/instruktur?denied=1');

        $this->withUnencryptedCookie('access_token', $this->tokenFor('KAPRODI'))
            ->get('/inventory')
            ->assertRedirect('/kaprodi?denied=1');

        $this->withUnencryptedCookie('access_token', $this->tokenFor('KAPRODI'))
            ->get('/issues')
            ->assertOk();

        $this->withUnencryptedCookie('access_token', $this->tokenFor('COORDINATOR'))
            ->get('/schedules')
            ->assertOk();
    }

    public function test_login_page_renders_inertia_component(): void
    {
        $this->get('/login')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('login/Page'));
    }

    public function test_root_and_public_information_pages_render_without_session(): void
    {
        foreach ([
            '/' => 'landing/Page',
            '/informasi/galeri' => 'informasi/galeri/Page',
            '/informasi/jadwal' => 'informasi/jadwal/Page',
            '/informasi/kendala' => 'informasi/kendala/Page',
            '/informasi/peminjaman' => 'informasi/peminjaman/Page',
            '/informasi/program' => 'informasi/program/Page',
            '/informasi/rekrutmen' => 'informasi/rekrutmen/Page',
            '/attendance/validate' => 'attendance/validate/Page',
        ] as $path => $component) {
            $this->get($path)
                ->assertOk()
                ->assertInertia(fn (Assert $page) => $page->component($component));
        }
    }

    public function test_admin_and_reporting_pages_render_for_admin(): void
    {
        $admin = $this->tokenFor('ADMIN_SYSTEM');

        foreach ([
            '/users' => 'users/Page',
            '/periode' => 'periode/Page',
            '/prodi' => 'prodi/Page',
            '/staff' => 'staff/Page',
            '/dosen' => 'dosen/Page',
            '/recruitment' => 'recruitment/Page',
            '/program' => 'program/Page',
            '/reports' => 'reports/Page',
            '/audit' => 'audit/Page',
            '/notifications' => 'notifications/Page',
            '/profile' => 'profile/Page',
            '/bugs' => 'bugs/Page',
            '/pengaturan' => 'pengaturan/Page',
            '/konten' => 'konten/Page',
            '/attendance' => 'attendance/Page',
            '/attendance/admin' => 'attendance/admin/Page',
            '/attendance/class/abc-1/IF-1A' => 'attendance/class/Page',
            '/attendance/class/abc-1/IF-1A/sesi' => 'attendance/sesi/Page',
            '/attendance/rekap/abc-1' => 'attendance/rekap/Page',
            '/insentif' => 'insentif/Page',
            '/jadwal-tambahan' => 'jadwal-tambahan/Page',
        ] as $path => $component) {
            $this->withUnencryptedCookie('access_token', $admin)
                ->get($path)
                ->assertOk()
                ->assertInertia(fn (Assert $page) => $page->component($component));
        }
    }

    public function test_remaining_pages_respect_role_rules(): void
    {
        $this->withUnencryptedCookie('access_token', $this->tokenFor('INSTRUKTUR'))
            ->get('/users')
            ->assertRedirect('/instruktur?denied=1');

        $this->withUnencryptedCookie('access_token', $this->tokenFor('COORDINATOR'))
            ->get('/audit')
            ->assertRedirect('/dashboard?denied=1');

        $this->withUnencryptedCookie('access_token', $this->tokenFor('KAPRODI'))
            ->get('/attendance/admin')
            ->assertRedirect('/kaprodi?denied=1');

        $this->withUnencryptedCookie('access_token', $this->tokenFor('INSTRUKTUR'))
            ->get('/attendance/class/abc-1/IF-1A')
            ->assertOk();

        $this->withUnencryptedCookie('access_token', $this->tokenFor('INSTRUKTUR'))
            ->get('/insentif')
            ->assertRedirect('/instruktur?denied=1');

        $this->withUnencryptedCookie('access_token', $this->tokenFor('COORDINATOR'))
            ->get('/konten')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('konten/Page'));

        $this->withUnencryptedCookie('access_token', $this->tokenFor('KAPRODI'))
            ->get('/konten')
            ->assertRedirect('/kaprodi?denied=1');

        $this->withUnencryptedCookie('access_token', $this->tokenFor('COORDINATOR'))
            ->get('/program')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('program/Page'));

        $this->withUnencryptedCookie('access_token', $this->tokenFor('KAPRODI'))
            ->get('/program')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('program/Page'));

        $this->withUnencryptedCookie('access_token', $this->tokenFor('INSTRUKTUR'))
            ->get('/program')
            ->assertRedirect('/instruktur?denied=1');

        $this->withUnencryptedCookie('access_token', $this->tokenFor('COORDINATOR'))
            ->get('/attendance')
            ->assertRedirect('/dashboard?denied=1');

        $this->withUnencryptedCookie('access_token', $this->tokenFor('KAPRODI'))
            ->get('/instruktur/matakuliah')
            ->assertRedirect('/kaprodi?denied=1');

        $this->withUnencryptedCookie('access_token', $this->tokenFor('INSTRUKTUR'))
            ->get('/staff')
            ->assertRedirect('/instruktur?denied=1');

        $this->withUnencryptedCookie('access_token', $this->tokenFor('INSTRUKTUR'))
            ->get('/instruktur/matakuliah')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('instruktur/matakuliah/Page'));
    }

    public function test_dynamic_page_params_are_passed_as_inertia_props(): void
    {
        $this->withUnencryptedCookie('access_token', $this->tokenFor('INSTRUKTUR'))
            ->get('/attendance/class/abc-1/IF-1A/sesi')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('attendance/sesi/Page')
                ->where('courseId', 'abc-1')
                ->where('kelas', 'IF-1A'));
    }

    public function test_unknown_page_falls_back_to_not_found_placeholder(): void
    {
        $this->get('/halaman-belum-ada')->assertOk();
    }

    public function test_health_endpoint_is_available_under_api_prefix(): void
    {
        $this->getJson('/api/health')
            ->assertOk()
            ->assertJsonPath('status', 'ok');
    }

    public function test_unknown_api_route_returns_404_instead_of_inertia_page(): void
    {
        $this->getJson('/api/tidak-ada')->assertNotFound();
    }

    public function test_security_headers_are_sent_on_api_and_web_responses(): void
    {
        $this->getJson('/api/health')
            ->assertOk()
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('X-Frame-Options', 'DENY')
            ->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
            ->assertHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()')
            ->assertHeader('Content-Security-Policy')
            ->assertHeaderMissing('X-Powered-By');

        $this->get('/')
            ->assertOk()
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Content-Security-Policy');
    }
}
