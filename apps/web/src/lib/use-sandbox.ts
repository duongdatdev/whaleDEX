'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { z } from 'zod';
import { applicationRequest } from './application-client';

export function useSandbox<T>(path: string, schema: z.ZodType<T>, address?: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(true);
  const active = useRef(true);
  const sequence = useRef(0);
  const request = useCallback(
    async (action = '', body?: unknown) => {
      const current = ++sequence.current;
      setPending(true);
      try {
        const init = {
          method: action ? 'POST' : 'GET',
          headers: body ? { 'Content-Type': 'application/json' } : undefined,
          body: body ? JSON.stringify(body) : undefined,
        };
        const response = address
          ? await fetch(
              '/api/application/' + path + action + '?address=' + encodeURIComponent(address),
              {
                ...init,
                cache: 'no-store',
              },
            )
          : await applicationRequest(path + action, init);
        if (!response.ok)
          throw new Error(
            response.status === 409
              ? 'Thao tác không còn hợp lệ. Tải lại dữ liệu rồi thử lại.'
              : response.status === 401 || response.status === 403
                ? 'Phiên ví không hợp lệ. Tải lại trang rồi xác minh đúng ví.'
                : 'Không tải được dữ liệu. Hãy thử lại.',
          );
        const result = schema.parse(await response.json());
        if (active.current && current === sequence.current) {
          setData(result);
          setError('');
        }
        return result;
      } catch (error) {
        if (active.current && current === sequence.current) setError((error as Error).message);
        return undefined;
      } finally {
        if (active.current && current === sequence.current) setPending(false);
      }
    },
    [path, schema, address],
  );
  useEffect(() => {
    active.current = true;
    queueMicrotask(() => {
      if (active.current) void request();
    });
    return () => {
      active.current = false;
    };
  }, [request]);
  return { data, error, pending, request };
}
