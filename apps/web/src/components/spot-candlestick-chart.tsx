'use client';

import { useEffect, useRef, useState } from 'react';
import type { SpotCandle } from '../lib/spot-market-data';

export const spotNumber = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 6 });
const date = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});
const dateTime = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});
const clock = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});

export function SpotCandlestickChart({
  candles,
  lastTradeId,
  demo = false,
  baseSymbol = 'SUI',
  quoteSymbol = 'DBUSDC',
}: {
  candles: SpotCandle[];
  lastTradeId?: string;
  demo?: boolean;
  baseSymbol?: string;
  quoteSymbol?: string;
}) {
  const plot = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 680, height: 360 });
  const [activeTime, setActiveTime] = useState<number>();

  useEffect(() => {
    const element = plot.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const { width, height } = size;
  const visible = candles.slice(-Math.max(18, Math.floor(width / 6)));
  const last = visible.at(-1)!;
  const selected = visible.find((candle) => candle.time === activeTime) ?? last;
  const left = 8;
  const right = Math.max(left + 1, width - 58);
  const gridTop = 14;
  const priceBottom = height - 90;
  const volumeBottom = height - 27;
  const min = Math.min(...visible.map((candle) => candle.low));
  const max = Math.max(...visible.map((candle) => candle.high));
  const pad = Math.max((max - min) * 0.08, max * 0.002);
  const y = (price: number) =>
    gridTop + ((max + pad - price) / (max - min + 2 * pad)) * (priceBottom - gridTop);
  const slot = (right - left) / Math.max(visible.length, 12);
  const x = (index: number) => left + slot * (index + 0.5);
  const body = Math.min(10, slot * 0.68);
  const maxVolume = Math.max(...visible.map((candle) => candle.volume), Number.EPSILON);
  const intraday = demo || date.format(visible[0]!.time) === date.format(last.time);
  const tickCount = Math.min(visible.length, width < 480 ? 3 : 6);
  const ticks = Array.from({ length: tickCount }, (_, i) =>
    Math.round((i * (visible.length - 1)) / Math.max(1, tickCount - 1)),
  );

  return (
    <figure className="spot-candles">
      <figcaption className="spot-ohlcv">
        <time dateTime={new Date(selected.time).toISOString()}>
          {dateTime.format(selected.time)}
        </time>
        {(
          [
            ['O', 'Giá mở cửa', selected.open],
            ['H', 'Giá cao nhất', selected.high],
            ['L', 'Giá thấp nhất', selected.low],
            ['C', 'Giá đóng cửa', selected.close],
            ['Vol', `Khối lượng ${baseSymbol}`, selected.volume],
          ] as const
        ).map(([label, name, value]) => (
          <span key={label}>
            <abbr title={name}>{label}</abbr> <strong>{spotNumber.format(value)}</strong>
          </span>
        ))}
      </figcaption>
      <svg
        ref={plot}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={
          demo
            ? `Giá OHLC ${baseSymbol}/${quoteSymbol} và khối lượng ${baseSymbol} giả lập. Giờ mô phỏng UTC+7.`
            : `Giá OHLC ${baseSymbol}/${quoteSymbol} và khối lượng ${baseSymbol} của các kỳ có giao dịch. Giờ Việt Nam.`
        }
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          const i = visible.indexOf(selected) + (event.key === 'ArrowLeft' ? -1 : 1);
          const next = visible[Math.max(0, Math.min(i, visible.length - 1))]!;
          setActiveTime(next.time);
        }}
        onBlur={() => setActiveTime(undefined)}
        onPointerLeave={() => setActiveTime(undefined)}
        onPointerMove={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect();
          const index = Math.floor((event.clientX - bounds.left - left) / slot);
          setActiveTime(visible[index]?.time);
        }}
      >
        {[0, 1, 2, 3, 4].map((line) => {
          const price = max + pad - ((max - min + 2 * pad) * line) / 4;
          return (
            <g key={line}>
              <line className="spot-chart-grid" x1={left} x2={right} y1={y(price)} y2={y(price)} />
              {Math.abs(y(price) - y(last.close)) > 14 && (
                <text x={right + 6} y={y(price) + 4}>
                  {spotNumber.format(price)}
                </text>
              )}
            </g>
          );
        })}
        <line
          className="spot-chart-grid"
          x1={left}
          x2={right}
          y1={priceBottom + 10}
          y2={priceBottom + 10}
        />
        <line
          className="spot-chart-grid"
          x1={left}
          x2={right}
          y1={volumeBottom}
          y2={volumeBottom}
        />
        {ticks.map((i) => (
          <g key={i}>
            <line className="spot-chart-grid" x1={x(i)} x2={x(i)} y1={gridTop} y2={volumeBottom} />
            <text x={Math.max(31, Math.min(x(i), right - 27))} y={height - 8} textAnchor="middle">
              {intraday ? clock.format(visible[i]!.time) : date.format(visible[i]!.time)}
            </text>
          </g>
        ))}
        {activeTime !== undefined && (
          <line
            className="spot-chart-crosshair"
            x1={x(visible.indexOf(selected))}
            x2={x(visible.indexOf(selected))}
            y1={gridTop}
            y2={volumeBottom}
          />
        )}
        {visible.map((candle, index) => {
          const volume = (candle.volume / maxVolume) * (volumeBottom - priceBottom - 20);
          return (
            <g
              className={candle.close >= candle.open ? 'spot-candle-up' : 'spot-candle-down'}
              key={candle.time}
            >
              <line x1={x(index)} x2={x(index)} y1={y(candle.high)} y2={y(candle.low)} />
              <rect
                x={x(index) - body / 2}
                y={Math.min(y(candle.open), y(candle.close))}
                width={body}
                height={Math.max(1, Math.abs(y(candle.close) - y(candle.open)))}
              />
              <rect
                className="spot-chart-volume"
                x={x(index) - body / 2}
                y={volumeBottom - volume}
                width={body}
                height={volume}
              />
            </g>
          );
        })}
        <line
          className="spot-chart-crosshair"
          x1={left}
          x2={right}
          y1={y(last.close)}
          y2={y(last.close)}
        />
        <g
          key={lastTradeId}
          className={last.close >= last.open ? 'spot-candle-up' : 'spot-candle-down'}
        >
          <rect
            className="spot-last-price"
            x={right}
            y={y(last.close) - 8}
            width={57}
            height={16}
            rx={3}
          />
          <text
            className="spot-last-price-label"
            x={right + 28}
            y={y(last.close) + 3.5}
            textAnchor="middle"
          >
            {spotNumber.format(last.close)}
          </text>
        </g>
      </svg>
    </figure>
  );
}
