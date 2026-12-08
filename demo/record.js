import { chromium } from 'playwright';
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BASE_URL = process.env.BASE_URL || 'http://localhost:5180';
const SAMPLES_DIR = path.join(__dirname, 'samples');
const RAW_VIDEO_DIR = path.join(__dirname, 'raw-video');
const FINAL_MP4 = path.join(__dirname, 'skinguard-demo.mp4');

fs.rmSync(RAW_VIDEO_DIR, { recursive: true, force: true });
fs.mkdirSync(RAW_VIDEO_DIR, { recursive: true });

// Inject animated cursor spotlight + click ripple + bottom caption bar
const OVERLAY_SCRIPT = () => {
  const ensureOverlay = () => {
    if (!document.body) return;
    if (!document.getElementById('__demo-cursor')) {
      const cursor = document.createElement('div');
      cursor.id = '__demo-cursor';
      Object.assign(cursor.style, {
        position: 'fixed',
        width: '22px',
        height: '22px',
        borderRadius: '50%',
        border: '3px solid #0d9488',
        backgroundColor: 'rgba(13, 148, 136, 0.25)',
        boxShadow: '0 0 12px rgba(13, 148, 136, 0.5)',
        pointerEvents: 'none',
        zIndex: '2147483647',
        transform: 'translate(-50%, -50%)',
        left: '-100px',
        top: '-100px',
        transition: 'transform 0.12s ease-out',
      });
      document.body.appendChild(cursor);

      document.addEventListener(
        'mousemove',
        (e) => {
          cursor.style.left = `${e.clientX}px`;
          cursor.style.top = `${e.clientY}px`;
        },
        true
      );

      document.addEventListener(
        'mousedown',
        (e) => {
          const ripple = document.createElement('div');
          Object.assign(ripple.style, {
            position: 'fixed',
            left: `${e.clientX}px`,
            top: `${e.clientY}px`,
            width: '16px',
            height: '16px',
            borderRadius: '50%',
            border: '3px solid #0ea5e9',
            pointerEvents: 'none',
            zIndex: '2147483646',
            transform: 'translate(-50%, -50%) scale(1)',
            opacity: '0.95',
            transition: 'transform 0.45s ease-out, opacity 0.45s ease-out',
          });
          document.body.appendChild(ripple);
          requestAnimationFrame(() => {
            ripple.style.transform = 'translate(-50%, -50%) scale(3.2)';
            ripple.style.opacity = '0';
          });
          setTimeout(() => ripple.remove(), 500);
        },
        true
      );
    }

    if (!document.getElementById('__demo-caption')) {
      const cap = document.createElement('div');
      cap.id = '__demo-caption';
      Object.assign(cap.style, {
        position: 'fixed',
        bottom: '22px',
        left: '50%',
        transform: 'translateX(-50%)',
        padding: '10px 22px',
        borderRadius: '999px',
        background: 'rgba(15, 42, 61, 0.9)',
        color: '#ffffff',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '18px',
        fontWeight: '600',
        letterSpacing: '0.2px',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)',
        border: '1px solid rgba(45, 212, 191, 0.45)',
        zIndex: '2147483645',
        pointerEvents: 'none',
        whiteSpace: 'nowrap',
      });
      cap.textContent = window.__currentDemoCaption || 'SkinGuard AI';
      document.body.appendChild(cap);
    }
  };

  window.__setDemoCaption = (text) => {
    window.__currentDemoCaption = text;
    ensureOverlay();
    const el = document.getElementById('__demo-caption');
    if (el) el.textContent = text;
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', ensureOverlay);
  } else {
    ensureOverlay();
  }
  const observer = new MutationObserver(ensureOverlay);
  observer.observe(document.documentElement, { childList: true, subtree: true });
};

async function setCaption(page, text) {
  await page.evaluate((t) => {
    if (window.__setDemoCaption) window.__setDemoCaption(t);
  }, text);
}

