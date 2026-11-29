import fs from 'fs';
import path from 'path';

async function run() {
  console.log('[*] Connecting to Chrome on port 9222...');
  const res = await fetch('http://127.0.0.1:9222/json/new?http://localhost:5180/login', { method: 'PUT' });
  const target = await res.json();
  console.log('[*] Target opened:', target.id);

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let msgId = 1;
  const pending = new Map();

  function send(method, params = {}) {
    return new Promise((resolve) => {
      const id = msgId++;
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.id && pending.has(data.id)) {
      const resolve = pending.get(data.id);
      pending.delete(data.id);
      resolve(data.result);
    }
  };

  await new Promise((r) => { ws.onopen = r; });
  console.log('[*] Connected to DevTools WS.');

  await send('Page.enable');
  await send('DOM.enable');
  await send('Runtime.enable');

  await new Promise((r) => setTimeout(r, 1500));

  // Perform login
  console.log('[*] Submitting login form...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const emailInput = document.querySelector('input[type="email"]') || document.querySelector('input[name="email"]');
        const passInput = document.querySelector('input[type="password"]') || document.querySelector('input[name="password"]');
        const submitBtn = document.querySelector('button[type="submit"]');

        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(emailInput, 'demo@skinguard.ai');
        emailInput.dispatchEvent(new Event('input', { bubbles: true }));

        setter.call(passInput, 'DemoPassword123!');
        passInput.dispatchEvent(new Event('input', { bubbles: true }));

        submitBtn.click();
      })()
    `,
  });

  await new Promise((r) => setTimeout(r, 2000));

  // Navigate to /detect
  console.log('[*] Navigating to http://localhost:5180/detect ...');
  await send('Page.navigate', { url: 'http://localhost:5180/detect' });
  await new Promise((r) => setTimeout(r, 2000));

  // Find file input node
  const doc = await send('DOM.getDocument');
  const fileInputNode = await send('DOM.querySelector', {
    nodeId: doc.root.nodeId,
    selector: 'input[type="file"]',
  });
  console.log('[*] fileInputNodeId:', fileInputNode.nodeId);

  // We choose ISIC_0026531_mel.jpg or ISIC_0030244_df.jpg
  const testImagePath = path.resolve('ml-service/tests/samples/lesion_malignant/ISIC_0026531_mel.jpg');
  console.log('[*] Setting file input to:', testImagePath);

  await send('DOM.setFileInputFiles', {
    files: [testImagePath],
    nodeId: fileInputNode.nodeId,
  });

  // Dispatch change event on file input
  console.log('[*] Dispatching change event on file input...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const input = document.querySelector('input[type="file"]');
        if (input) input.dispatchEvent(new Event('change', { bubbles: true }));
      })()
    `,
  });

  // Wait for file upload to finish (watch for serverImageUrl)
  console.log('[*] Waiting for upload to complete...');
  await new Promise((r) => setTimeout(r, 3000));

  // Check the "Recent change" box to flag Evolution (+1 ABCDE flag) and set diameter to 8mm (>6mm flag)
  console.log('[*] Checking evolution and setting diameter...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const cb = document.querySelector('input[type="checkbox"]');
        if (cb && !cb.checked) {
          cb.click();
        }
        const diaInput = document.querySelector('input[type="number"]');
        if (diaInput) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(diaInput, '8');
          diaInput.dispatchEvent(new Event('input', { bubbles: true }));
        }
      })()
    `,
  });

  await new Promise((r) => setTimeout(r, 1000));

  // Click submit analysis button
  console.log('[*] Clicking analyse button...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const btn = Array.from(document.querySelectorAll('button')).find(b =>
          b.textContent.includes('Analyse') || b.textContent.includes('Analyze')
        );
        if (btn) {
          btn.click();
          return 'clicked';
        }
        return 'not found';
      })()
    `,
  });

  // Wait for analysis to complete (poll for .risk element)
  console.log('[*] Waiting for analysis results to render...');
  let riskFound = false;
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const check = await send('Runtime.evaluate', {
      expression: `(() => {
        const el = document.querySelector('.risk');
        return el ? el.innerText : null;
      })()`,
      returnByValue: true,
    });
    if (check.result.value) {
      console.log(`[*] Analysis complete! Risk text: "${check.result.value}"`);
      riskFound = true;
      break;
    }
  }

  // Check the displayed risk banner text and full report details
  const riskCheck = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const riskEl = document.querySelector('.risk');
        const report = document.querySelector('.report-container');
        const badges = Array.from(document.querySelectorAll('.badge, [style*="border-radius"]')).map(b => b.innerText);
        const images = Array.from(document.querySelectorAll('img')).map(img => ({
          src: img.src,
          alt: img.alt,
          naturalWidth: img.naturalWidth,
          naturalHeight: img.naturalHeight
        }));
        return {
          riskText: riskEl ? riskEl.innerText : null,
          riskClasses: riskEl ? riskEl.className : null,
          hasReport: !!report,
          images
        };
      })()
    `,
    returnByValue: true,
  });

  console.log('[*] Full Report State:', JSON.stringify(riskCheck.result.value, null, 2));

  // Scroll into view if needed and take full screenshot
  console.log('[*] Capturing full-page screenshot...');
  const screenshot = await send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: true,
  });

  const outDir = '/Users/alshadh/.gemini/antigravity/brain/0946db6c-4e0e-428a-ae6c-c7116aaedcf3';
  const outPath = path.join(outDir, 'high_risk_website_screenshot.png');
  fs.writeFileSync(outPath, Buffer.from(screenshot.data, 'base64'));
  console.log('[✓] Screenshot successfully saved to:', outPath);

  // Close tab
  ws.close();
  await fetch(`http://127.0.0.1:9222/json/close/${target.id}`);
}

run().then(() => {
  console.log('[✓] Script execution complete.');
  process.exit(0);
}).catch((err) => {
  console.error('[!] Error:', err);
  process.exit(1);
});
