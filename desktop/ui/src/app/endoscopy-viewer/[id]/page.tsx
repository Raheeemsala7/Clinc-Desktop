'use client';

import React, { useEffect, useState, use } from 'react';
import { Video, RefreshCw, WifiOff, ArrowRight, Calendar, HardDrive } from 'lucide-react';
import { useAppLocale } from '@/shared/hooks/use-app-locale';
import {
  type EndoscopyVideoItem,
  formatVideoDateTime,
  formatVideoSize,
} from '@/features/endoscopy/types';

export default function EndoscopyViewerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { isAr, dir, tr } = useAppLocale();
  const [video, setVideo] = useState<EndoscopyVideoItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [isPreparing, setIsPreparing] = useState(true);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMsg(null);
    fetch(`/api/endoscopy/${encodeURIComponent(id)}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        if (data?.status && data?.payload) {
          setVideo(data.payload);
          if (typeof document !== 'undefined') {
            document.title = `${data.payload.title} · ميدورا (Medora)`;
          }
        } else {
          setErrorMsg(data?.message || tr('تعذر العثور على رابط الفيديو', 'Video not found'));
        }
      })
      .catch(() => {
        if (active) setErrorMsg(tr('تعذر تحميل بيانات الفيديو', 'Failed to load video metadata'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id, tr]);

  const handleVideoError = async () => {
    try {
      const probe = await fetch(`/api/endoscopy/${encodeURIComponent(id)}/stream`, {
        headers: { Range: 'bytes=0-1' },
        cache: 'no-store',
      });
      if (!probe.ok && probe.status !== 206) {
        const data = await probe.json().catch(() => null);
        setStreamError(
          data?.message ||
            tr(
              'جهاز المنظار غير متصل حالياً — يرجى تشغيل جهاز المنظار لعرض الفيديو',
              'Endoscopy PC is offline — turn it on to play this video'
            )
        );
        return;
      }
      setStreamError(tr('تعذر تشغيل الفيديو داخل المتصفح', 'Failed to decode video stream'));
    } catch {
      setStreamError(tr('تعذر الاتصال بخدمة بث الفيديو', 'Failed to reach stream server'));
    }
  };

  return (
    <div dir={dir} className="min-h-screen bg-slate-950 text-white flex flex-col">
      {/* Top Bar */}
      <header className="px-5 py-3.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-[#0B7B5E] flex items-center justify-center shrink-0">
            <Video className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <h1 className="font-black text-sm sm:text-base truncate">
              {video?.title || tr('عرض فيديو المنظار', 'Endoscopy Video Viewer')}
            </h1>
            {video && (
              <div className="flex items-center gap-3 text-xs text-slate-400 flex-wrap">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{formatVideoDateTime(video.recordedAt || video.createdAt, isAr)}</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <HardDrive className="w-3.5 h-3.5 text-sky-400" />
                  <span dir="ltr">{formatVideoSize(video.fileSize)}</span>
                </span>
                <span dir="ltr" className="font-mono text-[11px] text-slate-500">
                  {video.fileName}
                </span>
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            if (window.history.length > 1) {
              window.history.back();
            } else {
              window.close();
            }
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 border border-slate-700 cursor-pointer shrink-0"
        >
          <ArrowRight className={`w-4 h-4 ${!isAr ? 'rotate-180' : ''}`} />
          <span>{tr('رجوع / إغلاق', 'Back / Close')}</span>
        </button>
      </header>

      {/* Main Player */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        {loading ? (
          <div className="text-slate-400 text-sm font-bold animate-pulse">
            {tr('جاري تحميل بيانات فيديو المنظار...', 'Loading endoscopy video...')}
          </div>
        ) : errorMsg ? (
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center max-w-md space-y-3">
            <WifiOff className="w-10 h-10 text-rose-400 mx-auto" />
            <p className="font-black text-sm text-white">{errorMsg}</p>
          </div>
        ) : streamError ? (
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center max-w-md space-y-4">
            <WifiOff className="w-10 h-10 text-amber-400 mx-auto" />
            <p className="font-black text-sm text-white">{streamError}</p>
            <button
              type="button"
              onClick={() => {
                setStreamError(null);
                setIsPreparing(true);
                setReloadNonce((n) => n + 1);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B7B5E] hover:bg-[#09634C] text-white text-xs font-black cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{tr('إعادة المحاولة', 'Retry')}</span>
            </button>
          </div>
        ) : (
          <div className="relative w-full max-w-5xl bg-black rounded-3xl overflow-hidden border border-slate-800 shadow-2xl">
            {isPreparing && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-black/70 pointer-events-none">
                <RefreshCw className="w-6 h-6 text-emerald-400 animate-spin" />
                <p className="text-xs font-bold text-slate-200">
                  {tr('جاري تجهيز وتشغيل الفيديو من جهاز المنظار...', 'Preparing video stream from Endoscopy PC...')}
                </p>
              </div>
            )}
            <video
              key={`${id}-${reloadNonce}`}
              src={`/api/endoscopy/${encodeURIComponent(id)}/stream?v=${reloadNonce}`}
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
              className="w-full max-h-[82vh] object-contain bg-black"
            />
          </div>
        )}
      </main>
    </div>
  );
}
