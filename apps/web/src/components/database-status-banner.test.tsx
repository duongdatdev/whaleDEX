import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DatabaseStatusBanner } from './database-status-banner';

afterEach(() => vi.unstubAllGlobals());

it('explains which features pause when PostgreSQL is unavailable', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(Response.json({ storage: { status: 'unavailable' } })),
  );
  render(<DatabaseStatusBanner />);
  await waitFor(() =>
    expect(screen.getByRole('status')).toHaveTextContent(/lịch sử và cảnh báo tạm dừng/i),
  );
  expect(screen.getByRole('status')).toHaveTextContent(/giao dịch trên Sui vẫn khả dụng/i);
});

it('keeps the warning hidden while storage is healthy', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(Response.json({ storage: { status: 'ready' } })),
  );
  const { container } = render(<DatabaseStatusBanner />);
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(container).toBeEmptyDOMElement();
});
