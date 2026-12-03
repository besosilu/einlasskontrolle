import client from './client';
import type { ShiftLogDetail, ShiftLogScope, ShiftLogSummary } from '../types';

export const shiftLogsApi = {
  list: (params?: { scope?: ShiftLogScope; year?: number }) =>
    client.get<ShiftLogSummary[]>('/shift-logs', { params }).then((r) => r.data),

  get: (id: number) => client.get<ShiftLogDetail>(`/shift-logs/${id}`).then((r) => r.data),

  // Tag und Monat gibt es je einmal: gibt es das Protokoll schon, kommt created = false zurück
  create: (data: { scope: ShiftLogScope; period?: string; title?: string }) =>
    client.post<{ id: number; created: boolean }>('/shift-logs', data).then((r) => r.data),

  rename: (id: number, title: string) => client.patch(`/shift-logs/${id}`, { title }).then((r) => r.data),

  remove: (id: number) => client.delete(`/shift-logs/${id}`).then((r) => r.data),

  addEntry: (id: number, data: { text: string; entryTime: string }) =>
    client.post<{ id: number }>(`/shift-logs/${id}/entries`, data).then((r) => r.data),

  updateEntry: (id: number, entryId: number, data: { text: string; entryTime: string }) =>
    client.patch(`/shift-logs/${id}/entries/${entryId}`, data).then((r) => r.data),

  deleteEntry: (id: number, entryId: number) =>
    client.delete(`/shift-logs/${id}/entries/${entryId}`).then((r) => r.data),
};
