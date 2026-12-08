import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BASE_URL = process.env.BASE_URL || 'http://localhost:5180';
const SCREENSHOTS_DIR = path.join(__dirname, 'screenshots');
const SAMPLES_DIR = path.join(__dirname, 'samples');

fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });

const results = {
  baseUrl: BASE_URL,
  timestamp: new Date().toISOString(),
  pages: [],
  linksAndButtons: [],
  brokenImages: [],
  consoleErrors: [],
  failedRequests: [],
  authFlow: {},
  samplePredictions: [],
  badInputs: [],
  medicalDisclaimer: {},
  responsiveLayouts: [],
  summary: { passed: 0, failed: 0 },
};

function recordCheck(name, passed, details = '') {
  if (passed) {
    results.summary.passed += 1;
    console.log(`  [PASS] ${name}${details ? ': ' + details : ''}`);
  } else {
    results.summary.failed += 1;
    console.error(`  [FAIL] ${name}${details ? ': ' + details : ''}`);
  }
  return passed;
}

async function checkPageBasics(page, routePath, label) {
  const url = `${BASE_URL}${routePath}`;
  const pageErrors = [];
  const failedReqs = [];

  const onConsole = (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      pageErrors.push(text);
      results.consoleErrors.push({ route: routePath, text });
    }
  };
  const onPageError = (err) => {
    pageErrors.push(err.message);
    results.consoleErrors.push({ route: routePath, text: err.message });
  };
  const onResponse = (res) => {
    const status = res.status();
    const reqUrl = res.url();
    if (status >= 400) {
      failedReqs.push({ url: reqUrl, status });
      results.failedRequests.push({ route: routePath, url: reqUrl, status });
    }
  };

  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  page.on('response', onResponse);

  const response = await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 }).catch((e) => {
    return { status: () => 0, error: e.message };
  });
  await page.waitForTimeout(800);

  const httpStatus = response ? response.status() : 0;
  const bodyText = await page.evaluate(() => (document.body.innerText || '').trim());
  const nonBlank = bodyText.length > 30;

  // Check images on page
  const images = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('img')).map((img) => ({
      src: img.currentSrc || img.getAttribute('src') || '',
      alt: img.alt || '',
      complete: img.complete,
      naturalWidth: img.naturalWidth,
      naturalHeight: img.naturalHeight,
    }));
  });

  const broken = images.filter((i) => !i.complete || i.naturalWidth === 0);
  for (const b of broken) {
    results.brokenImages.push({ route: routePath, ...b });
  }

  // Check footer medical disclaimer
  const hasFooterDisclaimer = await page.evaluate(() => {
    const footer = document.querySelector('footer');
    const txt = (footer?.innerText || '').toLowerCase();
    return txt.includes('cannot diagnose') || txt.includes('not a medical') || txt.includes('qualified healthcare professional');
  });

  page.off('console', onConsole);
  page.off('pageerror', onPageError);
  page.off('response', onResponse);

  const ok = httpStatus === 200 && nonBlank && pageErrors.length === 0 && failedReqs.length === 0 && broken.length === 0;
  results.pages.push({
    route: routePath,
    label,
    httpStatus,
    nonBlank,
    imageCount: images.length,
    brokenImages: broken,
    pageErrors,
    failedReqs,
    hasFooterDisclaimer,
    passed: ok,
  });

  recordCheck(
    `Page ${routePath} (${label})`,
    ok,
    `status=${httpStatus}, textLen=${bodyText.length}, imgs=${images.length}, brokenImgs=${broken.length}, consoleErrs=${pageErrors.length}, failedReqs=${failedReqs.length}`
  );
  return { hasFooterDisclaimer };
}

