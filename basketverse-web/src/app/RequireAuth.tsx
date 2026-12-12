import { LoaderCircle } from 'lucide-react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { useSession } from '@/auth/session';

/** Garde de routes (§10) — en complément du contrôle serveur, jamais à sa place. */
export function RequireAuth() {
  const status = useSession((s) => s.status);
  const location = useLocation();
  if (status === 'unknown') {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground" role="status">
        <LoaderCircle className="mr-2 size-5 animate-spin" aria-hidden="true" /> Chargement…
      </div>
    );
  }
  // Visiteur non connecté à la racine : page d'accueil ; ailleurs, connexion puis retour à la page demandée.
  if (status === 'anonymous') {
    return location.pathname === '/' ? <Navigate to="/bienvenue" replace /> : <Navigate to="/connexion" replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
}
