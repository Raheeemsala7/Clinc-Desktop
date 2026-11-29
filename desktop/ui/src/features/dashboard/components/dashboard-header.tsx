'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useTranslations, useLocale } from 'next-intl';
import { useSession } from 'next-auth/react';
import { SidebarTrigger } from '@/shared/components/ui/sidebar';
import { AuthLanguageBtn } from '@/features/auth/components/auth-language-btn';
import { DashboardNotifications } from './dashboard-notifications';
import { DashboardSignOutBtn } from './dashboard-sign-out-btn';
import { RealtimeStatusBadge } from '@/shared/components/realtime-status-badge';
import { AppUpdateButton } from '@/shared/components/app-update-button';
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
  const isAr = locale === 'ar';
  const { data: session } = useSession();
  const config = ROLE_CONFIG[role] || ROLE_CONFIG.ADMIN;

  const [liveName, setLiveName] = useState<string | null>(null);

  useEffect(() => {
    // استرجاع الاسم المحدث إذا وجد في الذاكرة المحلية
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('clinic:user-display-name');
      if (cached) {
        setLiveName(cached);
      }
    }

    const onProfileUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ name?: string }>;
      const newName = customEvent.detail?.name;
      if (newName) {
        setLiveName(newName);
      }
    };

    window.addEventListener('clinic:user-profile-updated', onProfileUpdated);
    return () => {
      window.removeEventListener('clinic:user-profile-updated', onProfileUpdated);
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
      {/* الجانب الأيمن (في RTL): زر فتح/طي الـ Sidebar + الترحيب بالدور */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <SidebarTrigger className="text-[#0B241D] hover:bg-emerald-50 rounded-xl shrink-0" />

        <Link
          href="/dashboard/profile"
          className="text-xs sm:text-base font-black text-[#0B241D] hover:text-[#0B7B5E] tracking-tight truncate flex items-center gap-1.5 transition-colors group cursor-pointer"
          title={isAr ? 'الملف الشخصي' : 'Profile'}
        >
          <span>{dynamicGreeting}</span>
        </Link>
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
