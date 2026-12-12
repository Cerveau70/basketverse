/**
 * Fiche joueur (F-EFF-01) : identité, photo, postes, rôle, points forts et faibles, objectifs,
 * indisponibilités (F-EFF-04) et historique. Les actions affichées dépendent des droits renvoyés
 * par le serveur, qui les vérifie de nouveau à chaque appel (§10).
 */
import { ArrowLeft, CalendarX2, Camera, ChartLine, History, Pencil, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type { HistoryView, PlayerView, UnavailabilityView } from '@/api/types';
import { useCurrentTeam } from '@/auth/session';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { positionLabel, useSportProfile } from '@/sport/useSportProfile';
import { LastGames, PlayerHero, Teammates, useSeason } from '../games/PlayerShowcase';
import { HAND_LABELS, STATUS_LABELS, useRoster } from '../useRoster';
import { formError, PlayerFormDialog } from './PlayerFormDialog';
import { frDate, REASON_LABELS, rosterApi } from './rosterApi';
import { UnavailabilityDialog } from './UnavailabilityDialog';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-medium">{children}</dd>
    </div>
  );
}

function TextBlock({ title, text }: { title: string; text: string | null }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{title}</p>
      <p className="mt-1 whitespace-pre-line text-sm">{text ?? <span className="text-muted-foreground">Non renseigné</span>}</p>
    </div>
  );
}

