'use client';

import { useState, useMemo, useEffect, useCallback } from 'react';

export interface UsePaginationResult<T> {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  startIndex: number;
  paginatedItems: T[];
  setPage: (nextPage: number) => void;
  setPageSize: (nextSize: number) => void;
}

/**
 * هوك ترقيم عملي وخفيف للقوائم والجداول (Client-side Pagination):
 * - يضبط الصفحة تلقائياً ضمن الحدود عند تغير حجم القائمة أو الفلاتر
 * - يعيد الترقيم للصفحة 1 تلقائياً عند تغير أي من قيم resetDeps
 */
export function usePagination<T>(
  items: T[],
  defaultPageSize = 15,
  resetDeps: readonly unknown[] = []
): UsePaginationResult<T> {
  const [page, setPageState] = useState<number>(1);
  const [pageSize, setPageSizeState] = useState<number>(defaultPageSize);

  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / Math.max(1, pageSize)));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIndex = (safePage - 1) * pageSize;

  // إعادة الصفحة إلى 1 عند تغير معايير البحث أو الفلترة
  const resetKey = resetDeps.map((dep) => String(dep ?? '')).join('\u0001');
  useEffect(() => {
    setPageState(1);
  }, [resetKey]);

  // مزامنة الحالة عند تقلّص عدد الصفحات (مثلاً بعد حذف آخر عنصر في الصفحة الأخيرة)
  useEffect(() => {
    if (page > totalPages) {
      setPageState(totalPages);
    }
  }, [page, totalPages]);

  const setPage = useCallback(
    (nextPage: number) => {
      setPageState(Math.min(Math.max(1, nextPage), totalPages));
    },
    [totalPages]
  );

  const setPageSize = useCallback((nextSize: number) => {
    const cleanSize = Math.max(1, nextSize);
    setPageSizeState(cleanSize);
    setPageState(1);
  }, []);

  const paginatedItems = useMemo(() => {
    return items.slice(startIndex, startIndex + pageSize);
  }, [items, startIndex, pageSize]);

  return {
    page: safePage,
    pageSize,
    totalItems,
    totalPages,
    startIndex,
    paginatedItems,
    setPage,
    setPageSize,
  };
}
