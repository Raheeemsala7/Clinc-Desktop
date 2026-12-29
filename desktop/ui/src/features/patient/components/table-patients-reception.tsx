import React from 'react';
import Link from 'next/link';
import { Users, AlertTriangle } from 'lucide-react';
import { getServerLocaleInfo } from '@/i18n/server-locale';
import { getPatientsListApi, GetPatientsParams } from '../apis/patient.api';
import { TablePatientsRowActions } from './table-patients-row-actions';

interface TablePatientsReceptionProps {
  searchParams?: Promise<GetPatientsParams> | GetPatientsParams;
  showAll?: boolean;
  isDoctorView?: boolean;
}

/**
 * دالة مساعدة لتنسيق التاريخ إلى DD/MM/YYYY
 */
function formatDate(dateStr?: string | null): string {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const day = d.getDate().toString().padStart(2, '0');
    const month = (d.getMonth() + 1).toString().padStart(2, '0');
    const year = d.getFullYear();
    return `${day}/${month}/${year}`;
  } catch {
    return dateStr;
  }
}

/**
 * دالة استخراج أول حرف من اسم المريض للأيقونة الدائرية
 */
function getFirstLetter(name: string, fallback: string): string {
  if (!name) return fallback;
  const clean = name.trim();
  return clean.charAt(0) || fallback;
}

/**
 * جدول عرض المرضى لشاشة الاستقبال (Server Component)
 */
