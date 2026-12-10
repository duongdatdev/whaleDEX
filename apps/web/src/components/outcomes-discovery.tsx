'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import type { PredictBoard } from '../lib/predict-live';
import styles from './outcomes-discovery.module.css';

type Board = PredictBoard & { underlying?: 'BTC' | 'ETH' };
type Point = { value: number; observedAt: number };
type View = 'overview' | 'crypto';
type Sort = 'expiry' | 'strike';

const subscribeToUrl = (onChange: () => void) => {
  window.addEventListener('popstate', onChange);
  return () => window.removeEventListener('popstate', onChange);
};

const getSearch = () => window.location.search;

function updateUrlParam(key: string, value: string) {
  const params = new URLSearchParams(window.location.search);
  if (value) params.set(key, value);
  else params.delete(key);
  const next = `${window.location.pathname}${params.size ? `?${params}` : ''}${window.location.hash}`;
  window.history.replaceState(window.history.state, '', next);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

type OutcomesDiscoveryProps = {
  boards: PredictBoard[];
  selectedId: string | undefined;
  onTrade: (id: string, side: 'up' | 'down') => void;
  onRefresh: () => void;
  refreshing: boolean;
};

function detailHref(board: PredictBoard, search: string) {
  const current = new URLSearchParams(search);
  const params = new URLSearchParams({
    underlying: board.underlying ?? 'BTC',
    expiry: board.expiryMs.toString(),
    strike: String(board.strike),
    view: current.get('view') === 'crypto' ? 'crypto' : 'overview',
  });
  const asset = current.get('asset');
  const sort = current.get('sort');
  const query = current.get('q');
  if (asset === 'BTC' || asset === 'ETH') params.set('asset', asset);
  if (sort === 'strike') params.set('sort', sort);
  if (query) params.set('q', query.slice(0, 120));
  return `/outcomes/market/${encodeURIComponent(board.id)}?${params}`;
}

const fmt = (value: number) =>
  value.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const payoutX = (value: number) => (value > 0 ? fmt(1 / value) + 'x' : '—');
const quoteKey = (board: PredictBoard) => `${board.id}:${board.strike}`;
const observationTime = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  timeStyle: 'medium',
});

function expiresIn(value: bigint, now: number) {
  const left = Math.max(0, Number(value) - now);
  const hours = Math.floor(left / 3_600_000);
  const minutes = Math.floor((left % 3_600_000) / 60_000);
  const seconds = Math.floor((left % 60_000) / 1000);
  return hours ? hours + ' giờ ' + minutes + ' phút' : minutes + ' phút ' + seconds + ' giây';
}

