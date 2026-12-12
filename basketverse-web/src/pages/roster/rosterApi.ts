/** Appels de l'API du module Effectif (F-EFF-01 à 04). Toutes les règles sont appliquées par le serveur. */
import { api } from '@/api/client';
import type { HistoryView, PlayerInput, PlayerView, UnavailabilityInput, UnavailabilityView } from '@/api/types';

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });

export const rosterApi = {
  player: (id: string) => api<PlayerView>(`/players/${id}`),
  create: (teamId: string, input: PlayerInput) => api<PlayerView>(`/teams/${teamId}/players`, { method: 'POST', ...json(input) }),
  update: (id: string, input: PlayerInput) => api<PlayerView>(`/players/${id}`, { method: 'PUT', ...json(input) }),
  remove: (id: string) => api<void>(`/players/${id}`, { method: 'DELETE' }),
  history: (id: string) => api<HistoryView[]>(`/players/${id}/history`),

  unavailabilities: (id: string) => api<UnavailabilityView[]>(`/players/${id}/unavailabilities`),
  addUnavailability: (id: string, input: UnavailabilityInput) =>
    api<UnavailabilityView>(`/players/${id}/unavailabilities`, { method: 'POST', ...json(input) }),
  updateUnavailability: (uid: string, input: UnavailabilityInput) =>
    api<UnavailabilityView>(`/unavailabilities/${uid}`, { method: 'PUT', ...json(input) }),
  removeUnavailability: (uid: string) => api<void>(`/unavailabilities/${uid}`, { method: 'DELETE' }),

  /** Photo : corps brut, type vérifié côté serveur par la signature du fichier. */
  putPhoto: (id: string, file: File) =>
    api<void>(`/players/${id}/photo`, { method: 'PUT', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' } }),
  removePhoto: (id: string) => api<void>(`/players/${id}/photo`, { method: 'DELETE' }),
};

export const REASON_LABELS: Record<UnavailabilityInput['reason'], string> = {
  INJURY: 'Blessure',
  ILLNESS: 'Maladie',
  SUSPENSION: 'Suspension',
  PERSONAL: 'Raison personnelle',
  SELECTION: 'Sélection',
  OTHER: 'Autre',
};

/** Date ISO (AAAA-MM-JJ) au format français court. */
export function frDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}
