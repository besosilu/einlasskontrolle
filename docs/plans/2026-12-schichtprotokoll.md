# Schichtprotokoll

Status: umgesetzt (Browser-Test der Oberfläche offen)

## Kontext

Das Einlass-Personal soll Besonderheiten festhalten können (Scanner-Probleme, defekte Ausweise, Vorfälle): als Protokoll pro Tag, pro Monat oder ohne Datum, mit Uhrzeit pro Eintrag, jederzeit einsehbar und bearbeitbar. Das bestehende Menü „Protokoll“ sind die technischen Import- und Einlass-Logs; das neue Menü heißt deshalb **Schichtprotokoll**, damit beides nicht verwechselt wird.

## Entscheidungen

- **Eigenes Menü** statt Reiter im technischen Protokoll: andere Zielgruppe (alle Benutzer, auch ohne Admin-Rechte), anderer Zweck (Freitext statt Systemereignisse).
- **Ein Protokoll pro Tag und pro Monat** (eindeutig über `(scope, period)`); „Protokoll heute“ öffnet oder legt das Tagesprotokoll an. Protokolle **ohne Datum** gibt es beliebig oft, sie brauchen einen Titel.
- **Uhrzeit** kommt wie bei Einlässen aus dem Browser (`entryTime`, ISO); Vorbelegung „jetzt“, bei einem Tagesprotokoll für einen anderen Tag dieser Tag mit der aktuellen Uhrzeit. Beim Anlegen und Bearbeiten änderbar.
- **Rechte:** Alle angemeldeten Benutzer lesen, legen an und bearbeiten Einträge. Einen Eintrag löschen darf der Verfasser oder ein Admin; ein ganzes Protokoll löschen nur Admins. Bearbeitete Einträge zeigen „bearbeitet von … am …“ (Nachvollziehbarkeit statt stiller Änderung).
- **Kein Versionsverlauf** alter Texte (nur letzte Bearbeitung), keine Anhänge, kein Export in v1.

## Umsetzung

- `backend/src/lib/migrate.ts`: Migration `012_shift_logs` (`shift_logs`, `shift_log_entries`, Unique-Index nur für Tag/Monat).
- `backend/src/services/shiftLog.service.ts`, `controllers/shiftLog.controller.ts`, `routes/shiftLog.routes.ts`, eingehängt unter `/api/v1/shift-logs` mit `requireAuth`.
- Frontend: `pages/ShiftLogPage.tsx` (Liste mit Filter Alle/Tag/Monat/Ohne Datum, Detail mit Einträgen, Eintrag bearbeiten/löschen, „Neuer Eintrag“ mit Uhrzeit), `api/shiftLogs.ts`, Typen, Route `/schichtprotokoll`, Menüpunkt.

## Verifikation

1. API im Testcontainer: Anlegen (Tag/Monat/ohne Datum), erneutes Anlegen liefert das bestehende Protokoll (200), ungültige Daten (400), Eintrag anlegen/bearbeiten/löschen, Protokoll löschen (204).
2. Offen: Oberfläche im Browser prüfen; Löschrechte mit einem Benutzer ohne Admin-Rolle testen.

## Mögliche Erweiterungen

Schnelleintrag direkt auf der Einlass-Seite, Druck/PDF-Export eines Protokolls, Versionsverlauf, Suche über Einträge.
