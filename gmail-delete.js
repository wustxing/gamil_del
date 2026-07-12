const { chromium } = require('playwright');
const path = require('path');
const readline = require('readline');

const PROFILE_DIR = path.join(__dirname, 'chrome-profile');
const GMAIL_URL = 'https://mail.google.com/mail/u/0/#inbox';
const MAX_BATCHES = Number(process.env.MAX_BATCHES || 1000);

const nowText = () => new Date().toLocaleTimeString('zh-CN', { hour12: false });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function askConfirmation() {
  if (process.argv.includes('--yes')) return Promise.resolve(true);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(resolve => {
    rl.question('将把 Gmail 中的邮件逐页移到垃圾箱。输入 DELETE 后回车开始：', answer => {
      rl.close();
      resolve(answer.trim() === 'DELETE');
    });
  });
}

async function firstVisible(locators) {
  for (const locator of locators) {
    const count = await locator.count().catch(() => 0);
    for (let i = 0; i < count; i += 1) {
      const item = locator.nth(i);
      if (await item.isVisible().catch(() => false)) return item;
    }
  }
  return null;
}

async function selectCurrentPage(page) {
  const selectAll = await firstVisible([
    page.locator('div[gh="tm"] div[role="checkbox"]'),
    page.locator('div[role="toolbar"] div[role="checkbox"]'),
    page.locator('div[gh="tm"] .T-Jo[role="checkbox"]'),
    page.getByRole('checkbox', { name: /^(Select all|Select all conversations|全选|选择全部|选择所有会话|选择所有邮件)/i }),
    page.locator('[aria-label="Select all"], [aria-label="Select all conversations"], [aria-label="全选"], [aria-label="选择全部"], [aria-label="选择所有会话"], [aria-label="选择所有邮件"], [data-tooltip="Select all"], [data-tooltip="全选"]')
  ]);
  if (!selectAll) return false;

  if ((await selectAll.getAttribute('aria-checked')) !== 'true') {
    await selectAll.click();
  }
  await page.waitForFunction(
    element => element.getAttribute('aria-checked') === 'true',
    await selectAll.elementHandle(),
    { timeout: 10000 }
  );
  return true;
}

async function inboxIsEmpty(page) {
  const emptyMessage = await firstVisible([
    page.getByText(/^(Your inbox is empty|No emails|No mail here|收件箱中没有邮件|收件箱为空|这里没有邮件)/i),
    page.locator('td, div').filter({ hasText: /^(Your inbox is empty|收件箱中没有邮件|收件箱为空)$/i })
  ]);
  return Boolean(emptyMessage);
}

async function waitForInboxBatch(page) {
  let checks = 0;
  while (true) {
    const rowCount = await page.locator('tr.zA, tr[role="main"]').count().catch(() => 0);
    if (rowCount > 0 && await selectCurrentPage(page)) {
      console.log(`[${nowText()}] 已确认全选当前页，共检测到 ${rowCount} 行邮件。`);
      return true;
    }
    if (await inboxIsEmpty(page)) return false;

    checks += 1;
    console.log(`[${nowText()}] 等待邮件列表或全选按钮...（按 Ctrl+C 可停止）`);
    await page.waitForTimeout(5000);

    if (checks % 12 === 0) {
      console.log(`[${nowText()}] 等待超过 60 秒，正在刷新 Gmail。`);
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 }).catch(() => {});
      await page.locator('div[role="main"]').waitFor({ state: 'visible', timeout: 30000 }).catch(() => {});
    }
  }
}

async function openInbox(page) {
  await page.goto(GMAIL_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(3000);
  if (!/mail\.google\.com\/mail\//.test(page.url())) {
    throw new Error('尚未登录。请关闭窗口，先运行“首次登录.ps1”，登录成功并关闭 Chrome 后再运行本脚本。');
  }
  console.log(`[${nowText()}] 已打开 Gmail 收件箱，等待邮件列表加载。`);
  await page.waitForTimeout(3000);
}

async function deleteSelection(page) {
  const deleteButton = await firstVisible([
    page.locator('div[gh="tm"] [act="10"]'),
    page.getByRole('button', { name: /^(Delete|删除|移至垃圾箱)/i }),
    page.locator('[aria-label="Delete"], [aria-label="删除"], [data-tooltip="Delete"], [data-tooltip="删除"]')
  ]);
  if (!deleteButton) throw new Error('已勾选邮件，但没有找到“删除”按钮。');

  await deleteButton.click();
  await page.waitForTimeout(300);

  const confirm = await firstVisible([
    page.getByRole('button', { name: /^(OK|确定|Delete|删除)$/i }),
    page.getByText(/^(OK|确定)$/i)
  ]);
  if (confirm) await confirm.click().catch(() => {});
  await page.waitForFunction(() => {
    const toolbarChecks = [
      ...document.querySelectorAll('div[gh="tm"] div[role="checkbox"], div[role="toolbar"] div[role="checkbox"]')
    ];
    return toolbarChecks.length === 0 || toolbarChecks.every(item => item.getAttribute('aria-checked') !== 'true');
  }, null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(2500);
}

async function main() {
  if (!(await askConfirmation())) {
    console.log('输入不匹配，已取消。');
    return;
  }

  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    channel: 'chrome',
    headless: false,
    ignoreDefaultArgs: ['--no-sandbox'],
    viewport: null,
    args: ['--start-maximized'],
    locale: 'zh-CN'
  });
  const page = context.pages()[0] || await context.newPage();

  try {
    console.log(`[${nowText()}] 浏览器已打开。首次运行请在窗口中登录 Gmail。`);
    await openInbox(page);

    let completed = 0;
    while (completed < MAX_BATCHES) {
      await page.locator('div[role="main"]').waitFor({ state: 'visible', timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(1500);

      const hasBatch = await waitForInboxBatch(page);
      if (!hasBatch) {
        console.log(`[${nowText()}] 收件箱邮件列表已为空，任务结束。`);
        break;
      }

      await deleteSelection(page);
      completed += 1;
      console.log(`[${nowText()}] 已处理 ${completed} 页。`);
      await delay(900 + Math.floor(Math.random() * 700));
    }

    if (completed >= MAX_BATCHES) console.log(`已达到安全上限 ${MAX_BATCHES} 页。`);
  } catch (error) {
    console.error(`[${nowText()}] 自动操作停止：${error.message}`);
    console.error('浏览器会保留 30 秒，便于查看当前页面。');
    await delay(30000);
    process.exitCode = 1;
  } finally {
    await context.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
