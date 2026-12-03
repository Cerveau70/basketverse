import { Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { describeError } from '@/api/client';
import { useSession } from '@/auth/session';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const DEMO_ACCOUNTS = [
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
      <div className="relative hidden overflow-hidden bg-[#0b0b0c] lg:block" aria-hidden="true">
        <svg viewBox="0 0 600 800" className="absolute inset-0 h-full w-full opacity-90" preserveAspectRatio="xMidYMid slice">
          <defs>
            <radialGradient id="glow" cx="50%" cy="45%" r="60%">
              <stop offset="0%" stopColor="#ff7a00" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#0b0b0c" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="600" height="800" fill="url(#glow)" />
          <g fill="none" stroke="#ffffff" strokeOpacity="0.18" strokeWidth="3">
            <rect x="60" y="80" width="480" height="640" rx="4" />
            <line x1="60" y1="400" x2="540" y2="400" />
            <circle cx="300" cy="400" r="70" />
            <path d="M120 80 V200 A180 180 0 0 0 480 200 V80" />
            <rect x="230" y="80" width="140" height="190" />
            <path d="M120 720 V600 A180 180 0 0 1 480 600 V720" />
            <rect x="230" y="530" width="140" height="190" />
          </g>
          <circle cx="300" cy="400" r="34" fill="#ff7a00" />
          <path d="M266 400 H334 M300 366 V434 M276 376 C290 392 290 408 276 424 M324 376 C310 392 310 408 324 424" stroke="#0b0b0c" strokeWidth="3" fill="none" />
        </svg>
        <div className="absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-[#0b0b0c] via-[#0b0b0c]/85 to-transparent" />
        <div className="absolute bottom-10 left-10 right-10 text-white">
          <p className="text-3xl font-extrabold tracking-[0.08em]">BASKETVERSE</p>
          <p className="mt-2 max-w-md text-white/70">Coaching, analyse vidéo et auto-entraînement : toute votre équipe sur un même terrain.</p>
        </div>
      </div>

      <div className="flex items-center justify-center p-6">
        <form onSubmit={(e) => void submit(e)} className="w-full max-w-sm space-y-5 bv-enter" noValidate aria-describedby={error ? 'login-error' : undefined}>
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

          {import.meta.env.DEV && (
            <div className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
              <p className="mb-2 font-medium text-foreground">Comptes de démonstration (mot de passe : Basket2027!)</p>
              <div className="flex flex-wrap gap-1.5">
                {DEMO_ACCOUNTS.map(([id, label]) => (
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
