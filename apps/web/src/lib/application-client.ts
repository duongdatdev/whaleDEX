const bootstrapKey = Symbol.for('whaledex.demo.session.bootstrap');
const bootstrap = globalThis as typeof globalThis & { [bootstrapKey]?: Promise<void> };

export async function ensureDemoSession(): Promise<void> {
  bootstrap[bootstrapKey] ??= fetch('/api/application/demo/session', { cache: 'no-store' })
    .then((response) => {
      if (!response.ok) throw new Error('Không mở được phiên ứng dụng. Hãy thử lại.');
    })
    .catch((error: unknown) => {
      bootstrap[bootstrapKey] = undefined;
      throw error;
    });
  return bootstrap[bootstrapKey];
}

export async function applicationRequest(path: string, init?: RequestInit) {
  await ensureDemoSession();
  return fetch(`/api/application/${path}`, { ...init, cache: 'no-store' });
}
