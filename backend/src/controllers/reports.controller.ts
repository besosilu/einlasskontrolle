import type { Request, Response, NextFunction } from 'express';
import * as reportsService from '../services/reports.service.js';
import { MEMBER_FLAGS } from '../services/stats.service.js';

const MONTH_PATTERN = /^\d{4}-\d{2}$/;
const YEAR_PATTERN = /^\d{4}$/;

export function list(_req: Request, res: Response, next: NextFunction) {
  try {
    res.json(reportsService.listReports());
  } catch (err) {
    next(err);
  }
}

export async function generate(req: Request, res: Response, next: NextFunction) {
  try {
    const scope = req.query['scope'] === 'year' ? 'year' : req.query['scope'] === 'range' ? 'range' : 'month';
    const format = req.query['format'] === 'csv' ? 'csv' : req.query['format'] === 'md' ? 'md' : req.query['format'] === 'pdf' ? 'pdf' : 'xlsx';
    // flags=trainer,trial,... (leer = alle Mitglieder); trainersOnly=true bleibt als Kurzform erhalten
    const requested = typeof req.query['flags'] === 'string' ? req.query['flags'].split(',').filter(Boolean) : [];
    if (req.query['trainersOnly'] === 'true') requested.push('trainer');
    const unknown = requested.filter((f) => !(MEMBER_FLAGS as string[]).includes(f));
    if (unknown.length) {
      return res.status(400).json({ error: `Unbekanntes Kennzeichen: ${unknown.join(', ')}` });
    }
    const flags = MEMBER_FLAGS.filter((f) => requested.includes(f));
    const countsOnly = req.query['countsOnly'] === 'true';
    const period = typeof req.query['period'] === 'string' ? req.query['period'] : undefined;

    if (scope === 'range') {
      // period = Startmonat, to = Endmonat (beide yyyy-MM); Standard: Jahresbeginn bis letzter abgeschlossener Monat
      const lastDone = reportsService.getLastCompletedMonth();
      const fromMonth = period ?? `${lastDone.slice(0, 4)}-01`;
      const toMonth = typeof req.query['to'] === 'string' ? req.query['to'] : lastDone >= fromMonth ? lastDone : fromMonth;
      if (!MONTH_PATTERN.test(fromMonth) || !MONTH_PATTERN.test(toMonth)) {
        return res.status(400).json({ error: 'Ungültiger Zeitraum (erwartet yyyy-MM bis yyyy-MM)' });
      }
      if (fromMonth > toMonth) {
        return res.status(400).json({ error: 'Der Startmonat darf nicht nach dem Endmonat liegen' });
      }
      try {
        const { filename } = await reportsService.generateRangeAttendanceReport(fromMonth, toMonth, format, flags, countsOnly);
        return res.status(201).json({ filename });
      } catch (err) {
        return res.status(400).json({ error: err instanceof Error ? err.message : 'Zeitraum ungültig' });
      }
    }

    if (scope === 'year') {
      const year = period ?? String(new Date().getFullYear() - 1);
      if (!YEAR_PATTERN.test(year)) {
        return res.status(400).json({ error: 'Ungültiges Jahr (erwartet yyyy)' });
      }
      const { filename } = await reportsService.generateYearlyAttendanceReport(year, format, flags, countsOnly);
      return res.status(201).json({ filename });
    }

    const month = period ?? reportsService.getLastCompletedMonth();
    if (!MONTH_PATTERN.test(month)) {
      return res.status(400).json({ error: 'Ungültiger Monat (erwartet yyyy-MM)' });
    }
    const { filename } = await reportsService.generateMonthlyAttendanceReport(month, format, flags, countsOnly);
    res.status(201).json({ filename });
  } catch (err) {
    next(err);
  }
}

export function download(req: Request, res: Response, next: NextFunction) {
  try {
    const filePath = reportsService.getReportPath(
      String(req.params['filename'] ?? ''),
      typeof req.query['file'] === 'string' ? req.query['file'] : undefined
    );
    if (!filePath) {
      return res.status(404).json({ error: 'Bericht nicht gefunden' });
    }
    // inline=1: PDF direkt im Browser anzeigen statt herunterladen
    if (req.query['inline'] === '1' && filePath.endsWith('.pdf')) {
      return res.sendFile(filePath, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline' } });
    }
    res.download(filePath);
  } catch (err) {
    next(err);
  }
}
