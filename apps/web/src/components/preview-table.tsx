'use client';

import { useState } from 'react';
import type { productPreviews } from '../lib/product-previews';
import { PreviewAction } from './preview-action';

export function PreviewTable({ product }: { product: (typeof productPreviews)[number] }) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const rows = product.rows.filter(({ cells }) =>
    cells.join(' ').toLocaleLowerCase('vi').includes(query.trim().toLocaleLowerCase('vi')),
  );
  const detail = rows.find(({ cells }) => cells[0] === selected);
  return (
    <section className="preview-panel" aria-label={product.title}>
      <label className="preview-search">
        Tìm trong {product.title.toLocaleLowerCase('vi')}
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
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
      {rows.length === 0 && <p role="status">Không tìm thấy kết quả.</p>}
      {detail && (
        <aside aria-live="polite">
          <h2>{detail.cells[0]}</h2>
          <p>{detail.detail}</p>
          <PreviewAction key={selected} section={product.slug} subject={selected} />
        </aside>
      )}
    </section>
  );
}
