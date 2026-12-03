import fs from 'fs';
import path from 'path';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import * as statsService from './stats.service.js';
import { MEMBER_FLAGS, type MemberFlag } from './stats.service.js';
import { csvField } from './entries.service.js';
import { monthRange, monthSpan, yearRange, getLastCompletedMonth } from '../lib/dateParams.js';

const REPORTS_DIR = process.env['REPORTS_DIR'] ?? path.join(process.cwd(), 'reports');
fs.mkdirSync(REPORTS_DIR, { recursive: true });

const MEMBER_COLUMNS = [
  { header: 'Mitgliedsnummer', key: 'memberNumber', width: 16 },
  { header: 'Name', key: 'lastName', width: 22 },
  { header: 'Vorname', key: 'firstName', width: 22 },
];

export type ReportFormat = 'xlsx' | 'csv' | 'md' | 'pdf';

// Ein Tabellenblatt: wird als Excel-Sheet oder als eine CSV-Datei geschrieben
interface ReportSheet {
  name: string;
  columns: { header: string; key: string; width: number }[];
  rows: Record<string, string | number>[];
  /** Nur CSV: Statistikzeile ganz oben vor der Kopfzeile (Excel hat dafür das Übersicht-Sheet) */
  summary?: (string | number)[];
}

// Berichte mit Kennzeichen-Auswahl tragen diese Kürzel im Namen (neben dem Bericht über alle Mitglieder)
const FLAG_FILE: Record<MemberFlag, string> = {
  trainer: 'Uebungsleiter',
  new_card: 'NeuerAusweis',
  trial: 'Schnupper',
  pre_swim: 'Vorschwimmen',
};
const FLAG_LABELS: Record<MemberFlag, string> = {
  trainer: 'Übungsleiter',
  new_card: 'Neuer Ausweis',
  trial: 'Schnupper-Training',
  pre_swim: 'Vorschwimmen',
};

function flagSuffix(flags: MemberFlag[]): string {
  return flags.length ? `_${flags.map((f) => FLAG_FILE[f]).join('-')}` : '';
}

// Namenszusatz: Kennzeichen-Auswahl und "nur Anzahl" (ohne Namen)
function variantSuffix(flags: MemberFlag[], countsOnly: boolean): string {
  return flagSuffix(flags) + (countsOnly ? '_Anzahl' : '');
}

function statsLabel(flags: MemberFlag[]): string {
  return flags.length ? `Statistik ${flags.map((f) => FLAG_LABELS[f]).join(' + ')}` : 'Statistik';
}

// CSV-Berichte liegen als Ordner (ohne Endung) im Berichtsordner, Excel-Berichte als .xlsx-Datei
function monthlyBase(yearMonth: string, flags: MemberFlag[] = [], countsOnly = false): string {
  return `Finanzamt_Monat_${yearMonth}${variantSuffix(flags, countsOnly)}`;
}

function rangeBase(fromMonth: string, toMonth: string, flags: MemberFlag[] = [], countsOnly = false): string {
  return `Finanzamt_Zeitraum_${fromMonth}_bis_${toMonth}${variantSuffix(flags, countsOnly)}`;
}

function yearlyBase(year: string, flags: MemberFlag[] = [], countsOnly = false): string {
  return `Finanzamt_Jahr_${year}${variantSuffix(flags, countsOnly)}`;
}

async function writeXlsx(sheets: ReportSheet[], base: string): Promise<{ filename: string; path: string }> {
  const workbook = new ExcelJS.Workbook();
  for (const s of sheets) {
    const sheet = workbook.addWorksheet(s.name);
    sheet.columns = s.columns;
    for (const row of s.rows) sheet.addRow(row);
  }
  const filename = `${base}.xlsx`;
  const finalPath = path.join(REPORTS_DIR, filename);
  const tmpPath = path.join(REPORTS_DIR, `.tmp-${filename}`);
  await workbook.xlsx.writeFile(tmpPath);
  fs.renameSync(tmpPath, finalPath);
  return { filename, path: finalPath };
}

