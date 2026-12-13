import { expect, test } from '@playwright/test';

const QA_EMAIL = `qa.dualportal.${Date.now()}@example.com`;
const QA_PASS = 'QaCustomer#2026!';

test.describe('Dual-Portal Authentication & RBAC Isolation (Live Local Stack)', () => {
  test('enforces separate /login and /admin/login experiences, Google honest status, and customer/admin isolation', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1. Visiting /admin while logged out redirects to /admin/login
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin\/login$/);
    await expect(page.getByText('InterviewPilot Admin Portal')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Administrator Sign In' })).toBeVisible();

    // Admin Login MUST NOT show customer signup or Google customer registration
    await expect(page.getByText(/Create an account/i)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Continue with Google/i })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Forgot password\?/i })).toHaveAttribute(
      'href',
      '/forgot-password?portal=admin'
    );

    // Password visibility toggle & light/dark theme toggle on /admin/login
    const adminPasswordInput = page.locator('#admin-login-password');
    await expect(adminPasswordInput).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: /Show password/i }).click();
    await expect(adminPasswordInput).toHaveAttribute('type', 'text');

    const initialDark = await page.evaluate(() =>
      document.documentElement.classList.contains('dark')
    );
    await page.getByRole('button', { name: /Switch to (light|dark) mode/i }).click();
    const toggledDark = await page.evaluate(() =>
      document.documentElement.classList.contains('dark')
    );
    expect(toggledDark).toBe(!initialDark);

    // Responsive mobile layout check on /admin/login (zero horizontal overflow)
    await page.setViewportSize({ width: 390, height: 844 });
    const hasAdminOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(hasAdminOverflow).toBe(false);
    await page.setViewportSize({ width: 1280, height: 800 });

    // Forgot password from Admin Portal returns to /admin/login
    await page.getByRole('link', { name: /Forgot password\?/i }).click();
    await expect(page).toHaveURL(/\/forgot-password\?portal=admin$/);
    await expect(page.getByRole('link', { name: /Back to Admin Sign In/i })).toHaveAttribute(
      'href',
      '/admin/login'
    );

    // 2. Customer /login has NO Admin Login link and Google Sign-In reports honest NOT_CONFIGURED state
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
    await expect(page.locator('a[href*="/admin"]')).toHaveCount(0);
    await expect(page.getByText(/Admin Portal/i)).toHaveCount(0);

    await page.getByRole('button', { name: /Continue with Google/i }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: /Google Sign-In is not configured/i })
    ).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);

    // 3. Public signup creates a normal USER only -> never enters /admin
    await page.goto('/signup');
    await page.fill('#signup-name', 'QA Dual Portal User');
    await page.fill('#signup-email', QA_EMAIL);
    await page.fill('#signup-password', QA_PASS);
    await page.fill('#signup-confirm', QA_PASS);
    await page.getByRole('button', { name: /Create Account/i }).click();

    await expect(page).toHaveURL(/\/(onboarding|dashboard)$/, { timeout: 15_000 });

    // Visit customer /dashboard -> confirm ZERO Admin links in sidebar/topbar
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.locator('a[href*="/admin"]')).toHaveCount(0);
    await expect(page.getByText(/Admin Console/i)).toHaveCount(0);

    // Verify backend returns 403 when customer JWT calls /api/v1/admin/dashboard directly
    const adminApiStatus = await page.evaluate(async () => {
      const raw =
        window.localStorage.getItem('interviewpilot_v2_jwt_tokens') ||
        window.sessionStorage.getItem('interviewpilot_v2_session_jwt_tokens');
      const parsed = raw ? JSON.parse(raw) : null;
      const resp = await fetch('/api/v1/admin/dashboard', {
        headers: parsed?.accessToken ? { Authorization: `Bearer ${parsed.accessToken}` } : {},
      });
      return resp.status;
    });
    expect(adminApiStatus).toBe(403);

    // 4. Normal USER trying to open /admin, /admin/system-health, or /portal-select is redirected back to /dashboard
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.goto('/admin/system-health');
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.goto('/portal-select');
    await expect(page).toHaveURL(/\/dashboard$/);

    // Direct Founder Control Center API calls with customer JWT return 403
    const founderApiStatuses = await page.evaluate(async () => {
      const raw =
        window.localStorage.getItem('interviewpilot_v2_jwt_tokens') ||
        window.sessionStorage.getItem('interviewpilot_v2_session_jwt_tokens');
      const parsed = raw ? JSON.parse(raw) : null;
      const headers: Record<string, string> = parsed?.accessToken
        ? { Authorization: `Bearer ${parsed.accessToken}` }
        : {};
      const paths = [
        '/api/v1/admin/dashboard/overview',
        '/api/v1/admin/dashboard/revenue',
        '/api/v1/admin/system-health',
      ];
      return Promise.all(paths.map((p) => fetch(p, { headers }).then((r) => r.status)));
    });
    expect(founderApiStatuses).toEqual([403, 403, 403]);

    // 5. Normal USER visiting /admin/login sees Customer Session Active guard
    await page.goto('/admin/login');
    await expect(page.getByText('Standard Customer Account Active')).toBeVisible();

    // Sign out from customer account via /admin/login guard
    await page.getByRole('button', { name: /Sign Out & Use Admin Account/i }).click();
    await expect(page.locator('#admin-login-email')).toBeVisible();

    // 6. Normal USER attempting to authenticate via /admin/login is rejected by backend (403)
    const [adminLoginResp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/v1/admin/auth/login')),
      (async () => {
        await page.fill('#admin-login-email', QA_EMAIL);
        await page.fill('#admin-login-password', QA_PASS);
        await page.getByRole('button', { name: /Sign In to Admin Portal/i }).click();
      })(),
    ]);
    expect(adminLoginResp.status()).toBe(403);
    await expect(page).toHaveURL(/\/admin\/login$/);
    await expect(
      page
        .getByRole('alert')
        .filter({ hasText: /does not have administrator portal access/i })
    ).toBeVisible();

    // 7. Customer can still sign back in cleanly via /login
    await page.goto('/login');
    await page.fill('#login-email', QA_EMAIL);
    await page.fill('#login-password', QA_PASS);
    await page.getByRole('button', { name: /^Sign In$/i }).click();
    await expect(page).toHaveURL(/\/(onboarding|dashboard)$/, { timeout: 15_000 });

    // Refresh protected route stays authenticated
    await page.goto('/dashboard');
    await page.reload();
    await expect(page).toHaveURL(/\/dashboard$/);

    expect(pageErrors).toEqual([]);
  });
});
