'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { z } from 'zod';
import { applicationRequest } from './application-client';

export function useSandbox<T>(path: string, schema: z.ZodType<T>) {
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
        const response = await applicationRequest(path + action, {
          method: action ? 'POST' : 'GET',
          headers: body ? { 'Content-Type': 'application/json' } : undefined,
          body: body ? JSON.stringify(body) : undefined,
        });
        if (!response.ok)
          throw new Error(
            response.status === 409
              ? 'Thao tác không còn hợp lệ. Tải lại dữ liệu rồi thử lại.'
              : 'Không tải được dữ liệu sandbox. Hãy thử lại.',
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
    [path, schema],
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