export function PlayerPage() {
  const { playerId = '' } = useParams();
  const navigate = useNavigate();
  const { team, can } = useCurrentTeam();
  const profile = useSportProfile(team?.sport.code);
  const [player, setPlayer] = useState<PlayerView | null>(null);
  const [absences, setAbsences] = useState<UnavailabilityView[]>([]);
  const [history, setHistory] = useState<HistoryView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [photoVersion, setPhotoVersion] = useState(0);
  const [editing, setEditing] = useState(false);
  const [absenceDialog, setAbsenceDialog] = useState<{ open: boolean; current?: UnavailabilityView }>({ open: false });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const season = useSeason(team?.id);
  const { players } = useRoster(team?.id);

  const canEdit = can('ROSTER_WRITE');
  const canAbsences = can('UNAVAILABILITY_WRITE');

  const load = useCallback(async () => {
    try {
      const [p, a, h] = await Promise.all([rosterApi.player(playerId), rosterApi.unavailabilities(playerId), rosterApi.history(playerId)]);
      setPlayer(p);
      setAbsences(a);
      setHistory(h);
      setError(null);
    } catch (e) {
      setError(formError(e));
    }
  }, [playerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const uploadPhoto = async (file: File | undefined) => {
    if (!file || !player) return;
    try {
      await rosterApi.putPhoto(player.id, file);
      setPhotoVersion((v) => v + 1);
      setNotice('Photo enregistrée.');
      await load();
    } catch (e) {
      setNotice(formError(e));
    }
  };

  const removeAbsence = async (u: UnavailabilityView) => {
    try {
      await rosterApi.removeUnavailability(u.id);
      await load();
    } catch (e) {
      setNotice(formError(e));
    }
  };

  const deletePlayer = async () => {
    if (!player) return;
    try {
      await rosterApi.remove(player.id);
      void navigate('/effectif', { replace: true });
    } catch (e) {
      setConfirmDelete(false);
      setNotice(formError(e));
    }
  };

  if (error) {
    return (
      <>
        <PageHeader title="Fiche joueur" />
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
        <Button asChild variant="outline" className="mt-4"><Link to="/effectif"><ArrowLeft />Retour à l'effectif</Link></Button>
      </>
    );
  }
  if (!player) return <p className="text-muted-foreground">Chargement de la fiche…</p>;

  const name = `${player.firstName} ${player.lastName}`;
  const current = player.currentUnavailability;

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2"><Link to="/effectif"><ArrowLeft />Effectif</Link></Button>
      {team && (
        <PlayerHero view={player} team={team} season={season} photoVersion={photoVersion} actions={canEdit ? (
          <>
            <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Choisir une photo"
              onChange={(e) => { void uploadPhoto(e.target.files?.[0]); e.target.value = ''; }} />
            <Button size="sm" variant="secondary" onClick={() => setEditing(true)}><Pencil />Modifier</Button>
            <Button size="sm" variant="secondary" onClick={() => fileInput.current?.click()}><Camera />Changer la photo</Button>
            <Button size="sm" variant="secondary" onClick={() => setConfirmDelete(true)} aria-label="Supprimer la fiche"><Trash2 /></Button>
          </>
        ) : undefined} />
      )}
      {notice && <p role="status" className="mb-4 rounded-md bg-muted px-3 py-2 text-sm">{notice}</p>}
      {current && (
        <p role="status" className="mb-4 flex items-center gap-2 rounded-md bg-warning/10 px-3 py-2 text-sm text-warning">
          <CalendarX2 className="size-4" aria-hidden="true" />
          Indisponible depuis le {frDate(current.startDate)} : {REASON_LABELS[current.reason].toLowerCase()}
          {current.expectedReturn && <>, retour prévu le {frDate(current.expectedReturn)}</>}
        </p>
      )}

      <LastGames view={player} season={season} />

      <div className="mb-5 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Informations</CardTitle></CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <Field label="Postes">
                <span className="flex flex-wrap gap-1">
                  {player.positions.map((p) => (
                    <Badge key={p.code} variant={p.main ? 'default' : 'outline'} title={p.main ? 'Poste principal' : 'Poste secondaire'}>
                      {positionLabel(profile, p.code)}
                    </Badge>
                  ))}
                </span>
              </Field>
              <Field label="Rôle">{STATUS_LABELS[player.squadRole]}</Field>
              <Field label="Taille">{player.heightCm ? `${player.heightCm} cm` : '—'}</Field>
              <Field label="Main dominante">{player.dominantHand ? HAND_LABELS[player.dominantHand] : 'Non précisée'}</Field>
              {player.joinedOn && <Field label="Intégration">{frDate(player.joinedOn)}</Field>}
            </dl>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Profil sportif</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <TextBlock title="Points forts" text={player.strengths} />
            <TextBlock title="Points faibles" text={player.weaknesses} />
            <TextBlock title="Objectifs" text={player.objectives} />
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div><CardTitle>Absences et indisponibilités</CardTitle><CardDescription>Une absence en cours rend le joueur indisponible pour l'effectif, le tableau de bord et les rotations</CardDescription></div>
              {canAbsences && <Button size="sm" onClick={() => setAbsenceDialog({ open: true })}><Plus />Déclarer</Button>}
            </div>
          </CardHeader>
          <CardContent>
            {absences.length === 0 ? <p className="text-sm text-muted-foreground">Aucune absence enregistrée.</p> : (
              <ul className="divide-y">
                {absences.map((u) => (
                  <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                    <span>
                      <span className="font-medium">{REASON_LABELS[u.reason]}</span>
                      {u.note && <span className="text-muted-foreground"> : {u.note}</span>}
                      <span className="block text-xs text-muted-foreground">
                        Du {frDate(u.startDate)} {u.endDate ? `au ${frDate(u.endDate)}` : '· en cours'}
                        {u.expectedReturn && ` · retour prévu le ${frDate(u.expectedReturn)}`}
                      </span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      {u.active && <Badge variant="warning">En cours</Badge>}
                      {canAbsences && (
                        <>
                          <Button size="sm" variant="ghost" onClick={() => setAbsenceDialog({ open: true, current: u })}>Modifier</Button>
                          <Button size="icon" variant="ghost" aria-label="Supprimer l'absence" onClick={() => void removeAbsence(u)}><Trash2 /></Button>
                        </>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><ChartLine className="size-4 text-primary" />Évolution des compétences</CardTitle></CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            <p>Évaluations, radar des compétences, points à améliorer, objectifs et exercices recommandés.</p>
            <Button asChild variant="outline" size="sm" className="mt-3"><Link to={`/suivi/${player.id}`}>Voir la progression</Link></Button>
          </CardContent>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader><CardTitle className="flex items-center gap-2"><History className="size-4 text-primary" />Historique</CardTitle></CardHeader>
          <CardContent>
            {history.length === 0 ? <p className="text-sm text-muted-foreground">Aucun changement enregistré depuis la création de la fiche.</p> : (
              <ol className="relative space-y-3 border-l pl-5">
                {history.map((h) => (
                  <li key={h.id} className="text-sm">
                    <span className="absolute -left-1.5 mt-1.5 size-3 rounded-full border-2 border-card bg-primary" aria-hidden="true" />
                    <span className="block">{h.summary}</span>
                    <time className="text-xs text-muted-foreground" dateTime={h.occurredAt}>
                      {new Date(h.occurredAt).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}
                    </time>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      {team && players && <Teammates view={player} players={players} team={team} />}

      {team && (
        <PlayerFormDialog open={editing} onOpenChange={setEditing} teamId={team.id} profile={profile} player={player}
          onSaved={() => { setNotice('Fiche enregistrée.'); void load(); }} />
      )}
      <UnavailabilityDialog open={absenceDialog.open} onOpenChange={(open) => setAbsenceDialog((d) => ({ ...d, open }))}
        playerId={player.id} playerName={name} current={absenceDialog.current} onSaved={() => void load()} />
      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogTitle>Supprimer la fiche de {name} ?</DialogTitle>
          <DialogDescription>Le joueur disparaît de l'effectif. Son historique est conservé.</DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirmDelete(false)}>Annuler</Button>
            <Button variant="destructive" onClick={() => void deletePlayer()}><Trash2 />Supprimer</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
