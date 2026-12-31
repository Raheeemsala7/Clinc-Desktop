'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import {
  Video,
  Play,
  ExternalLink,
  Link2,
  RefreshCw,
  Trash2,
  ArrowRightLeft,
  Calendar,
  HardDrive,
  Wifi,
  WifiOff,
  Search,
  X,
  FolderOpen,
  Settings,
  Radio,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAppLocale } from '@/shared/hooks/use-app-locale';
import { usePagination } from '@/shared/hooks/use-pagination';
import { PaginationBar } from '@/shared/components/pagination-bar';
import { subscribeEndoscopyEvents } from '@/shared/utils/clinic-realtime-bus';
import {
  type EndoscopyAgentStatus,
  type EndoscopyVideoItem,
  formatVideoDateTime,
  formatVideoSize,
} from '../types';
import { EndoscopyVideoPlayerModal } from './endoscopy-video-player-modal';
import { EndoscopyFolderSettingsModal } from './endoscopy-folder-settings-modal';
import { EndoscopyAgentBrowserModal } from './endoscopy-agent-browser-modal';

interface EndoscopyVideosSectionProps {
  patientId?: string;
  patientName?: string;
  appointmentId?: string;
  sectionId?: string;
}

interface PatientSearchHit {
  id: string;
  fullName: string;
  fileNumber?: string;
  phone?: string;
}

