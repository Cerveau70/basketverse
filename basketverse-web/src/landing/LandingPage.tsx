/**
 * Page d'accueil cinématique (F-IMM-01, phase 2).
 *
 * - Scène 3D d'accroche (React Three Fiber) dont la caméra suit le défilement ;
 * - animations au défilement GSAP + ScrollTrigger : tracés vidéo dessinés et tableau tactique joué ;
 * - apparitions et survols avec Motion.
 *
 * Mode dégradé et option « Réduire les animations » (F-IMM-05, NF-07) : aucun défilement animé,
 * contenus affichés dans leur état final, scène 3D simplifiée, figée, ou remplacée par une illustration.
 * Responsive jusqu'au mobile (NF-02).
 */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  ArrowRight, CalendarDays, Compass, LayoutDashboard, LayoutGrid, LogIn, ChartLine, ClipboardList, Download, Film, Layers3, MonitorSmartphone, Presentation, Repeat, Trophy, Users,
} from 'lucide-react';
import { motion, MotionConfig } from 'motion/react';
import { useLayoutEffect, useRef } from 'react';
import { Link } from 'react-router';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { Button } from '@/components/ui/button';
import { useSession } from '@/auth/session';
import { BoardShowcase } from './BoardShowcase';
import { VideoShowcase } from './VideoShowcase';
import { useAnimationLevel } from '@/theme/motion';

gsap.registerPlugin(ScrollTrigger);

/** Fond du héros : salle éclairée (public/landing/arena.jpg). */
const ARENA_BG = `${import.meta.env.BASE_URL}landing/arena.jpg`;

/** Trois portes d'entrée du héros : chacune fait défiler jusqu'à la section qui la présente. */
const PILLARS = [
  { id: 'tactique', icon: Presentation, kicker: 'Préparer', title: 'Tactique et entraînements', text: 'Systèmes animés, séances par phases, rotations.' },
  { id: 'video', icon: Film, kicker: 'Analyser', title: 'Vidéo annotée', text: 'Tracés synchronisés, ralenti, zoom en lecture.' },
  { id: 'modules', icon: ChartLine, kicker: 'Progresser', title: 'Suivi et matchs', text: 'Évaluations, statistiques, objectifs par joueur.' },
] as const;

/** Liens de l'en-tête : défilement vers les sections de la page. */
const NAV_SECTIONS = [
  { id: 'video', label: 'Vidéo', icon: Film },
  { id: 'tactique', label: 'Tactique', icon: Presentation },
  { id: 'modules', label: 'Modules', icon: LayoutGrid },
] as const;

const MODULES = [
  { icon: Users, title: 'Effectif', text: 'Fiches joueurs, postes multiples, polyvalence et indisponibilités.' },
  { icon: Repeat, title: 'Rotations', text: 'Cinq de départ et propositions automatiques sous contraintes.' },
  { icon: ChartLine, title: 'Suivi des joueurs', text: 'Évaluations 1 à 10, progression et exercices recommandés.' },
  { icon: ClipboardList, title: 'Entraînements', text: 'Séances par phases, exercices, programmes et calendrier.' },
  { icon: Trophy, title: 'Matchs', text: 'Saisie, statistiques calculées et lien direct vers la vidéo.' },
  { icon: Layers3, title: 'Systèmes de jeu', text: 'Défenses et attaques pré-animées, personnalisables.' },
];

/** Joueurs du tableau tactique : positions aux trois étapes d'un « Horns » (coordonnées SVG 0–400 × 0–300). */
const HORNS: { id: string; steps: [number, number][] }[] = [
  { id: '1', steps: [[200, 250], [200, 205], [150, 160]] },
  { id: '2', steps: [[60, 170], [60, 150], [70, 95]] },
  { id: '3', steps: [[340, 170], [340, 150], [330, 95]] },
  { id: '4', steps: [[150, 150], [185, 190], [215, 120]] },
  { id: '5', steps: [[250, 150], [250, 150], [230, 70]] },
];

