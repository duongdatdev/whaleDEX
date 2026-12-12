import { expect, test, type Page } from '@playwright/test';

const owner = `0x${'a'.repeat(64)}`;
const digest = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkm'.slice(0, 43);
const alertId = '47773f32-dc99-4696-a4ab-e7c385f62900';

async function mockApplication(page: Page, storageStatus: 'ready' | 'unavailable' = 'unavailable') {
  let alerts = [{ id: alertId, direction: 'above', target: 2, createdAt: 1_700_000_000_000 }];
  let nextId = 0;
  let statusReads = 0;
  await page.route('**/api/application/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/application/', '');
    const method = route.request().method();
    if (path === 'status') return route.fulfill({ json: { storage: { status: storageStatus } } });
    if (path === 'demo/session') return route.fulfill({ status: 204, body: '' });
    if (path === 'auth/session')
      return route.fulfill({ status: 401, json: { error: 'unauthorized' } });
    if (path === 'alerts/status')
      return route.fulfill({
        json: { status: 'current', lastCheckedAt: null, cursorAt: null, gap: null },
      });
    if (path === 'alerts' && method === 'GET')
      return route.fulfill({ json: { alerts, persistent: true } });
    if (path === 'alerts' && method === 'POST') {
      const body = route.request().postDataJSON() as {
        direction: 'above' | 'below';
        target: number;
      };
      alerts = [
        { ...body, id: `a7773f32-dc99-4696-a4ab-e7c85f62900${++nextId}`, createdAt: Date.now() },
        ...alerts,
      ];
      return route.fulfill({ json: { alerts, persistent: true } });
    }
    if (path.startsWith('alerts/') && method === 'DELETE') {
      const id = path.slice('alerts/'.length);
      alerts = alerts.filter((alert) => alert.id !== id);
      return route.fulfill({ json: { alerts, persistent: true } });
    }
    if (path === 'portfolio')
      return route.fulfill({
        json: {
          network: 'testnet',
          owner,
          updatedAt: Date.now(),
          balances: [{ symbol: 'SUI', coinType: '0x2::sui::SUI', decimals: 9, raw: '1000000000' }],
          valuation: {
            quote: 'DBUSDC',
            asOf: Date.now(),
            partialValue: 1.25,
            valuedAssets: 1,
            totalAssets: 2,
            missingPrices: [{ symbol: 'WAL', raw: '500000000', decimals: 9 }],
          },
        },
      });
    return route.fulfill({
      status: 404,
      json: { error: 'unmocked application request', path, method },
    });
  });
  await page.route('**/api/transaction-status/**', async (route) => {
    statusReads += 1;
    await route.fulfill({
      json: { digest, owner, network: 'testnet', status: 'confirmed' },
    });
  });
  // Keep every test deterministic and offline from the Sui RPC.
  await page.route('https://fullnode.testnet.sui.io/**', (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }),
  );
  await page.route('https://*.testnet.sui.io/**', (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }),
  );
  return () => statusReads;
}

async function addFakeWallet(page: Page) {
  await page.addInitScript(
    ({ address }) => {
      const account = {
        address,
        publicKey: new Uint8Array(32),
        chains: ['sui:testnet'],
        features: ['sui:signTransaction', 'sui:signAndExecuteTransaction'],
      };
      const wallet = {
        version: '1.0.0',
        name: 'WhaleDEX E2E Wallet',
        icon: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=',
        chains: ['sui:testnet'],
        accounts: [account],
        features: {
          'standard:connect': { version: '1.0.0', connect: async () => ({ accounts: [account] }) },
          'standard:disconnect': { version: '1.0.0', disconnect: async () => undefined },
          'standard:events': { version: '1.0.0', on: () => () => undefined },
          'sui:signAndExecuteTransaction': {
            version: '2.0.0',
            signAndExecuteTransaction: async () => {
              (window as Window & { __e2eSignCalls?: number }).__e2eSignCalls =
                ((window as Window & { __e2eSignCalls?: number }).__e2eSignCalls ?? 0) + 1;
              return { digest: '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkm' };
            },
          },
          'sui:signTransaction': {
            version: '1.0.0',
            signTransaction: async () => ({ bytes: '', signature: '' }),
          },
        },
      };
      type FakeWallet = typeof wallet;
      const register = (api: { register: (candidate: FakeWallet) => void }) => api.register(wallet);
      window.dispatchEvent(
        new CustomEvent('wallet-standard:register-wallet', { detail: register }),
      );
      window.addEventListener('wallet-standard:app-ready', (event) => {
        const api = (event as CustomEvent<{ register: (candidate: FakeWallet) => void }>).detail;
        api.register(wallet);
        (window as Window & { __e2eWalletRegistered?: boolean }).__e2eWalletRegistered = true;
      });
    },
    { address: owner },
  );
}

