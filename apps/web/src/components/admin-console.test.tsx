import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AdminConsole } from './admin-console';

const wallet = vi.hoisted(() => ({ address: '0x' + 'a'.repeat(64), sign: vi.fn() }));
vi.mock('@mysten/dapp-kit-react', () => ({
  useCurrentAccount: () => ({ address: wallet.address }),
}));
vi.mock('../lib/dapp-kit', () => ({ dAppKit: { signPersonalMessage: wallet.sign } }));
vi.mock('../lib/application-client', () => ({ ensureDemoSession: async () => {} }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  wallet.sign.mockReset();
});

it('shows disabled admin without exposing data or prompting for a signature', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status: 404 })),
  );
  render(<AdminConsole />);
  await screen.findByText('Chưa cấu hình ví quản trị cho máy chủ này.');
  expect(screen.queryByRole('button', { name: 'Ký để mở phiên quản trị' })).toBeNull();
  expect(wallet.sign).not.toHaveBeenCalled();
});

it('signs the dedicated challenge and submits a publish command only after confirmation', async () => {
  const draft = {
    id: 'fb1f8ba6-4611-42d2-b9bf-c1d49b794ec8',
    title: 'Thông báo bảo trì',
    excerpt: 'Ngày bảo trì',
    kind: 'Cập nhật',
    body: 'Nội dung',
    status: 'draft',
    version: 1,
    publishedAt: null,
    updatedAt: 1000,
  };
  let verified = false;
  let writes = 0;
  wallet.sign.mockResolvedValue({ signature: 'signature' });
  const fetcher = vi.fn(async (path: string, init: RequestInit) => {
    if (path.endsWith('/auth/session')) {
      return verified
        ? Response.json({ address: wallet.address, expiresAt: Date.now() + 900_000 })
        : new Response(null, { status: 401 });
    }
    if (path.endsWith('/auth/challenge'))
      return Response.json({ nonce: 'f'.repeat(64), message: 'WhaleDEX admin message' });
    if (path.endsWith('/auth/verify')) {
      verified = true;
      return Response.json({});
    }
    if (path.endsWith('/console')) return Response.json({ items: [draft], audit: [] });
    if (path.endsWith('/announcements')) {
      writes += 1;
      expect(JSON.parse(String(init.body))).toEqual({
        action: 'publish',
        id: draft.id,
        version: 1,
      });
      return Response.json({
        items: [{ ...draft, status: 'published', version: 2, publishedAt: 1000 }],
        audit: [],
      });
    }
    throw new Error('Unexpected endpoint ' + path);
  });
  vi.stubGlobal('fetch', fetcher);
  render(<AdminConsole />);
  fireEvent.click(await screen.findByRole('button', { name: 'Ký để mở phiên quản trị' }));
  await screen.findByRole('heading', { name: 'Thông báo bảo trì' });
  expect(wallet.sign).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Xuất bản' }));
  expect(writes).toBe(0);
  const prompt = screen.getByRole('group', { name: 'Xác nhận đổi trạng thái' });
  fireEvent.click(within(prompt).getByRole('button', { name: 'Xác nhận xuất bản' }));
  await screen.findByText('Đã xuất bản · Cập nhật');
  expect(writes).toBe(1);
});
