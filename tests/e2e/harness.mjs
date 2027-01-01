import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
};

const CHROME_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
];

function findChrome() {
  if (process.env.CHROME_PATH) {
    if (!existsSync(process.env.CHROME_PATH)) {
      throw new Error(`CHROME_PATH does not exist: ${process.env.CHROME_PATH}`);
    }
    return process.env.CHROME_PATH;
  }
  for (const candidate of CHROME_CANDIDATES) {
    if (existsSync(candidate)) return candidate;
  }
  const names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome'];
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    for (const name of names) {
      const candidate = path.join(dir, name);
      if (existsSync(candidate)) return candidate;
    }
  }
  throw new Error('Chrome or Chromium was not found. Set CHROME_PATH to a Chrome executable.');
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

export async function startStaticServer(root = PROJECT_ROOT) {
  const server = http.createServer(async (req, res) => {
    try {
      let pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (pathname === '/') pathname = '/index.html';
      const filePath = path.resolve(root, pathname.replace(/^\/+/, ''));
      const relativePath = path.relative(root, filePath);
      if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) throw new Error('outside root');
      const data = await fs.readFile(filePath);
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      res.end(data);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  return {
    url: `http://127.0.0.1:${server.address().port}/`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

/**
 * Launches headless Chrome with the DevTools protocol attached. GitHub search
 * requests are intercepted and answered by `mock(url)`, so tests never touch
 * the real API or consume its rate limit.
 */
export async function launchBrowser({ mock, width = 1440, height = 1050, mobile = false }) {
  const chromePath = findChrome();
  const debugPort = await getFreePort();
  const profileDir = await fs.mkdtemp(path.join(os.tmpdir(), 'reposcout-e2e-'));
  const chrome = spawn(
    chromePath,
    [
      '--headless=new',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--disable-sync',
      '--disable-features=Translate,MediaRouter,OptimizationHints',
      '--hide-crash-restore-bubble',
      ...(process.env.CI ? ['--no-sandbox', '--disable-dev-shm-usage'] : []),
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let ws;
  try {
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      try {
        const res = await fetch(`http://127.0.0.1:${debugPort}/json/version`);
        if (res.ok) {
          ready = true;
          break;
        }
      } catch {
        // Chrome is still starting.
      }
      await sleep(150);
    }
    if (!ready) throw new Error('Chrome did not expose its DevTools endpoint in time.');

    // Reuse the initial page created by Chrome instead of opening another
    // tab, which can leave this target hidden and pause smooth scrolling.
    let target = null;
    for (let attempt = 0; attempt < 30 && !target; attempt += 1) {
      const listRes = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      const targets = await listRes.json();
      target = targets.find((item) => item.type === 'page') || null;
      if (!target) await sleep(100);
    }
    if (!target) throw new Error('Chrome did not expose a page target.');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });

    let nextId = 0;
    const pending = new Map();
    const listeners = new Map();

    ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const entry = pending.get(message.id);
        if (!entry) return;
        pending.delete(message.id);
        if (message.error) entry.reject(new Error(`${entry.method}: ${message.error.message}`));
        else entry.resolve(message.result);
      } else if (message.method) {
        for (const handler of Array.from(listeners.get(message.method) || [])) handler(message.params);
      }
    });

    function send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const id = ++nextId;
        pending.set(id, { resolve, reject, method });
        ws.send(JSON.stringify({ id, method, params }));
      });
    }

    function on(method, handler) {
      if (!listeners.has(method)) listeners.set(method, []);
      listeners.get(method).push(handler);
    }

    const consoleErrors = [];
    const pageErrors = [];

    on('Runtime.consoleAPICalled', (params) => {
      if (params.type === 'error') {
        consoleErrors.push(params.args.map((arg) => arg.value ?? arg.description ?? '').join(' '));
      }
    });
    on('Runtime.exceptionThrown', (params) => {
      pageErrors.push(
        `${params.exceptionDetails.text} ${params.exceptionDetails.exception?.description || ''}`.trim()
      );
    });

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Page.bringToFront');
    await send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await send('Fetch.enable', {
      patterns: [{ urlPattern: 'https://api.github.com/search/repositories*', requestStage: 'Request' }],
    });

    on('Fetch.requestPaused', async (params) => {
      try {
        const spec = mock(params.request.url);
        if (spec.networkFail) {
          await sleep(spec.delay ?? 100);
          await send('Fetch.failRequest', { requestId: params.requestId, errorReason: 'Failed' });
          return;
        }
        await sleep(spec.delay ?? (spec.status === 200 ? 250 : 100));
        const headers = [
          { name: 'Content-Type', value: 'application/json; charset=utf-8' },
          { name: 'Access-Control-Allow-Origin', value: '*' },
          {
            name: 'Access-Control-Expose-Headers',
            value: 'ETag, Link, Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, X-RateLimit-Resource',
          },
          ...Object.entries(spec.headers || {}).map(([name, value]) => ({ name, value: String(value) })),
        ];
        await send('Fetch.fulfillRequest', {
          requestId: params.requestId,
          responseCode: spec.status,
          responseHeaders: headers,
          body: Buffer.from(JSON.stringify(spec.body)).toString('base64'),
        });
      } catch {
        // The page may cancel a request while the mock latency is elapsing.
      }
    });

    async function setViewport(nextWidth, nextHeight, nextMobile = false) {
      await send('Emulation.setDeviceMetricsOverride', {
        width: nextWidth,
        height: nextHeight,
        deviceScaleFactor: 1,
        mobile: nextMobile,
        screenWidth: nextWidth,
        screenHeight: nextHeight,
      });
    }

    await setViewport(width, height, mobile);

    async function evaluate(expression) {
      const result = await send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (result.exceptionDetails) {
        throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      }
      return result.result.value;
    }

    async function waitFor(expression, { timeout = 10000, label = expression } = {}) {
      const start = Date.now();
      let lastError = null;
      while (Date.now() - start < timeout) {
        try {
          if (await evaluate(`Boolean(${expression})`)) return;
        } catch (error) {
          lastError = error;
        }
        await sleep(80);
      }
      throw new Error(`Timed out waiting for ${label}${lastError ? ` (${lastError.message})` : ''}`);
    }

    async function navigate(url) {
      // Mark the current document so we can tell when the new one has loaded.
      // Polling is more reliable than Page.loadEventFired, which can be missed
      // when the navigation commits before the event subscription settles.
      await evaluate('window.__reposcoutNavMarker = true; true');
      const result = await send('Page.navigate', { url });
      if (result.errorText) {
        throw new Error(`Navigation to ${url} failed: ${result.errorText}`);
      }
      const start = Date.now();
      while (Date.now() - start < 15000) {
        try {
          const loaded = await evaluate(
            "document.readyState !== 'loading' && !window.__reposcoutNavMarker"
          );
          if (loaded) return;
        } catch {
          // Execution context is being replaced while the new page loads.
        }
        await sleep(40);
      }
      throw new Error(`Timed out waiting for navigation to ${url}`);
    }

    async function screenshot(filePath) {
      const result = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(filePath, Buffer.from(result.data, 'base64'));
    }

    async function close() {
      try {
        ws.close();
      } catch {
        // Ignore a socket that is already closed.
      }
      try {
        chrome.kill('SIGKILL');
      } catch {
        // Ignore a process that already exited.
      }
      await sleep(100);
      await fs.rm(profileDir, { recursive: true, force: true }).catch(() => {});
    }

    return {
      send,
      on,
      evaluate,
      waitFor,
      setViewport,
      navigate,
      screenshot,
      close,
      consoleErrors,
      pageErrors,
    };
  } catch (error) {
    try {
      chrome.kill('SIGKILL');
    } catch {
      // Ignore cleanup errors while reporting the launch failure.
    }
    await fs.rm(profileDir, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}