export async function TablePatientsReception({
  searchParams,
  showAll = false,
  isDoctorView = false,
}: TablePatientsReceptionProps = {}) {
  const { dir, tr } = await getServerLocaleInfo();
  const resolvedParams = searchParams ? await Promise.resolve(searchParams) : {};
  const page = Math.max(1, Number(resolvedParams.page || 1));
  const pageSize = showAll ? 'all' : 10;

  const response = await getPatientsListApi({
    q: resolvedParams.q,
    page,
    pageSize,
    filter: resolvedParams.filter,
  });

  const patients = response.payload || [];
  const effectivePerPage = response.meta?.pageSize || (showAll ? Math.max(1, patients.length) : 10);
  const meta = response.meta || {
    page,
    pageSize: effectivePerPage,
    total: patients.length,
    totalPages: Math.ceil(patients.length / effectivePerPage) || 1,
    hasNext: false,
    hasPrevious: false,
  };

  const total = meta.total || patients.length;
  const startItem = total === 0 ? 0 : (page - 1) * effectivePerPage + 1;
  const endItem = Math.min(page * effectivePerPage, total);

  // في حالة عدم وجود مرضى
  if (patients.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-100 shadow-xs p-12 text-center" dir={dir}>
        <div className="max-w-md mx-auto flex flex-col items-center">
          <div className="w-16 h-16 rounded-2xl bg-[#E3F5EE] border border-[#D0E5DC] flex items-center justify-center text-[#0B7B5E] mb-4 shadow-2xs">
            <Users className="w-8 h-8 stroke-[1.8]" />
          </div>
          <h3 className="text-lg font-black text-[#074C3A] mb-2">
            {resolvedParams.q || resolvedParams.filter
              ? tr('لا توجد نتائج مطابقة لبحثك', 'No matching results found')
              : tr('لا يوجد مرضى مسجلون حتى الآن', 'No registered patients yet')}
          </h3>
          <p className="text-sm text-slate-400 mb-6 leading-relaxed">
            {resolvedParams.q || resolvedParams.filter
              ? tr(
                  'يرجى تجربة البحث بكلمة أخرى أو إلغاء الفلتر المحدد',
                  'Please try searching with another term or clear the active filter'
                )
              : tr(
                  'قم بالضغط على زر "مريض جديد" للبدء في فتح سجل طبي لمريض جديد في العيادة',
                  'Click "Add New Patient" to create a medical record for a new clinic patient'
                )}
          </p>
        </div>
      </div>
    );
  }

  // بناء أزرار الترقيم المجمّعة الذكية (تظل أنيقة وخفيفة حتى مع 1000 صفحة لـ 20 سنة بيانات)
  const totalPages = meta.totalPages || 1;
  const visiblePages: Array<number | 'ellipsis'> = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) visiblePages.push(i);
  } else {
    visiblePages.push(1);
    if (page > 3) visiblePages.push('ellipsis');
    const startW = Math.max(2, page - 1);
    const endW = Math.min(totalPages - 1, page + 1);
    for (let i = startW; i <= endW; i++) visiblePages.push(i);
    if (page < totalPages - 2) visiblePages.push('ellipsis');
    visiblePages.push(totalPages);
  }

  const buildPageUrl = (targetPage: number) => {
    const qp = new URLSearchParams();
    if (resolvedParams.q) qp.set('q', resolvedParams.q);
    if (resolvedParams.filter && resolvedParams.filter !== 'all') qp.set('filter', resolvedParams.filter);
    qp.set('page', String(targetPage));
    return `?${qp.toString()}`;
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-100 shadow-xs overflow-hidden select-none" dir={dir}>
      <div className="px-6 py-3.5 border-b border-slate-100 bg-slate-50/40 flex items-center justify-between text-xs">
        <div className="flex items-center gap-2 font-bold text-[#074C3A]">
          <Users className="w-4 h-4 text-[#0B7B5E]" />
          <span>{tr('إجمالي المرضى', 'Total Patients')}:</span>
          <span className="px-2 py-0.5 rounded-full bg-[#E3F5EE] text-[#0B7B5E] font-black font-mono">
            {total}
          </span>
        </div>
        {showAll && (
          <span className="text-[11px] font-bold text-slate-400">
            {tr('عرض جميع المرضى في صفحة واحدة', 'Showing all patients on one page')}
          </span>
        )}
      </div>
      <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
        <table className="w-full text-start border-collapse text-sm">
          <thead className="sticky top-0 z-10 bg-slate-50 shadow-2xs">
            <tr className="border-b border-slate-100 text-slate-500 font-bold text-xs">
              <th className="py-4 px-6 text-start">{tr('المريض', 'Patient')}</th>
              <th className="py-4 px-6 text-start">{tr('التصنيف', 'Category')}</th>
              <th className="py-4 px-6 text-center">{tr('آخر زيارة', 'Last Visit')}</th>
              <th className="py-4 px-6 text-center">{tr('الزيارات', 'Visits')}</th>
              <th className="py-4 px-6 text-end">{tr('إجراءات', 'Actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 font-medium">
            {patients.map((patient) => {
              const hasChronic =
                patient.chronicConditions && patient.chronicConditions.length > 0;
              const isMale = patient.gender === 'MALE';

              return (
                <tr
                  key={patient.id}
                  className="hover:bg-slate-50/70 transition-colors group"
                >
                  {/* 1. عمود المريض: الأيقونة الدائرية الكحلية + الاسم + العمر والهاتف */}
                  <td className="py-4 px-6 text-start">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-[#074C3A] text-white flex items-center justify-center font-black text-sm shrink-0 shadow-2xs">
                        {getFirstLetter(patient.fullName, tr('م', 'P'))}
                      </div>
                      <div className="space-y-0.5">
                        <Link
                          href={
                            isDoctorView
                              ? `/dashboard/view-patients/${patient.id}`
                              : `/dashboard/patients/${patient.id}`
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-black text-[#074C3A] text-sm group-hover:text-[#0B7B5E] hover:underline underline-offset-2 transition-colors block"
                        >
                          {patient.fullName}
                        </Link>
                        <div className="text-xs text-slate-400 font-sans flex items-center gap-1.5 justify-start">
                          <span>{
                            (patient as any).ageMonths
                              ? tr(`${(patient as any).ageMonths} شهر`, `${(patient as any).ageMonths} mo`)
                              : patient.age
                                ? tr(`${patient.age} سنة`, `${patient.age} yrs`)
                                : ''
                          }</span>
                          {patient.phone && <span>·</span>}
                          <span dir="ltr">{patient.phone || ''}</span>
                        </div>
                      </div>
                    </div>
                  </td>

                  {/* 2. عمود التصنيف: شارة النوع + شارة المرض المزمن */}
                  <td className="py-4 px-6 text-start">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {/* شارة النوع */}
                      <span
                        className={`px-2.5 py-0.5 rounded-lg text-xs font-bold ${
                          isMale
                            ? 'bg-[#E3F5EE] text-[#0B7B5E]'
                            : 'bg-pink-50 text-pink-700'
                        }`}
                      >
                        {isMale ? tr('ذكر', 'Male') : tr('أنثى', 'Female')}
                      </span>

                      {/* شارة المرض المزمن */}
                      {hasChronic && (
                        <span className="px-2.5 py-0.5 rounded-lg bg-[#FEFCE8] text-[#B45309] border border-[#FEF08A] text-xs font-bold flex items-center gap-1 shadow-2xs">
                          <AlertTriangle className="w-3 h-3 text-[#D97706]" />
                          <span>{tr('مرض مزمن', 'Chronic Condition')}</span>
                        </span>
                      )}
                    </div>
                  </td>

                  {/* 3. عمود تاريخ آخر زيارة */}
                  <td className="py-4 px-6 text-center text-xs text-slate-500 font-mono">
                    <span dir="ltr">{formatDate(patient.lastVisitDate)}</span>
                  </td>

                  {/* 4. عمود عدد الزيارات */}
                  <td className="py-4 px-6 text-center">
                    <span className="text-sm font-black text-[#074C3A] font-sans">
                      {patient.visitCount ?? 0}
                    </span>
                  </td>

                  {/* 5. عمود أزرار الإجراءات */}
                  <td className="py-4 px-6 text-end">
                    <TablePatientsRowActions patient={patient} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* شريط ترقيم الصفحات (Pagination) أسفل الجدول */}
      <div className="p-4 sm:p-5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500 font-bold bg-white">
        {/* عدد السجلات */}
        <div className="text-start">
          {totalPages === 1
            ? tr(`عرض جميع المرضى (${total})`, `Showing all patients (${total})`)
            : tr(`عرض ${startItem}–${endItem} من [${total}]`, `Showing ${startItem}–${endItem} of ${total}`)}
        </div>

        {/* أزرار الصفحات المدمجة */}
        {totalPages > 1 && (
          <div className="flex items-center gap-1.5 justify-center sm:justify-end flex-wrap">
            {page > 1 && (
              <Link
                href={buildPageUrl(page - 1)}
                className="px-2.5 h-8 rounded-lg flex items-center justify-center font-bold text-xs bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 transition-all"
              >
                {tr('السابق', 'Prev')}
              </Link>
            )}
            {visiblePages.map((item, idx) =>
              item === 'ellipsis' ? (
                <span key={`e-${idx}`} className="px-1.5 text-slate-400 font-bold">
                  …
                </span>
              ) : (
                <Link
                  key={item}
                  href={buildPageUrl(item)}
                  className={`min-w-[32px] px-2 h-8 rounded-lg flex items-center justify-center font-bold text-xs transition-all ${
                    item === page
                      ? 'bg-[#0B7B5E] text-white shadow-2xs font-black'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {item}
                </Link>
              )
            )}
            {page < totalPages && (
              <Link
                href={buildPageUrl(page + 1)}
                className="px-2.5 h-8 rounded-lg flex items-center justify-center font-bold text-xs bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 transition-all"
              >
                {tr('التالي', 'Next')}
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

