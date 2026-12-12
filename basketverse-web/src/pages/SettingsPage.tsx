import { useEffect, useState } from 'react';
import { bridge } from '@/bridge/client';
import type { CommandReplies } from '@/bridge/protocol';
import { useSession } from '@/auth/session';
import { PageHeader } from '@/components/PageHeader';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { LOW_FPS, useCapabilities, useSceneQuality } from '@/theme/motion';
import { useIdentity } from '@/auth/useIdentity';
import { usePreferences } from '@/theme/preferences';
import { playSound } from '@/theme/sounds';
import { Button } from '@/components/ui/button';
import { Compass, Volume2 } from 'lucide-react';
import { useTourBuilder } from '@/tour/useTourLauncher';

export function SettingsPage() {
  const prefs = usePreferences();
  const user = useSession((s) => s.user);
  const me = useIdentity();
  const caps = useCapabilities();
  const quality = useSceneQuality();
  const { launch: relaunch } = useTourBuilder();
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
            {row('sounds', 'Sons d\'interface', 'Retours sonores discrets : navigation, enregistrement réussi ou refusé, étapes de la visite guidée.', prefs.sounds, (v) => {
              prefs.setSounds(v);
              if (v) playSound('success', true);
            })}
            {prefs.sounds && (
              <div className="flex flex-wrap items-center gap-2 py-3 text-sm text-muted-foreground">
                <Volume2 className="size-4" aria-hidden="true" /> Écouter :
                {([['tap', 'navigation'], ['success', 'enregistré'], ['error', 'refusé'], ['notify', 'information']] as const).map(([k, l]) => (
                  <Button key={k} variant="outline" size="sm" onClick={() => playSound(k, true)}>{l}</Button>
                ))}
              </div>
            )}
            {row('auto-degrade', 'Mode dégradé automatique',
              caps.degradedReason
                ? `${caps.auto ? 'Actif' : 'Désactivé'} : ${caps.degradedReason}. Animations réduites et scènes 3D simplifiées pour rester fluide.`
                : caps.fps === null
                  ? 'Mesure de la fluidité en cours…'
                  : `Inutile sur cet appareil : affichage fluide (${Math.round(caps.fps)} images/s, seuil ${LOW_FPS}).`,
              caps.auto, caps.setAuto)}
            <p className="py-3 text-sm text-muted-foreground" aria-live="polite">
              Scènes 3D : {{ high: 'qualité complète', low: 'qualité réduite', static: 'image fixe', off: 'remplacées par une illustration (WebGL indisponible)' }[quality]}.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Visite guidée</CardTitle><CardDescription>Présentation de chaque module ouvert à votre rôle, à revoir quand vous le souhaitez.</CardDescription></CardHeader>
          <CardContent>
            <Button variant="outline" onClick={relaunch}><Compass />Relancer la visite guidée</Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Compte</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            <p>{me.name} <span className="text-primary">· {me.role}</span></p>
            <p className="text-muted-foreground">{user?.email}{user?.admin && me.role !== 'Administrateur' ? ' · administrateur' : ''}</p>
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
