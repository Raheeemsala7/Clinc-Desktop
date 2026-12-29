'use client';

import React from 'react';

interface ExamJumpSidebarProps {
  activeTab: 'exam' | 'prescription';
  onJumpToSection: (sectionId: string, focusSelector?: string) => void;
  onGoToPrescription: () => void;
  fontScale?: number;
  onFontScaleChange?: (scale: number) => void;
}

const JUMP_SECTIONS: Array<{
  id: string;
  letter: string;
  sectionId: string;
  focusSelector: string;
  title: string;
  tooltip: string;
  colorClass: string;
}> = [
  {
    id: 'history',
    letter: 'H',
    sectionId: 'section-history',
    focusSelector: 'textarea',
    title: 'History of present illness (اضغط H أو Alt+H)',
    tooltip: 'History of present illness (H)',
    colorClass: 'bg-sky-50 hover:bg-sky-600 hover:text-white text-sky-800 border-sky-200',
  },
  {
    id: 'examination',
    letter: 'E',
    sectionId: 'section-examination',
    focusSelector: 'input, textarea',
    title: 'Examination (اضغط E أو Alt+E)',
    tooltip: 'Examination (E)',
    colorClass: 'bg-emerald-50 hover:bg-[#0B7B5E] hover:text-white text-[#0B7B5E] border-emerald-200',
  },
  {
    id: 'nose',
    letter: 'N',
    sectionId: 'section-nose',
    focusSelector: 'input, textarea',
    title: 'Nose Examination (اضغط N أو Alt+N)',
    tooltip: 'Nose (N)',
    colorClass: 'bg-orange-50 hover:bg-orange-600 hover:text-white text-orange-800 border-orange-200',
  },
  {
    id: 'larynx',
    letter: 'L',
    sectionId: 'section-larynx',
    focusSelector: 'input, textarea',
    title: 'Larynx & Head & Neck (اضغط L أو Alt+L)',
    tooltip: 'Larynx & Head & Neck (L)',
    colorClass: 'bg-teal-50 hover:bg-teal-600 hover:text-white text-teal-800 border-teal-200',
  },
  {
    id: 'diagnosis',
    letter: 'D',
    sectionId: 'section-diagnosis',
    focusSelector: 'textarea, input',
    title: 'Diagnosis (اضغط D أو Alt+D)',
    tooltip: 'Diagnosis (D)',
    colorClass: 'bg-purple-50 hover:bg-purple-600 hover:text-white text-purple-800 border-purple-200',
  },
  {
    id: 'visits',
    letter: 'V',
    sectionId: 'section-visits',
    focusSelector: 'textarea, input',
    title: 'Visits History (اضغط V أو Alt+V)',
    tooltip: 'Visits History (V)',
    colorClass: 'bg-amber-50 hover:bg-amber-600 hover:text-white text-amber-800 border-amber-200',
  },
  {
    id: 'endoscopy',
    letter: '🎥',
    sectionId: 'section-endoscopy',
    focusSelector: '',
    title: 'فيديوهات المنظار الطبي (في آخر الكشف)',
    tooltip: 'فيديوهات المنظار',
    colorClass: 'bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-700 border-rose-200',
  },
];

/**
 * شريط التنقل السريع (JUMP) الموحد بين شاشة الكشف والروشتة الطبية
 */
export function ExamJumpSidebar({
  activeTab,
  onJumpToSection,
  onGoToPrescription,
  fontScale = 100,
  onFontScaleChange,
}: ExamJumpSidebarProps) {
  return (
    <aside
      dir="ltr"
      aria-label="اختصارات الانتقال السريع"
      className="sticky top-[62px] md:top-20 z-30 print:hidden shrink-0 w-full md:w-9 flex flex-row md:flex-col flex-wrap items-center justify-center gap-1 p-1 md:py-1.5 bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl shadow-md transition-all"
    >
      <div className="text-[8px] font-black text-slate-400 uppercase tracking-wider px-1 md:pb-1 md:border-b border-slate-200 text-center select-none font-sans">
        JUMP
      </div>

      {JUMP_SECTIONS.map((sec) => (
        <button
          key={sec.id}
          type="button"
          onClick={() => onJumpToSection(sec.sectionId, sec.focusSelector)}
          title={sec.title}
          className={`group relative w-7 h-7 rounded-lg border flex items-center justify-center font-black text-xs font-sans transition-all cursor-pointer active:scale-95 ${sec.colorClass}`}
        >
          <span>{sec.letter}</span>
          <span className="hidden md:block absolute left-full ml-2 px-2 py-1 bg-slate-900 text-white text-[10px] font-bold rounded-md whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity shadow-lg z-50 font-sans">
            {sec.tooltip}
          </span>
        </button>
      ))}

      {/* Rx -> الانتقال الفوري للروشتة */}
      <button
        type="button"
        onClick={onGoToPrescription}
        title="الروشتة الطبية (اضغط Alt+R)"
        className={`group relative w-7 h-7 rounded-lg border flex items-center justify-center font-black text-[10px] font-sans transition-all cursor-pointer shadow-xs active:scale-95 md:mt-0.5 ${
          activeTab === 'prescription'
            ? 'bg-[#074C3A] text-white border-emerald-300 ring-2 ring-emerald-500/40'
            : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-400'
        }`}
      >
        <span>Rx</span>
        <span className="hidden md:block absolute left-full ml-2 px-2 py-1 bg-slate-900 text-white text-[10px] font-bold rounded-md whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity shadow-lg z-50 font-sans">
          الروشتة الطبية (Alt+R)
        </span>
      </button>

      {/* أزرار تكبير وتصغير حجم الخط */}
      {onFontScaleChange && (
        <div className="flex flex-row md:flex-col items-center gap-1 md:pt-1 md:border-t border-slate-200 md:mt-0.5 pl-1 md:pl-0 border-l md:border-l-0 select-none font-sans">
          <button
            type="button"
            onClick={() => onFontScaleChange(Math.min(140, fontScale + 10))}
            title="تكبير خط الاستمارة (A+)"
            className="w-7 h-6 rounded-md bg-amber-50 hover:bg-amber-500 hover:text-white text-amber-900 border border-amber-200 flex items-center justify-center font-black text-[10px] transition-all cursor-pointer active:scale-95"
          >
            A+
          </button>
          <button
            type="button"
            onClick={() => onFontScaleChange(100)}
            title="إعادة ضبط حجم الخط 100%"
            className="text-[9px] font-black font-mono text-slate-600 hover:text-amber-800 transition-colors cursor-pointer px-0.5"
          >
            {fontScale}%
          </button>
          <button
            type="button"
            onClick={() => onFontScaleChange(Math.max(80, fontScale - 10))}
            title="تصغير خط الاستمارة (A-)"
            className="w-7 h-6 rounded-md bg-amber-50 hover:bg-amber-500 hover:text-white text-amber-900 border border-amber-200 flex items-center justify-center font-black text-[10px] transition-all cursor-pointer active:scale-95"
          >
            A-
          </button>
        </div>
      )}
    </aside>
  );
}
