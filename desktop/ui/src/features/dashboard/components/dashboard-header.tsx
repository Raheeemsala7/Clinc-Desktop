'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations, useLocale } from 'next-intl';
import { useSession } from 'next-auth/react';
import { User } from 'lucide-react';
import { SidebarTrigger } from '@/shared/components/ui/sidebar';
import { AuthLanguageBtn } from '@/features/auth/components/auth-language-btn';
import { DashboardNotifications } from './dashboard-notifications';
import { DashboardSignOutBtn } from './dashboard-sign-out-btn';
import { RealtimeStatusBadge } from '@/shared/components/realtime-status-badge';
import { AppUpdateButton } from '@/shared/components/app-update-button';
import {
  ActiveHeaderPatient,
  getActiveHeaderPatient,
  subscribeActiveHeaderPatient,
} from '@/shared/utils/active-patient-header';
import { UserRole } from '../types';
import { ROLE_CONFIG } from '../constants';

interface DashboardHeaderProps {
  role: UserRole;
}

/**
 * شريط الرأس الموحد للوحة التحكم - مترجم بالكامل عبر next-intl
 * يتضمن الترحيب بالدور الحالي، شارة حالة الطبيب، زر تغيير اللغة المتجاوب،
 * قائمة الإشعارات التفاعلية مع شارة العداد، وزر تسجيل الخروج
 */
export function DashboardHeader({ role }: DashboardHeaderProps) {
  const t = useTranslations('Dashboard');
  const locale = useLocale();
  const pathname = usePathname();
  const isAr = locale === 'ar';
  const { data: session } = useSession();
  const config = ROLE_CONFIG[role] || ROLE_CONFIG.ADMIN;

  const [liveName, setLiveName] = useState<string | null>(null);
  const [activePatient, setActivePatient] = useState<ActiveHeaderPatient | null>(null);

  const isPatientPage = Boolean(
    pathname &&
      (/^\/dashboard\/examination\/[^/]+/.test(pathname) ||
        /^\/dashboard\/view-patients\/[^/]+/.test(pathname) ||
        /^\/dashboard\/patients\/[^/]+/.test(pathname) ||
        /^\/dashboard\/all-patients\/[^/]+/.test(pathname))
  );

  useEffect(() => {
    // استرجاع الاسم المحدث إذا وجد في الذاكرة المحلية
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('clinic:user-display-name');
      if (cached) {
        setLiveName(cached);
      }
      setActivePatient(getActiveHeaderPatient());
    }

    const onProfileUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ name?: string }>;
      const newName = customEvent.detail?.name;
      if (newName) {
        setLiveName(newName);
      }
    };

    window.addEventListener('clinic:user-profile-updated', onProfileUpdated);
    const unsubPatient = subscribeActiveHeaderPatient((patient) => {
      setActivePatient(patient);
    });
    return () => {
      window.removeEventListener('clinic:user-profile-updated', onProfileUpdated);
      unsubPatient();
    };
  }, []);

  const rawName = liveName || session?.user?.name;
  let dynamicGreeting = t(config.greetingKey);
  if (rawName) {
    if (role === 'DOCTOR') {
      const cleanDoctorName = isAr
        ? (rawName.startsWith('د.') || rawName.startsWith('د/') || rawName.startsWith('Dr.')
            ? rawName
            : `د. ${rawName}`)
        : (rawName.startsWith('Dr.')
            ? rawName
            : `Dr. ${rawName.replace(/^(د\.|د\/)\s*/, '')}`);
      dynamicGreeting = isAr ? `مرحباً ${cleanDoctorName}` : `Welcome, ${cleanDoctorName}`;
    } else if (role === 'ADMIN') {
      dynamicGreeting = isAr ? `مرحباً، ${rawName} (المدير)` : `Welcome, ${rawName} (Admin)`;
    } else {
      dynamicGreeting = isAr ? `مرحباً، ${rawName}` : `Welcome, ${rawName}`;
    }
  }

  return (
    <header className="w-full bg-white/80 backdrop-blur-md border-b border-slate-200/70 py-3.5 px-3 sm:px-6 lg:px-8 flex items-center justify-between sticky top-0 z-30 select-none shadow-xs">
      {/* الجانب الأيمن (في RTL): زر فتح/طي الـ Sidebar + اسم المريض (عند فتح ملفه/كشفه) أو الترحيب بالدور */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <SidebarTrigger className="text-[#0B241D] hover:bg-emerald-50 rounded-xl shrink-0" />

        {isPatientPage && activePatient?.name ? (
          <Link
            href={
              activePatient.id
                ? role === 'DOCTOR'
                  ? `/dashboard/view-patients/${activePatient.id}`
                  : `/dashboard/patients/${activePatient.id}`
                : '#'
            }
            className="text-xs sm:text-base font-black text-[#074C3A] hover:text-[#0B7B5E] tracking-tight truncate flex items-center gap-2 transition-colors group cursor-pointer bg-emerald-50/90 border border-emerald-200/80 px-3 py-1 rounded-xl"
            title={activePatient.name}
          >
            <User className="w-4 h-4 text-[#0B7B5E] shrink-0" />
            <span className="truncate">{activePatient.name}</span>
            {activePatient.fileNumber && (
              <span className="text-[11px] font-mono font-black text-[#0B7B5E] bg-white px-1.5 py-0.5 rounded-md border border-emerald-200 shrink-0 hidden sm:inline-block">
                #{activePatient.fileNumber}
              </span>
            )}
          </Link>
        ) : (
          <Link
            href="/dashboard/profile"
            className="text-xs sm:text-base font-black text-[#0B241D] hover:text-[#0B7B5E] tracking-tight truncate flex items-center gap-1.5 transition-colors group cursor-pointer"
            title={isAr ? 'الملف الشخصي' : 'Profile'}
          >
            <span>{dynamicGreeting}</span>
          </Link>
        )}
      </div>

      {/* الجانب الأيسر (في RTL): زر التحديثات + حالة الطبيب + زر اللغة المتجاوب + زر الإشعارات + زر الخروج */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {/* زر التحديث التلقائي المباشر */}
        <AppUpdateButton />

        {/* شارة حالة الاتصال اللحظي بالشبكة / السيرفر */}
        <RealtimeStatusBadge />

        {/* شارة حالة الطبيب (تظهر للطبيب والاستقبال) */}
        {config.showDoctorStatus && (
          <div className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#16A34A] text-white text-xs font-bold shadow-xs">
            <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
            <span>{t('doctorStatus.available')}</span>
          </div>
        )}

        {/* زر تبديل اللغة (على الموبايل: أيقونة الكوكب + EN/AR، وعلى الديسكتوب: الزر كاملاً) */}
        <AuthLanguageBtn className="inline-flex" />

        {/* قائمة الإشعارات التفاعلية مع شارة عدد الإشعارات */}
        <DashboardNotifications />

        {/* زر تسجيل الخروج من لوحة التحكم */}
        <DashboardSignOutBtn />
      </div>
    </header>
  );
}
