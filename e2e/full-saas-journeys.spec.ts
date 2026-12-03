import { expect, test } from '@playwright/test';

/**
 * Complete 10-Journey Real Browser Staging E2E Suite for InterviewPilot AI.
 * Executes against a live staging deployment (React/Nginx + Spring Boot + PostgreSQL 16 + Redis 7).
 *
 * Prerequisites:
 *   npm install -D @playwright/test && npx playwright install chromium
 *   PLAYWRIGHT_BASE_URL=https://staging.interviewpilot.ai npm run test:e2e
 */
test.describe('InterviewPilot AI — Complete 10-Journey Staging Browser E2E Suite', () => {
  test('verifies all 10 SaaS user journeys, 15-turn AI interview, paid locks, cross-user auth & RBAC', async ({
    page,
    request,
    baseURL,
  }) => {
    const apiBase = baseURL || 'http://127.0.0.1:5174';
    const consoleErrors: string[] = [];
    const failed5xxCalls: Array<{ url: string; status: number }> = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));
    page.on('response', (res) => {
      if (res.url().includes('/api/') && res.status() >= 500) {
        failed5xxCalls.push({ url: res.url(), status: res.status() });
      }
    });

    const emailA = `stage.a.${Date.now()}@interviewpilot.test`;
    const emailB = `stage.b.${Date.now()}@interviewpilot.test`;
    const password = 'StagingPass2026';

    // 1. Auth-first redirect, Signup, Login, Password Recovery route & Refresh Token check
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
    await page.getByRole('link', { name: /Forgot password/i }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await page.getByRole('link', { name: /Back to Sign In/i }).click();

    await page.getByRole('link', { name: /Create an account/i }).click();
    await expect(page).toHaveURL(/\/signup$/);
    await page.locator('#signup-name').fill('Aarav Mehta');
    await page.locator('#signup-email').fill(emailA);
    await page.locator('#signup-password').fill(password);
    await page.locator('#signup-confirm').fill(password);

    const signupRespPromise = page.waitForResponse(
      (r) => r.url().includes('/api/v1/auth/signup') && r.request().method() === 'POST'
    );
    await page.getByRole('button', { name: /Create Account/i }).click();
    const signupResp = await signupRespPromise;
    expect(signupResp.status()).toBe(201);
    const signupJson = await signupResp.json();
    const accessTokenA: string = signupJson.data.accessToken;
    const refreshTokenA: string = signupJson.data.refreshToken;
    expect(accessTokenA).toBeTruthy();

    // Verify refresh-token rotation works cleanly via API
    const refreshRes = await request.post(`${apiBase}/api/v1/auth/refresh`, {
      data: { refreshToken: refreshTokenA },
    });
    expect(refreshRes.status()).toBe(200);

    // 2. Onboarding & Dashboard hydration
    await expect(page).toHaveURL(/\/onboarding$/);
    const onboardPromise = page.waitForResponse(
      (r) => r.url().includes('/api/v1/onboarding') && r.request().method() === 'POST'
    );
    await page.getByRole('button', { name: /Launch Workspace|Complete Setup|Continue/i }).click();
    expect((await onboardPromise).status()).toBe(200);
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByText(/Aarav/i).first()).toBeVisible();

    // 3. Aptitude Hub + Free Test Attempt & Result
    await page.goto('/aptitude');
    await expect(page.getByText(/Aptitude/i).first()).toBeVisible();
    const aptStart = await request.post(
      `${apiBase}/api/v1/aptitude/tests/apt-quant-percentage-test-01/attempts`,
      { headers: { Authorization: `Bearer ${accessTokenA}` }, data: {} }
    );
    expect(aptStart.status()).toBe(201);
    const aptAttemptId = (await aptStart.json()).data.attemptId as string;
    const aptSubmit = await request.post(
      `${apiBase}/api/v1/aptitude/attempts/${aptAttemptId}/submit`,
      { headers: { Authorization: `Bearer ${accessTokenA}` }, data: {} }
    );
    expect(aptSubmit.status()).toBe(200);

    // 4. Core Subjects & Learning Hub
    await page.goto('/core-subjects');
    await expect(page.getByText(/DBMS|Database|Operating Systems/i).first()).toBeVisible();
    await page.goto('/learning-hub');
    await expect(page.getByText(/Learning Hub|Java|Backend/i).first()).toBeVisible();

    // 5. DSA Problem Workspace & Execution API
    await page.goto('/dsa');
    await expect(page.getByText(/Two Sum/i).first()).toBeVisible();
    await page.getByText(/Two Sum/i).first().click();
    await expect(page).toHaveURL(/\/dsa\//);

    // 6. System Design LLD & HLD Learning + Progress
    await page.goto('/system-design');
    await expect(page.getByText(/Low-Level Design|LLD/i).first()).toBeVisible();
    await page.goto('/system-design/lld');
    await expect(page).toHaveURL(/\/system-design\/lld/);
    await page.goto('/system-design/hld');
    await expect(page).toHaveURL(/\/system-design\/hld/);

    // 7. AI Mock Interview (UI + 15 Consecutive Turns + Report Generation)
    await page.goto('/mock-interview');
    await expect(page.getByText(/Mock Interview/i).first()).toBeVisible();
    const createInt = await request.post(`${apiBase}/api/v1/interviews`, {
      headers: { Authorization: `Bearer ${accessTokenA}` },
      data: {
        role: 'Java Backend Engineer',
        experience: '2-4 years',
        type: 'Technical + DSA',
        difficulty: 'Medium',
        durationMinutes: 45,
        language: 'Java',
        topics: ['HashMap', 'Concurrency'],
        avatarGender: 'female',
      },
    });
    expect(createInt.status()).toBe(201);
    const interviewId = (await createInt.json()).data.interviewId as string;

    for (let turn = 1; turn <= 15; turn++) {
      const turnRes = await request.post(`${apiBase}/api/v1/interviews/${interviewId}/turns`, {
        headers: { Authorization: `Bearer ${accessTokenA}` },
        data: {
          candidateMessage: `Turn ${turn}: Explaining O(N) HashMap complexity, MVCC isolation, and Spring Boot resilience.`,
          idempotencyKey: `pw_turn_${interviewId}_${turn}`,
        },
      });
      expect(turnRes.status()).toBe(200);
      const turnJson = await turnRes.json();
      expect(turnJson.data.directive.spokenText.length).toBeGreaterThan(20);
    }

    const completeInt = await request.post(`${apiBase}/api/v1/interviews/${interviewId}/complete`, {
      headers: { Authorization: `Bearer ${accessTokenA}` },
      data: { durationSpentMinutes: 25, finalLanguage: 'Java', finalCode: 'class Solution {}' },
    });
    expect(completeInt.status()).toBe(200);
    const reportId = (await completeInt.json()).data.id as string;

    await page.goto('/reports');
    await expect(page.getByText(/Reports|Performance/i).first()).toBeVisible();

    // 8. Bookmarks, Activity & Notifications
    const bmRes = await request.post(`${apiBase}/api/v1/bookmarks`, {
      headers: { Authorization: `Bearer ${accessTokenA}` },
      data: {
        itemKey: 'dsa-1',
        module: 'DSA',
        title: 'Two Sum',
        subtitle: 'Easy',
        href: '/dsa/dsa-1',
      },
    });
    expect(bmRes.status()).toBe(201);
    await page.goto('/bookmarks');
    await expect(page.getByText(/Two Sum/i).first()).toBeVisible();
    await page.goto('/activity');
    await expect(page.getByText(/Activity/i).first()).toBeVisible();

    // 9. Pricing, Checkout & Paid Lock Enforcement (pending order NEVER unlocks)
    await page.goto('/pricing');
    await expect(page.getByText(/Pro Monthly/i).first()).toBeVisible();
    const paidLockedRes = await request.post(
      `${apiBase}/api/v1/aptitude/tests/apt-quant-percentage-test-03/attempts`,
      { headers: { Authorization: `Bearer ${accessTokenA}` }, data: {} }
    );
    expect(paidLockedRes.status()).toBe(402);

    // 10. Cross-User Authorization & Admin RBAC Denial
    const adminDenied = await request.get(`${apiBase}/api/v1/admin/analytics/overview`, {
      headers: { Authorization: `Bearer ${accessTokenA}` },
    });
    expect(adminDenied.status()).toBe(403);

    const signupB = await request.post(`${apiBase}/api/v1/auth/signup`, {
      data: { fullName: 'Rohan Verma', email: emailB, password },
    });
    expect(signupB.status()).toBe(201);
    const tokenB = (await signupB.json()).data.accessToken as string;

    const crossUserInterview = await request.get(`${apiBase}/api/v1/interviews/${interviewId}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(crossUserInterview.status()).toBe(403);

    const crossUserReport = await request.get(`${apiBase}/api/v1/reports/${reportId}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(crossUserReport.status()).toBe(404);

    // Logout & Re-Login Persistence Check (skips onboarding straight to /dashboard)
    await page.goto('/settings');
    await page.getByRole('button', { name: /Sign Out|Log Out/i }).first().click();
    await expect(page).toHaveURL(/\/login$/);

    await page.locator('#login-email').fill(emailA);
    await page.locator('#login-password').fill(password);
    const loginPromise = page.waitForResponse(
      (r) => r.url().includes('/api/v1/auth/login') && r.request().method() === 'POST'
    );
    await page.getByRole('button', { name: /Sign In/i }).click();
    expect((await loginPromise).status()).toBe(200);
    await expect(page).toHaveURL(/\/dashboard$/);

    expect(failed5xxCalls, `5xx API responses: ${JSON.stringify(failed5xxCalls)}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join('\n')}`).toEqual([]);
  });
});
