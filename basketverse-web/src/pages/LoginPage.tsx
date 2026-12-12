import { Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { describeError } from '@/api/client';
import { useSession } from '@/auth/session';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const LOCAL_ACCOUNTS = [
  ['coach', 'Entraîneur principal'],
  ['adjoint', 'Entraîneur adjoint'],
  ['prepa', 'Préparateur physique'],
  ['joueur', 'Joueur'],
  ['admin', 'Administrateur'],
] as const;

export function LoginPage() {
  const status = useSession((s) => s.status);
  const login = useSession((s) => s.login);
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (status === 'authenticated') return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const address = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(address)) return setError('Saisissez une adresse e-mail valide.');
    if (password.length < 8) return setError('Le mot de passe contient au moins 8 caractères.');
    setPending(true);
    try {
      await login(address, password);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && from !== '/connexion' ? from : '/', { replace: true });
    } catch (err) {
      setError(describeError(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="grid min-h-full lg:grid-cols-2">
      <div data-theme="dark" className="relative hidden overflow-hidden bg-[#071226] lg:block" aria-hidden="true">
        {/* Halo rouge et lignes de terrain discrètes derrière l'emblème */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_42%,rgba(201,8,42,0.28),transparent_60%)]" />
        <div className="absolute inset-0 flex items-center justify-center p-12">
          <BrandLogo decorative className="w-full max-w-[460px] drop-shadow-[0_20px_50px_rgba(0,0,0,0.7)]" />
        </div>
        <div className="absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-[#071226] via-[#071226]/85 to-transparent" />
        <div className="absolute bottom-10 left-10 right-10 text-white">
          <p className="max-w-md text-white/70">Coaching, analyse vidéo et auto-entraînement : toute votre équipe sur un même terrain.</p>
        </div>
      </div>

      <div className="flex items-center justify-center p-6">
        <form onSubmit={(e) => void submit(e)} className="w-full max-w-sm space-y-5 bv-enter" noValidate aria-describedby={error ? 'login-error' : undefined}>
          {/* Petits écrans : le panneau de gauche est masqué, l'emblème passe au-dessus du formulaire */}
          <BrandLogo decorative className="mx-auto h-24 lg:hidden" />
          <div>
            <h1 className="text-2xl font-bold">Connexion</h1>
            <p className="mt-1 text-sm text-muted-foreground">Accédez à l'espace de votre équipe.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">E-mail</Label>
            <Input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!error} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Mot de passe</Label>
            <div className="relative">
              <Input id="password" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!error} required className="pr-10" />
              <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground cursor-pointer" aria-label={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}>
                {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </div>
          {error && <p id="login-error" role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <Button type="submit" className="w-full" size="lg" disabled={pending}>
            {pending && <LoaderCircle className="animate-spin" aria-hidden="true" />} Se connecter
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            <Link to="/bienvenue" className="underline-offset-4 hover:text-foreground hover:underline">Découvrir BASKETVERSE</Link>
          </p>

          {import.meta.env.DEV && (
            <div className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
              <p className="mb-2 font-medium text-foreground">Comptes disponibles (mot de passe : Basket2027!)</p>
              <div className="flex flex-wrap gap-1.5">
                {LOCAL_ACCOUNTS.map(([id, label]) => (
                  <button key={id} type="button" className="rounded-md border px-2 py-1 hover:border-primary hover:text-foreground cursor-pointer"
                    onClick={() => { setEmail(`${id}@basketverse.local`); setPassword('Basket2027!'); }}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
