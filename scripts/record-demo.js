'use strict';

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('../tests/node_modules/playwright-core');
const { tinySampleWav } = require('../tests/sample-wav');

const ROOT = path.resolve(__dirname, '..');
const APP = pathToFileURL(path.join(ROOT, 'index.html')).href;
const OUTPUT = path.join(ROOT, 'media', 'working');
const CHROME = process.env.CHROME_PATH || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find(fs.existsSync);

if (!CHROME) {
  throw new Error('Chrome/Chromium not found. Set CHROME_PATH to the browser executable.');
}

fs.mkdirSync(OUTPUT, { recursive: true });

const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

async function installPresentationLayer(page) {
  await page.addStyleTag({ content: `
    #demo-cursor {
      position: fixed;
      z-index: 999999;
      width: 34px;
      height: 34px;
      border: 3px solid #ffffff;
      border-radius: 50%;
      box-shadow: 0 0 0 7px rgba(115, 134, 255, .35), 0 8px 24px rgba(0, 0, 0, .35);
      pointer-events: none;
      opacity: 0;
      transform: translate(-50%, -50%) scale(.75);
      transition: left .45s ease, top .45s ease, opacity .2s ease, transform .2s ease;
    }
    #demo-title-card, #demo-end-card {
      position: fixed;
      z-index: 999998;
      left: 28px;
      bottom: 26px;
      max-width: 620px;
      padding: 16px 20px;
      border: 1px solid rgba(255,255,255,.18);
      border-radius: 16px;
      color: #f4f6ff;
      background: rgba(9, 13, 24, .92);
      box-shadow: 0 18px 48px rgba(0,0,0,.35);
      font: 600 18px/1.35 Inter, ui-sans-serif, system-ui, sans-serif;
    }
    #demo-title-card small, #demo-end-card small {
      display: block;
      margin-top: 4px;
      color: #aeb8d6;
      font-size: 13px;
      font-weight: 500;
    }
    #demo-end-card {
      left: 50%;
      bottom: 50%;
      width: min(720px, calc(100vw - 80px));
      max-width: none;
      padding: 28px 34px;
      text-align: center;
      transform: translate(-50%, 50%);
      font-size: 28px;
    }
  ` });
  await page.evaluate(() => {
    const cursor = document.createElement('div');
    cursor.id = 'demo-cursor';
    document.body.appendChild(cursor);
    const card = document.createElement('div');
    card.id = 'demo-title-card';
    card.innerHTML = 'KeyGlide <small>Editable score-to-practice prototype</small>';
    document.body.appendChild(card);
  });
}

async function spotlight(page, selector) {
  await page.locator(selector).scrollIntoViewIfNeeded();
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`Could not locate ${selector}`);
  await page.evaluate(({ x, y }) => {
    const cursor = document.getElementById('demo-cursor');
    cursor.style.left = `${x}px`;
    cursor.style.top = `${y}px`;
    cursor.style.opacity = '1';
    cursor.style.transform = 'translate(-50%, -50%) scale(1)';
  }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  await pause(650);
}

async function clickWithSpotlight(page, selector) {
  await spotlight(page, selector);
  await page.click(selector);
  await pause(500);
}

(async () => {
  const browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
  });
  const context = await browser.newContext({
    viewport: { width: 1600, height: 900 },
    recordVideo: { dir: OUTPUT, size: { width: 1600, height: 900 } },
  });
  const page = await context.newPage();
  const video = page.video();

  const vexSrc = fs.readFileSync(require.resolve('../tests/node_modules/vexflow'), 'utf8');
  await page.route('**/vexflow@4.2.2/build/cjs/vexflow.js', route =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: vexSrc }));
  const jszipSrc = fs.readFileSync(
    path.resolve(path.dirname(require.resolve('../tests/node_modules/jszip')), '..', 'dist', 'jszip.min.js'),
    'utf8'
  );
  await page.route('**/jszip/3.10.1/jszip.min.js', route =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: jszipSrc }));
  await page.route('**/midi-js-soundfonts@gh-pages/FluidR3_GM/**/*', route =>
    route.fulfill({ status: 200, contentType: 'audio/wav', body: tinySampleWav(392) }));

  await page.goto(APP, { waitUntil: 'load' });
  await page.waitForFunction(() =>
    typeof state !== 'undefined' && state.events && state.events.length > 0);
  await installPresentationLayer(page);
  await pause(4500);
  await page.evaluate(() => document.getElementById('demo-title-card').remove());

  await clickWithSpotlight(page, '#tabScore');
  await page.waitForFunction(() =>
    typeof scoreMap !== 'undefined' && scoreMap.complete);
  await pause(3500);
  await clickWithSpotlight(page, '#tgScoreNamesL');
  await pause(1500);
  await clickWithSpotlight(page, '#tgScoreNamesL');
  await clickWithSpotlight(page, '#tgScoreAlternativesL');
  await pause(1500);
  await clickWithSpotlight(page, '#tgScoreAlternativesL');
  await pause(2200);

  const alternative = await page.evaluate(() => {
    const target = document.querySelector('.kg-alt-hit');
    return target ? {
      eventId: target.dataset.eventId,
      finger: target.dataset.finger,
    } : null;
  });
  if (alternative) {
    await clickWithSpotlight(
      page,
      `.kg-alt-hit[data-event-id="${alternative.eventId}"][data-finger="${alternative.finger}"]`
    );
  }
  await pause(2500);

  await clickWithSpotlight(page, '#editFingeringsBtn');
  await pause(1800);
  const primary = await page.evaluate(() => {
    const target = document.querySelector('.kg-finger');
    return target ? target.dataset.eventId : null;
  });
  if (primary) {
    await clickWithSpotlight(page, `.kg-hit[data-event-id="${primary}"]`);
  }
  await pause(2600);
  await clickWithSpotlight(page, '#undoEditBtn');
  await pause(2200);
  if (primary) {
    await clickWithSpotlight(page, `.kg-hit[data-event-id="${primary}"]`);
  }
  await pause(1800);
  await clickWithSpotlight(page, '#doneEditBtn');
  await pause(1800);

  await clickWithSpotlight(page, '#tabWaterfall');
  await page.selectOption('#instrumentSelect', 'rhodes');
  await pause(2000);
  await clickWithSpotlight(page, '#playBtn');
  await pause(11500);
  if ((await page.textContent('#playBtn')).includes('Pause')) {
    await clickWithSpotlight(page, '#playBtn');
  }

  await clickWithSpotlight(page, '#evidenceBtn');
  await pause(7500);
  await clickWithSpotlight(page, '#evidenceClose');
  await pause(1000);
  await page.evaluate(() => {
    const end = document.createElement('div');
    end.id = 'demo-end-card';
    end.innerHTML = 'Try KeyGlide live <small>maximiliano-olivares.github.io/keyglide</small>' +
      '<small>Narrated with my verified ElevenLabs voice clone.</small>';
    document.body.appendChild(end);
  });
  await pause(4500);

  await context.close();
  await browser.close();
  const saved = await video.path();
  const target = path.join(OUTPUT, 'keyglide-screen.webm');
  fs.copyFileSync(saved, target);
  console.log(target);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
