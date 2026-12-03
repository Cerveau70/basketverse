import { Clapperboard, ZoomIn } from 'lucide-react';
import { Link } from 'react-router';
import { MockNotice } from '@/components/MockNotice';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

/** Module vidéo (F-VID-01 à 10) : le moteur validé au J0 est déjà utilisable dans le prototype. */
export function VideoPage() {
  return (
    <>
      <PageHeader title="Analyse vidéo" description="Surimpressions de points et courbes colorés, zoom pendant la lecture" />
      <MockNotice phase="phase 6a (S11–S18)">La bibliothèque de vidéos, l'éditeur d'annotations et le stockage côté serveur arrivent avec le module ; le moteur de synchronisation est déjà validé.</MockNotice>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Clapperboard className="size-5 text-primary" />Moteur vidéo validé (J0)</CardTitle>
            <CardDescription>Écart mesuré entre surimpression et image : 0,21 image au pire, en pause, au ralenti et en lecture.</CardDescription></CardHeader>
          <CardContent><Button asChild><Link to="/prototypes/video">Ouvrir le prototype</Link></Button></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><ZoomIn className="size-5 text-primary" />Zoom en lecture continue</CardTitle>
            <CardDescription>Molette, pincement ou sélection de zone, jusqu'à 8×, sans interrompre la vidéo (F-VID-06, R-02).</CardDescription></CardHeader>
        </Card>
      </div>
    </>
  );
}
