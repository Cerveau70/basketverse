import { useEffect, useState } from 'react';
import { bridge } from '@/bridge/client';
import type { CommandReplies } from '@/bridge/protocol';
import { useSession } from '@/auth/session';
import { PageHeader } from '@/components/PageHeader';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { usePreferences } from '@/theme/preferences';

export function SettingsPage() {
  const prefs = usePreferences();
  const user = useSession((s) => s.user);
  const [info, setInfo] = useState<CommandReplies['app.info'] | null>(null);
  useEffect(() => {
    bridge.call('app.info', {}).then(setInfo, () => undefined);
  }, []);

  const row = (id: string, label: string, hint: string, checked: boolean, onChange: (v: boolean) => void) => (
    <div className="flex items-center justify-between gap-6 py-3">
      <div><Label htmlFor={id}>{label}</Label><p className="mt-1 text-sm text-muted-foreground">{hint}</p></div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );

  return (
    <>
      <PageHeader title="Paramètres" />
      <div className="grid max-w-3xl gap-4">
        <Card>
          <CardHeader><CardTitle>Affichage</CardTitle><CardDescription>Préférences enregistrées sur cet appareil</CardDescription></CardHeader>
          <CardContent className="divide-y">
            {row('theme', 'Thème sombre', 'Thème par défaut de BASKETVERSE ; désactivez pour le thème clair.', prefs.theme === 'dark', (v) => prefs.setTheme(v ? 'dark' : 'light'))}
            {row('motion', 'Réduire les animations', 'Supprime les transitions et simplifie les scènes 3D (accessibilité).', prefs.reducedMotion, prefs.setReducedMotion)}
            {row('sounds', 'Sons d\'interface', 'Retours sonores discrets (F-IMM-04).', prefs.sounds, prefs.setSounds)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Compte</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            <p>{user?.displayName}</p>
            <p className="text-muted-foreground">{user?.email}{user?.admin ? ' · administrateur' : ''}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>À propos</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm text-muted-foreground">
            <p>Version {info?.version ?? '…'} · {info?.runtime === 'jcef' ? `application desktop (Chromium ${info.chromium ?? ''})` : 'navigateur'} · {info?.os ?? ''}</p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
