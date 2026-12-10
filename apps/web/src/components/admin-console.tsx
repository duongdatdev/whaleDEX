'use client';

import { useCurrentAccount } from '@mysten/dapp-kit-react';
import {
  adminConsoleSchema,
  announcementCommandSchema,
  announcementCategorySchema,
  type AdminConsole as ConsoleData,
  type AdminAnnouncement,
  type AnnouncementCommand,
} from '@whaledex/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { z } from 'zod';
import { dAppKit } from '../lib/dapp-kit';
import { ensureDemoSession } from '../lib/application-client';
import styles from './admin-console.module.css';

const adminSession = z.object({ address: z.string(), expiresAt: z.number().int().positive() });
const challenge = z.object({
  nonce: z.string().regex(/^[a-f0-9]{64}$/),
  message: z.string().min(1),
});
const labels = {
  create: 'Tạo nháp',
  edit: 'Sửa nháp',
  publish: 'Xuất bản',
  archive: 'Lưu trữ',
  restore: 'Khôi phục bản nháp',
};
const states = { draft: 'Bản nháp', published: 'Đã xuất bản', archived: 'Đã lưu trữ' };
const time = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

async function request(path: string, signal: AbortSignal, post?: object | true) {
  const response = await fetch(`/api/application/admin/${path}`, {
    method: post === undefined ? 'GET' : 'POST',
    headers: post && post !== true ? { 'Content-Type': 'application/json' } : undefined,
    body: post && post !== true ? JSON.stringify(post) : undefined,
    cache: 'no-store',
    signal,
  });
  return response;
}

export function AdminConsole() {
  const account = useCurrentAccount({ dAppKit });
  return <AdminSession key={account?.address ?? 'signed-out'} account={account} />;
}