export function LandingPage() {
  const level = useAnimationLevel();
  const reduced = level === 'reduced';
  const signedIn = useSession((s) => s.status === 'authenticated');
  // Connecté : l'espace s'ouvre directement ; sinon, connexion
  const spaceLink = signedIn ? '/' : '/connexion';
  const scroller = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  const video = useRef<HTMLElement>(null);
  const tactics = useRef<HTMLElement>(null);

  /**
   * Défilement vers une section. Le routage se fait par ancre (#/…) : un lien « #video » changerait de route
   * (vers le module protégé /video, donc la page de connexion) au lieu de défiler. On défile donc par script.
   */
  const goTo = (id: string) => {
    const el = scroller.current?.querySelector<HTMLElement>(`#${id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    el.focus({ preventScroll: true });
  };

  useLayoutEffect(() => {
    const root = scroller.current;
    if (!root || reduced) return;
    const ctx = gsap.context(() => {
      const base = { scroller: root, invalidateOnRefresh: true };

      // Héros : la salle se rapproche, le texte s'efface.
      gsap.fromTo('[data-hero-bg]', { scale: 1.04 }, { scale: 1.18, ease: 'none',
        scrollTrigger: { ...base, trigger: hero.current, start: 'top top', end: 'bottom top', scrub: true } });
      gsap.to('[data-hero-copy]', { y: -80, opacity: 0, ease: 'none',
        scrollTrigger: { ...base, trigger: hero.current, start: 'top top', end: '70% top', scrub: true } });

      // Vidéo : les trajectoires se dessinent et les points suivent, comme pendant la lecture.
      const paths = gsap.utils.toArray<SVGPathElement>('[data-track]');
      paths.forEach((p) => {
        const len = p.getTotalLength();
        gsap.set(p, { strokeDasharray: len, strokeDashoffset: len });
      });
      const dots = gsap.utils.toArray<SVGCircleElement>('[data-track-dot]');
      const tags = gsap.utils.toArray<HTMLElement>('[data-tag-at]');
      const head = root.querySelector<HTMLElement>('[data-playhead]');
      gsap.timeline({ scrollTrigger: { ...base, trigger: video.current, start: 'top top', end: '+=120%', scrub: 0.6, pin: true },
        onUpdate() {
          const k = this.progress();
          paths.forEach((p, i) => {
            const pt = p.getPointAtLength(p.getTotalLength() * k);
            dots[i]?.setAttribute('cx', String(pt.x));
            dots[i]?.setAttribute('cy', String(pt.y));
          });
          // Tags et tête de lecture suivent la même horloge que les tracés
          for (const t of tags) t.style.opacity = k >= Number(t.dataset.tagAt) ? '1' : '0';
          if (head) head.style.left = `calc(6.5rem + 0.5rem + (100% - 7rem) * ${k.toFixed(4)})`;
        } })
        .to(paths, { strokeDashoffset: 0, ease: 'none', duration: 1 })
        .fromTo('[data-zoom-frame]', { scale: 1 }, { scale: 1.35, transformOrigin: '62% 45%', ease: 'power1.inOut', duration: 0.6 }, 0.4);

      // Tableau tactique : trois étapes jouées au défilement.
      const tl = gsap.timeline({ scrollTrigger: { ...base, trigger: tactics.current, start: 'top top', end: '+=150%', scrub: 0.5, pin: true } });
      [1, 2].forEach((step) => {
        HORNS.forEach((p) => {
          const [x, y] = p.steps[step]!;
          tl.to(`[data-horns="${p.id}"]`, { attr: { transform: `translate(${x} ${y})` }, duration: 1, ease: 'power1.inOut' }, step - 1);
        });
        tl.to(`[data-step="${step}"]`, { opacity: 1, duration: 0.2 }, step - 1).to(`[data-step="${step - 1}"]`, { opacity: 0.35, duration: 0.2 }, step - 1);
      });
    }, root);
    // Le contenu chargé à la demande (scène 3D) change les hauteurs : recalcul une fois prêt.
    const refresh = setTimeout(() => ScrollTrigger.refresh(), 400);
    return () => {
      clearTimeout(refresh);
      ctx.revert();
    };
  }, [reduced]);

  const reveal = reduced
    ? {}
    : { initial: { opacity: 0, y: 24 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, root: scroller, amount: 0.3 } };

  return (
    <MotionConfig reducedMotion={reduced ? 'always' : 'never'}>
      <div ref={scroller} className="h-dvh overflow-y-auto overflow-x-hidden bg-background text-foreground" data-testid="landing">
        <button type="button" onClick={() => goTo('modules')} className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground">
          Aller au contenu
        </button>
        {/* ---------- Héros ---------- */}
        <section ref={hero} data-theme="dark" className="relative flex min-h-dvh flex-col overflow-hidden bg-[#071226] text-white">
          <div className="absolute inset-0" aria-hidden="true">
            <img data-hero-bg src={ARENA_BG} alt="" decoding="async" fetchPriority="high"
              className="size-full scale-[1.04] object-cover object-[50%_40%]" />
            {/* Voiles : lisibilité du texte (contraste AA) et fondu vers la page */}
            <div className="absolute inset-0 bg-[#071226]/25" />
            {/* Zone du titre un peu assombrie, projecteurs laissés visibles en haut */}
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_45%_at_50%_45%,rgba(7,18,38,0.55)_0%,transparent_100%)]" />
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_40%,transparent_55%,rgba(7,18,38,0.7)_100%)]" />
            <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#071226] to-transparent" />
          </div>

          <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 py-3 sm:px-10">
            <Link to="/bienvenue" className="shrink-0 rounded-md" aria-label="BASKETVERSE, accueil">
              <BrandLogo decorative className="h-14 drop-shadow-[0_6px_18px_rgba(0,0,0,0.6)] sm:h-[72px]" />
            </Link>
            <nav aria-label="Sections" className="hidden items-center gap-1 md:flex">
              {NAV_SECTIONS.map(({ id, label, icon: Icon }) => (
                <button key={id} type="button" onClick={() => goTo(id)}
                  className="inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm text-white/80 transition-colors hover:bg-white/10 hover:text-white cursor-pointer">
                  <Icon className="size-4" aria-hidden="true" />
                  {label}
                </button>
              ))}
            </nav>
            <Button asChild variant="outline" size="sm" className="border-white/25 bg-white/5 text-white backdrop-blur hover:bg-white/15 hover:text-white">
              <Link to={spaceLink}>{signedIn ? <><LayoutDashboard />Mon espace</> : <><LogIn />Se connecter</>}</Link>
            </Button>
          </header>

          <div data-hero-copy className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center px-5 pb-12 pt-6 text-center sm:px-10">
            <motion.h1 {...(reduced ? {} : { initial: { opacity: 0, y: 24 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.15, duration: 0.7 } })}
              className="text-4xl font-black leading-[1.05] tracking-tight drop-shadow-[0_4px_24px_rgba(0,0,0,0.6)] sm:text-6xl lg:text-7xl">
              Tout votre basket,<br /><span className="text-[#ff5069]">sur un seul terrain.</span>
            </motion.h1>
            <motion.p {...(reduced ? {} : { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { delay: 0.5 } })}
              className="mt-6 max-w-2xl text-base text-white/90 drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)] sm:text-lg">
              Effectif, tableau tactique animé, analyse vidéo annotée, entraînements et matchs : l'outil du staff
              et des joueurs, en application de bureau comme dans le navigateur.
            </motion.p>
            <motion.div {...(reduced ? {} : { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.7 } })}
              className="mt-9 flex w-full flex-col items-stretch justify-center gap-3 sm:w-auto sm:flex-row sm:items-center">
              <Button asChild size="lg" className="h-12 px-7 text-base shadow-[0_10px_30px_-8px_rgba(201,8,42,0.7)]">
                <Link to={spaceLink}><LayoutDashboard />Ouvrir mon espace</Link>
              </Button>
              <Button type="button" size="lg" variant="outline" onClick={() => goTo('modules')}
                className="h-12 border-white/30 bg-white/5 px-7 text-base text-white backdrop-blur hover:bg-white/15 hover:text-white">
                <Compass />Découvrir les modules
              </Button>
            </motion.div>

            {/* Trois colonnes : chaque carte mène à la section qui la détaille */}
            <ul className="mt-14 grid w-full max-w-5xl gap-3 text-left sm:grid-cols-3">
              {PILLARS.map((p, i) => (
                <motion.li key={p.id} {...(reduced ? {} : { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.85 + i * 0.1 } })}>
                  <button type="button" onClick={() => goTo(p.id)}
                    className="group flex h-full w-full items-start gap-4 rounded-lg border border-white/10 bg-black/45 p-5 text-left backdrop-blur-md transition-colors hover:border-white/25 hover:bg-black/60 cursor-pointer">
                    <p.icon className="mt-0.5 size-5 shrink-0 text-white/85" strokeWidth={1.75} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] font-medium uppercase tracking-[0.16em] text-white/55">{p.kicker}</span>
                      <span className="mt-1 block font-semibold text-white">{p.title}</span>
                      <span className="mt-1 block text-sm text-white/65">{p.text}</span>
                    </span>
                    <ArrowRight className="mt-0.5 size-4 shrink-0 text-white/40 transition-transform group-hover:translate-x-0.5 group-hover:text-white/80" aria-hidden="true" />
                  </button>
                </motion.li>
              ))}
            </ul>
          </div>
        </section>

        {/* ---------- Analyse vidéo ---------- */}
        <section id="video" tabIndex={-1} ref={video} className="outline-none flex min-h-dvh items-center px-5 py-16 sm:px-10">
          <div className="mx-auto grid w-full max-w-7xl items-center gap-10 lg:grid-cols-[1fr_1.7fr]">
            <motion.div {...reveal}>
              <p className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-widest text-primary"><Film className="size-4" aria-hidden="true" />Analyse vidéo</p>
              <h2 className="text-3xl font-black tracking-tight sm:text-4xl">Des tracés qui suivent le jeu, image par image.</h2>
              <p className="mt-4 text-muted-foreground">
                Posez des points et des courbes colorés sur la vidéo : ils restent synchronisés en pause, au ralenti et
                en avance rapide. Zoomez sur n'importe quelle zone sans interrompre la lecture.
              </p>
            </motion.div>
            <VideoShowcase reduced={reduced} />
          </div>
        </section>

        {/* ---------- Tableau tactique ---------- */}
        <section id="tactique" tabIndex={-1} ref={tactics} className="outline-none flex min-h-dvh items-center bg-muted/40 px-5 py-16 sm:px-10">
          <div className="mx-auto grid w-full max-w-6xl items-center gap-10 lg:grid-cols-[1.2fr_1fr]">
            <div className="order-2 lg:order-1"><BoardShowcase horns={HORNS} reduced={reduced} /></div>
            <motion.div {...reveal} className="order-1 lg:order-2">
              <p className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-widest text-primary"><Presentation className="size-4" aria-hidden="true" />Tableau tactique</p>
              <h2 className="text-3xl font-black tracking-tight sm:text-4xl">Dessinez le système, jouez-le étape par étape.</h2>
              <ol className="mt-6 space-y-3">
                {['Placement « Horns » : deux intérieurs au poste haut', 'Écran du 4 pour le meneur, le 5 plonge', 'Lecture : passe au 5 ou tir du 4 à mi-distance'].map((t, i) => (
                  <li key={t} data-step={i} className="flex gap-3 rounded-lg border bg-card p-3 text-sm" style={{ opacity: reduced || i === 0 ? 1 : 0.35 }}>
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{i + 1}</span>{t}
                  </li>
                ))}
              </ol>
            </motion.div>
          </div>
        </section>

        {/* ---------- Modules ---------- */}
        <section id="modules" tabIndex={-1} className="outline-none px-5 py-20 sm:px-10">
          <div className="mx-auto max-w-6xl">
            <motion.h2 {...reveal} className="max-w-2xl text-3xl font-black tracking-tight sm:text-4xl">Un espace pour chaque rôle du staff, et pour chaque joueur.</motion.h2>
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {MODULES.map((m, i) => (
                <motion.div key={m.title}
                  {...(reduced ? {} : { initial: { opacity: 0, y: 30 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, root: scroller, amount: 0.4 },
                    transition: { delay: (i % 3) * 0.08 }, whileHover: { y: -4 } })}
                  className="rounded-xl border bg-card p-5 shadow-sm">
                  <m.icon className="mb-3 size-6 text-primary" aria-hidden="true" />
                  <h3 className="font-bold">{m.title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{m.text}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- Générateur et plateformes ---------- */}
        <section className="bg-muted/40 px-5 py-20 sm:px-10">
          <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-2">
            <motion.div {...reveal} className="rounded-xl border bg-card p-6">
              <CalendarDays className="mb-3 size-6 text-primary" aria-hidden="true" />
              <h3 className="text-xl font-bold">Un sport, une application</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Postes, compétences et vocabulaire viennent d'un profil de sport. Ajoutez un profil et des contenus :
                une application dédiée est générée, sans toucher au code.
              </p>
              <div className="mt-4 flex flex-wrap gap-2 text-xs">
                {['Basket', 'Football', 'Handball', 'Natation'].map((s, i) => (
                  <span key={s} className={i === 0 ? 'rounded-full bg-primary px-3 py-1 font-semibold text-primary-foreground' : 'rounded-full border px-3 py-1 text-muted-foreground'}>{s}</span>
                ))}
              </div>
            </motion.div>
            <motion.div {...reveal} className="rounded-xl border bg-card p-6">
              <MonitorSmartphone className="mb-3 size-6 text-primary" aria-hidden="true" />
              <h3 className="text-xl font-bold">Bureau et navigateur, une seule expérience</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                L'application de bureau (Windows, macOS, Linux) ajoute l'import vidéo, les exports PDF et les notifications ;
                la même interface fonctionne dans un navigateur récent.
              </p>
              <p className="mt-4 flex items-center gap-2 text-sm"><Download className="size-4 text-primary" aria-hidden="true" />Installateurs disponibles avec la version 1.0</p>
            </motion.div>
          </div>
        </section>

        <footer className="flex flex-col items-center px-5 py-16 text-center sm:px-10">
          <BrandLogo decorative className="mb-6 h-24" />
          <h2 className="text-2xl font-black sm:text-3xl">Prêt pour l'entraînement ?</h2>
          <Button asChild size="lg" className="mt-6"><Link to={spaceLink}>{signedIn ? <><LayoutDashboard />Ouvrir mon espace</> : <><LogIn />Se connecter</>}</Link></Button>
          <p className="mt-10 text-xs text-muted-foreground">BASKETVERSE · {reduced ? 'animations réduites' : 'animations complètes'}</p>
        </footer>
      </div>
    </MotionConfig>
  );
}
