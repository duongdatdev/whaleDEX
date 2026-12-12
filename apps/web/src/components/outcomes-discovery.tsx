'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { formatPredictPrice } from './predict-price';
import { PredictAssetIcon } from './predict-asset-icon';
import type { PredictBoard } from '../lib/predict-live';
import styles from './outcomes-discovery.module.css';

type Board = PredictBoard & { underlying?: 'BTC' | 'ETH' };
type Point = { up: number; down: number; observedAt: number };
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
  unavailable?: boolean;
  onFeature?: (id: string) => void;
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

function SessionChart({ points }: { points: Point[] }) {
  const first = points[0];
  const last = points.at(-1);
  const elapsed = first && last ? last.observedAt - first.observedAt : 0;
  return (
    <div className={styles.chart}>
      <div className={styles.legend}>
        <span>Giá trong phiên</span>
        <b className={styles.up}>Có</b>
        <b className={styles.down}>Không</b>
      </div>
      <div className={styles.plot}>
        {[100, 75, 50, 25, 0].map((value) => (
          <span key={value} style={{ top: 100 - value + '%' }}>
            {formatPredictPrice(value / 100)}
          </span>
        ))}
        {first && last && elapsed > 0 ? (
          <svg
            viewBox="0 0 400 160"
            preserveAspectRatio="none"
            role="img"
            aria-label={'Giá Có và Không qua ' + points.length + ' mốc trong phiên'}
          >
            {(['up', 'down'] as const).map((side) => (
              <polyline
                key={side}
                className={styles[side]}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
                points={points
                  .map((p) =>
                    [((p.observedAt - first.observedAt) / elapsed) * 400, (1 - p[side]) * 160].join(
                      ',',
                    ),
                  )
                  .join(' ')}
              />
            ))}
          </svg>
        ) : (
          <p>Đang chờ thêm dữ liệu trong phiên</p>
        )}
        {last &&
          (['up', 'down'] as const).map((side) => (
            <i key={side} className={styles[side]} style={{ top: (1 - last[side]) * 100 + '%' }} />
          ))}
      </div>
      <div className={styles.chartTimes}>
        <span>{first && first !== last && observationTime.format(first.observedAt)}</span>
        <span>{last && observationTime.format(last.observedAt)} · UTC+7</span>
      </div>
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
      <strong>{formatPredictPrice(value)}</strong>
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
        <PredictAssetIcon symbol={symbol} size={26} />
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
  unavailable = false,
  onFeature,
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
  const upcoming = [...remaining].sort((a, b) => Number(a.expiryMs - b.expiryMs)).slice(0, 5);
  const rest = remaining.filter((board) => !upcoming.includes(board));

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
            Number.isFinite(board.down) &&
            board.down >= 0 &&
            board.down <= 1 &&
            Number.isFinite(board.up) &&
            board.up >= 0 &&
            board.up <= 1 &&
            points.at(-1)?.observedAt !== observedAt
          ) {
            next[key] = [...points, { up: board.up, down: board.down, observedAt }].slice(-24);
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
            {refreshing ? 'Đang tải…' : 'Làm mới'}
          </button>
        </div>
      </div>
      {boards.length === 0 ? (
        unavailable ? null : (
          <section className={styles.empty} aria-live="polite">
            <h2>Chưa có thị trường đang mở</h2>
            <p>
              Bảng Predict chưa trả về hợp đồng còn thời hạn nhận lệnh. Hãy tải lại để kiểm tra.
            </p>
          </section>
        )
      ) : featured ? (
        <>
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
                  <PredictAssetIcon symbol={symbol} size={17} /> {symbol}{' '}
                  <span className={styles.chipCount}>{count}</span>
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
              <span className={styles.visuallyHidden}>Sắp xếp</span>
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
                <>
                  {onFeature && visible.length > 1 && (
                    <nav aria-label="Chuyển thị trường nổi bật" className={styles.ticker}>
                      {visible.map((board) => (
                        <button
                          key={board.id}
                          type="button"
                          aria-pressed={board.id === featured.id}
                          onClick={() => onFeature(board.id)}
                        >
                          <span>
                            <span className={styles.visuallyHidden}>Xem </span>
                            <PredictAssetIcon symbol={board.underlying ?? 'BTC'} size={16} />
                            {board.underlying ?? 'BTC'} trên {fmt(board.strike)} USD
                          </span>
                          <small>{expiryLabel(board.expiryMs)}</small>
                          <strong>Có {formatPredictPrice(board.up)}</strong>
                        </button>
                      ))}
                    </nav>
                  )}
                  <div className={styles.layout}>
                    <section className={styles.featured} aria-label="Thị trường nổi bật">
                      <div className={styles.meta}>
                        <PredictAssetIcon symbol={asset} size={26} />
                        {asset} · Kết thúc {expiryLabel(featured.expiryMs)} (UTC+7)
                        <span>Còn {expiresIn(featured.expiryMs, now)}</span>
                      </div>
                      <a
                        href={detailHref(featured, search)}
                        className={styles.question}
                        aria-label={'Chi tiết: ' + asset + ' trên ' + fmt(featured.strike)}
                      >
                        {asset} trên {fmt(featured.strike)} USD khi quyết toán?
                      </a>
                      <p className={styles.reference}>
                        Giá tham chiếu: {fmt(featured.referencePrice)} USD
                      </p>
                      <div className={styles.comparison}>
                        <div className={styles.odds}>
                          <div className={styles.columns}>
                            <span>Kết quả</span>
                            <span>Trả thưởng</span>
                            <span>Giá</span>
                          </div>
                          <button
                            type="button"
                            className={styles.up}
                            onClick={() => onTrade(featured.id, 'up')}
                          >
                            <span>Có · trên mốc</span>
                            <small>{payoutX(featured.up)}</small>
                            <strong>{formatPredictPrice(featured.up)}</strong>
                          </button>
                          <button
                            type="button"
                            className={styles.down}
                            onClick={() => onTrade(featured.id, 'down')}
                          >
                            <span>Không · dưới hoặc bằng</span>
                            <small>{payoutX(featured.down)}</small>
                            <strong>{formatPredictPrice(featured.down)}</strong>
                          </button>
                        </div>
                        <SessionChart points={history[quoteKey(featured)] ?? []} />
                      </div>
                      <p className={styles.disclosure}>
                        Hợp đồng thắng trả 1 DUSDC. Hệ số trả thưởng tính theo giá hiển thị, chưa
                        gồm phí.
                      </p>
                    </section>

                    {upcoming.length > 0 && (
                      <aside className={styles.side} aria-labelledby="upcoming-title" tabIndex={0}>
                        <div className={styles.sectionTitle}>
                          <div>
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
                                  <PredictAssetIcon symbol={symbol} size={18} /> {symbol} ·{' '}
                                  {expiryLabel(board.expiryMs)}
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
                                  Có <b>{formatPredictPrice(board.up)}</b>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onTrade(board.id, 'down')}
                                  aria-label={'Không · ' + symbol + ' trên ' + fmt(board.strike)}
                                >
                                  Không <b>{formatPredictPrice(board.down)}</b>
                                </button>
                              </div>
                            </article>
                          );
                        })}
                      </aside>
                    )}

                    {rest.length > 0 && (
                      <section className={styles.more} aria-labelledby="more-title">
                        <div className={styles.sectionTitle}>
                          <div>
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
                </>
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
