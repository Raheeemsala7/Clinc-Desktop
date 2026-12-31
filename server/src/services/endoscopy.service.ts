import http from 'http';
import https from 'https';
import os from 'os';
import path from 'path';
import { Request, Response } from 'express';
import { Appointment, EndoscopyVideo, IEndoscopyVideo, Patient, Setting } from '../models';
import { RealtimeService } from '../realtime/socket.server';
import { BadRequestError, NotFoundError } from '../utils/errors';
import { getTodayClinicDate } from '../utils/clinic-date';

interface ActiveEndoscopyContext {
  patientId: string;
  patientName: string;
  appointmentId: string | null;
  windowId: string;
  source: 'exam' | 'profile';
  updatedAt: number;
}

const ACTIVE_CONTEXT_TTL_MS = 3 * 60 * 1000; // 3 دقائق (تتجدد كل 25 ثانية طالما صفحة الكشف مفتوحة)

const SETTING_AGENT_URL = 'endoscopyAgentUrl';
const SETTING_AGENT_LAST_SEEN = 'endoscopyAgentLastSeenAt';
const SETTING_AGENT_FOLDER = 'endoscopyAgentWatchFolder';
const SETTING_AGENT_SECRET = 'endoscopyAgentSecret';

const DEFAULT_AGENT_SECRET =
  process.env.ENDOSCOPY_AGENT_SECRET || 'medora-endoscopy-local-2026';

function formatDisplayDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${d}/${m}/${y}`;
}

function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeRelativePath(rawPath: string): string {
  const cleaned = String(rawPath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .trim();

  if (!cleaned) {
    throw new BadRequestError('مسار الفيديو غير صالح');
  }

  const segments = cleaned.split('/').filter(Boolean);
  if (segments.some((s) => s === '..' || s === '.')) {
    throw new BadRequestError('مسار الفيديو غير آمن');
  }

  return segments.join('/');
}

function normalizeAgentUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  // السماح بكتابة الـ IP فقط مثل 192.168.1.50 أو 192.168.1.50:8000
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = trimmed.includes(':') ? `http://${trimmed}` : `http://${trimmed}:8000`;
  }
  if (!/^https?:\/\/[^/\s]+$/i.test(trimmed)) return null;
  return trimmed;
}

function getServerLanIps(): string[] {
  const nets = os.networkInterfaces();
  const ips: string[] = [];
  for (const name of Object.keys(nets)) {
    for (const iface of nets[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  return ips;
}

async function upsertSetting(key: string, value: string): Promise<void> {
  await Setting.findByIdAndUpdate(
    key,
    { _id: key, value },
    { upsert: true, new: true }
  );
}

async function getSettingValue(key: string): Promise<string | null> {
  const doc = await Setting.findById(key).lean();
  return doc ? String((doc as any).value || '') : null;
}

function probeAgentHealth(agentUrl: string, timeoutMs = 1500): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const target = new URL('/health', agentUrl);
      const client = target.protocol === 'https:' ? https : http;
      const req = client.get(
        {
          hostname: target.hostname,
          port: target.port || (target.protocol === 'https:' ? 443 : 80),
          path: target.pathname,
          timeout: timeoutMs,
        },
        (res) => {
          res.resume();
          resolve(Boolean(res.statusCode && res.statusCode >= 200 && res.statusCode < 300));
        }
      );
      req.on('error', () => resolve(false));
      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });
    } catch {
      resolve(false);
    }
  });
}

