'use client';

import { useState } from 'react';
import type { productPreviews } from '../lib/product-previews';
import { PreviewAction } from './preview-action';
import Link from 'next/link';
import styles from './product-desk.module.css';

export function PreviewTable({ product }: { product: (typeof productPreviews)[number] }) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const [filter, setFilter] = useState('');
  const layout = product.presentation;
  if (!layout) return null;
  const categories =
    layout.filterIndex < 0
      ? []
      : [...new Set(product.rows.map(({ cells }) => cells[layout.filterIndex]!))];
  const rows = product.rows.filter(
    ({ cells }) =>
      (!filter || cells[layout.filterIndex] === filter) &&
      cells.join(' ').toLocaleLowerCase('vi').includes(query.trim().toLocaleLowerCase('vi')),
  );
  const detail = rows.find(({ cells }) => cells[0] === selected);
  return (
    <>
      <section className={styles.metricStrip} aria-label="Tổng quan mô phỏng">
        <dl className={styles.metrics}>
          {layout.metrics.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="preview-panel" aria-label={product.title}>
        <div className={styles.heading}>
          <h2>{layout.heading}</h2>
          {product.slug === 'leaderboard' && <Link href="/points">Điểm theo kỳ</Link>}
          {product.slug === 'explorer' && (
            <a href="https://suiscan.xyz/testnet/home">Mở explorer Sui Testnet</a>
          )}
        </div>
        <div className={styles.toolbar}>
          <label className="preview-search">
            Tìm trong {product.title.toLocaleLowerCase('vi')}
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          {categories.length > 1 && (
            <label className="preview-search">
              {product.columns[layout.filterIndex]}
              <select value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="">Tất cả</option>
                {categories.map((category) => (
                  <option key={category}>{category}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        {layout.view === 'articles' ? (
          <div className={styles.news}>
            {rows.map(({ cells, detail }) => (
              <details key={cells[0]}>
                <summary>
                  <small>{cells[1]}</small>
                  {cells[0]}
                </summary>
                <p>{detail}</p>
              </details>
            ))}
          </div>
        ) : layout.view === 'cards' ? (
          <div className={styles.cards}>
            {rows.map(({ cells }) => (
              <article key={cells[0]}>
                <h3>{cells[0]}</h3>
                <dl>
                  {cells.slice(1).map((cell, i) => (
                    <div key={i}>
                      <dt>{product.columns[i + 1]}</dt>
                      <dd>{cell}</dd>
                    </div>
                  ))}
                </dl>
                <button
                  aria-label={'Chi tiết ' + cells[0]}
                  aria-expanded={selected === cells[0]}
                  onClick={() => setSelected(selected === cells[0] ? '' : cells[0]!)}
                >
                  Chi tiết
                </button>
              </article>
            ))}
          </div>
        ) : (
          <div className="preview-table-scroll">
            <table>
              <caption>Dữ liệu mô phỏng</caption>
              <thead>
                <tr>
                  {product.columns.map((column) => (
                    <th key={column} scope="col">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ cells }) => (
                  <tr key={cells[0]}>
                    {cells.map((cell, i) => (
                      <td key={i}>
                        {i === 0 ? (
                          <button
                            type="button"
                            aria-expanded={selected === cell}
                            onClick={() => setSelected(selected === cell ? '' : cell)}
                          >
                            {cell}
                          </button>
                        ) : (
                          cell
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rows.length === 0 && <p role="status">Không tìm thấy kết quả.</p>}
        {detail && (
          <aside aria-live="polite">
            <h2>{detail.cells[0]}</h2>
            <p>{detail.detail}</p>
            <PreviewAction key={selected} section={product.slug} subject={selected} />
          </aside>
        )}
      </section>
    </>
  );
}