async function moveAndClick(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 });
    await page.waitForTimeout(180);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  } else {
    await locator.click();
  }
}

async function smoothScroll(page, totalPx, stepPx = 120, delayMs = 140) {
  let scrolled = 0;
  while (scrolled < totalPx) {
    await page.evaluate((dy) => window.scrollBy({ top: dy, behavior: 'smooth' }), stepPx);
    scrolled += stepPx;
    await page.waitForTimeout(delayMs);
  }
}

async function renderCardPng(browser, html, outPng) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const p = await ctx.newPage();
  await p.setContent(html);
  await p.waitForTimeout(150);
  await p.screenshot({ path: outPng });
  await ctx.close();
}

async function run() {
  console.log(`[*] Recording SkinGuard AI demo from ${BASE_URL}...`);
  const browser = await chromium.launch({ headless: true });

  // 1. Render Title Card & Closing Card PNGs
  const titlePng = path.join(RAW_VIDEO_DIR, 'title.png');
  const closingPng = path.join(RAW_VIDEO_DIR, 'closing.png');

  await renderCardPng(
    browser,
    `<!doctype html><html><body style="margin:0;width:1920px;height:1080px;display:flex;flex-direction:column;align-items:center;justify-content:center;background:linear-gradient(135deg,#0b1722 0%,#0f3a3a 55%,#0f2a3d 100%);color:#e6f0f7;font-family:system-ui,-apple-system,sans-serif;">
      <div style="width:96px;height:96px;border-radius:24px;background:linear-gradient(135deg,#0d9488,#0ea5e9);display:grid;place-items:center;font-size:54px;font-weight:700;color:#fff;margin-bottom:28px;box-shadow:0 16px 40px rgba(13,148,136,0.4);">✚</div>
      <div style="font-size:74px;font-weight:800;letter-spacing:-1px;margin-bottom:16px;">SkinGuard AI</div>
      <div style="font-size:30px;color:#9db2c3;max-width:960px;text-align:center;line-height:1.4;">Smart Wound Healing Monitor &amp; Experimental Skin Lesion Screening Prototype</div>
      <div style="margin-top:34px;padding:10px 24px;border-radius:999px;border:1px solid rgba(45,212,191,0.45);background:rgba(13,148,136,0.18);color:#2dd4bf;font-size:20px;font-weight:600;">Screening Prototype · Not for Clinical Diagnosis</div>
    </body></html>`,
    titlePng
  );

  await renderCardPng(
    browser,
    `<!doctype html><html><body style="margin:0;width:1920px;height:1080px;display:flex;flex-direction:column;align-items:center;justify-content:center;background:linear-gradient(135deg,#0b1722 0%,#0f2a3d 60%,#0f3a3a 100%);color:#e6f0f7;font-family:system-ui,-apple-system,sans-serif;">
      <div style="font-size:58px;font-weight:800;margin-bottom:18px;">SkinGuard AI</div>
      <div style="font-size:28px;color:#9db2c3;margin-bottom:32px;">Built with React, Express, MongoDB &amp; PyTorch MobileNetV2</div>
      <div style="padding:16px 36px;border-radius:16px;background:rgba(255,255,255,0.08);border:1px solid rgba(45,212,191,0.45);font-size:30px;font-weight:700;color:#2dd4bf;">GitHub: alshadnjr</div>
    </body></html>`,
    closingPng
  );

  // 2. Main Desktop Walkthrough (1920x1080)
  const desktopContext = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    recordVideo: { dir: RAW_VIDEO_DIR, size: { width: 1920, height: 1080 } },
  });
  await desktopContext.addInitScript(OVERLAY_SCRIPT);
  const page = await desktopContext.newPage();

  // Landing Page slow scroll
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  await setCaption(page, 'Landing & Overview');
  await page.mouse.move(400, 320, { steps: 10 });
  await page.waitForTimeout(1200);
  await smoothScroll(page, 900, 150, 260);
  await page.waitForTimeout(1000);

  // Navigate to Login & Authenticate (using demo account or registering fresh if missing)
  await moveAndClick(page, page.locator('nav a:has-text("Login")'));
  await page.waitForFunction(() => window.location.pathname.includes('/login'));
  await setCaption(page, 'User Authentication');
  await page.fill('#email', 'demo@skinguard.ai');
  await page.fill('#password', 'DemoPassword123!');
  await moveAndClick(page, page.locator('button[type="submit"]'));

  try {
    await page.waitForFunction(() => window.location.pathname.includes('/detect'), null, { timeout: 6000 });
  } catch {
    // Fallback: register a clean demo session if seeded account doesn't exist in target DB
    await moveAndClick(page, page.locator('a:has-text("Create an account")'));
    await page.waitForFunction(() => window.location.pathname.includes('/register'));
    await page.fill('#name', 'Demo Reviewer');
    await page.fill('#email', `demo_${Date.now()}@example.com`);
    await page.fill('#password', 'DemoPassword123!');
    await page.check('input[type="checkbox"]');
    await moveAndClick(page, page.locator('button[type="submit"]'));
    await page.waitForFunction(() => window.location.pathname.includes('/detect'), null, { timeout: 15000 });
  }
  await page.waitForTimeout(800);

  // Error handling demo (wrong file type)
  await setCaption(page, 'Validation: Wrong File Type Error');
  await page.locator('input[type="file"]').setInputFiles(path.join(SAMPLES_DIR, 'wrong_type.txt'));
  await page.waitForTimeout(2000);

  // Sample 1 upload -> loading -> 3s pause on result
  const samples = [
    { file: 'sample_mel.jpg', dia: '7.5', change: true, capUpload: 'Upload: Sample Lesion 1', capRes: 'AI Analysis & Grad-CAM Result (1/3)' },
    { file: 'sample_nv.jpg', dia: '4.0', change: false, capUpload: 'Upload: Sample Lesion 2', capRes: 'AI Analysis Result (2/3)' },
    { file: 'sample_vasc.jpg', dia: '5.0', change: false, capUpload: 'Upload: Sample Lesion 3', capRes: 'AI Analysis Result (3/3)' },
  ];

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (i > 0) {
      await moveAndClick(page, page.locator('button:has-text("Remove")'));
      await page.waitForTimeout(300);
    }
    await setCaption(page, s.capUpload);
    await page.locator('input[type="file"]').setInputFiles(path.join(SAMPLES_DIR, s.file));
    await page.waitForFunction(
      () => {
        const btn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent.includes('Analyse Lesion'));
        return btn && !btn.disabled;
      },
      null,
      { timeout: 15000 }
    );
    await page.fill('#dia', s.dia);
    const cb = page.locator('input[type="checkbox"]');
    if (s.change && !(await cb.isChecked())) await cb.check();
    if (!s.change && (await cb.isChecked())) await cb.uncheck();

    await setCaption(page, 'AI Inference & Grad-CAM Processing...');
    await moveAndClick(page, page.locator('button:has-text("Analyse Lesion")'));
    await page.locator('#res .report-container').waitFor({ state: 'visible', timeout: 45000 });
    await setCaption(page, s.capRes);
    await page.waitForTimeout(2600);
    if (i === 0) {
      await smoothScroll(page, 620, 155, 240);
      await page.waitForTimeout(2400);
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
      await page.waitForTimeout(700);
    } else {
      await page.waitForTimeout(2600);
    }
  }

  // History & Comparison
  await moveAndClick(page, page.locator('nav a:has-text("Analysis History")'));
  await page.waitForFunction(() => window.location.pathname.includes('/history'));
  await setCaption(page, 'History & Side-by-Side Comparison');
  await page.waitForTimeout(1400);
  const checkboxes = page.locator('#app input[type="checkbox"]');
  if ((await checkboxes.count()) >= 2) {
    await moveAndClick(page, checkboxes.nth(0));
    await moveAndClick(page, checkboxes.nth(1));
    await page.waitForTimeout(2000);
  }
  const openBtn = page.locator('button:has-text("Open report")').first();
  if ((await openBtn.count()) > 0) {
    await moveAndClick(page, openBtn);
    await setCaption(page, 'Full Clinical Screening Report');
    await page.waitForTimeout(2200);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
  }

  // Wound Monitoring & Trend Chart
  await moveAndClick(page, page.locator('nav a:has-text("Wound Monitoring")'));
  await page.waitForFunction(() => window.location.pathname.includes('/wound'));
  await setCaption(page, 'Wound Healing Monitoring & Trajectory Chart');
  await page.waitForTimeout(1800);
  await smoothScroll(page, 850, 170, 250);
  await page.waitForTimeout(3200);

  const desktopVideoPath = await page.video().path();
  await desktopContext.close();

  // 3. Mobile View Segment (390x844)
  const mobileContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    recordVideo: { dir: RAW_VIDEO_DIR, size: { width: 390, height: 844 } },
  });
  await mobileContext.addInitScript(OVERLAY_SCRIPT);
  const mPage = await mobileContext.newPage();
  await mPage.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  await setCaption(mPage, 'Mobile View (390px)');
  await mPage.waitForTimeout(2200);
  await smoothScroll(mPage, 600, 150, 280);
  await mPage.waitForTimeout(2200);
  const mobileVideoPath = await mPage.video().path();
  await mobileContext.close();

  await browser.close();

  // 4. Assemble final MP4 with ffmpeg (1920x1080, H.264, 30fps)
  console.log('[*] Encoding final MP4 with ffmpeg...');
  const titleMp4 = path.join(RAW_VIDEO_DIR, 'title.mp4');
  const mainMp4 = path.join(RAW_VIDEO_DIR, 'main.mp4');
  const mobileMp4 = path.join(RAW_VIDEO_DIR, 'mobile.mp4');
  const closingMp4 = path.join(RAW_VIDEO_DIR, 'closing.mp4');
  const concatTxt = path.join(RAW_VIDEO_DIR, 'concat.txt');

  execFileSync('ffmpeg', [
    '-y', '-loop', '1', '-t', '3', '-i', titlePng,
    '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20',
    titleMp4,
  ], { stdio: 'inherit' });

  execFileSync('ffmpeg', [
    '-y', '-i', desktopVideoPath,
    '-vf', 'scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=#0b1722,fps=30,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20',
    mainMp4,
  ], { stdio: 'inherit' });

  // Center the 390x844 mobile viewport cleanly inside 1920x1080 dark frame
  execFileSync('ffmpeg', [
    '-y', '-i', mobileVideoPath,
    '-vf', 'scale=-2:980,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=#0b1722,fps=30,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20',
    mobileMp4,
  ], { stdio: 'inherit' });

  execFileSync('ffmpeg', [
    '-y', '-loop', '1', '-t', '3', '-i', closingPng,
    '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20',
    closingMp4,
  ], { stdio: 'inherit' });

  fs.writeFileSync(
    concatTxt,
    [titleMp4, mainMp4, mobileMp4, closingMp4].map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n')
  );

  execFileSync('ffmpeg', [
    '-y', '-f', 'concat', '-safe', '0', '-i', concatTxt,
    '-c', 'copy', '-movflags', '+faststart',
    FINAL_MP4,
  ], { stdio: 'inherit' });

  const durationRaw = execFileSync('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', FINAL_MP4,
  ]).toString().trim();

  fs.rmSync(RAW_VIDEO_DIR, { recursive: true, force: true });
  console.log(`\n[✓] Final video saved to: ${FINAL_MP4}`);
  console.log(`[✓] Duration: ${Number(durationRaw).toFixed(2)} seconds`);
}

run().catch((err) => {
  console.error('Recording failed:', err);
  process.exit(1);
});