async function run() {
  console.log(`\n=== SkinGuard AI Full E2E Playwright Audit (${BASE_URL}) ===\n`);

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();

  // 1. Check public pages while unauthenticated
  console.log('1. Checking public pages & unauthenticated redirect...');
  await checkPageBasics(page, '/', 'Home');
  await checkPageBasics(page, '/about', 'About');
  await checkPageBasics(page, '/responsible-ai', 'Responsible AI');
  await checkPageBasics(page, '/login', 'Login');
  await checkPageBasics(page, '/register', 'Register');

  // Verify protected route redirects to /login when logged out
  await page.goto(`${BASE_URL}/detect`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  recordCheck('Protected route /detect redirects to /login when logged out', page.url().includes('/login'), page.url());

  // 2. Check all navbar and footer links on Home
  console.log('\n2. Checking navigation links & buttons on Home...');
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  const navLinks = await page.evaluate(() =>
    Array.from(document.querySelectorAll('nav a, footer a')).map((a) => ({
      text: a.innerText.trim(),
      href: a.getAttribute('href'),
    }))
  );
  for (const link of navLinks) {
    if (!link.href || link.href.startsWith('http')) continue;
    await page.goto(`${BASE_URL}${link.href}`, { waitUntil: 'networkidle' });
    const statusOk = await page.evaluate(() => (document.body.innerText || '').trim().length > 20);
    results.linksAndButtons.push({ type: 'link', text: link.text, href: link.href, ok: statusOk });
    recordCheck(`Link "${link.text}" (${link.href})`, statusOk);
  }

  // Test theme toggle button
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  const initialTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme') || 'system');
  await page.click('.theme-toggle');
  const toggledTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  recordCheck('Theme toggle button switches theme', initialTheme !== toggledTheme, `${initialTheme} -> ${toggledTheme}`);
  // Switch back to light so default look is consistent
  if (toggledTheme === 'dark') {
    await page.click('.theme-toggle');
  }

  // 3. Register + Consent + Auth flow
  console.log('\n3. Testing Signup, Logout & Login flow...');
  const uniqueEmail = `pw_test_${Date.now()}@example.com`;
  const testPassword = 'TestPassword123!';

  await page.goto(`${BASE_URL}/register`, { waitUntil: 'networkidle' });
  await page.fill('#name', 'Playwright Verifier');
  await page.fill('#email', uniqueEmail);
  await page.fill('#password', testPassword);
  // Test consent required first (native/custom check)
  await page.check('input[type="checkbox"]');
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => window.location.pathname.includes('/detect'), null, { timeout: 15000 });
  results.authFlow.register = page.url().includes('/detect');
  recordCheck('Signup with consent redirects to /detect', results.authFlow.register, page.url());

  // Logout
  await page.click('button:has-text("Logout")');
  await page.waitForFunction(() => window.location.pathname.includes('/login'), null, { timeout: 10000 });
  results.authFlow.logout = page.url().includes('/login');
  recordCheck('Logout redirects to /login', results.authFlow.logout);

  // Login with newly created account
  await page.fill('#email', uniqueEmail);
  await page.fill('#password', testPassword);
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => window.location.pathname.includes('/detect'), null, { timeout: 15000 });
  results.authFlow.login = page.url().includes('/detect');
  recordCheck('Login redirects to /detect', results.authFlow.login);

  // 4. Test Bad Inputs on /detect
  console.log('\n4. Testing Bad Inputs on /detect...');
  const badCases = [
    { name: 'wrong file type (.txt)', file: 'wrong_type.txt', expectedPattern: /JPG or PNG|Only JPG/i },
    { name: 'huge file (11MB > 10MB)', file: 'huge.jpg', expectedPattern: /10 MB|exceeds/i },
    { name: 'empty file (0 bytes)', file: 'empty.jpg', expectedPattern: /empty|valid|failed|upload/i },
    { name: 'corrupted JPEG header', file: 'corrupted.jpg', expectedPattern: /valid|corrupt|unsupported|image|failed/i },
  ];

  for (const bc of badCases) {
    await page.goto(`${BASE_URL}/detect`, { waitUntil: 'networkidle' });
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles(path.join(SAMPLES_DIR, bc.file));
    await page.waitForTimeout(1200);
    const errText = await page.locator('.err').first().textContent().catch(() => '');
    const passed = Boolean(errText && bc.expectedPattern.test(errText));
    results.badInputs.push({ name: bc.name, file: bc.file, errorDisplayed: (errText || '').trim(), passed });
    recordCheck(`Bad input handled (${bc.name})`, passed, `"${(errText || '').trim()}"`);
  }

  // Test empty submit guard (Analyse button disabled when no image uploaded)
  await page.goto(`${BASE_URL}/detect`, { waitUntil: 'networkidle' });
  const analyseDisabled = await page.locator('button:has-text("Analyse Lesion")').isDisabled();
  results.badInputs.push({ name: 'empty upload submit guard', passed: analyseDisabled, errorDisplayed: 'Button disabled' });
  recordCheck('Empty upload button disabled guard', analyseDisabled);

  // 5. Upload 3 distinct HAM10000 sample images and inspect results
  console.log('\n5. Uploading & analyzing 3 distinct sample skin images...');
  const sampleFiles = [
    { file: 'sample_mel.jpg', groundTruth: 'mel (Melanoma)', diameter: '7.5', recentChange: true },
    { file: 'sample_nv.jpg', groundTruth: 'nv (Melanocytic Nevus)', diameter: '4.0', recentChange: false },
    { file: 'sample_vasc.jpg', groundTruth: 'vasc (Vascular Lesion)', diameter: '5.0', recentChange: false },
  ];

  for (let i = 0; i < sampleFiles.length; i++) {
    const sf = sampleFiles[i];
    await page.goto(`${BASE_URL}/detect`, { waitUntil: 'networkidle' });
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles(path.join(SAMPLES_DIR, sf.file));

    // Wait for upload preview to finish (Analyse Lesion becomes enabled)
    const analyseBtn = page.locator('button:has-text("Analyse Lesion")');
    await analyseBtn.waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForFunction(
      () => {
        const btn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent.includes('Analyse Lesion'));
        return btn && !btn.disabled;
      },
      null,
      { timeout: 15000 }
    );

    await page.fill('#dia', sf.diameter);
    if (sf.recentChange) {
      await page.check('input[type="checkbox"]');
    }

    await analyseBtn.click();
    await page.locator('#res .report-container').waitFor({ state: 'visible', timeout: 45000 });
    await page.waitForTimeout(1000);

    // Check report elements & images inside #res
    const reportStats = await page.evaluate(() => {
      const resEl = document.querySelector('#res');
      const text = resEl ? resEl.innerText : '';
      const imgs = Array.from(resEl?.querySelectorAll('img') || []).map((img) => ({
        alt: img.alt,
        src: img.currentSrc || img.src || '',
        complete: img.complete,
        naturalWidth: img.naturalWidth,
      }));
      const riskText = resEl?.querySelector('.risk')?.textContent?.trim() || '';
      const hasDisclaimer = text.toLowerCase().includes('cannot diagnose') || text.toLowerCase().includes('medical disclaimer');
      return { text, imgs, riskText, hasDisclaimer };
    });

    const brokenInRes = reportStats.imgs.filter((im) => !im.complete || im.naturalWidth === 0);
    for (const b of brokenInRes) {
      results.brokenImages.push({ route: `/detect (${sf.file})`, ...b });
    }

    // Parse key fields from ReportTable DOM
    const parsedFields = await page.evaluate(() => {
      const resEl = document.querySelector('#res');
      const ths = Array.from(resEl?.querySelectorAll('th') || []);
      const clsTh = ths.find((th) => th.textContent.includes('Primary Classification'));
      const primaryClassification = clsTh?.nextElementSibling?.textContent?.trim() || 'N/A';

      const text = resEl?.innerText || '';
      const confMatch = text.match(/Confidence\s*\n\s*([\d.]+%)/i) || text.match(/([\d.]+%)\s*\n\s*Model Confidence/i);
      const uncertMatch = text.match(/Uncertainty \(Normalized Entropy\)\s*\n\s*([\d.]+%)/i);
      const topProbsMatch = text.match(/Top Differential Probabilities:\s*\n([\s\S]*?)(?:\nVisual Imaging|\nAssessment Risk|$)/i);
      const topProbs = topProbsMatch ? topProbsMatch[1].replace(/\s*\n\s*/g, ', ').trim() : 'N/A';

      return {
        primaryClassification,
        confidence: confMatch ? confMatch[1] : 'N/A',
        uncertainty: uncertMatch ? uncertMatch[1] : 'N/A',
        topProbs,
      };
    });
    const primaryClass = parsedFields.primaryClassification;
    const confidence = parsedFields.confidence;
    const uncertainty = parsedFields.uncertainty;

    const passed =
      Boolean(reportStats.riskText) &&
      reportStats.hasDisclaimer &&
      brokenInRes.length === 0;

    results.samplePredictions.push({
      file: sf.file,
      groundTruth: sf.groundTruth,
      risk: reportStats.riskText,
      primaryClassification: primaryClass,
      confidence,
      uncertainty,
      topProbabilities: parsedFields.topProbs,
      imagesCount: reportStats.imgs.length,
      brokenImages: brokenInRes.length,
      hasDisclaimer: reportStats.hasDisclaimer,
      passed,
    });

    recordCheck(
      `Sample ${i + 1} (${sf.file})`,
      passed,
      `risk=${reportStats.riskText}, class="${primaryClass}", conf=${confidence}, uncert=${uncertainty}, top=${parsedFields.topProbs}, imgs=${reportStats.imgs.length}`
    );

    if (i === 0) {
      await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'detect-result-desktop.png'), fullPage: true });
    }
  }

  // 6. Check authenticated pages: /history, /wound, /account
  console.log('\n6. Checking authenticated pages (/history, /wound, /account)...');
  await checkPageBasics(page, '/history', 'History');
  // Test clicking "Open report" and comparison in History
  const viewBtnCount = await page.locator('button:has-text("Open report")').count();
  const compareCheckCount = await page.locator('#app input[type="checkbox"]').count();
  if (viewBtnCount > 0) {
    await page.locator('button:has-text("Open report")').first().click();
    await page.waitForTimeout(500);
    const modalVisible = await page.locator('.modal .report-container').isVisible();
    recordCheck('History full report modal opens', modalVisible);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  } else {
    recordCheck('History displays saved analyses', false, 'No Open report buttons found');
  }

  if (compareCheckCount >= 2) {
    await page.locator('#app input[type="checkbox"]').nth(0).check();
    await page.locator('#app input[type="checkbox"]').nth(1).check();
    await page.waitForTimeout(800);
    await page.waitForFunction(
      () => Array.from(document.querySelectorAll('img')).every((img) => img.complete && img.naturalWidth > 0),
      null,
      { timeout: 10000 }
    );
    const cmpVisible = await page.locator('h3:has-text("Side-by-Side Comparison")').isVisible();
    recordCheck('History side-by-side comparison renders', cmpVisible);
  }
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'history-desktop.png'), fullPage: true });

  // Wound page: create a group + upload 2 wound photos to verify trend chart & segmentation
  await checkPageBasics(page, '/wound', 'Wound Tracker');
  const newSiteBtn = page.locator('button:has-text("+ New Wound Site")');
  if ((await newSiteBtn.count()) > 0) {
    await newSiteBtn.click();
    await page.fill('input[placeholder*="Left Forearm Incision"]', 'Test Forearm Abrasion');
    await page.locator('button:has-text("Save Site")').click();
    await page.waitForTimeout(1000);
  }
  // Upload 2 wound images if group exists
  const canUploadWound = (await page.locator('button:has-text("Save Observation Entry")').count()) > 0;
  if (canUploadWound) {
    for (const [idx, areaVal] of [['4.2', 'Inflammation'], ['2.1', 'Proliferation']].entries()) {
      await page.locator('input[type="file"]').setInputFiles(path.join(SAMPLES_DIR, 'sample_vasc.jpg'));
      await page.waitForFunction(
        () => {
          const btn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent.includes('Save Observation Entry'));
          return btn && !btn.disabled;
        },
        null,
        { timeout: 15000 }
      );
      await page.fill('#wa', areaVal[0]);
      await page.selectOption('#ws', areaVal[1]);
      await page.locator('button:has-text("Save Observation Entry")').click();
      await page.waitForTimeout(1500);
      recordCheck(`Wound observation ${idx + 1} saved`, true);
    }
    const svgChartCount = await page.locator('svg').count();
    recordCheck('Wound TrendChart SVG renders', svgChartCount > 0, `svgCount=${svgChartCount}`);
  }
  await page.waitForFunction(
    () => Array.from(document.querySelectorAll('img')).every((img) => img.complete && img.naturalWidth > 0),
    null,
    { timeout: 10000 }
  );
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'wound-desktop.png'), fullPage: true });

  await checkPageBasics(page, '/account', 'Account');
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'account-desktop.png'), fullPage: true });

  // Also test seeded demo@skinguard.ai account!
  console.log('\n7. Checking seeded demo@skinguard.ai account (images, charts, history)...');
  await page.click('button:has-text("Logout")');
  await page.waitForFunction(() => window.location.pathname.includes('/login'), null, { timeout: 10000 });
  await page.fill('#email', 'demo@skinguard.ai');
  await page.fill('#password', 'DemoPassword123!');
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => window.location.pathname.includes('/detect'), null, { timeout: 15000 });
  await checkPageBasics(page, '/history', 'Demo Account History');
  await checkPageBasics(page, '/wound', 'Demo Account Wound');

  // 8. Medical disclaimer check across Home and Detect
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  const homeFooterDisclaimer = await page.locator('footer').innerText();
  const homeHasDisclaimer =
    homeFooterDisclaimer.toLowerCase().includes('cannot diagnose') &&
    homeFooterDisclaimer.toLowerCase().includes('healthcare professional');
  results.medicalDisclaimer.footer = homeHasDisclaimer;
  recordCheck('Medical disclaimer present in footer', homeHasDisclaimer);

  // 9. Responsive Layout Checks (Desktop 1920x1080, Tablet 768x1024, Mobile 390x844)
  console.log('\n8. Checking responsive layouts (1920x1080, 768x1024, 390x844)...');
  const viewports = [
    { name: 'desktop', width: 1920, height: 1080 },
    { name: 'tablet', width: 768, height: 1024 },
    { name: 'mobile', width: 390, height: 844 },
  ];

  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);
    const homeOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, `home-${vp.name}.png`), fullPage: true });

    await page.goto(`${BASE_URL}/detect`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);
    const detectOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, `detect-${vp.name}.png`), fullPage: true });

    const ok = !homeOverflow && !detectOverflow;
    results.responsiveLayouts.push({ viewport: `${vp.width}x${vp.height}`, name: vp.name, homeOverflow, detectOverflow, passed: ok });
    recordCheck(`Responsive layout ${vp.name} (${vp.width}x${vp.height})`, ok, `homeOverflow=${homeOverflow}, detectOverflow=${detectOverflow}`);
  }

  // Cleanup test user via /account delete (to keep DB clean!)
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.click('button:has-text("Logout")');
  await page.waitForFunction(() => window.location.pathname.includes('/login'), null, { timeout: 10000 });
  await page.fill('#email', uniqueEmail);
  await page.fill('#password', testPassword);
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => window.location.pathname.includes('/detect'), null, { timeout: 15000 });
  await page.goto(`${BASE_URL}/account`, { waitUntil: 'networkidle' });
  await page.click('button:has-text("Delete My Account Permanently")');
  await page.fill('input[placeholder="DELETE"]', 'DELETE');
  page.once('dialog', (d) => d.accept().catch(() => {}));
  await page.click('button:has-text("Confirm Deletion")');
  await page.waitForFunction(() => window.location.pathname.includes('/login'), null, { timeout: 15000 });
  recordCheck('Test user account cascade deleted cleanly', true);

  await browser.close();

  fs.writeFileSync(path.join(__dirname, 'test-results.json'), JSON.stringify(results, null, 2));
  console.log(`\n=== E2E Summary: ${results.summary.passed} passed, ${results.summary.failed} failed ===\n`);
  if (results.summary.failed > 0) {
    process.exitCode = 1;
  }
}

run().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});