function expiryLabel(value: bigint) {
  return new Date(Number(value)).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function OddsCanvas({ points }: { points: Point[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const fallback = useRef<HTMLParagraphElement>(null);
  const first = points[0];
  const last = points.at(-1);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !first || !last || first === last) return;
    if (!ctx) {
      if (fallback.current) fallback.current.hidden = false;
      canvas.hidden = true;
      return;
    }
    const box = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(box.width * dpr));
    canvas.height = Math.max(1, Math.round(box.height * dpr));
    ctx.scale(dpr, dpr);
    ctx.strokeStyle = getComputedStyle(canvas).getPropertyValue('--color-primary').trim();
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const elapsed = Math.max(1, last.observedAt - first.observedAt);
    points.forEach((point, i) => {
      const x = ((point.observedAt - first.observedAt) / elapsed) * box.width;
      const y = box.height - (Math.max(0, Math.min(1, point.value)) * (box.height - 8) + 4);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }, [first, last, points]);
  return (
    <div className={styles.chart}>
      <p hidden={points.length > 1} ref={fallback}>
        Đang chờ thêm dữ liệu xác suất trong phiên để vẽ biểu đồ.
      </p>
      {points.length > 1 && (
        <>
          <canvas
            ref={ref}
            role="img"
            aria-label={'Giá Có qua ' + points.length + ' mốc trong phiên'}
          />
          {first && last && (
            <div className={styles.chartTimes}>
              <span>{observationTime.format(first.observedAt)}</span>
              <span>{observationTime.format(last.observedAt)} · UTC+7</span>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function OutcomeRow({
  board,
  side,
  onTrade,
}: {
  board: Board;
  side: 'up' | 'down';
  onTrade: (id: string, side: 'up' | 'down') => void;
}) {
  const symbol = board.underlying ?? 'BTC';
  const value = side === 'up' ? board.up : board.down;
  const pct = Math.max(0, Math.min(100, value * 100));
  return (
    <button
      type="button"
      className={`${styles.oddsRow} ${side === 'up' ? styles.oddsRowUp : styles.oddsRowDown}`}
      onClick={() => onTrade(board.id, side)}
      aria-label={
        side === 'up'
          ? 'Có · ' + symbol + ' trên ' + fmt(board.strike)
          : 'Không · ' + symbol + ' trên ' + fmt(board.strike)
      }
    >
      <span className={styles.oddsSide}>{side === 'up' ? 'Có' : 'Không'}</span>
      <span className={styles.oddsBar} aria-hidden="true">
        <span style={{ width: pct + '%' }} />
      </span>
      <span className={styles.oddsX}>{payoutX(value)}</span>
      <strong>{fmt(value * 100)}¢</strong>
    </button>
  );
}

function OutcomeCard({
  board,
  search,
  now,
  onTrade,
}: {
  board: Board;
  search: string;
  now: number;
  onTrade: (id: string, side: 'up' | 'down') => void;
}) {
  const symbol = board.underlying ?? 'BTC';
  return (
    <article className={styles.card}>
      <div className={styles.cardMeta}>
        <span className={styles.coinChip} aria-hidden="true">
          {symbol.slice(0, 1)}
        </span>
        <span>
          {symbol} · Kết thúc {expiryLabel(board.expiryMs)}
        </span>
      </div>
      <a href={detailHref(board, search)} className={styles.marketTitle}>
        <strong>
          {symbol} trên {fmt(board.strike)} USD?
        </strong>
        <span>Còn {expiresIn(board.expiryMs, now)}</span>
      </a>
      <div className={styles.cardChoices}>
        <OutcomeRow board={board} side="up" onTrade={onTrade} />
        <OutcomeRow board={board} side="down" onTrade={onTrade} />
      </div>
      <p className={styles.cardFoot}>Mốc tham chiếu {fmt(board.referencePrice)} USD</p>
      <a href={detailHref(board, search)} className={styles.cardDetail}>
        Chi tiết thị trường →
      </a>
    </article>
  );
}

export function OutcomesDiscovery({
  boards,
  selectedId,
  onTrade,
  onRefresh,
  refreshing,
}: OutcomesDiscoveryProps) {
  const [now, setNow] = useState(() => Date.now());
  const [history, setHistory] = useState<Record<string, Point[]>>({});
  const search = useSyncExternalStore(subscribeToUrl, getSearch, () => '');
  const params = new URLSearchParams(search);
  const view: View = params.get('view') === 'crypto' ? 'crypto' : 'overview';
  const assetFilter = ['BTC', 'ETH'].includes(params.get('asset') ?? '')
    ? (params.get('asset') as 'BTC' | 'ETH')
    : 'all';
  const query = params.get('q') ?? '';
  const sort: Sort = params.get('sort') === 'strike' ? 'strike' : 'expiry';
  const sorted = useMemo(
    () =>
      [...boards].sort((a, b) =>
        sort === 'expiry'
          ? Number(a.expiryMs - b.expiryMs)
          : a.strike - b.strike || Number(a.expiryMs - b.expiryMs),
      ),
    [boards, sort],
  );
  const visible = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('vi');
    return sorted.filter((board) => {
      const symbol = (board as Board).underlying ?? 'BTC';
      const matchesAsset = assetFilter === 'all' || symbol === assetFilter;
      const text = [symbol, fmt(board.strike), String(board.strike), expiryLabel(board.expiryMs)]
        .join(' ')
        .toLocaleLowerCase('vi');
      return matchesAsset && (!normalized || text.includes(normalized));
    });
  }, [assetFilter, query, sorted]);
  const featured = visible.find((board) => board.id === selectedId) ?? visible[0] ?? sorted[0];
  const remaining = visible.filter((board) => board.id !== featured?.id);
  const rest = remaining.slice(0, 4);
  const upcoming = [...remaining].sort((a, b) => Number(a.expiryMs - b.expiryMs)).slice(0, 5);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const observedAt = Date.now();
      setHistory((current) => {
        const active = new Set(boards.map(quoteKey));
        const next = Object.fromEntries(Object.entries(current).filter(([id]) => active.has(id)));
        let changed = Object.keys(next).length !== Object.keys(current).length;
        for (const board of boards) {
          const key = quoteKey(board);
          const points = next[key] ?? [];
          if (
            Number.isFinite(board.up) &&
            board.up >= 0 &&
            board.up <= 1 &&
            points.at(-1)?.observedAt !== observedAt
          ) {
            next[key] = [...points, { value: board.up, observedAt }].slice(-24);
            changed = true;
          }
        }
        return changed ? next : current;
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [boards]);

  const assetList = boards as Board[];
  const asset = (featured as Board | undefined)?.underlying ?? 'BTC';

  const filterChoices = ['BTC', 'ETH'].filter((symbol) =>
    assetList.some(
      (board) => board.underlying === symbol || (symbol === 'BTC' && !board.underlying),
    ),
  ) as Array<'BTC' | 'ETH'>;

  return (
    <section
      id="predict-markets"
      className={styles.page}
      aria-label="Khám phá thị trường"
      tabIndex={-1}
    >
      {boards.length === 0 ? (
        <section className={styles.empty} aria-live="polite">
          <h2>Chưa có thị trường đang mở</h2>
          <p>Bảng Predict chưa trả về hợp đồng còn thời hạn nhận lệnh. Hãy tải lại để kiểm tra.</p>
          <button
            type="button"
            className={styles.secondary}
            onClick={onRefresh}
            disabled={refreshing}
          >
            Tải lại thị trường
          </button>
        </section>
      ) : featured ? (
        <>
          <div className={styles.toolbar}>
            <nav className={styles.views} aria-label="Chế độ khám phá">
              <button
                type="button"
                aria-pressed={view === 'overview'}
                onClick={() => updateUrlParam('view', '')}
              >
                Tổng quan
              </button>
              <button
                type="button"
                aria-pressed={view === 'crypto'}
                onClick={() => updateUrlParam('view', 'crypto')}
              >
                Crypto
              </button>
            </nav>
            <div className={styles.headerActions}>
              <Link className={styles.secondary} href="/outcomes/watchlist">
                Theo dõi
              </Link>
              <Link className={styles.secondary} href="/outcomes/portfolio">
                Kết quả của tôi
              </Link>
              <button
                type="button"
                className={styles.secondary}
                onClick={onRefresh}
                disabled={refreshing}
              >
                {refreshing ? 'Đang cập nhật…' : 'Làm mới'}
              </button>
            </div>
          </div>
          <nav className={styles.filters} aria-label="Danh mục thị trường">
            <button
              type="button"
              className={assetFilter === 'all' ? styles.activeFilter : styles.filterButton}
              aria-pressed={assetFilter === 'all'}
              onClick={() => updateUrlParam('asset', '')}
            >
              Tất cả <span className={styles.chipCount}>{boards.length}</span>
            </button>
            {filterChoices.map((symbol) => {
              const count = assetList.filter(
                (board) => board.underlying === symbol || (symbol === 'BTC' && !board.underlying),
              ).length;
              return (
                <button
                  type="button"
                  key={symbol}
                  className={assetFilter === symbol ? styles.activeFilter : styles.filterButton}
                  aria-pressed={assetFilter === symbol}
                  onClick={() => updateUrlParam('asset', symbol)}
                >
                  {symbol} <span className={styles.chipCount}>{count}</span>
                </button>
              );
            })}
            <label className={styles.search}>
              <span className={styles.visuallyHidden}>Tìm thị trường</span>
              <input
                type="search"
                aria-label="Tìm thị trường"
                placeholder="Tìm thị trường"
                value={query}
                onChange={(event) => updateUrlParam('q', event.currentTarget.value)}
              />
            </label>
            <label className={styles.sortControl}>
              <span>Sắp xếp</span>
              <select
                aria-label="Sắp xếp thị trường"
                value={sort}
                onChange={(event) => updateUrlParam('sort', event.currentTarget.value)}
              >
                <option value="expiry">Sắp kết thúc</option>
                <option value="strike">Mốc giá</option>
              </select>
            </label>
            <span className={styles.filterCount}>{visible.length} thị trường đang mở</span>
          </nav>

          {visible.length === 0 ? (
            <p className={styles.noResults} role="status">
              Không có thị trường đang mở khớp với tìm kiếm này.
            </p>
          ) : (
            <>
              {view === 'overview' ? (
                <div className={styles.layout}>
                  <section className={styles.featured} aria-label="Thị trường nổi bật">
                    <div className={styles.meta}>
                      <span className={styles.liveMark} aria-hidden="true" />
                      ĐANG MỞ / {asset} / KẾT THÚC {expiryLabel(featured.expiryMs)}
                      <span>Còn {expiresIn(featured.expiryMs, now)}</span>
                    </div>
                    <a
                      href={detailHref(featured, search)}
                      className={styles.question}
                      aria-label={'Chi tiết: ' + asset + ' trên ' + fmt(featured.strike)}
                    >
                      {asset} trên {fmt(featured.strike)} USD vào lúc quyết toán?
                    </a>
                    <p className={styles.reference}>
                      Mốc tham chiếu hiện tại: {fmt(featured.referencePrice)} USD
                    </p>
                    <div className={styles.odds}>
                      <button
                        type="button"
                        className={styles.up}
                        onClick={() => onTrade(featured.id, 'up')}
                      >
                        <span>Có · trên mốc</span>
                        <strong>{fmt(featured.up * 100)}¢</strong>
                      </button>
                      <button
                        type="button"
                        className={styles.down}
                        onClick={() => onTrade(featured.id, 'down')}
                      >
                        <span>Không · dưới hoặc bằng</span>
                        <strong>{fmt(featured.down * 100)}¢</strong>
                      </button>
                    </div>
                    <div className={styles.chartTitle}>
                      <h2>Giá Có trong phiên</h2>
                      <span>Giá hiện tại · DUSDC</span>
                    </div>
                    <OddsCanvas points={history[quoteKey(featured)] ?? []} />
                    <p className={styles.disclosure}>
                      Mỗi hợp đồng thắng trả 1 DUSDC. Tài sản trên Sui Testnet không có giá trị
                      thật.
                    </p>
                  </section>

                  {upcoming.length > 0 && (
                    <aside className={styles.side} aria-labelledby="upcoming-title">
                      <div className={styles.sectionTitle}>
                        <div>
                          <p className={styles.kicker}>THEO THỜI GIAN</p>
                          <h2 id="upcoming-title">Các kỳ hạn kế tiếp</h2>
                        </div>
                        <span>{upcoming.length}</span>
                      </div>
                      {upcoming.map((board) => {
                        const symbol = (board as Board).underlying ?? 'BTC';
                        return (
                          <article className={styles.row} key={board.id}>
                            <a href={detailHref(board, search)} className={styles.marketTitle}>
                              <span>
                                {symbol} · {expiryLabel(board.expiryMs)}
                              </span>
                              <strong>
                                {symbol} trên {fmt(board.strike)} USD?
                              </strong>
                            </a>
                            <small>Còn {expiresIn(board.expiryMs, now)}</small>
                            <div className={styles.rowChoices}>
                              <button
                                type="button"
                                onClick={() => onTrade(board.id, 'up')}
                                aria-label={'Có · ' + symbol + ' trên ' + fmt(board.strike)}
                              >
                                Có <b>{fmt(board.up * 100)}¢</b>
                              </button>
                              <button
                                type="button"
                                onClick={() => onTrade(board.id, 'down')}
                                aria-label={'Không · ' + symbol + ' trên ' + fmt(board.strike)}
                              >
                                Không <b>{fmt(board.down * 100)}¢</b>
                              </button>
                            </div>
                          </article>
                        );
                      })}
                      <p className={styles.sideNote}>
                        Giá và thời hạn lấy từ các bảng Predict đang hoạt động.
                      </p>
                    </aside>
                  )}

                  {rest.length > 0 && (
                    <section className={styles.more} aria-labelledby="more-title">
                      <div className={styles.sectionTitle}>
                        <div>
                          <p className={styles.kicker}>LỰA CHỌN TIẾP THEO</p>
                          <h2 id="more-title">Xem các kỳ hạn khác</h2>
                        </div>
                        <span>{rest.length} thị trường</span>
                      </div>
                      <div className={styles.cards}>
                        {rest.map((board) => (
                          <OutcomeCard
                            key={board.id}
                            board={board as Board}
                            search={search}
                            now={now}
                            onTrade={onTrade}
                          />
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              ) : (
                <section className={styles.catalog} aria-labelledby="crypto-title">
                  <div className={styles.sectionTitle}>
                    <div>
                      <h2 id="crypto-title">Thị trường Crypto đang mở</h2>
                    </div>
                  </div>
                  <div className={styles.cards}>
                    {visible.map((board) => (
                      <OutcomeCard
                        key={board.id}
                        board={board as Board}
                        search={search}
                        now={now}
                        onTrade={onTrade}
                      />
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </>
      ) : null}
    </section>
  );
}