test('shows storage outage while keeping Sui Testnet usable and responsive', async ({ page }) => {
  await mockApplication(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/trade');

  await expect(
    page.getByRole('status').filter({ hasText: 'Kho dữ liệu đang mất kết nối' }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Môi trường thử nghiệm' })).toContainText(
    'Sui Testnet',
  );
  await expect(page.getByRole('heading', { name: 'SUI / DBUSDC', exact: true })).toBeVisible();
  const dimensions = await page.evaluate(() => ({
    width: window.innerWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.width + 1);

  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Chuyển đến nội dung chính' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#main-content');
  expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(
    true,
  );
});

test('creates and removes a server-backed price alert', async ({ page }) => {
  await mockApplication(page, 'ready');
  await page.goto('/alerts');
  await expect(page.getByRole('heading', { name: 'Cảnh báo của bạn' })).toBeVisible();
  await expect(page.getByText('SUI ≥ 2 DBUSDC')).toBeVisible();

  await page.getByLabel('Ngưỡng giá (DBUSDC)').fill('2.5');
  await page.getByRole('button', { name: 'Lưu cảnh báo' }).click();
  await expect(page.getByText('SUI ≥ 2,5 DBUSDC')).toBeVisible();
  await page.getByRole('button', { name: 'Xóa cảnh báo SUI từ 2,5 DBUSDC' }).click();
  await expect(page.getByText('SUI ≥ 2 DBUSDC')).toBeVisible();
  await expect(page.getByText('SUI ≥ 2,5 DBUSDC')).toHaveCount(0);
});

test('recovers a pending transaction by digest without signing another transaction', async ({
  page,
}) => {
  const getStatusReads = await mockApplication(page);
  await page.addInitScript(
    ({ owner, digest }) => {
      localStorage.setItem(
        `whaledex:transaction:v2:testnet:trading:${owner}:${digest}`,
        JSON.stringify({
          network: 'testnet',
          scope: 'trading',
          digest,
          owner,
          action: 'Swap SUI → DBUSDC',
          status: 'unknown',
          updatedAt: Date.now(),
        }),
      );
    },
    { owner, digest },
  );
  await page.goto('/trade');

  await expect(page.getByRole('heading', { name: /Lịch sử giao dịch/ })).toBeVisible();
  const history = page.getByRole('region', { name: 'Lịch sử giao dịch' });
  await expect(history).toContainText(digest);
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
  const checkButton = history.getByRole('button', { name: 'Kiểm tra' });
  if ((page.viewportSize()?.width ?? 0) <= 720) {
    await checkButton.tap();
  } else {
    await checkButton.focus();
    await expect(checkButton).toBeFocused();
    await page.keyboard.press('Enter');
  }
  await expect(history).toContainText('Đã xác nhận');
  expect(getStatusReads()).toBe(1);
});

test('connects the mocked wallet and displays partial current portfolio valuation', async ({
  page,
}) => {
  await mockApplication(page);
  await addFakeWallet(page);
  await page.route('**/api/account-data/**', (route) =>
    route.fulfill({ status: 503, json: { error: 'storage unavailable' } }),
  );
  await page.goto('/assets');
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as Window & { __e2eWalletRegistered?: boolean }).__e2eWalletRegistered,
      ),
    )
    .toBe(true);
  const walletPanel = page.getByRole('region', { name: 'Ví của bạn' });
  const connect = walletPanel.getByRole('button', { name: 'Kết nối ví' });
  await connect.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Chọn ví để tiếp tục' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Đóng cửa sổ kết nối ví' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Đóng', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(connect).toBeFocused();
  await connect.click();
  await expect(dialog).toBeVisible();
  await page.getByRole('button', { name: 'WhaleDEX E2E Wallet' }).click();
  await expect(page.getByText('Đã kết nối · WhaleDEX E2E Wallet')).toBeVisible();
  const valuation = page.getByRole('region', { name: 'Định giá danh mục hiện tại' });
  await expect(valuation).toContainText('1,25 DBUSDC');
  await expect(valuation).toContainText('WAL');
  expect(
    await page.evaluate(() => (window as Window & { __e2eSignCalls?: number }).__e2eSignCalls ?? 0),
  ).toBe(0);
});
