import { Router } from 'express';
import * as ctrl from '../controllers/shiftLog.controller.js';
import { requireAdmin } from '../middleware/requireAuth.js';

const router = Router();

router.get('/', ctrl.list);
router.post('/', ctrl.create);
router.get('/:id', ctrl.get);
router.patch('/:id', ctrl.rename);
router.delete('/:id', requireAdmin, ctrl.remove);
router.post('/:id/entries', ctrl.addEntry);
router.patch('/:id/entries/:entryId', ctrl.updateEntry);
router.delete('/:id/entries/:entryId', ctrl.deleteEntry);

export default router;
