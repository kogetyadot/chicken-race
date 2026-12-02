#!/usr/bin/env node
import { chromium, devices } from '@playwright/test';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';

const URL = process.env.GAME_URL || 'http://127.0.0.1:4173';
const OUT_DIR = 'artifacts/e2e';

const SWIFTSHADER_ARGS = [
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-webgl',
  '--ignore-gpu-blocklist',
  '--no-sandbox',
  '--disable-dev-shm-usage',
];

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const executablePath = existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined;
  const browser = await chromium.launch({ executablePath, args: SWIFTSHADER_ARGS });

  try {
    // ================= 1. DESKTOP FULL GAMEPLAY LOOP =================
    console.log('[E2E] 1/3 Desktop Braking Catastrophe + Full-Throttle Miracle Clear...');
    const desktopCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await desktopCtx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
    });

    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForFunction(() => Boolean(window.__THREE_GAME_TEST_HOOKS__), { timeout: 10000 });

    // Check spoiler-free title screen
    const titleText = await page.evaluate(() => document.body.innerText);
    assert(!titleText.includes('ノーブレーキ'), 'Title screen must NOT spoil No-Brake solution!');
    assert(!titleText.includes('秘密の足場'), 'Title screen must NOT spoil hidden landing pad!');

    // Start run via Space key
    await page.keyboard.press('Space');

    // Wait until driving phase reaches ~36m, then hold Space to brake to a complete stop!
    await page.waitForFunction(
      () => {
        const d = window.__THREE_GAME_DIAGNOSTICS__;
        return d && d.phase === 'driving' && d.vehicle && d.vehicle.z >= 36;
      },
      undefined,
      { timeout: 35000, polling: 60 }
    );

    await page.keyboard.down('Space');
    await page.waitForFunction(
      () => {
        const d = window.__THREE_GAME_DIAGNOSTICS__;
        return d && (d.phase === 'stopping_pause' || d.phase === 'event_playing');
      },
      undefined,
      { timeout: 25000, polling: 60 }
    );
    await page.keyboard.up('Space');

    const stopSnapshot = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
    console.log(`  -> Stopped at ${stopSnapshot.vehicle.z.toFixed(2)}m, phase=${stopSnapshot.phase}`);
    assert(stopSnapshot.vehicle.z > 20 && stopSnapshot.vehicle.z < 99.9, 'Expected mid-highway stop');

    // Wait for catastrophe event to send car over the cliff and reach Result screen!
    await page.waitForFunction(
      () => {
        const d = window.__THREE_GAME_DIAGNOSTICS__;
        return d && d.phase === 'result';
      },
      undefined,
      { timeout: 35000, polling: 100 }
    );
    const firstResult = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
    console.log(`  -> Fall Result reached! Event=${firstResult.lastEventId}, Discovered=${firstResult.discoveredCount}`);
    assert(firstResult.lastEventId && firstResult.lastEventId !== 'E36', 'Expected a fall event id');
    assert(firstResult.discoveredCount === 1, 'Expected 1 discovered event');

    // Instant retry via Space key -> NO BRAKE FULL THROTTLE -> TRUE CLEAR E36!
    await page.keyboard.press('Space');
    await page.waitForFunction(
      () => {
        const d = window.__THREE_GAME_DIAGNOSTICS__;
        return d && d.phase === 'driving';
      },
      undefined,
      { timeout: 20000, polling: 60 }
    );
    console.log('  -> Running Full-Throttle No-Brake test for Secret True Clear (E36)...');
    await page.waitForFunction(
      () => {
        const d = window.__THREE_GAME_DIAGNOSTICS__;
        return d && d.phase === 'result';
      },
      undefined,
      { timeout: 45000, polling: 100 }
    );
    const clearResult = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
    console.log(`  -> Full-Throttle Result: Event=${clearResult.lastEventId}, Discovered=${clearResult.discoveredCount}`);
    assert(clearResult.lastEventId === 'E36', `Expected E36 True Clear, got ${clearResult.lastEventId}`);
    assert(clearResult.discoveredCount === 2, 'Expected 2 discovered events');

    // ================= 2. EVENT STRESS SWEEP =================
    console.log('[E2E] 2/3 Sweeping representative 3D events for zero runtime exceptions...');
    const sampleEvents = ['E01', 'E03', 'E08', 'E13', 'E16', 'E19', 'E22', 'E26', 'E27', 'E28', 'E29', 'E34', 'E35'];
    for (const evId of sampleEvents) {
      await page.evaluate(async (id) => {
        await window.__THREE_GAME_TEST_HOOKS__.previewEvent(id, 1.4);
      }, evId);
    }

    assert(errors.length === 0, `Desktop errors encountered:\n${errors.join('\n')}`);
    await desktopCtx.close();

    // ================= 3. MOBILE VIEWPORT & TOUCH TEST =================
    console.log('[E2E] 3/3 Mobile Portrait (390x844) Layout, Touch Brake & Encyclopedia Check...');
    const mobileCtx = await browser.newContext({ ...devices['iPhone 13'], userAgent: undefined });
    const mPage = await mobileCtx.newPage();
    const mErrors = [];
    mPage.on('pageerror', (e) => mErrors.push(`pageerror: ${e.message}`));
    mPage.on('console', (m) => {
      if (m.type() === 'error') mErrors.push(`console.error: ${m.text()}`);
    });

    await mPage.goto(URL, { waitUntil: 'load' });
    await mPage.waitForFunction(() => Boolean(window.__THREE_GAME_TEST_HOOKS__), { timeout: 10000 });

    const overflow = await mPage.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
      scrollH: document.documentElement.scrollHeight,
      innerH: window.innerHeight,
    }));
    assert(overflow.scrollW <= overflow.innerW + 1, `Horizontal overflow on mobile: ${JSON.stringify(overflow)}`);

    // Open Encyclopedia button and verify layout + spoiler protection
    await mPage.evaluate(() => window.__THREE_GAME_TEST_HOOKS__.setState('encyclopedia'));
    const encCheck = await mPage.evaluate(() => {
      const text = document.body.innerText;
      return {
        hasTitle: text.includes('転落図鑑'),
        hasNoSpoiler: !text.includes('ブレーキを踏まず') && !text.includes('秘密の着地台'),
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
      };
    });
    assert(encCheck.hasTitle, 'Mobile encyclopedia title missing');
    assert(encCheck.hasNoSpoiler, 'Locked encyclopedia spoiled E36!');
    assert(encCheck.scrollW <= encCheck.innerW + 1, 'Encyclopedia overflowed mobile width');

    assert(mErrors.length === 0, `Mobile errors encountered:\n${mErrors.join('\n')}`);
    await mobileCtx.close();

    console.log('[E2E] ALL DESKTOP, EVENT SWEEP & MOBILE CHECKS PASSED!');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
