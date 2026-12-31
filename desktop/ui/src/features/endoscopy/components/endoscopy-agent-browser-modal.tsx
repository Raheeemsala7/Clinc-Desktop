'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  X,
  Search,
  Video,
  Play,
  Link2,
  CheckCircle2,
  RefreshCw,
  FolderOpen,
  Calendar,
  HardDrive,
  WifiOff,
  Settings,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAppLocale } from '@/shared/hooks/use-app-locale';
import { usePagination } from '@/shared/hooks/use-pagination';
import { PaginationBar } from '@/shared/components/pagination-bar';
import {
  type EndoscopyAgentFileItem,
  formatVideoDateTime,
  formatVideoSize,
} from '../types';

interface EndoscopyAgentBrowserModalProps {
  isOpen: boolean;
  patientId: string;
  patientName?: string;
  appointmentId?: string;
  onClose: () => void;
  onAttached: () => void;
  onOpenFolderSettings: () => void;
}

export function EndoscopyAgentBrowserModal({
  isOpen,
  patientId,
  patientName,
  appointmentId,
  onClose,
  onAttached,
  onOpenFolderSettings,
}: EndoscopyAgentBrowserModalProps) {
  const { isAr, dir, tr } = useAppLocale();
  const [files, setFiles] = useState<EndoscopyAgentFileItem[]>([]);
  const [watchFolder, setWatchFolder] = useState<string>('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [attachingPath, setAttachingPath] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<EndoscopyAgentFileItem | null>(null);

  const filesPagination = usePagination(files, 15, [query, isOpen]);

  const loadFiles = useCallback(
    async (search = '') => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const qs = search.trim() ? `?q=${encodeURIComponent(search.trim())}` : '';
        const res = await fetch(`/api/endoscopy/agent/files${qs}`, { cache: 'no-store' });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.status && data?.payload) {
          setWatchFolder(data.payload.watchFolder || '');
          setFiles(Array.isArray(data.payload.files) ? data.payload.files : []);
        } else {
          setFiles([]);
          setErrorMsg(
            data?.message ||
              tr(
                'جهاز المنظار غير متصل حالياً — تأكد من تشغيل أداة الربط على جهاز المنظار',
                'Endoscopy PC is offline — please start the endoscopy agent'
              )
          );
        }
      } catch {
        setFiles([]);
        setErrorMsg(tr('تعذر الاتصال بجهاز المنظار', 'Failed to reach Endoscopy PC'));
      } finally {
        setLoading(false);
      }
    },
    [tr]
  );

  useEffect(() => {
    if (!isOpen) return;
    setPreviewFile(null);
    const timer = setTimeout(() => {
      void loadFiles(query);
    }, query ? 220 : 0);
    return () => clearTimeout(timer);
  }, [isOpen, query, loadFiles]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewFile) setPreviewFile(null);
        else onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, previewFile, onClose]);

  const handleAttach = async (file: EndoscopyAgentFileItem) => {
    setAttachingPath(file.relativePath);
    try {
      const res = await fetch('/api/endoscopy/agent/attach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          relativePath: file.relativePath,
          fileName: file.fileName,
          fileSize: file.fileSize,
          recordedAt: file.recordedAt,
          patientId,
          appointmentId: appointmentId || null,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.status) {
        toast.success(
          tr(
            `تم حفظ رابط الفيديو في ملف ${patientName || 'المريض'} بنجاح`,
            `Video linked to ${patientName || 'patient'} successfully`
          )
        );
        onAttached();
        void loadFiles(query);
      } else {
        toast.error(data?.message || tr('تعذر ربط الفيديو بالمريض', 'Failed to attach video'));
      }
    } finally {
      setAttachingPath(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      dir={dir}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[105] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 print:hidden animate-in fade-in-0 duration-150"
    >
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#074C3A] to-[#0B7B5E] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
              <FolderOpen className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h3 className="font-black text-sm sm:text-base">
                {tr('اختيار فيديو من جهاز المنظار', 'Pick Video from Endoscopy PC')}
              </h3>
              <p className="text-[11px] text-emerald-100 truncate">
                {patientName
                  ? tr(`المريض الحالي: ${patientName}`, `Current patient: ${patientName}`)
                  : tr('اختر أي فيديو للمعاينة أو الربط بملف المريض', 'Preview or link any video')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFolderSettings();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{tr('تغيير المجلد', 'Change Folder')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search & Watch Folder Bar */}
        <div className="px-5 py-3 bg-[#F8FBF9] border-b border-slate-200 space-y-2 shrink-0">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tr('ابحث باسم ملف الفيديو أو المجلد الفرعي...', 'Search video file name...')}
                className="w-full h-10 ps-9 pe-3 rounded-xl border border-slate-300 bg-white text-xs font-bold focus:outline-none focus:border-[#0B7B5E]"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadFiles(query)}
              disabled={loading}
              className="h-10 px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{tr('تحديث', 'Refresh')}</span>
            </button>
          </div>

          {watchFolder && (
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span className="truncate">
                {tr('المجلد الحالي على جهاز المنظار:', 'Watched folder:')}{' '}
                <strong dir="ltr" className="font-mono text-slate-700">
                  {watchFolder}
                </strong>
              </span>
              <span className="font-bold text-[#0B7B5E] shrink-0">
                {tr(`${files.length} فيديو`, `${files.length} video(s)`)}
              </span>
            </div>
          )}
        </div>

        {/* Inline Preview Player when doctor clicks "معاينة" */}
        {previewFile && (
          <div className="bg-slate-950 text-white border-b border-slate-800 shrink-0">
            <div className="px-4 py-2 bg-slate-900 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Video className="w-4 h-4 text-emerald-400 shrink-0" />
                <span dir="ltr" className="text-xs font-mono font-bold truncate">
                  {previewFile.fileName}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={attachingPath === previewFile.relativePath}
                  onClick={() => handleAttach(previewFile)}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#0B7B5E] hover:bg-[#09634C] text-white text-[11px] font-black cursor-pointer disabled:opacity-50"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>{tr('ربط بهذا المريض', 'Link to Patient')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewFile(null)}
                  className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <video
              key={previewFile.relativePath}
              src={`/api/endoscopy/agent/preview?file=${encodeURIComponent(previewFile.relativePath)}`}
              controls
              autoPlay
              playsInline
              preload="metadata"
              className="w-full max-h-[260px] object-contain bg-black"
            />
          </div>
        )}

        {/* Files List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2 min-h-[260px]">
          {loading ? (
            <div className="py-12 text-center text-xs font-bold text-slate-400">
              {tr('جاري جلب قائمة الفيديوهات من جهاز المنظار...', 'Loading videos from Endoscopy PC...')}
            </div>
          ) : errorMsg ? (
            <div className="py-10 px-4 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
                <WifiOff className="w-6 h-6" />
              </div>
              <p className="text-xs font-black text-slate-800">{errorMsg}</p>
            </div>
          ) : files.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Video className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-xs font-bold text-slate-500">
                {tr(
                  'لا توجد ملفات فيديو (MP4 / MPEG / AVI) داخل المجلد المحدد حالياً.',
                  'No video files (MP4 / MPEG / AVI) found in the selected folder.'
                )}
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFolderSettings();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#E3F5EE] hover:bg-[#d2efe4] text-[#074C3A] text-xs font-black cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>{tr('تغيير مسار مجلد المنظار', 'Change Scope Folder')}</span>
              </button>
            </div>
          ) : (
            filesPagination.paginatedItems.map((file) => {
              const isLinkedToMe = file.linkedPatientId === patientId;
              const isLinkedOther = Boolean(file.linkedPatientId && file.linkedPatientId !== patientId);
              const isBusy = attachingPath === file.relativePath;

              return (
                <div
                  key={file.relativePath}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-2xl border transition-all ${
                    isLinkedToMe
                      ? 'bg-[#EDF9F4] border-[#0B7B5E]/40'
                      : 'bg-white border-slate-200 hover:border-[#0B7B5E]/40 hover:bg-[#F9FDFB]'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span dir="ltr" className="font-mono font-black text-xs text-slate-800 truncate">
                        {file.fileName}
                      </span>
                      {isLinkedToMe ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-[#074C3A] text-[10px] font-black">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{tr('مربوط بهذا المريض', 'Linked here')}</span>
                        </span>
                      ) : isLinkedOther ? (
                        <span className="px-2 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-sky-800 text-[10px] font-bold">
                          {tr(`مربوط بـ: ${file.linkedPatientName || 'مريض آخر'}`, `Linked: ${file.linkedPatientName || 'Other'}`)}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[10px] font-bold">
                          {tr('غير مربوط', 'Unlinked')}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5 text-[11px] text-slate-500 flex-wrap">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-[#0B7B5E]" />
                        <span>{formatVideoDateTime(file.recordedAt, isAr)}</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <HardDrive className="w-3 h-3 text-slate-400" />
                        <span dir="ltr">{formatVideoSize(file.fileSize)}</span>
                      </span>
                      {file.folderName && (
                        <span dir="ltr" className="font-mono text-[10px] text-slate-400">
                          📁 {file.folderName}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPreviewFile(file)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      <span>{tr('معاينة', 'Preview')}</span>
                    </button>

                    {!isLinkedToMe && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleAttach(file)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0B7B5E] hover:bg-[#09634C] text-white text-[11px] font-black shadow-2xs cursor-pointer disabled:opacity-50"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>
                          {isBusy
                            ? tr('جاري الربط...', 'Linking...')
                            : isLinkedOther
                              ? tr('نقل لهذا المريض', 'Move Here')
                              : tr('اختيار وربط', 'Select & Link')}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {!loading && !errorMsg && files.length > 0 && (
          <PaginationBar
            page={filesPagination.page}
            pageSize={filesPagination.pageSize}
            totalItems={filesPagination.totalItems}
            totalPages={filesPagination.totalPages}
            onPageChange={filesPagination.setPage}
            onPageSizeChange={filesPagination.setPageSize}
            pageSizeOptions={[10, 15, 30, 50]}
            itemLabelAr="فيديو"
            itemLabelEn="videos"
            hideIfSinglePage
            compact
            className="shrink-0"
          />
        )}
      </div>
    </div>
  );
}