function requestAgentJson(
  agentUrl: string,
  secret: string,
  method: 'GET' | 'POST',
  endpointPath: string,
  body?: unknown,
  timeoutMs = 5000
): Promise<{ statusCode: number; data: any }> {
  return new Promise((resolve, reject) => {
    try {
      const target = new URL(endpointPath, agentUrl);
      const client = target.protocol === 'https:' ? https : http;
      const payload = body !== undefined ? JSON.stringify(body) : undefined;
      const headers: Record<string, string> = {
        'x-endoscopy-secret': secret,
      };
      if (payload !== undefined) {
        headers['Content-Type'] = 'application/json';
        headers['Content-Length'] = String(Buffer.byteLength(payload));
      }

      const req = client.request(
        {
          hostname: target.hostname,
          port: target.port || (target.protocol === 'https:' ? 443 : 80),
          path: `${target.pathname}${target.search}`,
          method,
          headers,
          timeout: timeoutMs,
        },
        (res) => {
          let raw = '';
          res.on('data', (chunk) => {
            raw += chunk;
          });
          res.on('end', () => {
            let parsed: any = null;
            try {
              parsed = raw ? JSON.parse(raw) : null;
            } catch {
              parsed = { status: false, message: raw || 'Invalid JSON from agent' };
            }
            resolve({ statusCode: res.statusCode || 500, data: parsed });
          });
        }
      );

      req.on('timeout', () => {
        req.destroy();
        const err: any = new Error(
          'انتهى وقت الاتصال بجهاز المنظار — تأكد من تشغيل أداة ربط المنظار واتصالها بالشبكة'
        );
        err.statusCode = 503;
        reject(err);
      });

      req.on('error', () => {
        const err: any = new Error(
          'جهاز المنظار غير متصل حالياً — يرجى تشغيل أداة ربط المنظار على جهاز المنظار أولاً'
        );
        err.statusCode = 503;
        reject(err);
      });

      if (payload !== undefined) req.write(payload);
      req.end();
    } catch (err) {
      reject(err);
    }
  });
}

export class EndoscopyService {
  private static activeContext: ActiveEndoscopyContext | null = null;

  static getActiveContext(): ActiveEndoscopyContext | null {
    if (!this.activeContext) return null;
    if (Date.now() - this.activeContext.updatedAt > ACTIVE_CONTEXT_TTL_MS) {
      this.activeContext = null;
      return null;
    }
    return this.activeContext;
  }

  static async setActiveContext(input: {
    patientId: string;
    appointmentId?: string | null;
    windowId?: string;
    source?: 'exam' | 'profile';
    isHeartbeat?: boolean;
  }) {
    const cleanPatientId = String(input.patientId || '').trim();
    if (!cleanPatientId) {
      throw new BadRequestError('يرجى تحديد المريض');
    }

    const windowId = String(input.windowId || 'default').trim() || 'default';
    const source: 'exam' | 'profile' = input.source === 'profile' ? 'profile' : 'exam';
    const existing = this.getActiveContext();

    // نبضة الخلفية (heartbeat) لا تسرق التركيز من نافذة كشف أخرى مفتوحة ونشطة حالياً
    if (input.isHeartbeat && existing && existing.windowId !== windowId) {
      return {
        isTarget: existing.patientId === cleanPatientId,
        activeTarget: existing,
      };
    }

    // تسريع عند تجديد نفس المريض والنافذة بدون استعلام قاعدة بيانات متكرر
    if (
      existing &&
      existing.patientId === cleanPatientId &&
      existing.windowId === windowId
    ) {
      existing.updatedAt = Date.now();
      if (input.appointmentId !== undefined) {
        existing.appointmentId = input.appointmentId || null;
      }
      existing.source = source;
      return {
        isTarget: true,
        activeTarget: existing,
      };
    }

    const patient = await Patient.findById(cleanPatientId).select('fullName').lean();
    if (!patient) {
      throw new NotFoundError('المريض غير موجود');
    }

    const nextCtx: ActiveEndoscopyContext = {
      patientId: String((patient as any)._id),
      patientName: String((patient as any).fullName || '').trim(),
      appointmentId: input.appointmentId ? String(input.appointmentId).trim() : null,
      windowId,
      source,
      updatedAt: Date.now(),
    };
    this.activeContext = nextCtx;

    return {
      isTarget: true,
      activeTarget: nextCtx,
    };
  }

  static clearActiveContext(windowId?: string) {
    if (!this.activeContext) return { cleared: false };
    if (!windowId || this.activeContext.windowId === windowId) {
      this.activeContext = null;
      return { cleared: true };
    }
    return { cleared: false };
  }

