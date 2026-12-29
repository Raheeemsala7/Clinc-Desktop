'use client';

import React, { useTransition } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { useAppLocale } from '@/shared/hooks/use-app-locale';

export function getVisiblePages(
  page: number,
  totalPages: number
): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  if (page > 3) pages.push('ellipsis');
  const start = Math.max(2, page - 1);
  const end = Math.min(totalPages - 1, page + 1);
  for (let i = start; i <= end; i++) {
    pages.push(i);
  }
  if (page < totalPages - 2) pages.push('ellipsis');
  pages.push(totalPages);
  return pages;
}

export interface PaginationBarProps {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages?: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange?: (nextSize: number) => void;
  pageSizeOptions?: number[];
  itemLabelAr?: string;
  itemLabelEn?: string;
  hideIfSinglePage?: boolean;
  compact?: boolean;
  className?: string;
}

/**
 * شريط ترقيم الصفحات للقوائم والجداول (Client-side Pagination)
 * لا يعتمد على useSearchParams فيصلح للاستخدام داخل أي مكوّن أو نافذة منبثقة بدون Suspense.
 */
export function PaginationBar({
  page,
  pageSize,
  totalItems,
  totalPages: totalPagesProp,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions,
  itemLabelAr,
  itemLabelEn,
  hideIfSinglePage = false,
  compact = false,
  className = '',
}: PaginationBarProps) {
  const { isAr, dir, tr } = useAppLocale();

  const safePageSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, totalPagesProp ?? Math.ceil(totalItems / safePageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);

  if (totalItems === 0) return null;
  if (hideIfSinglePage && totalPages <= 1) {
    const minOption = pageSizeOptions?.length ? Math.min(...pageSizeOptions) : safePageSize;
    if (!onPageSizeChange || totalItems <= minOption) {
      return null;
    }
  }

  const startItem = (safePage - 1) * safePageSize + 1;
  const endItem = Math.min(safePage * safePageSize, totalItems);
  const visiblePages = getVisiblePages(safePage, totalPages);

  const PrevIcon = isAr ? ChevronRight : ChevronLeft;
  const NextIcon = isAr ? ChevronLeft : ChevronRight;

  const btnBase = compact
    ? 'min-w-[28px] h-7 px-2 rounded-lg text-[11px] font-bold transition-all inline-flex items-center justify-center'
    : 'min-w-[32px] h-8 px-2.5 rounded-xl text-xs font-bold transition-all inline-flex items-center justify-center';

  const labelSuffixAr = itemLabelAr ? ` ${itemLabelAr}` : '';
  const labelSuffixEn = itemLabelEn ? ` ${itemLabelEn}` : '';

  return (
    <nav
      dir={dir}
      aria-label={tr('التنقل بين الصفحات', 'Pagination')}
      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 select-none ${
        compact
          ? 'px-3 py-2.5 border-t border-slate-100 bg-slate-50/40 text-[11px]'
          : 'px-4 sm:px-5 py-3.5 border-t border-slate-100 bg-white text-xs'
      } text-slate-500 font-bold ${className}`}
    >
      {/* ملخص السجلات + اختيار عدد الصفوف */}
      <div className="flex items-center gap-3 flex-wrap justify-between sm:justify-start">
        <div className="flex items-center gap-1.5">
          <span>
            {totalPages === 1
              ? tr(
                  `عرض ${totalItems}${labelSuffixAr}`,
                  `Showing ${totalItems}${labelSuffixEn}`
                )
              : tr(
                  `عرض ${startItem}–${endItem} من أصل ${totalItems}${labelSuffixAr}`,
                  `Showing ${startItem}–${endItem} of ${totalItems}${labelSuffixEn}`
                )}
          </span>
          {totalPages > 1 && (
            <span className="text-slate-400 font-medium">
              ({tr(`صفحة ${safePage} من ${totalPages}`, `Page ${safePage} of ${totalPages}`)})
            </span>
          )}
        </div>

        {pageSizeOptions && pageSizeOptions.length > 0 && onPageSizeChange && (
          <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
            <span>{tr('لكل صفحة:', 'Per page:')}</span>
            <select
              value={safePageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              aria-label={tr('عدد العناصر في كل صفحة', 'Items per page')}
              className="h-7 px-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-white text-[#074C3A] font-black text-[11px] focus:outline-none focus:border-[#0B7B5E] cursor-pointer"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {/* أزرار التنقل المجمّعة */}
      {totalPages > 1 && (
        <div className="flex items-center gap-1 justify-center sm:justify-end flex-wrap">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
            className={`${btnBase} gap-1 border ${
              safePage <= 1
                ? 'bg-slate-50 border-slate-100 text-slate-300 cursor-not-allowed'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-[#E3F5EE]/70 hover:text-[#074C3A] hover:border-[#0B7B5E]/40 cursor-pointer'
            }`}
          >
            <PrevIcon className="w-3.5 h-3.5" />
            <span>{tr('السابق', 'Prev')}</span>
          </button>

          {visiblePages.map((item, idx) =>
            item === 'ellipsis' ? (
              <span
                key={`ellipsis-${idx}`}
                aria-hidden="true"
                className="px-1.5 text-slate-400 font-bold select-none"
              >
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                aria-current={item === safePage ? 'page' : undefined}
                onClick={() => onPageChange(item)}
                className={`${btnBase} font-mono cursor-pointer ${
                  item === safePage
                    ? 'bg-[#0B7B5E] text-white shadow-2xs font-black border border-[#0B7B5E]'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-[#074C3A]'
                }`}
              >
                {item}
              </button>
            )
          )}

          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
            className={`${btnBase} gap-1 border ${
              safePage >= totalPages
                ? 'bg-slate-50 border-slate-100 text-slate-300 cursor-not-allowed'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-[#E3F5EE]/70 hover:text-[#074C3A] hover:border-[#0B7B5E]/40 cursor-pointer'
            }`}
          >
            <span>{tr('التالي', 'Next')}</span>
            <NextIcon className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </nav>
  );
}

export interface UrlPaginationBarProps {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages?: number;
  pageParamName?: string;
  pageSizeParamName?: string;
  pageSizeOptions?: number[];
  itemLabelAr?: string;
  itemLabelEn?: string;
  className?: string;
}

/**
 * شريط ترقيم الصفحات المرتبط بالخادم عبر URL (Server-side Pagination)
 * يستخدم مع جداول الـ Server Components الموجودة داخل Suspense مثل جدول المرضى.
 */
export function UrlPaginationBar({
  page,
  pageSize,
  totalItems,
  totalPages: totalPagesProp,
  pageParamName = 'page',
  pageSizeParamName = 'pageSize',
  pageSizeOptions = [10, 15, 25, 50],
  itemLabelAr,
  itemLabelEn,
  className = '',
}: UrlPaginationBarProps) {
  const { isAr, dir, tr } = useAppLocale();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const safePageSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, totalPagesProp ?? Math.ceil(totalItems / safePageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);

  if (totalItems === 0) return null;

  const startItem = (safePage - 1) * safePageSize + 1;
  const endItem = Math.min(safePage * safePageSize, totalItems);
  const visiblePages = getVisiblePages(safePage, totalPages);

  const buildUrl = (targetPage: number, targetSize?: number) => {
    const params = new URLSearchParams(searchParams?.toString() || '');
    params.set(pageParamName, String(targetPage));
    if (targetSize !== undefined) {
      params.set(pageSizeParamName, String(targetSize));
    }
    return `${pathname}?${params.toString()}`;
  };

  const handleSizeSelect = (nextSize: number) => {
    const nextUrl = buildUrl(1, nextSize);
    startTransition(() => {
      router.push(nextUrl);
    });
  };

  const PrevIcon = isAr ? ChevronRight : ChevronLeft;
  const NextIcon = isAr ? ChevronLeft : ChevronRight;
  const btnBase =
    'min-w-[32px] h-8 px-2.5 rounded-xl text-xs font-bold transition-all inline-flex items-center justify-center';

  const labelSuffixAr = itemLabelAr ? ` ${itemLabelAr}` : '';
  const labelSuffixEn = itemLabelEn ? ` ${itemLabelEn}` : '';

  return (
    <nav
      dir={dir}
      aria-label={tr('التنقل بين الصفحات', 'Pagination')}
      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 select-none px-4 sm:px-5 py-3.5 border-t border-slate-100 bg-white text-xs text-slate-500 font-bold ${className}`}
    >
      {/* ملخص السجلات + اختيار عدد الصفوف */}
      <div className="flex items-center gap-3 flex-wrap justify-between sm:justify-start">
        <div className="flex items-center gap-1.5">
          <span>
            {totalPages === 1
              ? tr(
                  `عرض ${totalItems}${labelSuffixAr}`,
                  `Showing ${totalItems}${labelSuffixEn}`
                )
              : tr(
                  `عرض ${startItem}–${endItem} من أصل ${totalItems}${labelSuffixAr}`,
                  `Showing ${startItem}–${endItem} of ${totalItems}${labelSuffixEn}`
                )}
          </span>
          {totalPages > 1 && (
            <span className="text-slate-400 font-medium">
              ({tr(`صفحة ${safePage} من ${totalPages}`, `Page ${safePage} of ${totalPages}`)})
            </span>
          )}
          {isPending && <Loader2 className="w-3.5 h-3.5 text-[#0B7B5E] animate-spin ms-1" />}
        </div>

        {pageSizeOptions.length > 0 && (
          <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
            <span>{tr('لكل صفحة:', 'Per page:')}</span>
            <select
              value={safePageSize}
              onChange={(e) => handleSizeSelect(Number(e.target.value))}
              aria-label={tr('عدد العناصر في كل صفحة', 'Items per page')}
              className="h-7 px-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-white text-[#074C3A] font-black text-[11px] focus:outline-none focus:border-[#0B7B5E] cursor-pointer"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {/* أزرار التنقل المجمّعة */}
      {totalPages > 1 && (
        <div className="flex items-center gap-1 justify-center sm:justify-end flex-wrap">
          {safePage > 1 ? (
            <Link
              href={buildUrl(safePage - 1)}
              className={`${btnBase} gap-1 bg-white border border-slate-200 text-slate-600 hover:bg-[#E3F5EE]/70 hover:text-[#074C3A] hover:border-[#0B7B5E]/40`}
            >
              <PrevIcon className="w-3.5 h-3.5" />
              <span>{tr('السابق', 'Prev')}</span>
            </Link>
          ) : (
            <span
              aria-disabled="true"
              className={`${btnBase} gap-1 bg-slate-50 border border-slate-100 text-slate-300 cursor-not-allowed`}
            >
              <PrevIcon className="w-3.5 h-3.5" />
              <span>{tr('السابق', 'Prev')}</span>
            </span>
          )}

          {visiblePages.map((item, idx) =>
            item === 'ellipsis' ? (
              <span
                key={`ellipsis-${idx}`}
                aria-hidden="true"
                className="px-1.5 text-slate-400 font-bold select-none"
              >
                …
              </span>
            ) : (
              <Link
                key={item}
                href={buildUrl(item)}
                aria-current={item === safePage ? 'page' : undefined}
                className={`${btnBase} font-mono ${
                  item === safePage
                    ? 'bg-[#0B7B5E] text-white shadow-2xs font-black border border-[#0B7B5E]'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-[#074C3A]'
                }`}
              >
                {item}
              </Link>
            )
          )}

          {safePage < totalPages ? (
            <Link
              href={buildUrl(safePage + 1)}
              className={`${btnBase} gap-1 bg-white border border-slate-200 text-slate-600 hover:bg-[#E3F5EE]/70 hover:text-[#074C3A] hover:border-[#0B7B5E]/40`}
            >
              <span>{tr('التالي', 'Next')}</span>
              <NextIcon className="w-3.5 h-3.5" />
            </Link>
          ) : (
            <span
              aria-disabled="true"
              className={`${btnBase} gap-1 bg-slate-50 border border-slate-100 text-slate-300 cursor-not-allowed`}
            >
              <span>{tr('التالي', 'Next')}</span>
              <NextIcon className="w-3.5 h-3.5" />
            </span>
          )}
        </div>
      )}
    </nav>
  );
}
