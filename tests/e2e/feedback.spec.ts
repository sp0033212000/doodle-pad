import { test, expect } from '@playwright/test';
import { openApp } from './helpers';

test.beforeEach(async ({ page }) => openApp(page));

const ISSUES = 'https://github.com/sp0033212000/doodle-pad/issues/new/choose';

test('狀態列有「回報問題」連結，在新分頁開啟 GitHub issue', async ({ page }) => {
  const link = page.locator('[data-action=feedback]');
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', ISSUES);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', /noopener/);
  await expect(link).toHaveText(/回報問題/);
});

test('切換成英文時連結文字也會翻譯', async ({ page }) => {
  await page.locator('[data-control=locale]').selectOption('en');
  await expect(page.locator('[data-action=feedback]')).toHaveText(/Feedback/);
});

test('手機寬度也看得到回報問題連結', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await expect(page.locator('[data-action=feedback]')).toBeVisible();
});

test('手機寬度狀態列不會超出畫面（語言選單完整可見）', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  const bar = page.locator('.statusbar');
  const { scrollWidth, clientWidth } = await bar.evaluate(el => ({
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  const locale = (await page.locator('[data-control=locale]').boundingBox())!;
  expect(locale.x + locale.width).toBeLessThanOrEqual(375);
});