  static clearActiveContextByAppointment(appointmentId?: string | null) {
    if (!appointmentId || !this.activeContext) return;
    if (this.activeContext.appointmentId === String(appointmentId)) {
      this.activeContext = null;
    }
  }

  static async getExpectedSecret(): Promise<string> {
    const custom = await getSettingValue(SETTING_AGENT_SECRET);
    return custom || DEFAULT_AGENT_SECRET;
  }

  static async validateAgentSecret(providedSecret?: string): Promise<boolean> {
    const expected = await this.getExpectedSecret();
    return Boolean(providedSecret && providedSecret.trim() === expected);
  }

  static async recordAgentHeartbeat(input: {
    agentUrl?: string;
    watchFolder?: string;
  }) {
    const normalizedUrl = normalizeAgentUrl(input.agentUrl);
    if (!normalizedUrl) {
      throw new BadRequestError('عنوان خدمة جهاز المنظار (agentUrl) غير صالح');
    }

    const nowIso = new Date().toISOString();
    await upsertSetting(SETTING_AGENT_URL, normalizedUrl);
    await upsertSetting(SETTING_AGENT_LAST_SEEN, nowIso);
    if (input.watchFolder) {
      await upsertSetting(SETTING_AGENT_FOLDER, String(input.watchFolder).trim());
    }

    const statusPayload = {
      online: true,
      agentUrl: normalizedUrl,
      lastSeenAt: nowIso,
      watchFolder: input.watchFolder || (await getSettingValue(SETTING_AGENT_FOLDER)),
    };

    RealtimeService.emitEndoscopyAgentStatus(statusPayload);
    return statusPayload;
  }

  static async getAgentStatus(liveProbe = false) {
    const [agentUrl, lastSeenAt, watchFolder, pendingCount] = await Promise.all([
      getSettingValue(SETTING_AGENT_URL),
      getSettingValue(SETTING_AGENT_LAST_SEEN),
      getSettingValue(SETTING_AGENT_FOLDER),
      EndoscopyVideo.countDocuments({ status: 'PENDING' }),
    ]);

    let online = false;
    if (agentUrl) {
      if (liveProbe) {
        online = await probeAgentHealth(agentUrl, 1500);
      } else if (lastSeenAt) {
        const diffMs = Date.now() - new Date(lastSeenAt).getTime();
        online = Number.isFinite(diffMs) && diffMs >= 0 && diffMs <= 150_000;
      }
    }

    const activeCtx = this.getActiveContext();
    return {
      online,
      agentUrl: agentUrl || null,
      lastSeenAt: lastSeenAt || null,
      watchFolder: watchFolder || null,
      pendingCount,
      serverLanIps: getServerLanIps(),
      serverPort: Number(process.env.PORT) || 4000,
      activeTarget: activeCtx
        ? {
            patientId: activeCtx.patientId,
            patientName: activeCtx.patientName,
            appointmentId: activeCtx.appointmentId,
            windowId: activeCtx.windowId,
            source: activeCtx.source,
          }
        : null,
    };
  }