// Eine CSV-Datei pro Sheet im Ordner <base>/ - gleiche Konventionen wie die übrigen CSV-Exporte
// (; getrennt, \r\n, UTF-8 mit BOM). Der Ordner wird erst fertig befüllt und dann umbenannt.
function writeCsvFolder(sheets: ReportSheet[], base: string): { filename: string; path: string } {
  const finalPath = path.join(REPORTS_DIR, base);
  const tmpPath = path.join(REPORTS_DIR, `.tmp-${base}`);
  fs.rmSync(tmpPath, { recursive: true, force: true });
  fs.mkdirSync(tmpPath);
  for (const s of sheets) {
    const lines = [
      ...(s.summary ? [s.summary.map((v) => csvField(String(v))).join(';')] : []),
      s.columns.map((c) => csvField(c.header)).join(';'),
      ...s.rows.map((r) => s.columns.map((c) => csvField(String(r[c.key] ?? ''))).join(';')),
    ];
    fs.writeFileSync(path.join(tmpPath, `${s.name}.csv`), '﻿' + lines.join('\r\n') + '\r\n', 'utf-8');
  }
  fs.rmSync(finalPath, { recursive: true, force: true });
  fs.renameSync(tmpPath, finalPath);
  return { filename: base, path: finalPath };
}

