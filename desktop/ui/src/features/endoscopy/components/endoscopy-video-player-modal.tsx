'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  X,
  Video,
  ExternalLink,
  RefreshCw,
  WifiOff,
  Calendar,
  HardDrive,
} from 'lucide-react';
import { useAppLocale } from '@/shared/hooks/use-app-locale';
import {
  type EndoscopyVideoItem,
  formatVideoDateTime,
  formatVideoSize,
} from '../types';

interface EndoscopyVideoPlayerModalProps {
  video: EndoscopyVideoItem | null;
  onClose: () => void;
}

export function EndoscopyVideoPlayerModal({
  video,
  onClose,
}: EndoscopyVideoPlayerModalProps) {
  const { isAr, dir, tr } = useAppLocale();
  const [streamError, setStreamError] = useState<string | null>(null);
  const [isPreparing, setIsPreparing] = useState(true);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    setStreamError(null);
    setIsPreparing(true);
    setReloadNonce(0);
  }, [video?.id]);

  useEffect(() => {
    if (!video) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [video, onClose]);

  const handleVideoError = useCallback(async () => {
    if (!video) return;
    try {
      const probe = await fetch(`/api/endoscopy/${encodeURIComponent(video.id)}/stream`, {
        method: 'GET',
        headers: { Range: 'bytes=0-1' },
        cache: 'no-store',
      });
      if (!probe.ok && probe.status !== 206) {
        const data = await probe.json().catch(() => null);
        setStreamError(
          data?.message ||
            tr(
              'جهاز المنظار غير متصل حالياً — يرجى تشغيل جهاز المنظار لعرض الفيديو',
              'Endoscopy PC is currently offline — please turn it on to play this video'
            )
        );
        return;
      }
      setStreamError(
        tr(
          'تعذر تشغيل هذا الفيديو داخل المشغل (تحقق من صيغة الفيديو MP4 H.264)',
          'Unable to play this video in player (check MP4 H.264 codec)'
        )
      );
    } catch {
      setStreamError(
        tr(
          'تعذر الاتصال بخدمة بث الفيديو — تأكد من اتصال جهاز المنظار بالشبكة',
          'Could not connect to video streaming service'
        )
      );
    }
  }, [video, tr]);

  if (!video) return null;

  const streamUrl = `/api/endoscopy/${encodeURIComponent(video.id)}/stream?v=${reloadNonce}`;
  const viewerPageUrl = `/endoscopy-viewer/${encodeURIComponent(video.id)}`;

  const openInDedicatedPage = () => {
    const winTitle = `${video.title} · ميدورا (Medora)`;
    if (typeof window !== 'undefined' && (window as any).electronAPI?.openNewWindow) {
      (window as any).electronAPI.openNewWindow(viewerPageUrl, winTitle);
    } else {
      window.open(viewerPageUrl, '_blank');
    }
  };

  return (
    <div
      dir={dir}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[100] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 print:hidden animate-in fade-in-0 duration-150"
    >
      <div className="bg-slate-900 text-white rounded-3xl border border-slate-700/80 shadow-2xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-[#0B7B5E] text-white flex items-center justify-center shrink-0 shadow-sm">
              <Video className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-black text-sm sm:text-base text-white truncate">
                {video.title}
              </h3>
              <div className="flex items-center gap-3 text-[11px] text-slate-400 font-medium flex-wrap">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-emerald-400" />
                  <span>{formatVideoDateTime(video.recordedAt || video.createdAt, isAr)}</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <HardDrive className="w-3 h-3 text-sky-400" />
                  <span dir="ltr">{formatVideoSize(video.fileSize)}</span>
                </span>
                <span dir="ltr" className="font-mono text-[10px] text-slate-500 truncate max-w-[200px]">
                  {video.fileName}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openInDedicatedPage}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 transition-colors cursor-pointer"
              title={tr('فتح الفيديو في صفحة/نافذة مستقلة', 'Open video in dedicated page/window')}
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{tr('صفحة مستقلة', 'Open Page')}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              title={tr('إغلاق', 'Close')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Video Container */}
        <div className="relative bg-black flex-1 min-h-[320px] sm:min-h-[460px] flex items-center justify-center">
          {streamError ? (
            <div className="p-8 text-center max-w-md space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
                <WifiOff className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <p className="text-sm font-black text-white">{streamError}</p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {tr(
                    'الفيديو مخزّن على جهاز المنظار فقط ولا يشغل مساحة على اللابتوب. تأكد من تشغيل جهاز المنظار واتصاله بنفس الشبكة ثم أعد المحاولة.',
                    'This video is stored only on the Endoscopy PC. Ensure the Endoscopy PC is powered on and connected to the same network, then retry.'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setStreamError(null);
                  setIsPreparing(true);
                  setReloadNonce((n) => n + 1);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B7B5E] hover:bg-[#09634C] text-white text-xs font-black transition-all cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{tr('إعادة المحاولة', 'Retry Playback')}</span>
              </button>
            </div>
          ) : (
            <>
              {isPreparing && (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-black/70 pointer-events-none">
                  <RefreshCw className="w-6 h-6 text-emerald-400 animate-spin" />
                  <p className="text-xs font-bold text-slate-200">
                    {tr('جاري تجهيز وتشغيل الفيديو من جهاز المنظار...', 'Preparing video stream from Endoscopy PC...')}
                  </p>
                </div>
              )}
              <video
                key={`${video.id}-${reloadNonce}`}
                src={streamUrl}
                controls
                autoPlay
                playsInline
                preload="metadata"
                onLoadedData={() => setIsPreparing(false)}
                onCanPlay={() => setIsPreparing(false)}
                onPlaying={() => setIsPreparing(false)}
                onError={() => {
                  setIsPreparing(false);
                  void handleVideoError();
                }}
                className="w-full h-full max-h-[75vh] object-contain bg-black"
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