  static async registerIncomingVideo(input: {
    relativePath: string;
    fileName?: string;
    fileSize?: number;
    recordedAt?: string;
    agentUrl?: string;
    watchFolder?: string;
  }): Promise<{ video: IEndoscopyVideo; duplicate: boolean }> {
    const relativePath = normalizeRelativePath(input.relativePath);
    const fileName = (input.fileName || path.basename(relativePath)).trim();
    const fileSize = Math.max(0, Number(input.fileSize) || 0);
    const parsedRecordedAt = input.recordedAt ? new Date(input.recordedAt) : new Date();
    const recordedAt = Number.isNaN(parsedRecordedAt.getTime()) ? new Date() : parsedRecordedAt;

    if (input.agentUrl) {
      try {
        await this.recordAgentHeartbeat({
          agentUrl: input.agentUrl,
          watchFolder: input.watchFolder,
        });
      } catch {
        // Ignore invalid heartbeat URL if incoming still valid
      }
    }

    // منع التكرار لنفس الملف
    const existing = await EndoscopyVideo.findOne({ relativePath });
    if (existing) {
      if (fileSize > 0 && existing.fileSize !== fileSize) {
        existing.fileSize = fileSize;
        await existing.save();
      }
      return { video: existing, duplicate: true };
    }

    let patientId: string | null = null;
    let appointmentId: string | null = null;
    let patientName: string | null = null;
    let status: 'PENDING' | 'LINKED' = 'PENDING';

    // الأولوية 1: المريض المفتوحة استمارة كشفه أو ملفه فعلياً أمام الطبيب الآن
    const activeCtx = this.getActiveContext();
    if (activeCtx?.patientId) {
      const patient = await Patient.findById(activeCtx.patientId).select('fullName').lean();
      if (patient) {
        patientId = String((patient as any)._id);
        appointmentId = activeCtx.appointmentId || null;
        patientName = String((patient as any).fullName || activeCtx.patientName || '').trim() || null;
        status = 'LINKED';
      }
    }

    // الأولوية 2 (احتياطي فقط إذا لم تكن هناك صفحة كشف مفتوحة): المريض الجاري كشفه اليوم فقط (وليس من أيام سابقة)
    if (!patientId) {
      const todayClinicDate = getTodayClinicDate();
      const activeAppointment = await Appointment.findOne({
        status: 'IN_PROGRESS',
        clinicDate: todayClinicDate,
      })
        .sort({ startedAt: -1, updatedAt: -1 })
        .lean();

      if (activeAppointment?.patientId) {
        const patient = await Patient.findById(activeAppointment.patientId).select('fullName').lean();
        if (patient) {
          patientId = String((patient as any)._id);
          appointmentId = String((activeAppointment as any)._id);
          patientName = String((patient as any).fullName || '').trim() || null;
          status = 'LINKED';
        }
      }
    }

    const displayDate = formatDisplayDate(recordedAt);
    const visitDate = formatIsoDate(recordedAt);
    const title = patientName
      ? `منظار — ${patientName} — ${displayDate}`
      : `فيديو منظار — ${displayDate}`;

    const video = await EndoscopyVideo.create({
      patientId,
      appointmentId,
      patientName,
      title,
      fileName,
      relativePath,
      fileSize,
      recordedAt,
      visitDate,
      status,
    });

    const json = video.toJSON();
    RealtimeService.emitEndoscopyVideoIncoming(json);
    RealtimeService.emitEndoscopyVideoUpdated(json);

    return { video, duplicate: false };
  }

  static async listPatientVideos(patientId: string): Promise<IEndoscopyVideo[]> {
    return EndoscopyVideo.find({ patientId })
      .sort({ recordedAt: -1, createdAt: -1 })
      .limit(100);
  }

  static async listPendingVideos(): Promise<IEndoscopyVideo[]> {
    return EndoscopyVideo.find({ status: 'PENDING' })
      .sort({ recordedAt: -1, createdAt: -1 })
      .limit(50);
  }

  static async getVideoById(videoId: string): Promise<IEndoscopyVideo> {
    const video = await EndoscopyVideo.findById(videoId);
    if (!video) {
      throw new NotFoundError('رابط فيديو المنظار غير موجود');
    }
    return video;
  }

  static async linkVideoToPatient(
    videoId: string,
    input: { patientId: string; appointmentId?: string | null; notes?: string | null }
  ): Promise<IEndoscopyVideo> {
    const video = await this.getVideoById(videoId);
    const patient = await Patient.findById(input.patientId).lean();
    if (!patient) {
      throw new NotFoundError('المريض غير موجود');
    }

    const patientName = String((patient as any).fullName || '').trim();
    const displayDate = formatDisplayDate(new Date(video.recordedAt || video.createdAt));

    video.patientId = String((patient as any)._id);
    video.patientName = patientName;
    if (input.appointmentId !== undefined) {
      video.appointmentId = input.appointmentId || null;
    }
    if (input.notes !== undefined) {
      video.notes = input.notes || null;
    }
    video.title = `منظار — ${patientName} — ${displayDate}`;
    video.status = 'LINKED';

    await video.save();

    const json = video.toJSON();
    RealtimeService.emitEndoscopyVideoUpdated(json);

    return video;
  }

