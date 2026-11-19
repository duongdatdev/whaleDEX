let sessionReady: Promise<void> | undefined;

export async function ensureDemoSession(): Promise<void> {
  sessionReady ??= fetch('/api/application/demo/session', { cache: 'no-store' })
    .then((response) => {
      if (!response.ok) throw new Error('Không mở được phiên ứng dụng. Hãy thử lại.');
    })
    .catch((error: unknown) => {
      sessionReady = undefined;
      throw error;
    });
  return sessionReady;
}

export async function applicationRequest(path: string, init?: RequestInit) {
  await ensureDemoSession();
  return fetch(`/api/application/${path}`, { ...init, cache: 'no-store' });
}
