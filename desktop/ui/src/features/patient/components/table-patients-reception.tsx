import React from 'react';
import Link from 'next/link';
import { Users, AlertTriangle } from 'lucide-react';
import { getServerLocaleInfo } from '@/i18n/server-locale';
import { UrlPaginationBar } from '@/shared/components/pagination-bar';
import { getPatientsListApi, GetPatientsParams } from '../apis/patient.api';
import { TablePatientsRowActions } from './table-patients-row-actions';

const ALLOWED_PAGE_SIZES = [10, 15, 25, 50] as const;

interface TablePatientsReceptionProps {
  searchParams?: Promise<GetPatientsParams> | GetPatientsParams;
  showAll?: boolean;
  isDoctorView?: boolean;
  defaultPageSize?: number;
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
  defaultPageSize = 15,
}: TablePatientsReceptionProps = {}) {
  const { dir, tr } = await getServerLocaleInfo();
  const resolvedParams = searchParams ? await Promise.resolve(searchParams) : {};
  const requestedPage = Math.max(1, Number(resolvedParams.page || 1) || 1);
  const parsedPageSize = Number(resolvedParams.pageSize);
  const normalizedPageSize = ALLOWED_PAGE_SIZES.includes(parsedPageSize as any)
    ? parsedPageSize
    : defaultPageSize;
  const pageSize: number | 'all' = showAll ? 'all' : normalizedPageSize;

  const response = await getPatientsListApi({
    q: resolvedParams.q,
    page: requestedPage,
    pageSize,
    filter: resolvedParams.filter,
  });

  const patients = response.payload || [];
  const effectivePerPage = response.meta?.pageSize || (showAll ? Math.max(1, patients.length) : normalizedPageSize);
  const meta = response.meta || {
    page: requestedPage,
    pageSize: effectivePerPage,
    total: patients.length,
    totalPages: Math.ceil(patients.length / effectivePerPage) || 1,
    hasNext: false,
    hasPrevious: false,
  };

  const page = Math.max(1, meta.page || requestedPage);
  const total = meta.total || patients.length;
  const totalPages = Math.max(1, meta.totalPages || Math.ceil(total / effectivePerPage) || 1);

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

  return (
    <div className="bg-white rounded-3xl border border-slate-100 shadow-xs overflow-hidden select-none" dir={dir}>
      <div className="px-6 py-3.5 border-b border-slate-100 bg-slate-50/40 flex items-center justify-between text-xs flex-wrap gap-2">
        <div className="flex items-center gap-2 font-bold text-[#074C3A]">
          <Users className="w-4 h-4 text-[#0B7B5E]" />
          <span>{tr('إجمالي المرضى', 'Total Patients')}:</span>
          <span className="px-2 py-0.5 rounded-full bg-[#E3F5EE] text-[#0B7B5E] font-black font-mono">
            {total}
          </span>
        </div>
        <span className="text-[11px] font-bold text-slate-400">
          {tr(
            `صفحة ${page} من ${totalPages} (${effectivePerPage} مريض لكل صفحة)`,
            `Page ${page} of ${totalPages} (${effectivePerPage} per page)`
          )}
        </span>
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

      {/* شريط ترقيم الصفحات (Server-side Pagination) أسفل الجدول */}
      <UrlPaginationBar
        page={page}
        pageSize={effectivePerPage}
        totalItems={total}
        totalPages={totalPages}
        pageSizeOptions={[10, 15, 25, 50]}
        itemLabelAr="مريض"
        itemLabelEn="patients"
      />
    </div>
  );
}