  static async deleteVideoLink(videoId: string): Promise<{ deletedId: string; patientId: string | null }> {
    const video = await this.getVideoById(videoId);
    const patientId = video.patientId || null;
    await EndoscopyVideo.deleteOne({ _id: video.id });

    RealtimeService.emitEndoscopyVideoUpdated({
      id: video.id,
      patientId,
      deleted: true,
    });

    return { deletedId: video.id, patientId };
  }

  private static async requireAgentUrl(): Promise<{ agentUrl: string; secret: string }> {
    const agentUrl = await getSettingValue(SETTING_AGENT_URL);
    if (!agentUrl) {
      const err: any = new Error(
        'جهاز المنظار غير متصل حالياً — يرجى تشغيل أداة ربط المنظار (endoscopy-agent) أولاً'
      );
      err.statusCode = 503;
      throw err;
    }
    const secret = await this.getExpectedSecret();
    return { agentUrl, secret };
  }

  static async browseAgentFolder(targetPath = '') {
    const { agentUrl, secret } = await this.requireAgentUrl();
    const qs = targetPath ? `?path=${encodeURIComponent(targetPath)}` : '';
    const { statusCode, data } = await requestAgentJson(
      agentUrl,
      secret,
      'GET',
      `/browse${qs}`,
      undefined,
      10000
    );
    if (statusCode >= 400 || !data?.status) {
      throw new BadRequestError(data?.message || 'تعذر تصفح مجلدات جهاز المنظار');
    }
    return data.payload;
  }

  static async updateAgentConfig(input: { watchFolder?: string; agentUrl?: string }) {
    if (input.agentUrl) {
      const normalized = normalizeAgentUrl(input.agentUrl);
      if (!normalized) {
        throw new BadRequestError('عنوان جهاز المنظار غير صالح (مثال: 192.168.1.50 أو http://192.168.1.50:8000)');
      }
      await upsertSetting(SETTING_AGENT_URL, normalized);
    }

    const { agentUrl, secret } = await this.requireAgentUrl();
    const watchFolder = String(input.watchFolder || '').trim();

    // لو المستخدم حدّث IP جهاز المنظار فقط بدون تغيير المجلد، نختبر الاتصال ونقرأ المجلد الحالي من الأداة
    if (!watchFolder) {
      const { statusCode, data } = await requestAgentJson(agentUrl, secret, 'GET', '/health');
      if (statusCode >= 400 || !data?.ok) {
        throw new BadRequestError(
          `تعذر الاتصال بجهاز المنظار على العنوان ${agentUrl} — تأكد من IP الجهاز وتشغيل الخدمة`
        );
      }
      const detectedFolder = String(data.watchFolder || (await getSettingValue(SETTING_AGENT_FOLDER)) || '');
      const nowIso = new Date().toISOString();
      if (detectedFolder) {
        await upsertSetting(SETTING_AGENT_FOLDER, detectedFolder);
      }
      await upsertSetting(SETTING_AGENT_LAST_SEEN, nowIso);

      const statusPayload = {
        online: true,
        agentUrl,
        lastSeenAt: nowIso,
        watchFolder: detectedFolder || null,
      };
      RealtimeService.emitEndoscopyAgentStatus(statusPayload);
      return statusPayload;
    }

    const { statusCode, data } = await requestAgentJson(
      agentUrl,
      secret,
      'POST',
      '/config',
      { watchFolder }
    );

    if (statusCode >= 400 || !data?.status) {
      throw new BadRequestError(data?.message || 'تعذر تحديث مسار المجلد على جهاز المنظار');
    }

    const updatedFolder = String(data.payload?.watchFolder || watchFolder);
    const nowIso = new Date().toISOString();
    await upsertSetting(SETTING_AGENT_FOLDER, updatedFolder);
    await upsertSetting(SETTING_AGENT_LAST_SEEN, nowIso);

    const statusPayload = {
      online: true,
      agentUrl,
      lastSeenAt: nowIso,
      watchFolder: updatedFolder,
    };
    RealtimeService.emitEndoscopyAgentStatus(statusPayload);
    return statusPayload;
  }

