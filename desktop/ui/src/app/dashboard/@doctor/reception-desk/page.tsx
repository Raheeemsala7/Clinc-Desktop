import React, { Suspense } from 'react';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/auth';
import { ReceptionistDashboardView } from '@/features/dashboard';
import { getServerLocaleInfo } from '@/i18n/server-locale';

interface DoctorReceptionDeskPageProps {
  searchParams?: Promise<{
    doctorId?: string;
  }>;
}

export async function generateMetadata() {
  const { tr } = await getServerLocaleInfo();
  return {
    title: tr('شاشة الاستقبال — لوحة الطبيب', 'Reception Desk — Doctor'),
    description: tr(
      'إدارة طابور الانتظار وإنهاء الزيارات وتحصيل أو استرجاع المدفوعات وإلغاء الحجوزات من جهاز الطبيب',
      'Manage today queue, checkout visits, collect/refund payments, and cancel bookings from doctor device'
    ),
  };
}

function ReceptionDeskSkeleton() {
  return (
    <div className="space-y-6 animate-pulse select-none p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-8 w-56 bg-slate-200 rounded-2xl" />
          <div className="h-4 w-72 bg-slate-100 rounded-lg" />
        </div>
        <div className="h-10 w-36 bg-slate-200 rounded-2xl" />
      </div>
      <div className="bg-white rounded-3xl p-8 border border-slate-100 min-h-[420px] shadow-xs" />
    </div>
  );
}

export default async function DoctorReceptionDeskPage({
  searchParams,
}: DoctorReceptionDeskPageProps) {
  const session = await getServerSession(authOptions);
  const rawRole = session?.user?.role?.toUpperCase();
  if (rawRole !== 'DOCTOR' && rawRole !== 'ADMIN') {
    return null;
  }

  const params = searchParams ? await searchParams : {};
  const { tr } = await getServerLocaleInfo();

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
      <Suspense fallback={<ReceptionDeskSkeleton />}>
        <ReceptionistDashboardView
          doctorId={params?.doctorId}
          basePath="/dashboard/reception-desk"
          bookHref="/dashboard/new-booking"
          patientProfileBasePath="/dashboard/view-patients"
          backHref="/dashboard/new-booking"
          backLabel={tr('العودة لصفحة الحجز', 'Back to Booking Page')}
        />
      </Suspense>
    </div>
  );
}
