import { Link } from 'react-router';
import { Button } from '@/components/ui/button';

export function NotFoundPage() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
      <p className="text-6xl font-extrabold text-primary">404</p>
      <p className="text-muted-foreground">Cette page n'existe pas.</p>
      <Button asChild variant="outline"><Link to="/">Retour au tableau de bord</Link></Button>
    </div>
  );
}