function AdminSession({ account }: { account: ReturnType<typeof useCurrentAccount> }) {
  const current = useRef<AbortController | null>(null);
  const [data, setData] = useState<ConsoleData>();
  const [expiresAt, setExpiresAt] = useState<number>();
  const [disabled, setDisabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    current.current = controller;
    async function restore() {
      const response = await request('auth/session', controller.signal);
      if (controller.signal.aborted) return;
      if (response.status === 404) {
        setDisabled(true);
        return;
      }
      if (response.status === 401) {
        setData(undefined);
        setExpiresAt(undefined);
        return;
      }
      if (!response.ok) throw new Error('Không kiểm tra được phiên quản trị.');
      const session = adminSession.parse(await response.json());
      if (session.address !== account?.address) return;
      const snapshot = await request('console', controller.signal);
      if (!snapshot.ok) throw new Error('Không tải được dữ liệu quản trị.');
      const next = adminConsoleSchema.parse(await snapshot.json());
      if (!controller.signal.aborted) {
        setData(next);
        setExpiresAt(session.expiresAt);
      }
    }
    void restore()
      .catch((failure: unknown) => {
        if (!controller.signal.aborted)
          setError(failure instanceof Error ? failure.message : 'Không tải được trang quản trị.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [account?.address, revision]);

  useEffect(() => {
    if (expiresAt === undefined) return;
    const timer = window.setTimeout(
      () => {
        setData(undefined);
        setExpiresAt(undefined);
        setError('Phiên quản trị đã hết hạn. Hãy xác minh lại ví.');
      },
      Math.max(0, expiresAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [expiresAt]);

  function refresh() {
    setLoading(true);
    setError('');
    setRevision((value) => value + 1);
  }

  async function signIn() {
    const signal = current.current?.signal;
    if (!account || !signal || busy) return;
    setBusy(true);
    setError('');
    try {
      await ensureDemoSession();
      const issued = await request('auth/challenge', signal, { address: account.address });
      if (issued.status === 403) throw new Error('Ví này chưa được cấp quyền quản trị.');
      if (issued.status === 429) throw new Error('Quá nhiều yêu cầu. Hãy chờ một phút.');
      if (!issued.ok) throw new Error('Không tạo được yêu cầu xác minh ví.');
      const issuedChallenge = challenge.parse(await issued.json());
      if (signal.aborted) return;
      const { signature } = await dAppKit.signPersonalMessage({
        account,
        message: new TextEncoder().encode(issuedChallenge.message),
      });
      if (signal.aborted) return;
      const verified = await request('auth/verify', signal, {
        nonce: issuedChallenge.nonce,
        signature,
      });
      if (!verified.ok) throw new Error('Không xác minh được chữ ký quản trị. Hãy thử lại.');
      if (!signal.aborted) refresh();
    } catch (failure) {
      if (!signal.aborted)
        setError(failure instanceof Error ? failure.message : 'Không xác minh được ví.');
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function signOut() {
    const signal = current.current?.signal;
    if (!signal || busy) return;
    setBusy(true);
    setError('');
    try {
      if (!(await request('auth/logout', signal, true)).ok) throw new Error('logout');
      if (!signal.aborted) {
        setData(undefined);
        setExpiresAt(undefined);
      }
    } catch {
      if (!signal.aborted) setError('Không kết thúc được phiên quản trị. Hãy thử lại.');
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function submit(command: AnnouncementCommand) {
    const signal = current.current?.signal;
    if (!signal || busy) return false;
    setBusy(true);
    setError('');
    try {
      const result = await request('announcements', signal, command);
      if (result.status === 401) {
        setData(undefined);
        setExpiresAt(undefined);
        throw new Error('Phiên quản trị đã hết hạn hoặc bị thu hồi. Hãy xác minh lại ví.');
      }
      if (result.status === 409)
        throw new Error('Thông báo đã thay đổi hoặc vượt giới hạn. Hãy tải lại danh sách.');
      if (!result.ok) throw new Error('Không lưu được thay đổi.');
      const next = adminConsoleSchema.parse(await result.json());
      if (!signal.aborted) setData(next);
      return !signal.aborted;
    } catch (failure) {
      if (!signal.aborted)
        setError(failure instanceof Error ? failure.message : 'Không lưu được thay đổi.');
      return false;
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  return (
    <>
      {loading && <p role="status">Đang kiểm tra phiên quản trị…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && disabled && <p>Chưa cấu hình ví quản trị cho máy chủ này.</p>}
      {!loading && !disabled && !data && (
        <section className="panel" aria-label="Xác minh quản trị">
          <h2>Xác minh ví quản trị</h2>
          <p>
            {account
              ? 'Ký thông điệp để mở phiên quản trị 15 phút.'
              : 'Kết nối ví Sui được cấp quyền để truy cập.'}
          </p>
          {account && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void signIn()}
            >
              Ký để mở phiên quản trị
            </button>
          )}
          {error && (
            <button type="button" className="btn btn-secondary" onClick={refresh}>
              Kiểm tra lại phiên
            </button>
          )}
        </section>
      )}
      {data && expiresAt !== undefined && (
        <>
          <section className={`panel ${styles.toolbar}`} aria-label="Phiên quản trị">
            <div>
              <p className={styles.address}>{account?.address}</p>
              <p>Phiên hết hạn lúc {time.format(expiresAt)}</p>
            </div>
            <button
              className="btn btn-secondary"
              type="button"
              disabled={busy || loading}
              onClick={refresh}
            >
              Tải lại danh sách
            </button>
            <button
              className="btn btn-secondary"
              type="button"
              disabled={busy || loading}
              onClick={() => void signOut()}
            >
              Đăng xuất quản trị
            </button>
          </section>
          <AnnouncementEditor data={data} busy={busy || loading} submit={submit} />
        </>
      )}
    </>
  );
}

function AnnouncementEditor({
  data,
  busy,
  submit,
}: {
  data: ConsoleData;
  busy: boolean;
  submit: (command: AnnouncementCommand) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState<AdminAnnouncement>();
  const [confirm, setConfirm] = useState<{
    item: AdminAnnouncement;
    action: 'publish' | 'archive' | 'restore';
  }>();
  const [status, setStatus] = useState<AdminAnnouncement['status'] | 'all'>('all');
  const [error, setError] = useState('');
  const visible = data.items.filter((item) => status === 'all' || item.status === status);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    const command = announcementCommandSchema.safeParse(
      editing
        ? { action: 'edit', id: editing.id, version: editing.version, fields }
        : { action: 'create', fields },
    );
    if (!command.success) {
      setError('Nhập tiêu đề, chủ đề, tóm tắt và nội dung hợp lệ.');
      return;
    }
    setError('');
    if (await submit(command.data)) {
      form.reset();
      setEditing(undefined);
    }
  }

  return (
    <div className={styles.workspace}>
      <section className="panel">
        <h2>{editing ? 'Sửa bản nháp' : 'Tạo thông báo'}</h2>
        <form
          className={styles.form}
          key={editing?.id ?? 'create'}
          onSubmit={(event) => void save(event)}
        >
          <label>
            Tiêu đề
            <input name="title" maxLength={120} defaultValue={editing?.title} required />
          </label>
          <label>
            Chủ đề
            <select name="kind" defaultValue={editing?.kind ?? 'Cập nhật'}>
              {announcementCategorySchema.options.map((kind) => (
                <option key={kind}>{kind}</option>
              ))}
            </select>
          </label>
          <label>
            Tóm tắt
            <input name="excerpt" maxLength={240} defaultValue={editing?.excerpt} required />
          </label>
          <label>
            Nội dung
            <textarea name="body" maxLength={4000} rows={7} defaultValue={editing?.body} required />
          </label>
          {error && <p role="alert">{error}</p>}
          <div className={styles.actions}>
            <button className="btn btn-primary" disabled={busy}>
              Lưu bản nháp
            </button>
            {editing && (
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => setEditing(undefined)}
                disabled={busy}
              >
                Hủy sửa
              </button>
            )}
          </div>
        </form>
      </section>
      <section className="panel">
        <h2>Danh sách thông báo</h2>
        <label className={styles.filter}>
          Trạng thái
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value as typeof status)}
          >
            <option value="all">Tất cả</option>
            {Object.entries(states).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {visible.length === 0 && <p>Không có thông báo ở trạng thái này.</p>}
        <ul className={styles.list}>
          {visible.map((item) => {
            const action =
              item.status === 'draft'
                ? 'publish'
                : item.status === 'published'
                  ? 'archive'
                  : 'restore';
            return (
              <li key={item.id}>
                <h3>{item.title}</h3>
                <p>
                  {states[item.status]} · {item.kind}
                </p>
                <p>{item.excerpt}</p>
                <div className={styles.actions}>
                  {item.status === 'draft' && (
                    <button
                      className="btn btn-secondary"
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setEditing(item);
                        setError('');
                      }}
                    >
                      Sửa bản nháp
                    </button>
                  )}
                  <button
                    className="btn btn-secondary"
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirm({ item, action })}
                  >
                    {labels[action]}
                  </button>
                </div>
                {confirm?.item.id === item.id && (
                  <div className={styles.confirm} role="group" aria-label="Xác nhận đổi trạng thái">
                    <p>
                      {labels[confirm.action]} thông báo “{item.title}”?
                    </p>
                    <div className={styles.actions}>
                      <button
                        className="btn btn-primary"
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          void submit({
                            action: confirm.action,
                            id: item.id,
                            version: confirm.item.version,
                          }).then((saved) => {
                            if (saved) {
                              setConfirm(undefined);
                              if (editing?.id === item.id) setEditing(undefined);
                            }
                          });
                        }}
                      >
                        Xác nhận {labels[confirm.action].toLowerCase()}
                      </button>
                      <button
                        className="btn btn-secondary"
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirm(undefined)}
                      >
                        Quay lại
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      <section className={`panel ${styles.audit}`}>
        <h2>Nhật ký thao tác</h2>
        {data.audit.length === 0 ? (
          <p>Chưa ghi nhận thao tác quản trị.</p>
        ) : (
          <ol className={styles.list}>
            {data.audit.map((entry) => (
              <li key={entry.id}>
                <strong>
                  {labels[entry.action]} · {entry.title}
                </strong>{' '}
                <time dateTime={new Date(entry.at).toISOString()}>{time.format(entry.at)}</time>
                <p className={styles.address}>{entry.actor}</p>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