// Markdown: eine .md-Datei pro Sheet im Ordner <base>_md/; erste Zeile = Statistik, danach die Tabelle
function mdCell(value: unknown): string {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function writeMarkdownFolder(sheets: ReportSheet[], base: string): { filename: string; path: string } {
  const folder = `${base}_md`;
  const finalPath = path.join(REPORTS_DIR, folder);
  const tmpPath = path.join(REPORTS_DIR, `.tmp-${folder}`);
  fs.rmSync(tmpPath, { recursive: true, force: true });
  fs.mkdirSync(tmpPath);
  for (const s of sheets) {
    const lines: string[] = [];
    if (s.summary) {
      // "Statistik | 2026-11 | Eintritte gesamt | 7" -> **Statistik** · 2026-11 · Eintritte gesamt: 7
      const [label, period, ...pairs] = s.summary;
      const facts: string[] = [];
      for (let i = 0; i + 1 < pairs.length; i += 2) facts.push(`${pairs[i]}: ${pairs[i + 1]}`);
      lines.push(`**${label}** · ${period} · ${facts.join(' · ')}`, '');
    }
    lines.push(`| ${s.columns.map((c) => mdCell(c.header)).join(' | ')} |`);
    lines.push(`| ${s.columns.map(() => '---').join(' | ')} |`);
    for (const r of s.rows) lines.push(`| ${s.columns.map((c) => mdCell(r[c.key])).join(' | ')} |`);
    fs.writeFileSync(path.join(tmpPath, `${s.name}.md`), lines.join('\n') + '\n', 'utf-8');
  }
  fs.rmSync(finalPath, { recursive: true, force: true });
  fs.renameSync(tmpPath, finalPath);
  return { filename: folder, path: finalPath };
}

const SELECTION_COLUMNS = [
  { header: 'Mitgliedsnummer', key: 'memberNumber', width: 16 },
  { header: 'Name', key: 'lastName', width: 22 },
  { header: 'Vorname', key: 'firstName', width: 22 },
  { header: 'Kennzeichen', key: 'flags', width: 30 },
  { header: 'Anzahl Scans', key: 'total', width: 14 },
];

// Zusätzliches Sheet "Übungsleiter" bzw. "Auswahl": Name und Anzahl der Scans pro ausgewähltem Mitglied
async function selectionSheet(from: string, to: string, period: string, flags: MemberFlag[]): Promise<ReportSheet> {
  const members = await statsService.getFlaggedSummary(from, to, flags);
  return {
    name: flags.length === 1 && flags[0] === 'trainer' ? 'Übungsleiter' : 'Auswahl',
    summary: [statsLabel(flags), period, 'Mitglieder', members.length, 'Scans gesamt', members.reduce((sum, m) => sum + m.total, 0)],
    columns: SELECTION_COLUMNS,
    rows: members.map((m) => ({
      memberNumber: m.memberNumber ?? '',
      lastName: m.lastName,
      firstName: m.firstName,
      // nur die ausgewählten Kennzeichen, die das Mitglied tatsächlich hat
      flags: flags.filter((f) => m.flags.includes(f)).map((f) => FLAG_LABELS[f]).join(', '),
      total: m.total,
    })),
  };
}

type DayCountRow = { date: string; total: number; uniqueMembers: number };

// "Nur Anzahl": pro Scan-Tag (Tag mit mindestens einem Eintritt) die Zahl der Mitglieder, ohne Namen
function countsByDaySheet(dayRows: DayCountRow[], label: string, flags: MemberFlag[], name: string): ReportSheet {
  const scanDays = dayRows.filter((r) => r.total > 0);
  return {
    name,
    summary: [statsLabel(flags), label, 'Scan-Tage', scanDays.length, 'Eintritte gesamt', scanDays.reduce((sum, r) => sum + r.total, 0)],
    columns: [
      { header: 'Datum', key: 'date', width: 14 },
      { header: 'Anzahl Mitglieder', key: 'members', width: 20 },
      { header: 'Eintritte gesamt', key: 'total', width: 18 },
    ],
    rows: scanDays.map((r) => ({ date: r.date, members: r.uniqueMembers, total: r.total })),
  };
}

// Mehrere Monate: Übersicht pro Monat (Scan-Tage, Eintritte) plus die Scan-Tage mit ihrer Mitgliederzahl
async function countsSheetsForMonths(
  label: string,
  from: string,
  to: string,
  months: string[],
  flags: MemberFlag[]
): Promise<ReportSheet[]> {
  const dayRows = await statsService.getAttendanceByDay(from, to, flags);
  const scanDays = dayRows.filter((r) => r.total > 0);
  const overview: ReportSheet = {
    name: 'Übersicht',
    summary: [statsLabel(flags), label, 'Scan-Tage', scanDays.length, 'Eintritte gesamt', scanDays.reduce((sum, r) => sum + r.total, 0)],
    columns: [
      { header: 'Monat', key: 'month', width: 14 },
      { header: 'Scan-Tage', key: 'days', width: 12 },
      { header: 'Eintritte gesamt', key: 'total', width: 18 },
    ],
    rows: months.map((month) => {
      const inMonth = scanDays.filter((r) => r.date.startsWith(month));
      return { month, days: inMonth.length, total: inMonth.reduce((sum, r) => sum + r.total, 0) };
    }),
  };
  return [overview, countsByDaySheet(dayRows, label, flags, 'Scan-Tage')];
}

function distinctVisitors(rows: { memberNumber: string | null; lastName: string; firstName: string }[]): number {
  return new Set(rows.map((r) => r.memberNumber ?? `${r.lastName}|${r.firstName}`)).size;
}

// PDF: ein Dokument mit allen Sheets nacheinander (Überschrift, Statistikzeile, Tabelle), A4 hochkant
async function writePdf(sheets: ReportSheet[], base: string): Promise<{ filename: string; path: string }> {
  const filename = `${base}.pdf`;
  const finalPath = path.join(REPORTS_DIR, filename);
  const tmpPath = path.join(REPORTS_DIR, `.tmp-${filename}`);

  const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `Auswertung ${base}`, Author: 'Einlasskontrolle' } });
  const stream = fs.createWriteStream(tmpPath);
  const finished = new Promise<void>((resolve, reject) => {
    stream.on('finish', resolve);
    stream.on('error', reject);
  });
  doc.pipe(stream);

  const left = doc.page.margins.left;
  const contentWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const bottom = () => doc.page.height - doc.page.margins.bottom;
  const rowHeight = 17;

  doc.font('Helvetica-Bold').fontSize(16).fillColor('#0f172a').text('Einlasskontrolle – Auswertung');
  doc.font('Helvetica').fontSize(9).fillColor('#64748b').text(`Erstellt am ${new Date().toLocaleDateString('de-DE')}`);
  doc.moveDown(1);

  for (const sheet of sheets) {
    // Überschrift nicht allein am Seitenende lassen
    if (doc.y + 90 > bottom()) doc.addPage();

    doc.font('Helvetica-Bold').fontSize(12).fillColor('#0f172a').text(sheet.name, left, doc.y);
    if (sheet.summary) {
      const [label, period, ...pairs] = sheet.summary;
      const facts: string[] = [];
      for (let i = 0; i + 1 < pairs.length; i += 2) facts.push(`${pairs[i]}: ${pairs[i + 1]}`);
      doc.font('Helvetica').fontSize(9).fillColor('#475569').text([label, period, ...facts].join('  ·  '), left, doc.y + 2);
    }

    const totalUnits = sheet.columns.reduce((sum, c) => sum + c.width, 0);
    const widths = sheet.columns.map((c) => (c.width / totalUnits) * contentWidth);
    const numeric = sheet.columns.map((c) => sheet.rows.some((r) => typeof r[c.key] === 'number') && !sheet.rows.some((r) => typeof r[c.key] === 'string' && r[c.key] !== ''));

    const drawHeader = (y: number) => {
      doc.rect(left, y, contentWidth, rowHeight).fill('#e2e8f0');
      let x = left;
      sheet.columns.forEach((c, i) => {
        doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a').text(c.header, x + 4, y + 4, {
          width: widths[i] - 8, height: rowHeight, lineBreak: false, ellipsis: true, align: numeric[i] ? 'right' : 'left',
        });
        x += widths[i];
      });
    };

    let y = doc.y + 8;
    drawHeader(y);
    y += rowHeight;

    if (sheet.rows.length === 0) {
      doc.font('Helvetica-Oblique').fontSize(9).fillColor('#64748b').text('Keine Einträge', left + 4, y + 4);
      y += rowHeight;
    }

    sheet.rows.forEach((row, idx) => {
      if (y + rowHeight > bottom()) {
        doc.addPage();
        y = doc.page.margins.top;
        drawHeader(y);
        y += rowHeight;
      }
      if (idx % 2 === 1) doc.rect(left, y, contentWidth, rowHeight).fill('#f8fafc');
      let x = left;
      sheet.columns.forEach((c, i) => {
        doc.font('Helvetica').fontSize(9).fillColor('#1e293b').text(String(row[c.key] ?? ''), x + 4, y + 4, {
          width: widths[i] - 8, height: rowHeight, lineBreak: false, ellipsis: true, align: numeric[i] ? 'right' : 'left',
        });
        x += widths[i];
      });
      y += rowHeight;
    });

    doc.x = left;
    doc.y = y + 18;
  }

  doc.end();
  await finished;
  fs.renameSync(tmpPath, finalPath);
  return { filename, path: finalPath };
}

