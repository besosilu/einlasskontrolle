import type { Request, Response, NextFunction } from 'express';
import type { AuthRequest } from '../middleware/requireAuth.js';
import * as shiftLog from '../services/shiftLog.service.js';

// ShiftLogError -> passender Statuscode mit Klartext, alles andere an den Fehler-Handler
function fail(err: unknown, res: Response, next: NextFunction) {
  if (err instanceof shiftLog.ShiftLogError) {
    return res.status(err.status).json({ error: err.message });
  }
  next(err);
}

function idParam(value: unknown): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new shiftLog.ShiftLogError('Ungültige ID.');
  return id;
}

export async function list(req: Request, res: Response, next: NextFunction) {
  try {
    const scope = typeof req.query['scope'] === 'string' ? req.query['scope'] : undefined;
    const year = typeof req.query['year'] === 'string' ? req.query['year'] : undefined;
    res.json(await shiftLog.listLogs(scope, year));
  } catch (err) { fail(err, res, next); }
}

export async function get(req: Request, res: Response, next: NextFunction) {
  try {
    const r = req as AuthRequest;
    res.json(await shiftLog.getLog(idParam(req.params['id']), r.userId, r.isAdmin));
  } catch (err) { fail(err, res, next); }
}

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    const { id, created } = await shiftLog.createLog(req.body ?? {}, (req as AuthRequest).userId);
    res.status(created ? 201 : 200).json({ id, created });
  } catch (err) { fail(err, res, next); }
}

export async function rename(req: Request, res: Response, next: NextFunction) {
  try {
    await shiftLog.updateLogTitle(idParam(req.params['id']), req.body?.title);
    res.json({ ok: true });
  } catch (err) { fail(err, res, next); }
}

export async function remove(req: Request, res: Response, next: NextFunction) {
  try {
    await shiftLog.deleteLog(idParam(req.params['id']));
    res.status(204).end();
  } catch (err) { fail(err, res, next); }
}

export async function addEntry(req: Request, res: Response, next: NextFunction) {
  try {
    const id = await shiftLog.addEntry(idParam(req.params['id']), req.body ?? {}, (req as AuthRequest).userId);
    res.status(201).json({ id });
  } catch (err) { fail(err, res, next); }
}

export async function updateEntry(req: Request, res: Response, next: NextFunction) {
  try {
    await shiftLog.updateEntry(idParam(req.params['id']), idParam(req.params['entryId']), req.body ?? {}, (req as AuthRequest).userId);
    res.json({ ok: true });
  } catch (err) { fail(err, res, next); }
}

export async function deleteEntry(req: Request, res: Response, next: NextFunction) {
  try {
    const r = req as AuthRequest;
    await shiftLog.deleteEntry(idParam(req.params['id']), idParam(req.params['entryId']), r.userId, r.isAdmin);
    res.status(204).end();
  } catch (err) { fail(err, res, next); }
}
