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

    // 1B. Early No-Brake BEFORE exploring 4 zones + 7 falls MUST fall (E35), NOT True Clear (E36)!
    await page.keyboard.press('Space');
    await page.waitForFunction(
      () => {
        const d = window.__THREE_GAME_DIAGNOSTICS__;
        return d && d.phase === 'driving';
      },
      undefined,
      { timeout: 20000, polling: 60 }
    );
    console.log('  -> Verifying Early No-Brake BEFORE exploration falls into chasm (E35)...');
    await page.waitForFunction(
      () => {
        const d = window.__THREE_GAME_DIAGNOSTICS__;
        return d && d.phase === 'result';
      },
      undefined,
      { timeout: 45000, polling: 100 }
    );
    const earlyNoBrakeResult = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
    console.log(
      `  -> Early No-Brake Result: Event=${earlyNoBrakeResult.lastEventId}, secretMesaUnlocked=${earlyNoBrakeResult.secretMesaUnlocked}`
    );
    assert(
      earlyNoBrakeResult.lastEventId === 'E35' && !earlyNoBrakeResult.secretMesaUnlocked,
      `Expected early no-brake to trigger E35 (not E36!), got ${JSON.stringify(earlyNoBrakeResult)}`
    );

    // 1C. Complete 4 zones + 7 falls exploration -> Secret Valley Construction finishes -> No-Brake achieves E36!
    await page.evaluate(() => {
      window.__THREE_GAME_TEST_HOOKS__.seedDiscoveredIds([
        'E01',
        'E04',
        'E08',
        'E11',
        'E16',
        'E18',
        'E23',
      ]);
    });
    await page.keyboard.press('Space');
    await page.waitForFunction(
      () => {
        const d = window.__THREE_GAME_DIAGNOSTICS__;
        return d && d.phase === 'driving';
      },
      undefined,
      { timeout: 20000, polling: 60 }
    );
    console.log('  -> Running Full-Throttle No-Brake AFTER 4-zone + 7-fall exploration for True Clear (E36)...');
    await page.waitForFunction(
      () => {
        const d = window.__THREE_GAME_DIAGNOSTICS__;
        return d && d.phase === 'result';
      },
      undefined,
      { timeout: 45000, polling: 100 }
    );
    const clearResult = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
    console.log(
      `  -> Unlocked Full-Throttle Result: Event=${clearResult.lastEventId}, secretMesaUnlocked=${clearResult.secretMesaUnlocked}, Discovered=${clearResult.discoveredCount}`
    );
    assert(clearResult.lastEventId === 'E36', `Expected E36 True Clear, got ${clearResult.lastEventId}`);

    // ================= 2. ALL 36 EVENTS LIVE-DRIVE CONTINUITY AUDIT =================
    console.log('[E2E] 2/3 Auditing ALL 36 events (E01..E36) for live-drive stop continuity & zero start-line snaps...');
    const allEventIds = Array.from({ length: 36 }, (_, idx) => `E${String(idx + 1).padStart(2, '0')}`);

    for (const evId of allEventIds) {
      const report = await page.evaluate(async (id) => {
        return await window.__THREE_GAME_TEST_HOOKS__.auditLiveEventContinuity(id);
      }, evId);

      assert(
        report.finished,
        `${evId} failed to complete to result screen: ${JSON.stringify(report)}`
      );
      assert(
        report.frame0DeltaZ <= 0.12 && report.frame0DeltaY <= 0.12,
        `${evId} jumped at event start! ${JSON.stringify(report)}`
      );
      if (evId !== 'E29') {
        assert(
          report.minZDuringEvent >= report.stopZ - 0.65,
          `${evId} snapped backward from stopZ=${report.stopZ} to minZ=${report.minZDuringEvent}! ${JSON.stringify(report)}`
        );
      }
      assert(
        report.maxTickDeltaZ <= 3.2 && report.maxTickDeltaY <= 1.8,
        `${evId} had mid-event frame teleport! ${JSON.stringify(report)}`
      );
      console.log(
        `  [OK] ${evId}: stopZ=${report.stopZ.toFixed(2)}m, minZ=${report.minZDuringEvent.toFixed(2)}m, maxdZ=${report.maxTickDeltaZ.toFixed(2)}m, maxdY=${report.maxTickDeltaY.toFixed(2)}m, frames=${report.eventFrames}`
      );
    }

    // Extra regression test: E32 stopped near 95m+ (matching user's 97.20m iPhone playtest)
    const e32NearCliff = await page.evaluate(async () => {
      return await window.__THREE_GAME_TEST_HOOKS__.auditLiveEventContinuity('E32', 66.0);
    });
    console.log(
      `  [OK] E32 (near-cliff regression): stopZ=${e32NearCliff.stopZ.toFixed(2)}m, minZ=${e32NearCliff.minZDuringEvent.toFixed(2)}m`
    );
    assert(
      e32NearCliff.stopZ > 90 && e32NearCliff.minZDuringEvent >= e32NearCliff.stopZ - 0.15,
      `E32 near-cliff regression snapped back! ${JSON.stringify(e32NearCliff)}`
    );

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

    // Unlock one event first, open Encyclopedia, tap the unlocked card to open Spotlight, and verify unified scroll body!
    await mPage.evaluate(async () => {
      await window.__THREE_GAME_TEST_HOOKS__.auditLiveEventContinuity('E32', 66.0);
      await window.__THREE_GAME_TEST_HOOKS__.setState('encyclopedia');
    });
    await mPage.click('.cr-dex-card.is-unlocked');
    const encCheck = await mPage.evaluate(() => {
      const text = document.body.innerText;
      const scrollBody = document.querySelector('#cr-dex-scroll-body');
      const spotlight = document.querySelector('.cr-dex-spotlight');
      return {
        hasTitle: text.includes('転落図鑑'),
        hasNoSpoiler: !text.includes('ブレーキを踏まず') && !text.includes('秘密の着地台'),
        hasSpotlight: Boolean(spotlight),
        scrollBodyHeight: scrollBody ? scrollBody.clientHeight : 0,
        scrollBodyScrollHeight: scrollBody ? scrollBody.scrollHeight : 0,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
      };
    });
    assert(encCheck.hasTitle, 'Mobile encyclopedia title missing');
    assert(encCheck.hasNoSpoiler, 'Locked encyclopedia spoiled E36!');
    assert(encCheck.hasSpotlight, 'Expected unlocked card spotlight to open');
    assert(
      encCheck.scrollBodyHeight >= 380 && encCheck.scrollBodyScrollHeight > encCheck.scrollBodyHeight,
      `Expected roomy unified mobile scroll body, got ${JSON.stringify(encCheck)}`
    );
    assert(encCheck.scrollW <= encCheck.innerW + 1, 'Encyclopedia overflowed mobile width');

    assert(mErrors.length === 0, `Mobile errors encountered:\n${mErrors.join('\n')}`);
    await mobileCtx.close();

    console.log('[E2E] ALL DESKTOP, 36-EVENT CONTINUITY & MOBILE CHECKS PASSED!');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