async function writeReport(sheets: ReportSheet[], base: string, format: ReportFormat) {
  if (format === 'csv') return writeCsvFolder(sheets, base);
  if (format === 'md') return writeMarkdownFolder(sheets, base);
  if (format === 'pdf') return writePdf(sheets, base);
  return writeXlsx(sheets, base);
}

export { getLastCompletedMonth };

export async function generateMonthlyAttendanceReport(
  yearMonth: string,
  format: ReportFormat = 'xlsx',
  flags: MemberFlag[] = [],
  countsOnly = false
): Promise<{ filename: string; path: string }> {
  const { from, to, days } = monthRange(yearMonth);
  const dayRows = await statsService.getAttendanceByDay(from, to, flags);
  const byDate = new Map(dayRows.map((r) => [r.date, r]));

  if (countsOnly) {
    return writeReport([countsByDaySheet(dayRows, yearMonth, flags, 'Übersicht')], monthlyBase(yearMonth, flags, true), format);
  }

  const sheets: ReportSheet[] = [
    {
      name: 'Übersicht',
      columns: [
        { header: 'Datum', key: 'date', width: 14 },
        { header: 'Eintritte gesamt', key: 'total', width: 18 },
      ],
      rows: days.map((day) => ({ date: day, total: byDate.get(day)?.total ?? 0 })),
      summary: [
        statsLabel(flags),
        yearMonth,
        'Eintritte gesamt',
        dayRows.reduce((sum, r) => sum + r.total, 0),
        'Tage mit Eintritten',
        dayRows.filter((r) => r.total > 0).length,
      ],
    },
  ];

  if (flags.length) sheets.push(await selectionSheet(from, to, yearMonth, flags));

  // Ein Sheet pro Tag, an dem tatsächlich gescannt wurde (keine leeren Tage).
  for (const day of days) {
    if ((byDate.get(day)?.total ?? 0) === 0) continue;
    const members = await statsService.getMembersForDay(day, flags);
    sheets.push({
      name: day,
      summary: [statsLabel(flags), day, 'Eintritte gesamt', members.length, 'Verschiedene Mitglieder', distinctVisitors(members)],
      columns: MEMBER_COLUMNS,
      rows: members.map((m) => ({ memberNumber: m.memberNumber ?? '', lastName: m.lastName, firstName: m.firstName })),
    });
  }

  return writeReport(sheets, monthlyBase(yearMonth, flags, countsOnly), format);
}

