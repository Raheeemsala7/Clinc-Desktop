import { Request, Response } from 'express';
import { EndoscopyService } from '../services/endoscopy.service';
import { asyncHandler } from '../middleware/asyncHandler';
import { sendSuccess } from '../utils/response';
import { UnauthorizedError } from '../utils/errors';

export class EndoscopyController {
  agentHeartbeat = asyncHandler(async (req: Request, res: Response) => {
    const secret = String(req.headers['x-endoscopy-secret'] || req.body?.secretKey || '');
    const isValid = await EndoscopyService.validateAgentSecret(secret);
    if (!isValid) {
      throw new UnauthorizedError('مفتاح ربط جهاز المنظار غير صحيح');
    }

    const result = await EndoscopyService.recordAgentHeartbeat({
      agentUrl: req.body?.agentUrl,
      watchFolder: req.body?.watchFolder,
    });
    sendSuccess(res, result, { message: 'Agent heartbeat recorded' });
  });

  agentIncoming = asyncHandler(async (req: Request, res: Response) => {
    const secret = String(req.headers['x-endoscopy-secret'] || req.body?.secretKey || '');
    const isValid = await EndoscopyService.validateAgentSecret(secret);
    if (!isValid) {
      throw new UnauthorizedError('مفتاح ربط جهاز المنظار غير صحيح');
    }

    const result = await EndoscopyService.registerIncomingVideo({
      relativePath: req.body?.relativePath,
      fileName: req.body?.fileName,
      fileSize: req.body?.fileSize,
      recordedAt: req.body?.recordedAt,
      agentUrl: req.body?.agentUrl,
      watchFolder: req.body?.watchFolder,
    });
    sendSuccess(res, result.video, {
      code: result.duplicate ? 200 : 201,
      message: result.duplicate ? 'Video already registered' : 'Endoscopy video registered',
    });
  });

  getStatus = asyncHandler(async (req: Request, res: Response) => {
    const live = req.query.live === 'true';
    const status = await EndoscopyService.getAgentStatus(live);
    sendSuccess(res, status);
  });

  listPending = asyncHandler(async (_req: Request, res: Response) => {
    const videos = await EndoscopyService.listPendingVideos();
    sendSuccess(res, videos);
  });

  listPatientVideos = asyncHandler(async (req: Request, res: Response) => {
    const videos = await EndoscopyService.listPatientVideos(String(req.params.patientId));
    sendSuccess(res, videos);
  });

  getVideoById = asyncHandler(async (req: Request, res: Response) => {
    const video = await EndoscopyService.getVideoById(String(req.params.id));
    sendSuccess(res, video);
  });

  linkVideo = asyncHandler(async (req: Request, res: Response) => {
    const video = await EndoscopyService.linkVideoToPatient(String(req.params.id), {
      patientId: String(req.body?.patientId || ''),
      appointmentId: req.body?.appointmentId ?? undefined,
      notes: req.body?.notes ?? undefined,
    });
    sendSuccess(res, video, { message: 'تم ربط فيديو المنظار بملف المريض بنجاح' });
  });

  deleteVideoLink = asyncHandler(async (req: Request, res: Response) => {
    const result = await EndoscopyService.deleteVideoLink(String(req.params.id));
    sendSuccess(res, result, { message: 'تم إزالة رابط الفيديو بنجاح' });
  });

  streamVideo = asyncHandler(async (req: Request, res: Response) => {
    await EndoscopyService.streamVideo(String(req.params.id), req, res);
  });

  browseAgentFolder = asyncHandler(async (req: Request, res: Response) => {
    const targetPath = String(req.query.path || '');
    const data = await EndoscopyService.browseAgentFolder(targetPath);
    sendSuccess(res, data);
  });

  updateAgentConfig = asyncHandler(async (req: Request, res: Response) => {
    const result = await EndoscopyService.updateAgentConfig({
      watchFolder: String(req.body?.watchFolder || ''),
      agentUrl: req.body?.agentUrl ? String(req.body.agentUrl) : undefined,
    });
    sendSuccess(res, result, { message: 'تم تحديث مسار مجلد المنظار بنجاح' });
  });

  listAgentFiles = asyncHandler(async (req: Request, res: Response) => {
    const q = String(req.query.q || '');
    const data = await EndoscopyService.listAgentFiles(q);
    sendSuccess(res, data);
  });

  attachFromAgent = asyncHandler(async (req: Request, res: Response) => {
    const video = await EndoscopyService.attachFileFromAgent({
      relativePath: String(req.body?.relativePath || ''),
      fileName: req.body?.fileName ? String(req.body.fileName) : undefined,
      fileSize: req.body?.fileSize ? Number(req.body.fileSize) : undefined,
      recordedAt: req.body?.recordedAt ? String(req.body.recordedAt) : undefined,
      patientId: String(req.body?.patientId || ''),
      appointmentId: req.body?.appointmentId ?? null,
    });
    sendSuccess(res, video, { code: 201, message: 'تم ربط فيديو المنظار بملف المريض بنجاح' });
  });

  previewAgentFile = asyncHandler(async (req: Request, res: Response) => {
    await EndoscopyService.previewAgentFile(String(req.query.file || ''), req, res);
  });

  setActiveContext = asyncHandler(async (req: Request, res: Response) => {
    const role = String(req.user?.role || '').toUpperCase();
    // فقط الطبيب أو المدير يحدّد المريض النشط لاستقبال فيديوهات المنظار (الاستقبال لا يؤثر على توجيه المنظار)
    if (role !== 'DOCTOR' && role !== 'ADMIN') {
      const current = EndoscopyService.getActiveContext();
      sendSuccess(res, { isTarget: false, activeTarget: current });
      return;
    }

    const result = await EndoscopyService.setActiveContext({
      patientId: String(req.body?.patientId || ''),
      appointmentId: req.body?.appointmentId ?? null,
      windowId: req.body?.windowId ? String(req.body.windowId) : undefined,
      source: req.body?.source === 'profile' ? 'profile' : 'exam',
      isHeartbeat: Boolean(req.body?.isHeartbeat),
    });
    sendSuccess(res, result);
  });

  clearActiveContext = asyncHandler(async (req: Request, res: Response) => {
    const role = String(req.user?.role || '').toUpperCase();
    if (role !== 'DOCTOR' && role !== 'ADMIN') {
      sendSuccess(res, { cleared: false });
      return;
    }

    const windowId = req.query.windowId
      ? String(req.query.windowId)
      : req.body?.windowId
        ? String(req.body.windowId)
        : undefined;
    const result = EndoscopyService.clearActiveContext(windowId);
    sendSuccess(res, result);
  });
}

export const endoscopyController = new EndoscopyController();
