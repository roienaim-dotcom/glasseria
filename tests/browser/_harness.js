// Shared helpers for the browser checks. They drive the installed Google Chrome against
// a local static server that serves the working copy:
//   python3 -m http.server 8787 --bind 127.0.0.1 --directory glasseria
//   NODE_PATH="$GLASSERIA_CHECK_TOOLS/node_modules" node tests/browser/<name>.check.js
// Every context aborts Firestore WRITE requests, so no log, event or inquiry is saved.
const { chromium } = require('playwright-core');

const SITE = process.env.GLASSERIA_SITE || 'http://127.0.0.1:8787/';
const VIEWPORTS = [{ width: 390, height: 844 }, { width: 375, height: 667 }];
const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

const results = [];
let label = '';
const errorsByPage = new WeakMap();

function check(name, condition, detail) {
    const ok = !!condition;
    results.push({ ok, name: `[${label}] ${name}` });
    console.log((ok ? 'PASS ' : 'FAIL ') + `[${label}] ${name}` + (ok || detail === undefined ? '' : '  -> ' + (typeof detail === 'string' ? detail : JSON.stringify(detail))));
    return ok;
}

function finish() {
    const failed = results.filter((r) => !r.ok).length;
    console.log(`\n${results.length - failed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
}

function pageErrors(page) {
    return errorsByPage.get(page) || [];
}

// Trial of another Firebase SDK version without touching the site's files:
//   GLASSERIA_SDK=13.4.0 node tests/browser/<name>.check.js
// serves that version in place of the one the pages ask for.
const SDK_IN_PAGES = '10.7.1';
async function useSdkVersion(context) {
    const wanted = process.env.GLASSERIA_SDK;
    if (!wanted || wanted === SDK_IN_PAGES) return;
    await context.route('**/firebasejs/' + SDK_IN_PAGES + '/**', (r) => r.continue({ url: r.request().url().replace('/' + SDK_IN_PAGES + '/', '/' + wanted + '/') }));
}

// Runs fn(newPage, label) once per viewport. newPage() opens a fresh page in that viewport's context.
async function forEachViewport(fn) {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
        for (const vp of VIEWPORTS) {
            label = `${vp.width}x${vp.height}`;
            const context = await browser.newContext({ userAgent: UA, viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'he-IL' });
            await context.route(/Firestore\/Write\//, (r) => r.abort());
            await useSdkVersion(context);
            const newPage = async () => {
                const page = await context.newPage();
                const errs = [];
                errorsByPage.set(page, errs);
                page.on('pageerror', (e) => errs.push(String(e && e.stack ? e.stack : e).split('\n').slice(0, 3).join(' | ')));
                return page;
            };
            try {
                await fn(newPage, label);
            } catch (e) {
                check('check script ran to the end', false, String(e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e));
            }
            await context.close();
        }
    } finally {
        await browser.close();
    }
}

// Opens the catalogue and waits until products are on screen.
//   blockStorage: localStorage / sessionStorage throw on every access
//   storage: { key: value } written to localStorage before the site's scripts run
async function openSite(page, { blockStorage = false, storage = null } = {}) {
    if (blockStorage) {
        await page.addInitScript(() => {
            const boom = () => { throw new Error('storage blocked (test)'); };
            Storage.prototype.getItem = boom; Storage.prototype.setItem = boom; Storage.prototype.removeItem = boom;
        });
    }
    if (storage) {
        await page.addInitScript((data) => { try { for (const k in data) localStorage.setItem(k, data[k]); } catch (e) {} }, storage);
    }
    await page.goto(SITE, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.product-card', { timeout: 60000 });
    await page.waitForFunction(() => document.getElementById('loading').style.display === 'none', null, { timeout: 30000 });
    await page.waitForFunction(() => document.getElementById('welcome-popup').classList.contains('active'), null, { timeout: 6000 }).catch(() => {});
    if (await page.evaluate(() => document.getElementById('welcome-popup').classList.contains('active'))) await page.click('#welcome-close');
    await page.waitForTimeout(200);
}

// Replaces window.open; the returned getter gives the decoded text of the last WhatsApp link (or null).
async function captureWhatsApp(page) {
    await page.evaluate(() => { window.__waUrl = null; window.open = (u) => { window.__waUrl = String(u); return null; }; });
    return () => page.evaluate(() => {
        if (!window.__waUrl) return null;
        const i = window.__waUrl.indexOf('text=');
        return i === -1 ? '' : decodeURIComponent(window.__waUrl.slice(i + 5));
    });
}

// Replaces inquiriesCollection.add with a recording stub. mode 'reject' makes it fail.
async function captureInquiries(page, mode = 'resolve') {
    await page.evaluate((m) => {
        window.__inquiries = [];
        inquiriesCollection.add = (doc) => {
            window.__inquiries.push(Object.assign({}, doc, { createdAt: '__serverTimestamp__' }));
            return m === 'reject' ? Promise.reject(new Error('test reject')) : Promise.resolve({ id: 'test' });
        };
    }, mode);
    return () => page.evaluate(() => window.__inquiries);
}

// Admin panel on the local stand-in for Firebase (tests/browser/_admin-mock.js): the panel
// opens "after login" on made-up data (tests/browser/_admin-data.js), with no network to the
// real project at all - nothing is read from it and nothing can be written to it.
//   signedOut: true  -> the page opens on the login screen
//   data             -> other collections than the made-up catalogue
async function useAdminMock(context, { signedOut = false, data = null } = {}) {
    const fs = require('fs');
    const path = require('path');
    const mock = fs.readFileSync(path.join(__dirname, '_admin-mock.js'), 'utf8');
    const payload = data || require('./_admin-data').build();
    const head = 'window.__MOCK_DATA__ = ' + JSON.stringify(payload) + ';\nwindow.__MOCK_SIGNED_OUT__ = ' + (signedOut ? 'true' : 'false') + ';\n';
    await context.route('**/firebasejs/**', (route) => {
        const first = route.request().url().includes('firebase-app-compat');
        route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: first ? head + mock : '/* replaced by the local stand-in */' });
    });
    // anything that still tries to reach the real project is refused
    await context.route(/firestore\.googleapis\.com|firebasestorage\.googleapis\.com|identitytoolkit\.googleapis\.com|securetoken\.googleapis\.com/, (route) => route.abort());
}

const ALLOWED_INQUIRY_KEYS = ['items', 'itemCount', 'totalValue', 'status', 'createdAt', 'sessionId', 'deviceId', 'page', 'customerName', 'customerCity', 'customerNote', 'customerPhone', 'source'];

const text = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

async function run(fn) {
    await forEachViewport(fn);
    finish();
}

module.exports = { useAdminMock, useSdkVersion, SITE, check, finish, pageErrors, forEachViewport, openSite, captureWhatsApp, captureInquiries, ALLOWED_INQUIRY_KEYS, text, run };