// Bericht über mehrere Monate (Jahr oder frei gewählter Zeitraum): Übersicht pro Monat und je ein Sheet
// pro Monat mit Eintritten
async function generateMonthsReport(
  label: string,
  range: { from: string; to: string; months: string[] },
  base: string,
  format: ReportFormat,
  flags: MemberFlag[],
  countsOnly: boolean
): Promise<{ filename: string; path: string }> {
  const { from, to, months } = range;

  if (countsOnly) {
    return writeReport(await countsSheetsForMonths(label, from, to, months, flags), base, format);
  }
  const monthRows = await statsService.getAttendanceByMonth(from, to, flags);
  const byMonth = new Map(monthRows.map((r) => [r.month, r.total]));

  const sheets: ReportSheet[] = [
    {
      name: 'Übersicht',
      columns: [
        { header: 'Monat', key: 'month', width: 14 },
        { header: 'Eintritte gesamt', key: 'total', width: 18 },
      ],
      rows: months.map((month) => ({ month, total: byMonth.get(month) ?? 0 })),
      summary: [
        statsLabel(flags),
        label,
        'Eintritte gesamt',
        [...byMonth.values()].reduce((sum, n) => sum + n, 0),
        'Monate mit Eintritten',
        [...byMonth.values()].filter((n) => n > 0).length,
      ],
    },
  ];

  if (flags.length) sheets.push(await selectionSheet(from, to, label, flags));

  // Ein Sheet pro Monat mit Eintritten (statt pro Tag) - sonst zu viele Sheets für mehrere Monate.
  // Jede Zeile ist ein einzelner Besuch; Mitglieder, die mehrfach im Monat waren, erscheinen mehrfach.
  for (const month of months) {
    if ((byMonth.get(month) ?? 0) === 0) continue;
    const { from: mFrom, to: mTo } = monthRange(month);
    const entries = await statsService.getEntriesForMonth(mFrom, mTo, flags);
    sheets.push({
      name: month,
      summary: [statsLabel(flags), month, 'Eintritte gesamt', entries.length, 'Verschiedene Mitglieder', distinctVisitors(entries)],
      columns: MEMBER_COLUMNS,
      rows: entries.map((e) => ({ memberNumber: e.memberNumber ?? '', lastName: e.lastName, firstName: e.firstName })),
    });
  }

  return writeReport(sheets, base, format);
}

export async function generateYearlyAttendanceReport(
  year: string,
  format: ReportFormat = 'xlsx',
  flags: MemberFlag[] = [],
  countsOnly = false
): Promise<{ filename: string; path: string }> {
  return generateMonthsReport(year, yearRange(year), yearlyBase(year, flags, countsOnly), format, flags, countsOnly);
}

export async function generateRangeAttendanceReport(
  fromMonth: string,
  toMonth: string,
  format: ReportFormat = 'xlsx',
  flags: MemberFlag[] = [],
  countsOnly = false
): Promise<{ filename: string; path: string }> {
  return generateMonthsReport(`${fromMonth} bis ${toMonth}`, monthSpan(fromMonth, toMonth), rangeBase(fromMonth, toMonth, flags, countsOnly), format, flags, countsOnly);
}

export async function ensureMonthlyReportsUpToDate(): Promise<void> {
  const target = getLastCompletedMonth();
  const expectedPath = path.join(REPORTS_DIR, `${monthlyBase(target)}.xlsx`);
  if (!fs.existsSync(expectedPath)) {
    await generateMonthlyAttendanceReport(target);
  }
}

// Namensteil der Kennzeichen-Auswahl, z. B. "_Uebungsleiter-Schnupper"
const FLAG_ALT = Object.values(FLAG_FILE).join('|');
const FLAG_PART = `(_(?:${FLAG_ALT})(?:-(?:${FLAG_ALT}))*)?`;
const COUNT_PART = '(_Anzahl)?';
const MONTHLY_FILE_PATTERN = new RegExp(String.raw`^Finanzamt_Monat_(\d{4}-\d{2})${FLAG_PART}${COUNT_PART}(\.xlsx|\.pdf|_md)?$`);
const YEARLY_FILE_PATTERN = new RegExp(String.raw`^Finanzamt_Jahr_(\d{4})${FLAG_PART}${COUNT_PART}(\.xlsx|\.pdf|_md)?$`);
const RANGE_FILE_PATTERN = new RegExp(String.raw`^Finanzamt_Zeitraum_(\d{4}-\d{2})_bis_(\d{4}-\d{2})${FLAG_PART}${COUNT_PART}(\.xlsx|\.pdf|_md)?$`);

interface ParsedReportName {
  scope: 'month' | 'year' | 'range';
  period: string;
  periodTo: string | null;
  flagPart: string | undefined;
  countsOnly: boolean;
  ext: string | undefined;
}

