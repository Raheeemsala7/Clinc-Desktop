export interface EndoscopyVideoItem {
  id: string;
  patientId?: string | null;
  appointmentId?: string | null;
  patientName?: string | null;
  title: string;
  fileName: string;
  relativePath: string;
  fileSize: number;
  recordedAt: string;
  visitDate: string;
  status: 'PENDING' | 'LINKED';
  notes?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface EndoscopyActiveTarget {
  patientId: string;
  patientName: string;
  appointmentId?: string | null;
  windowId: string;
  source: 'exam' | 'profile';
}

export interface EndoscopyAgentStatus {
  online: boolean;
  agentUrl: string | null;
  lastSeenAt: string | null;
  watchFolder: string | null;
  pendingCount: number;
  serverLanIps?: string[];
  serverPort?: number;
  activeTarget?: EndoscopyActiveTarget | null;
}

export interface EndoscopyAgentFileItem {
  relativePath: string;
  fileName: string;
  folderName?: string;
  fileSize: number;
  recordedAt: string;
  linkedVideoId?: string | null;
  linkedPatientId?: string | null;
  linkedPatientName?: string | null;
  linkedStatus?: 'PENDING' | 'LINKED' | null;
}

export interface EndoscopyBrowseResult {
  currentPath: string;
  parentPath: string | null;
  isRootDrives: boolean;
  watchFolder: string;
  directories: Array<{ name: string; path: string }>;
  files?: Array<{ name: string; size?: number; recordedAt?: string }>;
  videoCount: number;
  videoCountPartial?: boolean;
  directVideoCount?: number;
}

export function formatVideoSize(bytes?: number): string {
  const size = Number(bytes) || 0;
  if (size <= 0) return '—';
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`;
  if (size < 1024 * 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  return `${(size / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatVideoDateTime(dateStr?: string, isAr = true): string {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return dateStr;
    const datePart = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    const timePart = d.toLocaleTimeString(isAr ? 'ar-EG' : 'en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${datePart} · ${timePart}`;
  } catch {
    return dateStr;
  }
}
