'use client';

import React, { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { useAppLocale } from '@/shared/hooks/use-app-locale';
import { subscribeEndoscopyEvents } from '@/shared/utils/clinic-realtime-bus';
import type { EndoscopyVideoItem } from '../types';
import { EndoscopyVideoPlayerModal } from './endoscopy-video-player-modal';

/**
 * مستمع عالمي لحظي لوصول فيديوهات المنظار من جهاز المنظار
 * يعرض إشعاراً فورياً للطبيب مع إمكانية تشغيل الفيديو بضغطة واحدة
 */
export function EndoscopyLiveListener() {
  const { tr } = useAppLocale();
  const { data: session } = useSession();
  const role = String((session?.user as any)?.role || '');
  const [activeVideo, setActiveVideo] = useState<EndoscopyVideoItem | null>(null);

  useEffect(() => {
    if (role !== 'DOCTOR' && role !== 'ADMIN') return;

    const unsub = subscribeEndoscopyEvents((evt) => {
      if (evt.type !== 'incoming' || !evt.payload?.id) return;
      const video = evt.payload as EndoscopyVideoItem;

      const msg =
        video.status === 'LINKED' && video.patientName
          ? tr(
              `🎥 وصل فيديو منظار جديد وتم حفظه في ملف: ${video.patientName}`,
              `🎥 New endoscopy video linked to: ${video.patientName}`
            )
          : tr(
              `🎥 وصل فيديو منظار جديد (${video.fileName}) — جاهز للربط بملف المريض`,
              `🎥 New endoscopy video (${video.fileName}) ready to link`
            );

      toast.success(msg, {
        duration: 8000,
        action: {
          label: tr('مشاهدة الآن', 'Watch Now'),
          onClick: () => setActiveVideo(video),
        },
      });
    });

    return () => unsub();
  }, [role, tr]);

  return (
    <EndoscopyVideoPlayerModal
      video={activeVideo}
      onClose={() => setActiveVideo(null)}
    />
  );
}
