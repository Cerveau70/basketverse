/** Ancienne adresse de la fiche (onglet Matchs) : une seule fiche joueur existe désormais, celle de l'effectif. */
import { Navigate, useParams } from 'react-router';

export function PlayerProfilePage() {
  const { playerId = '' } = useParams();
  return <Navigate to={`/effectif/${playerId}`} replace />;
}