  static async listAgentFiles(query = '') {
    const { agentUrl, secret } = await this.requireAgentUrl();
    const qs = query ? `?q=${encodeURIComponent(query)}` : '';
    const { statusCode, data } = await requestAgentJson(
      agentUrl,
      secret,
      'GET',
      `/files${qs}`,
      undefined,
      15000
    );

    if (statusCode >= 400 || !data?.status || !data?.payload) {
      throw new BadRequestError(data?.message || 'تعذر قراءة قائمة الفيديوهات من جهاز المنظار');
    }

    const rawFiles: Array<{
      relativePath: string;
      fileName: string;
      folderName?: string;
      fileSize: number;
      recordedAt: string;
    }> = Array.isArray(data.payload.files) ? data.payload.files : [];

    const relPaths = rawFiles.map((f) => f.relativePath);
    const existingDocs = relPaths.length
      ? await EndoscopyVideo.find({ relativePath: { $in: relPaths } }).lean()
      : [];
    const byPath = new Map<string, any>();
    for (const doc of existingDocs) {
      byPath.set(String((doc as any).relativePath), doc);
    }

    const enrichedFiles = rawFiles.map((file) => {
      const linked = byPath.get(file.relativePath);
      return {
        ...file,
        linkedVideoId: linked ? String(linked._id) : null,
        linkedPatientId: linked?.patientId ? String(linked.patientId) : null,
        linkedPatientName: linked?.patientName ? String(linked.patientName) : null,
        linkedStatus: linked?.status || null,
      };
    });

    return {
      watchFolder: data.payload.watchFolder || (await getSettingValue(SETTING_AGENT_FOLDER)),
      total: enrichedFiles.length,
      files: enrichedFiles,
    };
  }

  static async attachFileFromAgent(input: {
    relativePath: string;
    fileName?: string;
    fileSize?: number;
    recordedAt?: string;
    patientId: string;
    appointmentId?: string | null;
  }): Promise<IEndoscopyVideo> {
    const relativePath = normalizeRelativePath(input.relativePath);
    const patient = await Patient.findById(input.patientId).lean();
    if (!patient) {
      throw new NotFoundError('المريض غير موجود');
    }

    const patientId = String((patient as any)._id);
    const patientName = String((patient as any).fullName || '').trim();
    const fileName = (input.fileName || path.basename(relativePath)).trim();
    const fileSize = Math.max(0, Number(input.fileSize) || 0);
    const parsedDate = input.recordedAt ? new Date(input.recordedAt) : new Date();
    const recordedAt = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
    const displayDate = formatDisplayDate(recordedAt);
    const visitDate = formatIsoDate(recordedAt);
    const title = `منظار — ${patientName} — ${displayDate}`;

    let video = await EndoscopyVideo.findOne({ relativePath });
    if (video) {
      video.patientId = patientId;
      video.patientName = patientName;
      video.appointmentId = input.appointmentId || video.appointmentId || null;
      video.title = title;
      video.status = 'LINKED';
      if (fileSize > 0) video.fileSize = fileSize;
      await video.save();
    } else {
      video = await EndoscopyVideo.create({
        patientId,
        appointmentId: input.appointmentId || null,
        patientName,
        title,
        fileName,
        relativePath,
        fileSize,
        recordedAt,
        visitDate,
        status: 'LINKED',
      });
    }

    const json = video.toJSON();
    RealtimeService.emitEndoscopyVideoUpdated(json);
    return video;
  }

