import http from 'http';

async function runBrowserCheck() {
  console.log('[*] Querying Chrome DevTools targets...');
  const res = await fetch('http://127.0.0.1:9222/json/new?http://localhost:5180/login', { method: 'PUT' });
  const target = await res.json();
  console.log('[*] Opened page target:', target.id);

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

  const consoleErrors = [];

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.id && pending.has(data.id)) {
      const resolve = pending.get(data.id);
      pending.delete(data.id);
      resolve(data.result);
    }
    if (data.method === 'Runtime.consoleAPICalled') {
      if (data.params.type === 'error') {
        consoleErrors.push(data.params.args.map((a) => a.value || a.description).join(' '));
      }
    }
    if (data.method === 'Log.entryAdded' && data.params.entry.level === 'error') {
      consoleErrors.push(data.params.entry.text);
    }
  };

  await new Promise((resolve) => { ws.onopen = resolve; });
  console.log('[*] Connected to Chrome DevTools WebSocket.');

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');

  // Wait for login page to render
  await new Promise((r) => setTimeout(r, 1500));

  console.log('[*] Filling login credentials for demo@skinguard.ai...');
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

  // Wait for login and navigation
  console.log('[*] Submitted login form, waiting 2s for session establishment...');
  await new Promise((r) => setTimeout(r, 2000));

  // Navigate to history page to inspect loaded images
  console.log('[*] Navigating to http://localhost:5180/history ...');
  await send('Page.navigate', { url: 'http://localhost:5180/history' });
  await new Promise((r) => setTimeout(r, 2000));

  // Check thumbnails on history page
  const historyImgCheck = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const imgs = Array.from(document.querySelectorAll('img'));
        return imgs.map(img => ({
          src: img.src,
          alt: img.alt,
          naturalWidth: img.naturalWidth,
          naturalHeight: img.naturalHeight,
          complete: img.complete
        }));
      })()
    `,
    returnByValue: true,
  });

  console.log('[*] History Page Images:', JSON.stringify(historyImgCheck.result.value, null, 2));

  // Open the first report modal by clicking on View Details
  console.log('[*] Opening first report modal...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Open report'));
        if (btn) btn.click();
      })()
    `,
  });

  await new Promise((r) => setTimeout(r, 1500));

  // Inspect images inside modal
  const modalImgCheck = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const modal = document.querySelector('.modal');
        if (!modal) return { modalFound: false, imgs: [] };
        const imgs = Array.from(modal.querySelectorAll('img'));
        return {
          modalFound: true,
          imgs: imgs.map(img => ({
            src: img.src,
            alt: img.alt,
            naturalWidth: img.naturalWidth,
            naturalHeight: img.naturalHeight,
            complete: img.complete
          }))
        };
      })()
    `,
    returnByValue: true,
  });

  console.log('[*] Modal Visual Imaging Images:', JSON.stringify(modalImgCheck.result.value, null, 2));

  // Check user name in navbar
  const navbarUserCheck = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const nav = document.querySelector('nav');
        return nav ? nav.textContent : '';
      })()
    `,
    returnByValue: true,
  });
  console.log('[*] Navbar text:', navbarUserCheck.result.value);

  // Close page
  ws.close();
  await fetch(`http://127.0.0.1:9222/json/close/${target.id}`);

  console.log('[*] Console Errors during session:', consoleErrors);

  return {
    modalImages: modalImgCheck.result.value.imgs,
    consoleErrors,
  };
}

runBrowserCheck().then((res) => {
  console.log('[✓] Browser check finished.');
  process.exit(0);
}).catch((err) => {
  console.error('[!] Browser check failed:', err);
  process.exit(1);
});
