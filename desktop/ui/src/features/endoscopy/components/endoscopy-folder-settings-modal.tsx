'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  X,
  Folder,
  FolderOpen,
  HardDrive,
  ArrowUp,
  Check,
  RefreshCw,
  WifiOff,
  Video,
  Settings,
  Network,
  Copy,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAppLocale } from '@/shared/hooks/use-app-locale';
import type { EndoscopyAgentStatus, EndoscopyBrowseResult } from '../types';

interface EndoscopyFolderSettingsModalProps {
  isOpen: boolean;
  agentStatus: EndoscopyAgentStatus | null;
  onClose: () => void;
  onSaved: () => void;
}

export function EndoscopyFolderSettingsModal({
  isOpen,
  agentStatus,
  onClose,
  onSaved,
}: EndoscopyFolderSettingsModalProps) {
  const { dir, tr } = useAppLocale();
  const [browseData, setBrowseData] = useState<EndoscopyBrowseResult | null>(null);
  const [manualPath, setManualPath] = useState('');
  const [manualAgentUrl, setManualAgentUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [connectingIp, setConnectingIp] = useState(false);
  const [showNetworkSettings, setShowNetworkSettings] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPath = useCallback(
    async (targetPath = '') => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const qs = targetPath ? `?path=${encodeURIComponent(targetPath)}` : '';
        const res = await fetch(`/api/endoscopy/agent/browse${qs}`, { cache: 'no-store' });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.status && data?.payload) {
          const payload = data.payload as EndoscopyBrowseResult;
          setBrowseData(payload);
          if (payload.currentPath) {
            setManualPath(payload.currentPath);
          } else if (payload.watchFolder) {
            setManualPath(payload.watchFolder);
          }
        } else {
          setBrowseData(null);
          setErrorMsg(
            data?.message ||
              tr(
                'جهاز المنظار غير متصل حالياً — تأكد من تشغيل أداة ربط المنظار على جهاز المنظار',
                'Endoscopy PC is offline — please start the endoscopy agent first'
              )
          );
        }
      } catch {
        setBrowseData(null);
        setErrorMsg(
          tr(
            'تعذر الاتصال بجهاز المنظار حالياً',
            'Unable to connect to Endoscopy PC'
          )
        );
      } finally {
        setLoading(false);
      }
    },
    [tr]
  );

  useEffect(() => {
    if (!isOpen) return;
    setManualPath(agentStatus?.watchFolder || '');
    setManualAgentUrl(agentStatus?.agentUrl || '');
    setShowNetworkSettings(!agentStatus?.online);
    void loadPath(agentStatus?.watchFolder || '');
  }, [isOpen, agentStatus?.watchFolder, agentStatus?.agentUrl, agentStatus?.online, loadPath]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const handleSave = async (pathToSave?: string) => {
    const chosen = (pathToSave ?? manualPath).trim();
    if (!chosen) {
      toast.error(tr('يرجى تحديد مسار المجلد أولاً', 'Please select a folder path first'));
      return;
    }

    setSaving(true);
    try {
      const body: Record<string, string> = { watchFolder: chosen };
      if (manualAgentUrl.trim() && manualAgentUrl.trim() !== (agentStatus?.agentUrl || '')) {
        body.agentUrl = manualAgentUrl.trim();
      }

      const res = await fetch('/api/endoscopy/agent/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.status) {
        toast.success(
          tr(
            `تم اعتماد مجلد المنظار بنجاح: ${data.payload?.watchFolder || chosen}`,
            `Endoscopy folder saved: ${data.payload?.watchFolder || chosen}`
          )
        );
        onSaved();
        onClose();
      } else {
        toast.error(
          data?.message || tr('تعذر حفظ مسار مجلد المنظار', 'Failed to save endoscopy folder')
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const handleConnectAgentIp = async () => {
    const chosenUrl = manualAgentUrl.trim();
    if (!chosenUrl) {
      toast.error(tr('يرجى إدخال IP جهاز المنظار أولاً', 'Please enter the Endoscopy PC IP first'));
      return;
    }

    setConnectingIp(true);
    try {
      const res = await fetch('/api/endoscopy/agent/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentUrl: chosenUrl }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.status) {
        toast.success(
          tr(
            `تم الاتصال بجهاز المنظار بنجاح (${data.payload?.agentUrl || chosenUrl})`,
            `Connected to Endoscopy PC (${data.payload?.agentUrl || chosenUrl})`
          )
        );
        onSaved();
        await loadPath(data.payload?.watchFolder || '');
      } else {
        toast.error(
          data?.message || tr('تعذر الاتصال بعنوان جهاز المنظار المدخل', 'Could not connect to Endoscopy PC IP')
        );
      }
    } finally {
      setConnectingIp(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      dir={dir}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[110] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 print:hidden animate-in fade-in-0 duration-150"
    >
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#074C3A] to-[#0B7B5E] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
              <Settings className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h3 className="font-black text-sm sm:text-base">
                {tr('تحديد مجلد فيديوهات جهاز المنظار', 'Select Endoscopy Videos Folder')}
              </h3>
              <p className="text-[11px] text-emerald-100">
                {tr(
                  'تصفّح جهاز المنظار واختر المجلد الذي يحفظ فيه برنامج المنظار الفيديوهات',
                  'Browse the Endoscopy PC and select the folder where videos are saved'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Manual Path + Optional Agent URL */}
        <div className="p-4 bg-[#F8FBF9] border-b border-slate-200 space-y-2.5 shrink-0">
          <div className="space-y-1">
            <label className="text-[11px] font-black text-slate-700 block">
              {tr('مسار مجلد الفيديوهات على جهاز المنظار:', 'Videos folder path on Endoscopy PC:')}
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                dir="ltr"
                value={manualPath}
                onChange={(e) => setManualPath(e.target.value)}
                placeholder="D:\EndoscopyVideos"
                className="flex-1 h-10 px-3 rounded-xl border border-slate-300 bg-white font-mono text-xs font-bold text-slate-800 focus:outline-none focus:border-[#0B7B5E]"
              />
              <button
                type="button"
                disabled={saving || !manualPath.trim()}
                onClick={() => handleSave(manualPath)}
                className="h-10 px-4 rounded-xl bg-[#0B7B5E] hover:bg-[#09634C] text-white text-xs font-black inline-flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50 shrink-0"
              >
                <Check className="w-4 h-4" />
                <span>{saving ? tr('جاري الحفظ...', 'Saving...') : tr('اعتماد هذا المجلد', 'Save Folder')}</span>
              </button>
            </div>
          </div>

          {/* إعدادات عنوان IP للشبكة (لابتوب الدكتور + جهاز المنظار) */}
          <div className="pt-1 border-t border-slate-200/80">
            <button
              type="button"
              onClick={() => setShowNetworkSettings((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#074C3A] hover:underline cursor-pointer"
            >
              <Network className="w-3.5 h-3.5 text-[#0B7B5E]" />
              <span>
                {showNetworkSettings
                  ? tr('إخفاء إعدادات عنوان الشبكة (IP)', 'Hide Network IP Settings')
                  : tr('تعديل عنوان IP جهاز المنظار / عرض IP هذا اللابتوب', 'Edit Scope PC IP / Show Laptop IP')}
              </span>
            </button>

            {showNetworkSettings && (
              <div className="mt-2.5 p-3 rounded-2xl bg-white border border-slate-200 space-y-2.5">
                {agentStatus?.serverLanIps && agentStatus.serverLanIps.length > 0 && (
                  <div className="flex items-center justify-between gap-2 flex-wrap bg-[#F4FBF8] border border-[#D0E5DC] rounded-xl px-3 py-2">
                    <div className="text-[11px] text-slate-700 font-bold">
                      {tr('عنوان هذا الجهاز (لابتوب الدكتور):', 'This Laptop (Medora Server) IP:')}{' '}
                      <span dir="ltr" className="font-mono font-black text-[#074C3A]">
                        http://{agentStatus.serverLanIps[0]}:{agentStatus.serverPort || 4000}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const val = `${agentStatus.serverLanIps![0]}:${agentStatus.serverPort || 4000}`;
                        navigator.clipboard?.writeText(val).catch(() => {});
                        toast.success(tr(`تم نسخ العنوان: ${val}`, `Copied: ${val}`));
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 hover:border-[#0B7B5E] text-[10px] font-bold text-slate-700 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{tr('نسخ', 'Copy')}</span>
                    </button>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 block">
                    {tr(
                      'عنوان IP جهاز المنظار (اكتب الـ IP فقط مثل 192.168.1.50 أو مع البورت :8000):',
                      'Endoscopy PC IP (e.g. 192.168.1.50 or http://192.168.1.50:8000):'
                    )}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={manualAgentUrl}
                      onChange={(e) => setManualAgentUrl(e.target.value)}
                      placeholder="192.168.1.50"
                      className="flex-1 h-9 px-3 rounded-xl border border-slate-200 bg-white font-mono text-xs text-slate-800 focus:outline-none focus:border-[#0B7B5E]"
                    />
                    <button
                      type="button"
                      disabled={connectingIp || !manualAgentUrl.trim()}
                      onClick={handleConnectAgentIp}
                      className="h-9 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-black cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {connectingIp ? tr('جاري الاتصال...', 'Connecting...') : tr('حفظ واتصال', 'Connect IP')}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Navigation Bar */}
        <div className="px-4 py-2.5 bg-white border-b border-slate-100 flex items-center justify-between gap-2 flex-wrap shrink-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => void loadPath('')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
            >
              <HardDrive className="w-3.5 h-3.5 text-[#0B7B5E]" />
              <span>{tr('الأقراص (C:, D:...)', 'Drives')}</span>
            </button>

            {browseData && !browseData.isRootDrives && (
              <button
                type="button"
                onClick={() => void loadPath(browseData.parentPath || '')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5" />
                <span>{tr('المجلد الأعلى', 'Up')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void loadPath(browseData?.currentPath || '')}
              className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
              title={tr('تحديث', 'Refresh')}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {browseData && !browseData.isRootDrives && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-[#074C3A]">
              <Video className="w-3.5 h-3.5 text-[#0B7B5E]" />
              <span>
                {tr(
                  `فيديوهات داخل هذا المجلد: ${browseData.videoCount}${browseData.videoCountPartial ? '+' : ''}`,
                  `Videos in folder: ${browseData.videoCount}${browseData.videoCountPartial ? '+' : ''}`
                )}
              </span>
            </div>
          )}
        </div>

        {/* Folder List */}
        <div className="flex-1 overflow-y-auto p-4 min-h-[260px]">
          {loading ? (
            <div className="py-12 text-center text-xs font-bold text-slate-400">
              {tr('جاري قراءة مجلدات جهاز المنظار...', 'Loading folders from Endoscopy PC...')}
            </div>
          ) : errorMsg ? (
            <div className="py-10 px-4 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
                <WifiOff className="w-6 h-6" />
              </div>
              <p className="text-xs font-black text-slate-800">{errorMsg}</p>
              <p className="text-[11px] text-slate-500 max-w-md mx-auto leading-relaxed">
                {tr(
                  'تأكد من تشغيل start-agent.bat على جهاز المنظار (أو اختر المجلد من هناك مباشرة عبر select-folder.bat).',
                  'Ensure start-agent.bat is running on the Endoscopy PC (or use select-folder.bat locally).'
                )}
              </p>
              <button
                type="button"
                onClick={() => void loadPath('')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{tr('إعادة الفحص', 'Retry')}</span>
              </button>
            </div>
          ) : !browseData || (browseData.directories.length === 0 && (!browseData.files || browseData.files.length === 0)) ? (
            <div className="py-10 text-center space-y-2">
              <FolderOpen className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-xs font-bold text-slate-500">
                {tr(
                  'لا توجد مجلدات فرعية هنا — يمكنك اعتماد هذا المجلد مباشرة من الزر الأخضر بالأعلى.',
                  'No subfolders here — you can save this folder directly.'
                )}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {browseData.directories.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {browseData.directories.map((folder) => {
                    const isCurrentWatch =
                      browseData.watchFolder &&
                      folder.path.toLowerCase() === browseData.watchFolder.toLowerCase();
                    return (
                      <button
                        key={folder.path}
                        type="button"
                        onClick={() => void loadPath(folder.path)}
                        className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl border text-start transition-all cursor-pointer ${
                          isCurrentWatch
                            ? 'bg-[#E3F5EE] border-[#0B7B5E] text-[#074C3A]'
                            : 'bg-white border-slate-200 hover:border-[#0B7B5E] hover:bg-[#F4FBF8] text-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {browseData.isRootDrives ? (
                            <HardDrive className="w-4 h-4 text-[#0B7B5E] shrink-0" />
                          ) : (
                            <Folder className="w-4 h-4 text-amber-500 shrink-0" />
                          )}
                          <span dir="ltr" className="text-xs font-bold truncate">
                            {folder.name}
                          </span>
                        </div>
                        {isCurrentWatch && (
                          <span className="text-[10px] font-black text-[#0B7B5E] shrink-0">
                            {tr('الحالي ✓', 'Current ✓')}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {browseData.files && browseData.files.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  <div className="text-[11px] font-black text-[#074C3A] flex items-center gap-1.5">
                    <Video className="w-3.5 h-3.5 text-[#0B7B5E]" />
                    <span>
                      {tr(
                        `ملفات الفيديو داخل هذا المجلد (${browseData.files.length}):`,
                        `Video files in this folder (${browseData.files.length}):`
                      )}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {browseData.files.map((file) => (
                      <div
                        key={file.name}
                        className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-700"
                      >
                        <Video className="w-3.5 h-3.5 text-[#0B7B5E] shrink-0" />
                        <span dir="ltr" className="font-mono font-bold truncate flex-1">
                          {file.name}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