  private static async proxyStreamFromAgent(
    relativePath: string,
    req: Request,
    res: Response
  ): Promise<void> {
    const agentUrl = await getSettingValue(SETTING_AGENT_URL);
    if (!agentUrl) {
      res.status(503).json({
        status: false,
        code: 'AGENT_NOT_CONFIGURED',
        message: 'جهاز المنظار غير متصل حالياً — يرجى تشغيل أداة ربط المنظار أولاً',
      });
      return;
    }

    const secret = await this.getExpectedSecret();
    const targetUrl = new URL('/stream', agentUrl);
    targetUrl.searchParams.set('file', relativePath);

    const headers: Record<string, string> = {
      'x-endoscopy-secret': secret,
    };
    if (req.headers.range) {
      headers.range = String(req.headers.range);
    }

    const client = targetUrl.protocol === 'https:' ? https : http;

    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      const proxyReq = client.request(
        {
          hostname: targetUrl.hostname,
          port: targetUrl.port || (targetUrl.protocol === 'https:' ? 443 : 80),
          path: `${targetUrl.pathname}${targetUrl.search}`,
          method: 'GET',
          headers,
          timeout: 120000,
        },
        (proxyRes) => {
          const statusCode = proxyRes.statusCode || 502;

          if (statusCode === 404) {
            proxyRes.resume();
            if (!res.headersSent) {
              res.status(404).json({
                status: false,
                code: 'FILE_MISSING',
                message: 'ملف الفيديو غير موجود على جهاز المنظار (ربما تم حذفه أو نقله)',
              });
            }
            done();
            return;
          }

          if (statusCode >= 400) {
            proxyRes.resume();
            if (!res.headersSent) {
              res.status(statusCode).json({
                status: false,
                code: 'AGENT_STREAM_ERROR',
                message: 'تعذر قراءة الفيديو من جهاز المنظار',
              });
            }
            done();
            return;
          }

          const passHeaders: Record<string, string> = {
            'Content-Type': String(proxyRes.headers['content-type'] || 'video/mp4'),
            'Accept-Ranges': String(proxyRes.headers['accept-ranges'] || 'bytes'),
            'Cache-Control': 'no-store',
          };
          if (proxyRes.headers['content-length']) {
            passHeaders['Content-Length'] = String(proxyRes.headers['content-length']);
          }
          if (proxyRes.headers['content-range']) {
            passHeaders['Content-Range'] = String(proxyRes.headers['content-range']);
          }

          res.writeHead(statusCode, passHeaders);
          proxyRes.pipe(res);
          proxyRes.on('end', done);
          proxyRes.on('error', () => {
            if (!res.writableEnded) res.end();
            done();
          });
        }
      );

      proxyReq.on('timeout', () => {
        proxyReq.destroy();
        if (!res.headersSent) {
          res.status(503).json({
            status: false,
            code: 'AGENT_OFFLINE',
            message: 'انتهى وقت الاتصال بجهاز المنظار — تأكد من تشغيله واتصاله بنفس الشبكة',
          });
        }
        done();
      });

      proxyReq.on('error', () => {
        if (!res.headersSent) {
          res.status(503).json({
            status: false,
            code: 'AGENT_OFFLINE',
            message: 'جهاز المنظار غير متصل حالياً — يرجى تشغيل جهاز المنظار لعرض الفيديو',
          });
        }
        done();
      });

      req.on('close', () => {
        proxyReq.destroy();
        done();
      });

      proxyReq.end();
    });
  }

  static async streamVideo(videoId: string, req: Request, res: Response): Promise<void> {
    const video = await EndoscopyVideo.findById(videoId).lean();
    if (!video) {
      res.status(404).json({
        status: false,
        code: 'VIDEO_NOT_FOUND',
        message: 'رابط فيديو المنظار غير موجود في النظام',
      });
      return;
    }

    await this.proxyStreamFromAgent(String((video as any).relativePath), req, res);
  }

  static async previewAgentFile(relativeFile: string, req: Request, res: Response): Promise<void> {
    const safeRel = normalizeRelativePath(relativeFile);
    await this.proxyStreamFromAgent(safeRel, req, res);
  }
}
