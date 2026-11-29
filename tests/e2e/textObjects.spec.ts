import { test, expect, type Page } from '@playwright/test';
import { openApp, clickAt, inkCount, selectTool, action, toScreen } from './helpers';

test.beforeEach(async ({ page }) => openApp(page));

const textObj = (page: Page) => page.locator('.paste-obj.text-obj');
const textInput = (page: Page) => page.locator('.text-input');
const ctl = (page: Page, name: string) => page.locator(`.text-bar [data-text=${name}]`);

/** 在 (x, y) 輸入文字並確定（成為文字物件，維持選取） */
async function addText(page: Page, x: number, y: number, value: string, setup?: () => Promise<void>) {
  await selectTool(page, 'text');
  await clickAt(page, x, y);
  await expect(textInput(page)).toBeFocused();
  if (setup) {
    await setup();
    await textInput(page).focus();
  }
  await page.keyboard.type(value);
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(textInput(page)).toBeHidden();
}

/** 點一下物件（取消選取時第一下是選取，已選取時再點一下是編輯） */
async function clickObj(page: Page) {
  const box = (await textObj(page).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

/** 點畫布外的灰色區域：確定所有操作並取消選取 */
async function deselect(page: Page) {
  const stage = (await page.locator('.stage').boundingBox())!;
  await page.mouse.click(stage.x + stage.width - 5, stage.y + stage.height - 5);
}

test('確定後文字成為物件：浮在畫布上、有鎖定按鈕，鎖定後才畫進畫布', async ({ page }) => {
  await addText(page, 40, 40, 'Hello');
  await expect(textObj(page)).toHaveCount(1);
  await expect(textObj(page)).toHaveClass(/selected/);
  expect(await inkCount(page, 30, 30, 200, 60)).toBe(0);

  await action(page, 'obj-lock');
  await expect(textObj(page)).toHaveCount(0);
  expect(await inkCount(page, 30, 30, 200, 60)).toBeGreaterThan(0);
});

test('文字物件可以拖曳移動', async ({ page }) => {
  await addText(page, 40, 40, 'Move');
  const box = (await textObj(page).boundingBox())!;
  const to = await toScreen(page, 240, 240);
  await page.mouse.move(box.x + 10, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
  await action(page, 'obj-lock');
  expect(await inkCount(page, 30, 30, 120, 50)).toBe(0);
  expect(await inkCount(page, 225, 225, 160, 70)).toBeGreaterThan(0);
});

test('再點一次文字物件：開啟編輯，沿用原本的文字與格式', async ({ page }) => {
  await addText(page, 40, 60, 'Hi', async () => {
    await ctl(page, 'bold').click();
    await ctl(page, 'size').fill('40');
    await ctl(page, 'size').press('Enter');
  });
  await deselect(page);
  // 換掉格式，確認編輯時會改回物件自己的格式
  await selectTool(page, 'text');
  await clickAt(page, 300, 300);
  await ctl(page, 'bold').click();
  await page.keyboard.press('Escape');

  await clickObj(page); // 選取
  await expect(textInput(page)).toBeHidden();
  await clickObj(page); // 編輯
  await expect(textInput(page)).toBeVisible();
  await expect(textInput(page)).toHaveValue('Hi');
  await expect(textObj(page)).toBeHidden();
  await expect(ctl(page, 'bold')).toHaveAttribute('aria-pressed', 'true');
  await expect(ctl(page, 'size')).toHaveValue('40');

  await textInput(page).press('End');
  await page.keyboard.type('!');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(textObj(page)).toHaveCount(1);
  await expect(textObj(page)).toBeVisible();

  await clickObj(page); // 仍是選取狀態 → 直接進入編輯
  await expect(textInput(page)).toHaveValue('Hi!');
});

test('也可以用操作列的「編輯」按鈕或雙擊進入編輯', async ({ page }) => {
  await addText(page, 40, 60, 'Edit');
  await action(page, 'obj-edit');
  await expect(textInput(page)).toHaveValue('Edit');
  await page.keyboard.press('Escape');
  await deselect(page);

  const box = (await textObj(page).boundingBox())!;
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  await expect(textInput(page)).toHaveValue('Edit');
});

test('編輯時按 Esc 取消，保留原本的文字', async ({ page }) => {
  await addText(page, 40, 60, 'Keep');
  await clickObj(page);
  await textInput(page).press('End');
  await page.keyboard.type('XYZ');
  await page.keyboard.press('Escape');
  await expect(textObj(page)).toBeVisible();
  await clickObj(page);
  await clickObj(page);
  await expect(textInput(page)).toHaveValue('Keep');
});

test('編輯成空白會刪除文字物件', async ({ page }) => {
  await addText(page, 40, 60, 'Bye');
  await clickObj(page);
  await textInput(page).fill('');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(textObj(page)).toHaveCount(0);
});

test('復原：先還原編輯，再移除文字物件', async ({ page }) => {
  await addText(page, 40, 60, 'One');
  await clickObj(page);
  await textInput(page).press('End');
  await page.keyboard.type('Two');
  await page.keyboard.press('ControlOrMeta+Enter');
  await deselect(page);

  await action(page, 'undo');
  await clickObj(page);
  await clickObj(page);
  await expect(textInput(page)).toHaveValue('One');
  await page.keyboard.press('Escape');

  await action(page, 'undo');
  await expect(textObj(page)).toHaveCount(0);
});

test('文字物件沒有縮放把手（大小用格式列調整）', async ({ page }) => {
  await addText(page, 40, 60, 'Size');
  await expect(textObj(page).locator('.obj-resize')).toBeHidden();
});

test('重新整理後文字物件仍可編輯', async ({ page }) => {
  await addText(page, 40, 60, 'Saved', () => ctl(page, 'italic').click());
  await deselect(page);
  // 等待自動保存寫入
  await expect
    .poll(() => page.evaluate(() => indexedDB.databases().then(d => d.some(x => x.name === 'doodle-pad'))))
    .toBe(true);
  await page.waitForTimeout(1500);
  await page.reload();
  await openApp(page);
  await expect(textObj(page)).toHaveCount(1);
  await clickObj(page);
  await clickObj(page);
  await expect(textInput(page)).toHaveValue('Saved');
  await expect(ctl(page, 'italic')).toHaveAttribute('aria-pressed', 'true');
});
