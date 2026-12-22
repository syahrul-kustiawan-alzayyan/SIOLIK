"use client";

import { useCallback, useId, useMemo } from "react";
import { Icon } from "./Icon";

type PaginationProps = {
  total: number;
  page: number;
  pageSize: number;
  onChange: (page: number, pageSize: number) => void;
  className?: string;
};

export function Pagination({
  total,
  page,
  pageSize,
  onChange,
  className,
}: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.max(1, Math.min(page, totalPages));
  const pageSizeId = useId();
  const start = (currentPage - 1) * pageSize + 1;
  const end = Math.min(currentPage * pageSize, total);
  const hasPrev = currentPage > 1;
  const hasNext = currentPage < totalPages;

  const pageNumbers = useMemo(() => {
    const pages: (number | string)[] = [];
    const maxVisible = 5;
    const half = Math.floor(maxVisible / 2);

    let startPage = Math.max(1, currentPage - half);
    let endPage = Math.min(totalPages, currentPage + half);

    if (startPage === 1) {
      endPage = Math.min(totalPages, maxVisible);
    }
    if (endPage === totalPages) {
      startPage = Math.max(1, totalPages - maxVisible + 1);
    }

    if (startPage > 1) {
      pages.push(1);
      if (startPage > 2) pages.push("...");
    }

    for (let i = startPage; i <= endPage; i++) {
      pages.push(i);
    }

    if (endPage < totalPages) {
      if (endPage < totalPages - 1) pages.push("...");
      pages.push(totalPages);
    }

    return pages;
  }, [currentPage, totalPages]);

  const changePage = useCallback(
    (nextPage: number | string) => {
      if (typeof nextPage === "string") return;
      if (nextPage < 1 || nextPage > totalPages) return;
      onChange(nextPage, pageSize);
    },
    [totalPages, pageSize, onChange]
  );

  const changePageSize = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      const nextSize = Number(e.target.value);
      onChange(1, nextSize);
    },
    [onChange]
  );

  const sizeOptions = useMemo(
    () => Array.from(new Set([10, 25, 50, pageSize])).sort((a, b) => a - b),
    [pageSize]
  );

  return (
    <nav className={`pagination ${className || ""}`} aria-label="Pagination">
      <div className="pagination-info">
        Menampilkan {total === 0 ? 0 : start}–{end} dari {total} data
      </div>

      <div className="pagination-per-page">
        <label htmlFor={pageSizeId} className="visually-hidden">
          Data per halaman
        </label>
        <select
          id={pageSizeId}
          value={pageSize}
          onChange={changePageSize}
          aria-label="Data per halaman"
        >
          {sizeOptions.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
      </div>

      <div className="pagination-controls">
        <button
          type="button"
          className="pagination-btn"
          onClick={() => changePage(currentPage - 1)}
          disabled={!hasPrev}
          aria-label="Halaman sebelumnya"
        >
          <Icon name="chevron" size={12} />
        </button>

        {pageNumbers.map((p) => {
          if (p === "...") {
            return (
              <button
                key="dots"
                type="button"
                className="pagination-btn dots"
                disabled
              >
                …
              </button>
            );
          }
          return (
            <button
              key={p}
              type="button"
              className={`pagination-btn ${p === currentPage ? "active" : ""}`}
              onClick={() => changePage(p)}
              aria-label={`Halaman ${p}`}
              aria-current={p === currentPage ? "page" : undefined}
            >
              {p}
            </button>
          );
        })}

        <button
          type="button"
          className="pagination-btn"
          onClick={() => changePage(currentPage + 1)}
          disabled={!hasNext}
          aria-label="Halaman selanjutnya"
        >
          <Icon name="chevron" size={12} />
        </button>
      </div>
    </nav>
  );
}
