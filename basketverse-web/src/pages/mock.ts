/**
 * Données fictives des maquettes (phase 1). Chaque module les remplacera par l'API
 * au moment de son développement (phases 6a et 6b) : aucune règle métier ici.
 */
export const MOCK_NEXT_SESSION = { date: 'mardi 12 janv. · 18 h 30', title: 'Défense en zone 2-3 et transition', durationMin: 105, place: 'Gymnase municipal' };
export const MOCK_NEXT_GAME = { date: 'samedi 16 janv. · 16 h 00', opponent: 'Étoiles d\'Abidjan', home: true, competition: 'Championnat U18' };
export const MOCK_RESULTS = [
  { opponent: 'Lions de Cocody', score: '78 – 71', win: true, date: '9 janv.' },
  { opponent: 'Bouaké BC', score: '64 – 69', win: false, date: '2 janv.' },
  { opponent: 'Yamoussoukro Hoops', score: '82 – 60', win: true, date: '19 déc.' },
];
export const MOCK_RECENT_SYSTEMS = ['Horns', 'Pick and Roll', 'Zone 2-3', 'Spain PnR'];
export const MOCK_EVALUATIONS = [
  { player: 'Kofi Mensah', date: '8 janv.', delta: +0.6 },
  { player: 'Serge Kouassi', date: '8 janv.', delta: +0.3 },
  { player: 'Aya Bamba', date: '5 janv.', delta: -0.2 },
];
export const MOCK_PROGRESS = [6.1, 6.2, 6.4, 6.3, 6.6, 6.8, 6.9];

export const MOCK_ASSIGNED_DRILLS = [
  { title: 'Tirs en sortie d\'écran — 50 tentatives', due: 'avant jeudi', done: false, skill: 'Tir mi-distance' },
  { title: 'Lancers francs sous fatigue', due: 'avant samedi', done: true, skill: 'Lancers francs' },
  { title: 'Parcours de dribble main faible', due: 'avant lundi', done: false, skill: 'Dribble' },
];

export const MOCK_SYSTEMS: { name: string; category: 'offensif' | 'défensif'; family: string; favorite?: boolean }[] = [
  { name: 'Homme à homme demi-terrain', category: 'défensif', family: 'Individuelle' },
  { name: 'Pression sur le porteur', category: 'défensif', family: 'Individuelle' },
  { name: 'Zone 2-3', category: 'défensif', family: 'Zones', favorite: true },
  { name: 'Zone 1-3-1', category: 'défensif', family: 'Zones' },
  { name: 'Box-and-One', category: 'défensif', family: 'Combinées' },
  { name: 'Match-up zone', category: 'défensif', family: 'Combinées' },
  { name: 'Pressing tout terrain', category: 'défensif', family: 'Autres' },
  { name: 'Trappe', category: 'défensif', family: 'Autres' },
  { name: 'Motion', category: 'offensif', family: 'Attaques organisées' },
  { name: '5-Out', category: 'offensif', family: 'Attaques organisées' },
  { name: 'Princeton', category: 'offensif', family: 'Attaques organisées' },
  { name: 'Flex', category: 'offensif', family: 'Attaques organisées' },
  { name: 'Pick and Roll', category: 'offensif', family: 'Systèmes', favorite: true },
  { name: 'Horns', category: 'offensif', family: 'Systèmes', favorite: true },
  { name: 'Spain PnR', category: 'offensif', family: 'Systèmes' },
  { name: 'Backdoor Cut', category: 'offensif', family: 'Systèmes' },
  { name: 'High-Low', category: 'offensif', family: 'Systèmes' },
  { name: 'Fast Break', category: 'offensif', family: 'Transition' },
];

export const MOCK_GAMES = [
  { date: 'sam. 16 janv.', opponent: 'Étoiles d\'Abidjan', home: true, status: 'à venir' as const },
  { date: 'sam. 23 janv.', opponent: 'San Pedro Sharks', home: false, status: 'à venir' as const },
  { date: 'sam. 9 janv.', opponent: 'Lions de Cocody', home: true, status: 'joué' as const, score: '78 – 71', win: true },
  { date: 'sam. 2 janv.', opponent: 'Bouaké BC', home: false, status: 'joué' as const, score: '64 – 69', win: false },
];

/** Durées fictives par phase de séance (le calcul réel de durée sera fait par le serveur, F-ENT-03). */
export const MOCK_PHASE_MINUTES: Record<string, number> = {
  warmup: 15, physical_prep: 10, individual_technique: 20, team_tactics: 20,
  offensive_drills: 0, defensive_drills: 15, game_situations: 20, cooldown: 5,
};
