import { Search, Star } from 'lucide-react';
import { useState } from 'react';
import { MockNotice } from '@/components/MockNotice';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MOCK_SYSTEMS } from './mock';

/** Maquette de la bibliothèque des systèmes (F-SYS-01 à 05). */
export function LibraryPage() {
  const [category, setCategory] = useState<'tous' | 'offensif' | 'défensif'>('tous');
  const [q, setQ] = useState('');
  const list = MOCK_SYSTEMS.filter((s) => (category === 'tous' || s.category === category) && s.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHeader title="Systèmes de jeu" description="Systèmes défensifs et offensifs pré-animés, personnalisables" />
      <MockNotice phase="phase 6a (S14–S17)">Chaque fiche ouvrira l'animation interactive et pourra être dupliquée dans le tableau tactique.</MockNotice>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs value={category} onValueChange={(v) => setCategory(v as typeof category)}>
          <TabsList>
            <TabsTrigger value="tous">Tous</TabsTrigger>
            <TabsTrigger value="offensif">Offensifs</TabsTrigger>
            <TabsTrigger value="défensif">Défensifs</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input aria-label="Rechercher un système" placeholder="Rechercher…" className="w-64 pl-9" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {list.map((s) => (
          <Card key={s.name} className="group p-4 transition-colors hover:border-primary/60">
            <div className="flex items-start justify-between gap-2">
              <p className="font-semibold">{s.name}</p>
              <Star className={`size-4 ${s.favorite ? 'fill-primary text-primary' : 'text-muted-foreground'}`} aria-label={s.favorite ? 'Favori' : 'Non favori'} />
            </div>
            <div className="mt-3 flex gap-1.5">
              <Badge variant={s.category === 'offensif' ? 'default' : 'secondary'}>{s.category}</Badge>
              <Badge variant="outline">{s.family}</Badge>
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}
