import { Router } from 'express';
import { endoscopyController } from '../controllers/endoscopy.controller';
import { authMiddleware } from '../middleware/auth';

const router = Router();

// Endpoints invoked by the lightweight Endoscopy PC agent (secured via x-endoscopy-secret)
router.post('/agent/heartbeat', endoscopyController.agentHeartbeat);
router.post('/agent/incoming', endoscopyController.agentIncoming);

// Authenticated clinic endpoints
router.use(authMiddleware);

router.get('/status', endoscopyController.getStatus);
router.get('/pending', endoscopyController.listPending);
router.post('/active-context', endoscopyController.setActiveContext);
router.delete('/active-context', endoscopyController.clearActiveContext);
router.get('/patient/:patientId', endoscopyController.listPatientVideos);
router.get('/agent/browse', endoscopyController.browseAgentFolder);
router.post('/agent/config', endoscopyController.updateAgentConfig);
router.get('/agent/files', endoscopyController.listAgentFiles);
router.get('/agent/preview', endoscopyController.previewAgentFile);
router.post('/agent/attach', endoscopyController.attachFromAgent);
router.get('/:id/stream', endoscopyController.streamVideo);
router.get('/:id', endoscopyController.getVideoById);
router.patch('/:id/link', endoscopyController.linkVideo);
router.delete('/:id', endoscopyController.deleteVideoLink);

export default router;
