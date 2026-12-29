import { Suspense } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Plus, Stethoscope, Users } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { getServerLocaleInfo } from '@/i18n/server-locale';
import { ErrorBoundary } from '@/shared/components/error-boundary';
import { TableAppointmentsSkeleton } from '@/features/appointments/components/table-appointments-skeleton';
import { TableAppointmentsError } from '@/features/appointments/components/table-appointments-error';
import { TableAppoinmentsReception } from '@/features/appointments/components/table-appoinments-reception';
import { fetchDoctorsFromBackend } from '@/features/appointments/apis/doctors.api';
import { DoctorOption } from '@/features/appointments/types/booking';
import { getNextAuthToken } from '@/shared/lib/utils/auth.util';
import { DoctorStatusBadge } from './doctor-status-badge';

interface ReceptionistDashboardViewProps {
  doctorId?: string;
  basePath?: string;
  bookHref?: string;
  patientProfileBasePath?: string;
  backHref?: string;
  backLabel?: string;
}

/**
 * المحتوى الخاص بشاشة الاستقبال (Receptionist Dashboard) - Server Component مع Suspense & ErrorBoundary
 */
export async function ReceptionistDashboardView({
  doctorId,
  basePath = '/dashboard',
  bookHref = '/dashboard/appointments/new',
  patientProfileBasePath = '/dashboard/patients',
  backHref,
  backLabel,
}: ReceptionistDashboardViewProps = {}) {
  const { isAr, dir, tr } = await getServerLocaleInfo();
  const t = await getTranslations('Dashboard.receptionist');

  const token = await getNextAuthToken();
  const doctorsRes = await fetchDoctorsFromBackend(token?.accessToken).catch(() => null);
  const doctors: DoctorOption[] =
    doctorsRes && 'payload' in doctorsRes && Array.isArray(doctorsRes.payload)
      ? doctorsRes.payload
      : [];

  return (
    <div className="space-y-4" dir={dir}>
      {backHref && (
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-all shadow-2xs"
          >
            {isAr ? (
              <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
            ) : (
              <ArrowLeft className="w-3.5 h-3.5 text-slate-500" />
            )}
            <span>{backLabel || tr('العودة لصفحة الحجز', 'Back to Booking Page')}</span>
          </Link>

          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/70 text-[#074C3A] text-xs font-bold transition-all"
          >
            <Stethoscope className="w-3.5 h-3.5 text-[#0B7B5E]" />
            <span>{tr('شاشة كشف اليوم للطبيب', "Doctor's Today Screen")}</span>
          </Link>
        </div>
      )}

      {/* رأس الصفحة + مؤشر حالة الطبيب + زر حجز موعد جديد */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-start">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-2xl sm:text-3xl font-black text-[#074C3A] tracking-tight">
              {t('title')}
            </h2>
            <DoctorStatusBadge
              doctorId={doctorId && doctorId !== 'all' ? doctorId : undefined}
              size="sm"
            />
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {t('subtitle')}
          </p>
        </div>

        {/* زر حجز موعد / تسجيل مريض */}
        <Link
          href={`${bookHref}${doctorId && doctorId !== 'all' ? `?doctorId=${encodeURIComponent(doctorId)}` : ''}`}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#0B7B5E] hover:bg-[#09634C] active:scale-95 text-white font-bold rounded-xl shadow-xs hover:shadow transition-all text-xs sm:text-sm self-start sm:self-auto cursor-pointer"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          <span>{t('bookPatient')}</span>
        </Link>
      </div>

      {/* تبويبات فلتر الأطباء للاستقبال بتصميم أنيق ومختصر بدون نصوص زائدة */}
      {doctors.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none select-none">
          <Link
            href={basePath}
            className={`h-8.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 ${
              !doctorId || doctorId === 'all'
                ? 'bg-[#074C3A] text-white shadow-xs font-black'
                : 'bg-white text-slate-600 border border-slate-200/80 hover:border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>{tr('جميع أطباء العيادة', 'All Clinic Doctors')}</span>
          </Link>

          {doctors.map((doc) => {
            const isSelected = doctorId === doc.id;
            // إزالة الأوصاف الطويلة داخل الأقواس لتجنب تشوه الواجهة وعرضها عند التمرير (Tooltip)
            const cleanName = doc.name.replace(/\s*\([^)]*\)/g, '').trim();
            const specialty = doc.name.match(/\(([^)]+)\)/)?.[1] || '';

            return (
              <Link
                key={doc.id}
                href={`${basePath}?doctorId=${encodeURIComponent(doc.id)}`}
                title={specialty ? `${cleanName} - ${specialty}` : cleanName}
                className={`h-8.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 ${
                  isSelected
                    ? 'bg-[#0B7B5E] text-white shadow-xs font-black'
                    : 'bg-white text-slate-600 border border-slate-200/80 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Stethoscope className="w-3.5 h-3.5" />
                <span>{cleanName}</span>
              </Link>
            );
          })}
        </div>
      )}

      {/* جدول قائمة انتظار المرضى مع معالجة الأخطاء وحالة التحميل التفاعلية */}
      <ErrorBoundary errorComponent={TableAppointmentsError}>
        <Suspense fallback={<TableAppointmentsSkeleton />} key={doctorId || 'all'}>
          <TableAppoinmentsReception
            doctorId={doctorId}
            bookHref={bookHref}
            patientProfileBasePath={patientProfileBasePath}
          />
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}
