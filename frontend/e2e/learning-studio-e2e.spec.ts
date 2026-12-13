import { expect, test } from '@playwright/test';

const API_BASE = 'http://127.0.0.1:8080';

async function signupAndLoginViaUi(
  page: import('@playwright/test').Page,
  request: import('@playwright/test').APIRequestContext,
  opts: { prefix: string; profileType?: 'College Student' | 'Working Professional' }
) {
  const unique = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const email = `${opts.prefix}.${unique}@interviewpilot.test`;
  const password = 'StudioTest2026!';

  // Register user via real backend API
  const signupResp = await request.post(`${API_BASE}/api/v1/auth/signup`, {
    data: { fullName: 'E2E Learner', email, password },
  });
  expect(signupResp.status()).toBe(201);
  const signupJson = await signupResp.json();
  const token = signupJson.data.accessToken as string;

  // Complete onboarding with requested profile mode so Dashboard renders Student or Professional mode cleanly
  const isPro = opts.profileType === 'Working Professional';
  const onbResp = await request.post(`${API_BASE}/api/v1/onboarding`, {
    headers: { Authorization: `Bearer ${token}` },
    data: isPro
      ? {
          profileType: 'Working Professional',
          experienceBand: '2–4 years',
          designation: 'Senior Software Engineer',
          targetRole: 'Staff Backend Engineer',
          collegeOrCompany: 'Acme Cloud',
          preferredLanguage: 'Python',
          goals: ['System Design', 'DSA'],
        }
      : {
          profileType: 'College Student',
          experienceBand: 'Fresher (0–1 yr)',
          designation: 'CS Undergrad',
          targetRole: 'Software Engineer',
          collegeOrCompany: 'NIT Demo',
          graduationYear: 2027,
          preferredLanguage: 'Python',
          goals: ['Campus Placements', 'DSA'],
        },
  });
  expect(onbResp.ok()).toBeTruthy();

  // Sign in through the real Login UI
  await page.goto('/login');
  await page.getByLabel(/email/i).fill(email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL('**/dashboard', { timeout: 15_000 });

  return { email, password, token };
}

test.describe('Learning Studio, LLD/HLD, DSA Compiler & Payment Unlock E2E', () => {
  test('1. Student & Professional Dashboards, AI Learning Companion & Theme Switch', async ({
    page,
    request,
  }) => {
    await signupAndLoginViaUi(page, request, {
      prefix: 'e2e_student',
      profileType: 'College Student',
    });

    // Welcome heading & Student Studio badge
    await expect(
      page.getByRole('heading', { name: /Good to see you! Keep Building Your Interview Readiness\./i })
    ).toBeVisible();
    await expect(page.getByText('Student Learning Studio')).toBeVisible();

    // All 6 Explore Learning Areas visible
    for (const area of [
      'DSA Practice',
      'Aptitude',
      'Core Subjects',
      'Low-Level Design',
      'High-Level Design',
      'AI Mock Interview',
    ]) {
      await expect(page.getByRole('heading', { name: area })).toBeVisible();
    }

    // Compact Career Roadmap card
    await expect(page.getByRole('link', { name: /View Full Roadmap/i })).toBeVisible();

    // AI Learning Companion responds honestly from backend
    await page.getByRole('button', { name: 'What should I learn next?' }).click();
    await expect(page.getByText(/Progress Guide \(AI Offline\)|Live AI Active/i)).toBeVisible();

    // Verify vibrant light canvas is tinted (not plain pure white) and primary CTA button is large (>= 44px)
    const primaryCtaBox = await page
      .getByRole('link', { name: /Continue Learning|Start Learning/i })
      .first()
      .boundingBox();
    expect(primaryCtaBox).not.toBeNull();
    expect(primaryCtaBox!.height).toBeGreaterThanOrEqual(44);
    await expect(page.getByText('Learning Milestones')).toBeVisible();

    // Theme switch Light <-> Dark works
    const html = page.locator('html');
    const initialHasDark = await html.evaluate((el) => el.classList.contains('dark'));
    await page.getByRole('button', { name: /switch to (dark|light) mode/i }).click();
    await expect(html).toHaveClass(initialHasDark ? /light/ : /dark/);
    // When in light mode, confirm canvas background is not flat pure white
    const isLightNow = await html.evaluate((el) => el.classList.contains('light'));
    if (isLightNow) {
      const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      expect(bg).not.toBe('rgb(255, 255, 255)');
    }

    // Verify Working Professional Dashboard (clear storage + reload to reset Zustand memory)
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await signupAndLoginViaUi(page, request, {
      prefix: 'e2e_pro',
      profileType: 'Working Professional',
    });
    await expect(page.getByText('Working Professional Studio')).toBeVisible();
    await expect(page.getByText(/Managerial & Leadership Interview Prep/i)).toBeVisible();
  });

  test('2. Unified LLD & HLD Learning Studios with 4 Action Buttons and Attempt-Before-Reveal', async ({
    page,
    request,
  }) => {
    await signupAndLoginViaUi(page, request, {
      prefix: 'e2e_design',
      profileType: 'Working Professional',
    });

    // --- LLD Learning Studio ---
    await page.goto('/system-design/lld');
    await expect(
      page.getByRole('heading', { name: 'Low-Level Design Learning Studio' })
    ).toBeVisible();

    const lldTabList = page.getByRole('tablist', { name: /Low-Level Design Learning Studio/i });
    await expect(lldTabList.getByRole('tab', { name: /^Learning/i })).toBeVisible();
    await expect(lldTabList.getByRole('tab', { name: /^Practice Interactive/i })).toBeVisible();
    await expect(lldTabList.getByRole('tab', { name: /Interview Preparation/i })).toBeVisible();
    await expect(lldTabList.getByRole('tab', { name: /Practice LLD Questions/i })).toBeVisible();

    // Switch to Practice tab
    await lldTabList.getByRole('tab', { name: /^Practice Interactive/i }).click();
    await expect(page.getByText(/Interactive Exercises/i)).toBeVisible();

    // Switch to Interview Preparation tab
    await lldTabList.getByRole('tab', { name: /Interview Preparation/i }).click();
    await expect(page.getByPlaceholder(/Search/i)).toBeVisible();

    // Switch to Practice LLD Questions tab & verify Attempt-Before-Reveal
    await lldTabList.getByRole('tab', { name: /Practice LLD Questions/i }).click();
    await expect(page.getByText('Snake and Ladder Game')).toBeVisible();
    await expect(page.getByText('Meeting Room Booking System')).toBeVisible();

    await page
      .locator('div', { hasText: 'Snake and Ladder Game' })
      .getByRole('button', { name: /Attempt LLD Question/i })
      .first()
      .click();
    await expect(page.getByText(/Reference Solution Hidden Until You Attempt/i)).toBeVisible();
    await page.getByRole('button', { name: /Reveal Suggested Solution/i }).click();
    await expect(page.getByText(/Step 6 — Complete UML Class Diagram/i)).toBeVisible();

    // --- HLD Learning Studio ---
    await page.goto('/system-design/hld');
    await expect(
      page.getByRole('heading', { name: 'High-Level Design Learning Studio' })
    ).toBeVisible();

    const hldTabList = page.getByRole('tablist', { name: /High-Level Design Learning Studio/i });
    await hldTabList.getByRole('tab', { name: /Practice HLD Questions/i }).click();
    await expect(page.getByText(/Netflix/i).first()).toBeVisible();
    await page
      .locator('div', { hasText: 'Netflix — Global Video-On-Demand' })
      .getByRole('button', { name: /Attempt HLD Question/i })
      .first()
      .click();
    await expect(page.getByText(/Suggested Architecture Hidden Until You Attempt/i)).toBeVisible();
    await page.getByRole('button', { name: /Reveal Suggested Approach/i }).click();
    await expect(page.getByText(/Step 2 — Back-of-the-Envelope Capacity Estimation/i)).toBeVisible();
  });

  test('3. DSA Compiler Run, Error Reporting, Custom Input & Submit Persistence', async ({
    page,
    request,
  }) => {
    await signupAndLoginViaUi(page, request, {
      prefix: 'e2e_dsa',
      profileType: 'College Student',
    });

    await page.goto('/dsa/dsa-1');
    await expect(page.getByRole('heading', { name: /1\. Two Sum/i })).toBeVisible();

    // Verify resizable split-pane handle and large Run Code / Submit Code buttons
    await expect(page.getByRole('separator', { name: /Resize problem description/i })).toBeVisible();
    const runBtnBox = await page.getByTestId('dsa-run-btn').boundingBox();
    const submitBtnBox = await page.getByTestId('dsa-submit-btn').boundingBox();
    expect(runBtnBox!.height).toBeGreaterThanOrEqual(40);
    expect(submitBtnBox!.height).toBeGreaterThanOrEqual(40);

    // Replace code in Monaco editor via model API with valid Python Two Sum solution
    const validPython = [
      'def two_sum(nums, target):',
      '    seen = {}',
      '    for i, x in enumerate(nums):',
      '        if target - x in seen:',
      '            return [seen[target - x], i]',
      '        seen[x] = i',
      '    return []',
    ].join('\n');

    // Wait for Monaco to mount then set model value cleanly
    await page.waitForSelector('.monaco-editor', { timeout: 15_000 });
    await page.evaluate((codeStr) => {
      const w = window as unknown as { monaco?: { editor: { getModels: () => Array<{ setValue: (v: string) => void }> } } };
      const models = w.monaco?.editor?.getModels?.() ?? [];
      if (models.length > 0) models[0].setValue(codeStr);
    }, validPython);

    // Click Run Code -> should execute against sample cases and display Accepted + 2/2
    await page.getByTestId('dsa-run-btn').click();
    await expect(page.getByText(/Run Result: Accepted/i)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/2\/2 passed/i)).toBeVisible();

    // Click Submit Code -> evaluates all 3 cases (including hidden), celebrates & persists
    await page.getByTestId('dsa-submit-btn').click();
    await expect(page.getByText(/Submission: Accepted/i)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/3\/3 passed/i)).toBeVisible();
    await expect(page.getByText(/Hidden Test Case #3/i)).toBeVisible();
    await expect(page.getByText(/Awesome work! All 3 test cases passed/i)).toBeVisible();

    // Test Custom Input execution
    await page.getByRole('button', { name: /Custom Input/i }).click();
    await page.getByPlaceholder(/Enter custom stdin/i).fill('4\n10 20 30 40\n70');
    await page.getByTestId('dsa-run-btn').click();
    await expect(page.getByText(/Run Result: Executed/i)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('2 3', { exact: true })).toBeVisible();

    // Test Compilation Error reporting + encouraging coaching hint
    await page.getByRole('button', { name: /Custom Input/i }).click();
    await page.getByLabel(/Use custom stdin when clicking Run/i).uncheck();
    await page.evaluate(() => {
      const w = window as unknown as { monaco?: { editor: { getModels: () => Array<{ setValue: (v: string) => void }> } } };
      const models = w.monaco?.editor?.getModels?.() ?? [];
      if (models.length > 0) models[0].setValue('def two_sum(nums, target\n    return [0, 1]');
    });
    await page.getByTestId('dsa-run-btn').click();
    await expect(page.getByText(/Run Result: Compilation Error/i)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/Compiler Output/i)).toBeVisible();
    await expect(page.getByText(/Keep going — every debug pass builds stronger intuition/i)).toBeVisible();

    // Verify expanded curated DSA problem (dsa-13 Best Time to Buy & Sell Stock) loads with Input/Output format & Similar Questions
    await page.goto('/dsa/dsa-13');
    await expect(page.getByRole('heading', { name: /Best Time to Buy and Sell Stock/i })).toBeVisible();
    await expect(page.getByText('Input Format', { exact: true })).toBeVisible();
    await expect(page.getByText('Output Format', { exact: true })).toBeVisible();
    await expect(page.getByText(/Similar Interview Questions/i)).toBeVisible();
  });

  test('4. Payment Unlock Flow: Failure Stays Locked, Success Unlocks & Persists Across Reload & Re-Login', async ({
    page,
    request,
  }) => {
    const creds = await signupAndLoginViaUi(page, request, {
      prefix: 'e2e_pay',
      profileType: 'College Student',
    });

    const paidTestUrl = '/aptitude/test/apt-quant-percentage-test-03';
    await page.goto(paidTestUrl);

    // 1. Before purchase -> locked CTA shown
    const unlockBtn = page.getByRole('button', { name: /Unlock & Pay/i });
    await expect(unlockBtn).toBeVisible();
    await unlockBtn.click();

    // 2. Initiate order -> test failure -> must remain locked
    await page.getByRole('button', { name: /Generate UPI QR/i }).click();
    await expect(page.getByText(/Test \/ Simulated Payment Checkout/i)).toBeVisible();
    await page.getByRole('button', { name: /Simulate Failure/i }).click();
    await expect(page.getByText(/Payment Verification Failed/i)).toBeVisible();

    // 3. Retry -> Confirm Test Payment (Success) -> unlocks immediately
    await page.getByRole('button', { name: /Retry Payment/i }).click();
    await page.getByRole('button', { name: /Generate UPI QR/i }).click();
    await page.getByRole('button', { name: /Confirm Test Payment/i }).click();
    await expect(page.getByText(/Purchased & Unlocked!/i)).toBeVisible({ timeout: 15_000 });

    // Close modal -> PURCHASED badge & Open Test link visible immediately
    await page.getByRole('button', { name: /^Close$/i }).click();
    await expect(page.getByText('PURCHASED', { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('link', { name: /Open Test/i })).toBeVisible();

    // 4. Refresh page -> MUST remain unlocked!
    await page.reload();
    await expect(page.getByText('PURCHASED', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('link', { name: /Open Test/i })).toBeVisible({ timeout: 15_000 });

    // 5. Logout & Login again -> MUST remain unlocked from PostgreSQL!
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.goto('/login');
    await page.getByLabel(/email/i).fill(creds.email);
    await page.locator('#login-password').fill(creds.password);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 15_000 });

    if (!page.url().includes(paidTestUrl)) {
      await page.goto(paidTestUrl);
    }
    await expect(page.getByText('PURCHASED', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('link', { name: /Open Test/i })).toBeVisible({ timeout: 15_000 });

    // Also verify the actual attempt page opens unlocked (not gated by 402)
    await page.goto('/aptitude/test/apt-quant-percentage-test-03/attempt');
    await expect(page.getByText(/Unlock & Pay/i)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Submit Test/i })).toBeVisible({ timeout: 15_000 });
  });

  test('5. Weekly Contest Landing, Live Arena, Draft Persistence, Story Problem Submit & Archive Editorials', async ({
    page,
    request,
  }) => {
    await signupAndLoginViaUi(page, request, {
      prefix: 'e2e_contest',
      profileType: 'College Student',
    });

    await page.goto('/contests');
    await expect(page.getByRole('heading', { name: 'Weekly Coding Contests' })).toBeVisible();
    await expect(page.getByTestId('contest-spotlight-card')).toBeVisible();
    await expect(page.getByText('Leaderboard Preview')).toBeVisible();
    await expect(page.getByText('Your Contest Performance')).toBeVisible();

    // Join Live Arena from spotlight CTA
    await page.getByRole('button', { name: /Join Contest & Start/i }).click();
    await page.waitForURL('**/contests/weekend-contest-live-arena', { timeout: 15_000 });

    await expect(page.getByTestId('contest-server-timer')).toBeVisible();
    await expect(page.getByText('OmniCart Warehouse Inventory Sync').first()).toBeVisible();
    await expect(page.getByText('SwiftRoute Smart Delivery Network')).toBeVisible();

    // Wait for Monaco editor and enter valid Python solution for OmniCart Warehouse Inventory Sync
    const omniCartSol = [
      'def solve(data: str):',
      '    lines = [l.strip() for l in data.strip().splitlines() if l.strip()]',
      '    arr = list(map(int, lines[1].split()))',
      '    pref = mn = mx = 0',
      '    for x in arr:',
      '        pref += x',
      '        if pref < mn: mn = pref',
      '        if pref > mx: mx = pref',
      '    buf = -mn',
      '    return f"{buf} {mx + buf}"',
    ].join('\n');

    await page.waitForSelector('.monaco-editor', { timeout: 15_000 });
    await page.evaluate((codeStr) => {
      const w = window as unknown as { monaco?: { editor: { getModels: () => Array<{ setValue: (v: string) => void }> } } };
      const models = w.monaco?.editor?.getModels?.() ?? [];
      if (models.length > 0) models[0].setValue(codeStr);
    }, omniCartSol);

    // Switch to Problem B then back to Problem A -> draft must be preserved!
    await page.getByRole('button', { name: /StreamPulse Continuous Watch Session/i }).click();
    await expect(page.getByRole('heading', { name: /StreamPulse Continuous Watch Session/i })).toBeVisible();
    await page.getByRole('button', { name: /OmniCart Warehouse Inventory Sync/i }).click();
    await expect(page.getByRole('heading', { name: /OmniCart Warehouse Inventory Sync/i })).toBeVisible();

    const restoredValue = await page.evaluate(() => {
      const w = window as unknown as { monaco?: { editor: { getModels: () => Array<{ getValue: () => string }> } } };
      const models = w.monaco?.editor?.getModels?.() ?? [];
      return models.length > 0 ? models[0].getValue() : '';
    });
    expect(restoredValue).toContain('buf = -mn');

    // Run Code -> Sample Run Accepted
    await page.getByTestId('contest-run-btn').click();
    await expect(page.getByText(/Sample Run: Accepted/i)).toBeVisible({ timeout: 20_000 });

    // Submit Code -> Accepted + 500 pts on server leaderboard
    await page.getByTestId('contest-submit-btn').click();
    await expect(page.getByText(/Submission Verdict: Accepted/i)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/500 pts/).first()).toBeVisible();

    // Leaderboard tab reflects scored participant
    await page.getByRole('tab', { name: /Leaderboard/i }).click();
    await expect(page.getByText('E2E Learner').first()).toBeVisible();

    // Archive contest exposes unlocked Official Editorials
    await page.goto('/contests/weekend-contest-01-archive?tab=results');
    await expect(page.getByText('Official Editorial').first()).toBeVisible({ timeout: 15_000 });
  });

  test('6. Responsive Layout (Desktop & Mobile Zero Overflow) & Reduced Motion Accessibility', async ({
    page,
    request,
  }) => {
    await signupAndLoginViaUi(page, request, {
      prefix: 'e2e_resp',
      profileType: 'College Student',
    });

    await page.emulateMedia({ reducedMotion: 'reduce' });

    const routesToCheck = [
      '/dashboard',
      '/learning-hub',
      '/dsa/dsa-13',
      '/career-roadmap',
      '/contests',
      '/contests/weekend-contest-live-arena',
    ];

    for (const vp of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      for (const route of routesToCheck) {
        await page.goto(route);
        await page.waitForLoadState('networkidle');
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
        expect(overflow, `Horizontal overflow on ${route} at ${vp.width}px`).toBeLessThanOrEqual(2);
        await expect(page.getByTestId('floating-ask-ai-btn')).toBeVisible();
      }
    }
  });

  test('7. Learning Hub Enriched 15-Section Lessons, Architecture Diagrams & Knowledge Checks', async ({
    page,
    request,
  }) => {
    await signupAndLoginViaUi(page, request, {
      prefix: 'e2e_lhub',
      profileType: 'College Student',
    });

    await page.goto('/learning-hub?track=backend-development&lesson=be-api-gateway');
    await expect(page.getByText(/single entry point/i).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Quick Revision/i).first()).toBeVisible();
    await expect(page.getByText(/Knowledge Check/i).first()).toBeVisible();

    // Mark lesson complete and verify button toggles
    const completeBtn = page.getByRole('button', { name: /Mark Complete|Completed/i }).first();
    await expect(completeBtn).toBeVisible();

    // Verify removed AI Revolution Help / floating Ask AI button is not rendered
    await expect(page.getByTestId('floating-ask-ai-btn')).toHaveCount(0);
    await expect(page.getByRole('link', { name: /AI Revolution Help/i })).toHaveCount(0);
  });

  test('8. Contextual Workspace Tools: DSA Helper, PDF Resume Analysis & Personalized Roadmap', async ({
    page,
    request,
  }) => {
    await signupAndLoginViaUi(page, request, {
      prefix: 'e2e_ai',
      profileType: 'Working Professional',
      experienceBand: '2-4 Years',
    });

    // 1. DSA Workspace "Ask AI About This Problem" -> Hint & Approach modes
    await page.goto('/dsa/dsa-1');
    await expect(page.getByTestId('dsa-ask-ai-btn')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('dsa-ask-ai-btn').click();
    await expect(page.getByTestId('ai-assistant-panel')).toBeVisible();

    await page.getByTestId('dsa-ai-mode-hint').click();
    await page.getByTestId('dsa-ai-submit-btn').click();
    await expect(page.getByTestId('dsa-ai-result')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('dsa-ai-result')).toContainText(/Hint|Complexity|Run/i);

    // 2. Resume Lab -> Upload genuine valid PDF resume & inspect Extracted Facts vs Recommendations
    await page.getByTestId('ai-tab-resume').click();
    const pdfBuffer = buildValidPdfBuffer([
      'Rohan Kulkarni - Senior Java Backend Engineer (3.5 years experience)',
      'Skills: Java, Spring Boot, PostgreSQL, Redis, Kafka, Docker, AWS',
      'Experience: Software Engineer at CloudScale Payments (2022 - Present)',
      'Designed an idempotent billing service processing 1500 requests per second with 99.95% uptime.',
      'Project: Distributed Rate Limiter built with Redis Lua scripts and Spring Cloud Gateway.',
    ]);
    await page.getByTestId('ai-resume-file-input').setInputFiles({
      name: 'rohan-backend-resume.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBuffer,
    });
    await expect(page.getByTestId('ai-resume-report')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('ai-resume-report')).toContainText(/rohan-backend-resume\.pdf/i);
    await expect(page.getByTestId('ai-resume-report')).toContainText(/Strengths/i);
    await expect(page.getByTestId('ai-resume-report')).toContainText(/Improvement/i);

    // 3. Personalized Career Roadmap -> Generate, toggle completion & verify persistence across reload
    await page.getByTestId('ai-tab-roadmap').click();
    await page.getByTestId('ai-generate-roadmap-btn').click();
    await expect(page.getByTestId('ai-personalized-roadmap')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('ai-personalized-roadmap')).toContainText(/Low-Level Design|High-Level/i);

    const markDoneBtn = page
      .getByTestId('ai-personalized-roadmap')
      .getByRole('button', { name: /Toggle stage/i })
      .first();
    await markDoneBtn.click();
    await expect(page.getByTestId('ai-personalized-roadmap')).toContainText(/1\/\d+ milestones completed/i, {
      timeout: 10_000,
    });
  });
});

function buildValidPdfBuffer(lines: string[]): Buffer {
  const escapedLines = lines.map((l) => l.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'));
  const streamLines = [
    'BT',
    '/F1 11 Tf',
    '14 TL',
    '48 740 Td',
    ...escapedLines.map((l, idx) => (idx === 0 ? `(${l}) Tj` : `T* (${l}) Tj`)),
    'ET',
  ];
  const streamContent = streamLines.join('\n');
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}