function parseReportName(name: string): ParsedReportName | null {
  const month = MONTHLY_FILE_PATTERN.exec(name);
  if (month) return { scope: 'month', period: month[1], periodTo: null, flagPart: month[2], countsOnly: !!month[3], ext: month[4] };
  const year = YEARLY_FILE_PATTERN.exec(name);
  if (year) return { scope: 'year', period: year[1], periodTo: null, flagPart: year[2], countsOnly: !!year[3], ext: year[4] };
  const range = RANGE_FILE_PATTERN.exec(name);
  if (range) return { scope: 'range', period: range[1], periodTo: range[2], flagPart: range[3], countsOnly: !!range[4], ext: range[5] };
  return null;
}

function parseFlagSuffix(suffix: string | undefined): MemberFlag[] {
  if (!suffix) return [];
  const names = suffix.slice(1).split('-');
  return MEMBER_FLAGS.filter((f) => names.includes(FLAG_FILE[f]));
}

export interface ReportFile {
  filename: string;
  period: string;
  /** Nur bei Zeitraum-Berichten: Endmonat (period ist dann der Startmonat) */
  periodTo: string | null;
  scope: 'month' | 'year' | 'range';
  format: ReportFormat;
  /** Kennzeichen-Auswahl; leer = alle Mitglieder */
  flags: MemberFlag[];
  /** true = nur Anzahlen pro Scan-Tag, ohne Namen */
  countsOnly: boolean;
  /** Nur bei CSV-/Markdown-Ordnern: die enthaltenen Dateien */
  files: string[];
  sizeBytes: number;
  createdAt: string;
}

function listFolderFiles(folder: string, ext: '.csv' | '.md'): string[] {
  return fs.readdirSync(path.join(REPORTS_DIR, folder)).filter((f) => f.endsWith(ext)).sort();
}

export function listReports(): ReportFile[] {
  return fs
    .readdirSync(REPORTS_DIR, { withFileTypes: true })
    .flatMap((entry): ReportFile[] => {
      const parsed = parseReportName(entry.name);
      if (!parsed) return [];
      const { scope, period, periodTo, flagPart, countsOnly, ext } = parsed;
      const full = path.join(REPORTS_DIR, entry.name);
      // Excel = Datei mit .xlsx, CSV = Ordner ohne Endung, Markdown = Ordner mit Endung _md
      if (entry.isFile() && (ext === '.xlsx' || ext === '.pdf')) {
        const stat = fs.statSync(full);
        return [{ filename: entry.name, period, periodTo, scope, format: ext === '.pdf' ? 'pdf' : 'xlsx', flags: parseFlagSuffix(flagPart), countsOnly, files: [], sizeBytes: stat.size, createdAt: stat.mtime.toISOString() }];
      }
      if (entry.isDirectory() && ext !== '.xlsx' && ext !== '.pdf') {
        const format = ext === '_md' ? 'md' : 'csv';
        const files = listFolderFiles(entry.name, format === 'md' ? '.md' : '.csv');
        const sizeBytes = files.reduce((sum, f) => sum + fs.statSync(path.join(full, f)).size, 0);
        return [{ filename: entry.name, period, periodTo, scope, format, flags: parseFlagSuffix(flagPart), countsOnly, files, sizeBytes, createdAt: fs.statSync(full).mtime.toISOString() }];
      }
      return [];
    })
    .sort((a, b) =>
      a.scope === b.scope ? b.period.localeCompare(a.period) || (b.periodTo ?? '').localeCompare(a.periodTo ?? '') || a.flags.length - b.flags.length || a.flags.join().localeCompare(b.flags.join()) || Number(a.countsOnly) - Number(b.countsOnly) || a.format.localeCompare(b.format) : a.scope.localeCompare(b.scope)
    );
}

// Bei CSV-Berichten ist `file` eine Datei im Berichtsordner; beide Namen werden gegen Pfadtricks geprüft.
export function getReportPath(filename: string, file?: string): string | null {
  if (path.basename(filename) !== filename) return null;
  const report = listReports().find((r) => r.filename === filename);
  if (!report) return null;
  if (report.format === 'xlsx' || report.format === 'pdf') return path.join(REPORTS_DIR, filename);
  if (!file || path.basename(file) !== file || !report.files.includes(file)) return null;
  return path.join(REPORTS_DIR, filename, file);
}

let running = false;
const SCHEDULER_INTERVAL_MS = 6 * 60 * 60 * 1000;

export function startMonthlyReportScheduler(): void {
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await ensureMonthlyReportsUpToDate();
    } catch (err) {
      console.error('[reports] Fehler beim Erzeugen des Monatsberichts:', err);
    } finally {
      running = false;
    }
  };

  tick();
  setInterval(tick, SCHEDULER_INTERVAL_MS);
}