export function EndoscopyVideosSection({
  patientId,
  patientName,
  appointmentId,
  sectionId = 'section-endoscopy',
}: EndoscopyVideosSectionProps) {
  const { isAr, dir, tr } = useAppLocale();
  const { data: session } = useSession();
  const userRole = String((session?.user as any)?.role || '').toUpperCase();
  const canClaimActiveTarget = userRole === 'DOCTOR' || userRole === 'ADMIN';
  const windowIdRef = useRef<string>(
    `win-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  );
  const [isActiveTarget, setIsActiveTarget] = useState(false);
  const [videos, setVideos] = useState<EndoscopyVideoItem[]>([]);
  const [pendingVideos, setPendingVideos] = useState<EndoscopyVideoItem[]>([]);
  const [agentStatus, setAgentStatus] = useState<EndoscopyAgentStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeVideo, setActiveVideo] = useState<EndoscopyVideoItem | null>(null);
  const [busyVideoId, setBusyVideoId] = useState<string | null>(null);
  const [videoFilterQuery, setVideoFilterQuery] = useState('');
  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false);
  const [isBrowserModalOpen, setIsBrowserModalOpen] = useState(false);

  // حالة نقل فيديو لمريض آخر
  const [reassignVideo, setReassignVideo] = useState<EndoscopyVideoItem | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PatientSearchHit[]>([]);
  const [searching, setSearching] = useState(false);

  const filteredVideos = useMemo(() => {
    const q = videoFilterQuery.trim().toLowerCase();
    if (!q) return videos;
    return videos.filter(
      (video) =>
        (video.title || '').toLowerCase().includes(q) ||
        (video.fileName || '').toLowerCase().includes(q) ||
        (video.visitDate || '').toLowerCase().includes(q)
    );
  }, [videos, videoFilterQuery]);

  const videosPagination = usePagination(filteredVideos, 8, [videoFilterQuery, patientId]);

  const loadData = useCallback(
    async (liveProbe = false) => {
      if (!patientId) {
        setLoading(false);
        return;
      }

      try {
        const [patientRes, pendingRes, statusRes] = await Promise.all([
          fetch(`/api/endoscopy?patientId=${encodeURIComponent(patientId)}`, {
            cache: 'no-store',
          }),
          fetch('/api/endoscopy?scope=pending', { cache: 'no-store' }),
          fetch(`/api/endoscopy?scope=status${liveProbe ? '&live=true' : ''}`, {
            cache: 'no-store',
          }),
        ]);

        const [patientData, pendingData, statusData] = await Promise.all([
          patientRes.json().catch(() => null),
          pendingRes.json().catch(() => null),
          statusRes.json().catch(() => null),
        ]);

        if (patientData?.status && Array.isArray(patientData.payload)) {
          setVideos(patientData.payload);
        }
        if (pendingData?.status && Array.isArray(pendingData.payload)) {
          setPendingVideos(pendingData.payload);
        }
        if (statusData?.status && statusData.payload) {
          setAgentStatus(statusData.payload);
          if (statusData.payload.activeTarget) {
            setIsActiveTarget(statusData.payload.activeTarget.patientId === patientId);
          }
        }
      } catch {
        // Silent fallback
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [patientId]
  );

  useEffect(() => {
    void loadData(true);
  }, [loadData]);

  // إخبار الخادم بالمريض المفتوحة استمارة كشفه حالياً أمام الطبيب حتى ترتبط فيديوهات المنظار به مباشرةً
  const claimActiveContext = useCallback(
    async (isHeartbeat = false, showToast = false) => {
      if (!patientId || !canClaimActiveTarget) return;
      try {
        const res = await fetch('/api/endoscopy/active-context', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            patientId,
            appointmentId: appointmentId || null,
            windowId: windowIdRef.current,
            source: appointmentId ? 'exam' : 'profile',
            isHeartbeat,
          }),
          cache: 'no-store',
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.status && data?.payload) {
          const targeted = Boolean(data.payload.isTarget);
          setIsActiveTarget(targeted);
          if (showToast && targeted) {
            toast.success(
              tr(
                `تم توجيه استقبال فيديوهات المنظار التلقائي إلى: ${patientName || 'هذا المريض'}`,
                `Auto-receive endoscopy videos routed to: ${patientName || 'this patient'}`
              )
            );
          }
        }
      } catch {
        // Silent fallback
      }
    },
    [patientId, appointmentId, patientName, canClaimActiveTarget, tr]
  );

  useEffect(() => {
    if (!patientId || !canClaimActiveTarget) return;

    const currentWindowId = windowIdRef.current;
    void claimActiveContext(false, false);

    const onFocus = () => {
      void claimActiveContext(false, false);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && document.hasFocus()) {
        void claimActiveContext(false, false);
      }
    };
    const clearNow = () => {
      try {
        void fetch(
          `/api/endoscopy/active-context?windowId=${encodeURIComponent(currentWindowId)}`,
          { method: 'DELETE', keepalive: true }
        );
      } catch {}
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', clearNow);

    const heartbeatTimer = window.setInterval(() => {
      void claimActiveContext(true, false);
    }, 25_000);

    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', clearNow);
      window.clearInterval(heartbeatTimer);
      clearNow();
    };
  }, [patientId, canClaimActiveTarget, claimActiveContext]);

  // تحديث لحظي عبر Socket.IO عند وصول فيديو جديد أو تغيير حالته أو اتصال جهاز المنظار
  useEffect(() => {
    const unsub = subscribeEndoscopyEvents((evt) => {
      if (evt.type === 'agent_status' && evt.payload) {
        setAgentStatus((prev) => ({
          online: Boolean(evt.payload.online),
          agentUrl: evt.payload.agentUrl ?? prev?.agentUrl ?? null,
          lastSeenAt: evt.payload.lastSeenAt ?? prev?.lastSeenAt ?? null,
          watchFolder: evt.payload.watchFolder ?? prev?.watchFolder ?? null,
          pendingCount: prev?.pendingCount ?? 0,
        }));
        return;
      }
      if (evt.type === 'incoming' || evt.type === 'updated') {
        void loadData(false);
      }
    });
    return () => unsub();
  }, [loadData]);

  // البحث عن مريض لنقل الفيديو له
  useEffect(() => {
    if (!reassignVideo) return;
    const q = searchQuery.trim();
    if (q.length < 1) {
      setSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/patients/search?q=${encodeURIComponent(q)}`, {
          cache: 'no-store',
        });
        const data = await res.json().catch(() => []);
        const list = Array.isArray(data)
          ? data
          : Array.isArray(data?.payload)
            ? data.payload
            : [];
        setSearchResults(
          list.map((p: any) => ({
            id: String(p.id || p._id),
            fullName: String(p.fullName || ''),
            fileNumber: p.fileNumber,
            phone: p.phone,
          }))
        );
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [reassignVideo, searchQuery]);

  const handleLinkToCurrentPatient = async (videoId: string) => {
    if (!patientId) return;
    setBusyVideoId(videoId);
    try {
      const res = await fetch(`/api/endoscopy/${encodeURIComponent(videoId)}/link`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId,
          appointmentId: appointmentId || null,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.status) {
        toast.success(
          tr(
            `تم ربط فيديو المنظار بملف ${patientName || 'المريض'} بنجاح`,
            'Endoscopy video linked to patient'
          )
        );
        await loadData(false);
      } else {
        toast.error(data?.message || tr('تعذر ربط الفيديو', 'Failed to link video'));
      }
    } finally {
      setBusyVideoId(null);
    }
  };

  const handleReassignToPatient = async (targetPatient: PatientSearchHit) => {
    if (!reassignVideo) return;
    setBusyVideoId(reassignVideo.id);
    try {
      const res = await fetch(`/api/endoscopy/${encodeURIComponent(reassignVideo.id)}/link`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: targetPatient.id,
          appointmentId: null,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.status) {
        toast.success(
          tr(
            `تم نقل الفيديو إلى ملف: ${targetPatient.fullName}`,
            `Video moved to: ${targetPatient.fullName}`
          )
        );
        setReassignVideo(null);
        setSearchQuery('');
        await loadData(false);
      } else {
        toast.error(data?.message || tr('تعذر نقل الفيديو', 'Failed to move video'));
      }
    } finally {
      setBusyVideoId(null);
    }
  };

  const handleRemoveLink = async (video: EndoscopyVideoItem) => {
    setBusyVideoId(video.id);
    try {
      const res = await fetch(`/api/endoscopy/${encodeURIComponent(video.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.status) {
        toast.success(
          tr(
            'تم إزالة الرابط من ملف المريض (الفيديو الأصلي ما زال محفوظاً على جهاز المنظار)',
            'Video link removed (original file remains on Endoscopy PC)'
          )
        );
        await loadData(false);
      } else {
        toast.error(data?.message || tr('تعذر إزالة الرابط', 'Failed to remove link'));
      }
    } finally {
      setBusyVideoId(null);
    }
  };

  const openVideoPage = (video: EndoscopyVideoItem) => {
    const viewerUrl = `/endoscopy-viewer/${encodeURIComponent(video.id)}`;
    const winTitle = `${video.title} · ميدورا (Medora)`;
    if (typeof window !== 'undefined' && (window as any).electronAPI?.openNewWindow) {
      (window as any).electronAPI.openNewWindow(viewerUrl, winTitle);
    } else {
      window.open(viewerUrl, '_blank');
    }
  };

  if (!patientId) return null;

  return (
    <section
      id={sectionId}
      dir={dir}
      className="bg-white rounded-3xl border border-[#D0E5DC] shadow-xs overflow-hidden print:hidden scroll-mt-24"
    >
      {/* Header */}
      <div className="px-5 py-4 bg-gradient-to-r from-[#F4FBF8] to-white border-b border-[#E3F1EB] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#0B7B5E] text-white flex items-center justify-center shadow-xs shrink-0">
            <Video className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-black text-sm sm:text-base text-[#074C3A]">
                {tr('فيديوهات المنظار الطبي', 'Endoscopy Videos')}
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-[#E3F5EE] text-[#0B7B5E] border border-[#CBE7DB]">
                {videos.length}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                  agentStatus?.online
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-500 border-slate-200'
                }`}
                title={
                  agentStatus?.agentUrl
                    ? `${agentStatus.agentUrl}`
                    : tr('أداة جهاز المنظار غير متصلة حالياً', 'Endoscopy agent offline')
                }
              >
                {agentStatus?.online ? (
                  <>
                    <Wifi className="w-3 h-3 text-emerald-600" />
                    <span>{tr('جهاز المنظار متصل', 'Scope PC Online')}</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3 h-3 text-slate-400" />
                    <span>{tr('جهاز المنظار غير متصل', 'Scope PC Offline')}</span>
                  </>
                )}
              </span>
              {canClaimActiveTarget && (
                isActiveTarget ? (
                  <span
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-[#E3F5EE] text-[#074C3A] border border-[#0B7B5E]/30"
                    title={tr(
                      'أي فيديو جديد يُحفظ على جهاز المنظار سيرتبط تلقائياً بهذا المريض',
                      'Any new video saved on Endoscopy PC will auto-link to this patient'
                    )}
                  >
                    <Radio className="w-3 h-3 text-[#0B7B5E] animate-pulse" />
                    <span>{tr('يستقبل المنظار الآن', 'Receiving Scope Videos')}</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void claimActiveContext(false, true)}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 transition-colors cursor-pointer"
                    title={tr(
                      'اضغط لتوجيه استقبال فيديوهات المنظار التلقائي إلى هذا المريض',
                      'Click to route incoming endoscopy videos to this patient'
                    )}
                  >
                    <Radio className="w-3 h-3 text-amber-600" />
                    <span>{tr('توجيه المنظار لهذا المريض', 'Route Scope Here')}</span>
                  </button>
                )
              )}
            </div>
            <p className="text-[11px] text-slate-500 font-medium mt-0.5">
              {tr(
                'بث مباشر سريع من جهاز المنظار بدون تخزين على اللابتوب — اضغط على أي رابط للمشاهدة فوراً',
                'Instant LAN streaming from Endoscopy PC (zero laptop storage) — click any link to watch'
              )}
              {agentStatus?.watchFolder && (
                <span className="ms-2 text-[10px] font-mono text-slate-400" dir="ltr">
                  ({agentStatus.watchFolder})
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setIsBrowserModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0B7B5E] hover:bg-[#09634C] text-white text-xs font-black shadow-2xs transition-all cursor-pointer"
            title={tr(
              'تصفّح الفيديوهات الموجودة على جهاز المنظار واختر منها لربطها بالمريض',
              'Browse videos on Endoscopy PC and select to link'
            )}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>{tr('اختيار من جهاز المنظار', 'Pick from Scope PC')}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsFolderModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-[#E3F5EE] border border-slate-200 hover:border-[#0B7B5E]/40 text-slate-700 hover:text-[#074C3A] text-xs font-bold transition-all cursor-pointer"
            title={tr('تحديد أو تغيير مجلد فيديوهات المنظار', 'Set or change endoscopy folder path')}
          >
            <Settings className="w-3.5 h-3.5 text-[#0B7B5E]" />
            <span>{tr('مسار المجلد', 'Folder Path')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setRefreshing(true);
              void loadData(true);
            }}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 text-xs font-bold transition-all cursor-pointer disabled:opacity-60"
            title={tr('تحديث', 'Refresh')}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Pending Unlinked Videos Banner */}
      {pendingVideos.length > 0 && (
        <div className="px-5 py-3.5 bg-amber-50/90 border-b border-amber-200/80 space-y-2">
          <div className="flex items-center gap-2 text-xs font-black text-amber-900">
            <Link2 className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              {tr(
                `يوجد (${pendingVideos.length}) فيديو منظار وارد من جهاز المنظار غير مربوط بمريض بعد:`,
                `${pendingVideos.length} incoming unlinked endoscopy video(s):`
              )}
            </span>
          </div>
          <div className="space-y-1.5">
            {pendingVideos.map((pv) => (
              <div
                key={pv.id}
                className="flex flex-wrap items-center justify-between gap-2 bg-white border border-amber-200 rounded-2xl px-3.5 py-2.5 shadow-2xs"
              >
                <div className="min-w-0">
                  <div className="text-xs font-black text-slate-800 truncate">{pv.title}</div>
                  <div className="text-[11px] text-slate-500 flex items-center gap-2 flex-wrap">
                    <span>{formatVideoDateTime(pv.recordedAt || pv.createdAt, isAr)}</span>
                    <span>·</span>
                    <span dir="ltr">{formatVideoSize(pv.fileSize)}</span>
                    <span>·</span>
                    <span dir="ltr" className="font-mono text-[10px] text-slate-400">
                      {pv.fileName}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveVideo(pv)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                  >
                    <Play className="w-3 h-3" />
                    <span>{tr('معاينة', 'Preview')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyVideoId === pv.id}
                    onClick={() => handleLinkToCurrentPatient(pv.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0B7B5E] hover:bg-[#09634C] text-white text-[11px] font-black shadow-2xs cursor-pointer disabled:opacity-50"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>{tr('ربط بهذا المريض', 'Link to Patient')}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Linked Videos List */}
      <div className="p-5">
        {loading ? (
          <div className="py-6 text-center text-xs text-slate-400 font-bold">
            {tr('جاري تحميل روابط فيديوهات المنظار...', 'Loading endoscopy video links...')}
          </div>
        ) : videos.length === 0 ? (
          <div className="py-6 px-4 text-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 space-y-1.5">
            <Video className="w-7 h-7 text-slate-300 mx-auto" />
            <p className="text-xs font-bold text-slate-500">
              {tr(
                'لا توجد فيديوهات منظار مربوطة بهذا المريض حتى الآن',
                'No endoscopy videos linked to this patient yet'
              )}
            </p>
            <p className="text-[11px] text-slate-400">
              {tr(
                'بمجرد حفظ فيديو على جهاز المنظار وهذه الصفحة مفتوحة أمامك، سيظهر رابطه هنا تلقائياً باسم المريض والتاريخ.',
                'Once a video is saved on the Endoscopy PC while this sheet is open, its link appears here automatically.'
              )}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {videos.length > 4 && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  type="text"
                  value={videoFilterQuery}
                  onChange={(e) => setVideoFilterQuery(e.target.value)}
                  placeholder={tr(
                    `بحث سريع في فيديوهات المريض (${videos.length} فيديو) بالاسم أو التاريخ...`,
                    `Quick search patient videos (${videos.length}) by title or date...`
                  )}
                  className="w-full h-9 ps-8 pe-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-xs font-bold focus:outline-none focus:border-[#0B7B5E]"
                />
              </div>
            )}

            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pe-1">
              {videosPagination.paginatedItems.map((video) => (
              <div
                key={video.id}
                className="group flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl border border-[#D0E5DC]/90 bg-[#F9FDFB] hover:bg-[#EDF9F4] hover:border-[#0B7B5E]/50 transition-all"
              >
                {/* Clickable Video Link */}
                <button
                  type="button"
                  onClick={() => setActiveVideo(video)}
                  className="flex items-center gap-3 text-start min-w-0 flex-1 cursor-pointer"
                >
                  <div className="w-11 h-11 rounded-2xl bg-[#0B7B5E] group-hover:bg-[#074C3A] text-white flex items-center justify-center shadow-xs shrink-0 transition-colors">
                    <Play className="w-5 h-5 fill-white" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-black text-xs sm:text-sm text-[#074C3A] group-hover:underline truncate">
                      {video.title}
                    </div>
                    <div className="flex items-center gap-2.5 text-[11px] text-slate-500 font-medium mt-0.5 flex-wrap">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-[#0B7B5E]" />
                        <span>{formatVideoDateTime(video.recordedAt || video.createdAt, isAr)}</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <HardDrive className="w-3 h-3 text-slate-400" />
                        <span dir="ltr">{formatVideoSize(video.fileSize)}</span>
                      </span>
                      <span dir="ltr" className="font-mono text-[10px] text-slate-400 truncate max-w-[200px]">
                        {video.fileName}
                      </span>
                    </div>
                  </div>
                </button>

                {/* Row Actions */}
                <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setActiveVideo(video)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0B7B5E] hover:bg-[#09634C] text-white text-[11px] font-black shadow-2xs transition-all cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-white" />
                    <span>{tr('مشاهدة', 'Watch')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openVideoPage(video)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold transition-colors cursor-pointer"
                    title={tr('فتح في صفحة مستقلة', 'Open in dedicated page')}
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                    <span className="hidden md:inline">{tr('صفحة مستقلة', 'Page')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setReassignVideo(video);
                      setSearchQuery('');
                      setSearchResults([]);
                    }}
                    className="p-1.5 rounded-xl bg-white hover:bg-sky-50 border border-slate-200 hover:border-sky-300 text-slate-500 hover:text-sky-700 transition-colors cursor-pointer"
                    title={tr('نقل الرابط لمريض آخر', 'Move link to another patient')}
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    disabled={busyVideoId === video.id}
                    onClick={() => handleRemoveLink(video)}
                    className="p-1.5 rounded-xl bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-300 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer disabled:opacity-50"
                    title={tr(
                      'إزالة الرابط من الملف (لا يحذف الفيديو من جهاز المنظار)',
                      'Unlink video (keeps original file on Endoscopy PC)'
                    )}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
            </div>
            <PaginationBar
              page={videosPagination.page}
              pageSize={videosPagination.pageSize}
              totalItems={videosPagination.totalItems}
              totalPages={videosPagination.totalPages}
              onPageChange={videosPagination.setPage}
              itemLabelAr="فيديو"
              itemLabelEn="videos"
              hideIfSinglePage
              compact
              className="rounded-2xl border border-slate-100"
            />
          </div>
        )}
      </div>

      {/* Modal: Video Player */}
      <EndoscopyVideoPlayerModal
        video={activeVideo}
        onClose={() => setActiveVideo(null)}
      />

      {/* Modal: Pick Existing Videos from Endoscopy PC */}
      <EndoscopyAgentBrowserModal
        isOpen={isBrowserModalOpen}
        patientId={patientId}
        patientName={patientName}
        appointmentId={appointmentId}
        onClose={() => setIsBrowserModalOpen(false)}
        onAttached={() => void loadData(false)}
        onOpenFolderSettings={() => setIsFolderModalOpen(true)}
      />

      {/* Modal: Choose / Change Watched Folder on Endoscopy PC */}
      <EndoscopyFolderSettingsModal
        isOpen={isFolderModalOpen}
        agentStatus={agentStatus}
        onClose={() => setIsFolderModalOpen(false)}
        onSaved={() => void loadData(true)}
      />

      {/* Modal: Reassign Video to Another Patient */}
      {reassignVideo && (
        <div
          dir={dir}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setReassignVideo(null);
          }}
          className="fixed inset-0 z-[100] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
              <div className="min-w-0">
                <h4 className="font-black text-sm text-slate-800">
                  {tr('نقل فيديو المنظار لمريض آخر', 'Move Endoscopy Video to Another Patient')}
                </h4>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">{reassignVideo.fileName}</p>
              </div>
              <button
                type="button"
                onClick={() => setReassignVideo(null)}
                className="p-1.5 rounded-xl hover:bg-slate-200 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={tr('ابحث باسم المريض أو رقمه أو الكود...', 'Search patient name, phone, or code...')}
                  className="w-full h-10 ps-9 pe-3 rounded-xl border border-slate-200 text-xs font-bold focus:outline-none focus:border-[#0B7B5E]"
                />
              </div>

              <div className="max-h-60 overflow-y-auto space-y-1.5">
                {searching ? (
                  <p className="text-center text-xs text-slate-400 py-4">{tr('جاري البحث...', 'Searching...')}</p>
                ) : searchResults.length === 0 ? (
                  <p className="text-center text-xs text-slate-400 py-4">
                    {searchQuery.trim()
                      ? tr('لا توجد نتائج مطابقة', 'No matching patients')
                      : tr('اكتب اسم المريض للبحث', 'Type patient name to search')}
                  </p>
                ) : (
                  searchResults.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      disabled={busyVideoId === reassignVideo.id}
                      onClick={() => handleReassignToPatient(p)}
                      className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-[#0B7B5E] hover:bg-[#E3F5EE]/60 text-start transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-black text-slate-800 truncate">{p.fullName}</div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          {p.fileNumber ? `#${p.fileNumber}` : ''} {p.phone ? `· ${p.phone}` : ''}
                        </div>
                      </div>
                      <span className="text-[11px] font-black text-[#0B7B5E] shrink-0">
                        {tr('اختيار', 'Select')}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
