#!/usr/bin/env python3
"""
Génère la bibliothèque des systèmes de jeu livrés avec le profil Basketball (F-SYS-01 à 04).

Sortie : contracts/sport-profile/libraries/basketball.json, importé au démarrage par le serveur
(TacticLibraryLoader). Les systèmes sont décrits en mètres (dx depuis la ligne de fond du panier attaqué,
à droite ; y depuis la ligne de touche), puis convertis dans le repère normalisé du tableau tactique.

Principe d'écriture : pour chaque étape on donne les positions de l'équipe qui « joue » le système et le
porteur du ballon. Les tracés (déplacements, dribbles, passes, écrans) sont déduits de l'étape suivante ;
l'équipe d'en face est placée par une règle (défense individuelle ou de zone, ou positions explicites).
Relancer après modification : python3 tools/library/basketball_library.py
"""
import json
import math
import os

LENGTH, WIDTH = 28.0, 15.0
BASKET = (1.575, 7.5)

# Repères du demi-terrain attaqué (mètres)
TOP = (8.8, 7.5)
SLOT_L, SLOT_R = (7.7, 4.2), (7.7, 10.8)
WING_L, WING_R = (5.4, 1.6), (5.4, 13.4)
CORNER_L, CORNER_R = (0.9, 1.0), (0.9, 14.0)
ELBOW_L, ELBOW_R = (5.8, 5.05), (5.8, 9.95)
BLOCK_L, BLOCK_R = (2.2, 5.6), (2.2, 9.4)
HIGH = (5.8, 7.5)
SHORT_L, SHORT_R = (1.1, 4.2), (1.1, 10.8)
RIM = (1.9, 7.5)
LANE_L, LANE_R = (3.4, 6.3), (3.4, 8.7)


def nx(dx):
    return round(max(0.0, min(1.0, (LENGTH - dx) / LENGTH)), 4)


def ny(y):
    return round(max(0.0, min(1.0, y / WIDTH)), 4)


def dist(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


def lerp(a, b, k):
    return (a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k)


def clamp(p):
    return (max(0.6, min(LENGTH - 0.3, p[0])), max(0.4, min(WIDTH - 0.4, p[1])))


# ------------------------------------------------------------------ défense placée par règle

def man_positions(att, ball_holder, tight=False, deny=False):
    """Défense individuelle : chaque défenseur entre son joueur et le panier ; aide côté faible."""
    ball = att[ball_holder]
    out = {}
    for k, a in att.items():
        if k == ball_holder:
            out[k] = lerp(a, BASKET, 0.08 if tight else 0.16)
            continue
        p = lerp(a, BASKET, 0.30)
        if deny and dist(a, ball) < 8.5:
            # dans la ligne de passe
            p = lerp(lerp(a, ball, 0.22), BASKET, 0.12)
        elif (a[1] - 7.5) * (ball[1] - 7.5) < -1.0 or dist(a, ball) > 9.0:
            # côté faible : aide dans la raquette
            p = lerp(p, (3.6, 7.5), 0.45)
        out[k] = clamp(p)
    return out


def zone_positions(base, ball):
    """Zone : glissement d'ensemble vers le ballon ; le plus proche monte sur le porteur."""
    sx = max(-1.6, min(1.6, (ball[0] - TOP[0]) * 0.22))
    sy = max(-2.8, min(2.8, (ball[1] - 7.5) * 0.42))
    pos = [clamp((b[0] + sx, b[1] + sy)) for b in base]
    i = min(range(len(pos)), key=lambda j: dist(pos[j], ball))
    pos[i] = clamp(lerp(ball, BASKET, 0.17))
    return pos


# ------------------------------------------------------------------ construction des étapes

class System:
    def __init__(self, key, name, category, family, court, objective, usage, adv, dis, vig, team='P'):
        self.d = dict(key=key, name=name, category=category, family=family, courtMode=court, objective=objective,
                      usageNotes=usage, advantages=adv, disadvantages=dis, vigilance=vig)
        self.team = team  # 'P' : nos joueurs écrivent le système (attaque) ; 'D' : nous défendons
        self.raw = []

    def step(self, label, note, pos, ball, ms=1800, opp=None, cuts=(), screens=(), dribble=(), guard=None):
        """pos : positions de l'équipe qui porte le système ; opp : 'man', 'man-tight', 'deny', ('zone', base),
        dict explicite, ou None (aucun adversaire)."""
        self.raw.append(dict(label=label, note=note, pos=dict(pos), ball=ball, ms=ms, opp=opp, cuts=set(cuts),
                             screens=set(screens), dribble=set(dribble), guard=guard))
        return self

    def build(self):
        steps = []
        n = len(self.raw)
        # Positions des deux équipes à chaque étape
        frames = []
        for s in self.raw:
            us = s['pos']
            them = place_opp(s, us)
            frames.append((us, them))
        for i, s in enumerate(self.raw):
            us, them = frames[i]
            nxt = frames[i + 1] if i + 1 < n else None
            elements = []
            attackers_are_us = self.team == 'P'
            our_type, their_type = 'PLAYER', 'OPPONENT'
            for k, p in sorted(us.items()):
                elements.append(el(('p' if attackers_are_us else 'x') + k, our_type if attackers_are_us else their_type,
                                   p, k if attackers_are_us else 'X' + k))
            for k, p in sorted(them.items()):
                elements.append(el(('x' if attackers_are_us else 'p') + k, their_type if attackers_are_us else our_type,
                                   p, 'X' + k if attackers_are_us else k))
            holder_id = ('p' if attackers_are_us else 'x') + s['ball']
            hp = us[s['ball']]
            elements.append(dict(id='ball', type='BALL', x=nx(hp[0] - 0.35), y=ny(hp[1] + 0.35), holderId=holder_id))
            drawings = []
            if nxt:
                nus, nthem = nxt
                ns = self.raw[i + 1]
                for k, p in sorted(us.items()):
                    q = nus.get(k)
                    if q is None or dist(p, q) < 0.35:
                        continue
                    if k in s['screens']:
                        t = 'SCREEN'
                    elif k == s['ball'] and ns['ball'] == k:
                        t = 'DRIBBLE'
                    elif k in s['dribble']:
                        t = 'DRIBBLE'
                    elif k in s['cuts']:
                        t = 'RUN'
                    else:
                        t = 'MOVE'
                    eid = ('p' if attackers_are_us else 'x') + k
                    drawings.append(dict(id='m' + k, type=t, points=path(p, q), elementId=eid))
                if self.team == 'D':
                    # nos défenseurs : leurs glissements sont le contenu du système
                    for k, p in sorted(them.items()):
                        q = nthem.get(k)
                        if q is None or dist(p, q) < 0.6:
                            continue
                        drawings.append(dict(id='d' + k, type='MOVE', points=path(p, q), elementId='p' + k))
                if ns['ball'] != s['ball']:
                    a = nus[s['ball']]
                    b = nus[ns['ball']]
                    drawings.append(dict(id='pass', type='PASS', points=path(a, b, curve=False), elementId='ball'))
            steps.append(dict(label=s['label'], note=s['note'], durationMs=s['ms'], elements=elements, drawings=drawings))
        out = dict(self.d)
        out['steps'] = steps
        return out


def place_opp(s, us):
    o = s['opp']
    if o is None:
        return {}
    if isinstance(o, dict):
        return {k: clamp(v) for k, v in o.items()}
    ball = us[s['ball']]
    if o in ('man', 'man-tight', 'deny'):
        g = s['guard'] or {k: k for k in us}
        att = {k: us[g[k]] for k in g}
        holder = next((k for k, v in g.items() if v == s['ball']), s['ball'])
        return man_positions(att, holder, tight=(o == 'man-tight'), deny=(o in ('deny', 'man-tight')))
    if isinstance(o, tuple) and o[0] == 'zone':
        pos = zone_positions(o[1], ball)
        return {str(i + 1): p for i, p in enumerate(pos)}
    raise ValueError(o)


def el(eid, typ, p, label):
    return dict(id=eid, type=typ, x=nx(p[0]), y=ny(p[1]), label=label)


def path(a, b, curve=True):
    pts = [a, b]
    if curve and dist(a, b) > 3.0:
        # légère courbure : trajets plus naturels
        mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        vx, vy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(vx, vy)
        off = min(0.9, L * 0.08)
        side = 1 if (my - 7.5) <= 0 else -1
        m = (mx - vy / L * off * side, my + vx / L * off * side)
        pts = [a, m, b]
    flat = []
    for p in pts:
        flat += [nx(p[0]), ny(p[1])]
    return flat


# ================================================================== SYSTÈMES DÉFENSIFS (F-SYS-02)
LIB = []

# Attaque adverse type, utilisée pour animer les défenses placées : rotation du ballon autour de la zone.
ARC = {'1': TOP, '2': WING_R, '3': WING_L, '4': SHORT_R, '5': BLOCK_L}


def zone_demo(key, name, base, objective, usage, adv, dis, vig, attack=None):
    a = dict(attack or ARC)
    s = System(key, name, 'DEFENSE', 'Zones', 'HALF', objective, usage, adv, dis, vig, team='D')
    order = [('1', 'Ballon en tête', 'Zone en place, mains hautes, chacun dans sa zone.'),
             ('2', 'Ballon sur l\'aile', 'Toute la zone glisse côté ballon ; le joueur le plus proche sort sur le porteur.'),
             ('4', 'Ballon dans le coin', 'Le défenseur du bas sort ; la raquette reste protégée.'),
             ('1', 'Retour en tête', 'Retour en place pendant la passe, sans laisser de tir ouvert.'),
             ('3', 'Renversement', 'Glissement côté opposé ; communication sur les entrées dans la raquette.')]
    for holder, label, note in order:
        s.step(label, note, a, holder, 1700, opp=('zone', base))
    LIB.append(s)


zone_demo('zone-2-3', 'Zone 2-3', [(6.1, 5.3), (6.1, 9.7), (2.3, 3.4), (2.0, 7.5), (2.3, 11.6)],
          'Protéger la raquette et le rebond avec trois joueurs près du cercle.',
          'Adversaire peu adroit à 3 points, joueurs intérieurs dominants, gestion des fautes.',
          'Raquette fermée ; bon placement au rebond ; économise l\'énergie.',
          'Coins et poste haut exposés ; vulnérable aux bons shooteurs.',
          'Sortie sur les tireurs de coin ; le pivot annonce les entrées au poste haut.')
zone_demo('zone-3-2', 'Zone 3-2', [(7.9, 7.5), (6.0, 3.1), (6.0, 11.9), (2.5, 5.3), (2.5, 9.7)],
          'Gêner les tirs extérieurs avec trois joueurs en haut de zone.',
          'Adversaire adroit à mi-distance et à 3 points depuis l\'axe et les ailes.',
          'Pression sur les tireurs extérieurs ; favorise les interceptions sur les ailes.',
          'Ligne de fond et rebond faibles ; poste bas exposé.',
          'Les deux joueurs du bas couvrent le coin et le poste bas côté ballon.')
zone_demo('zone-1-3-1', 'Zone 1-3-1', [(8.4, 7.5), (5.4, 2.8), (5.0, 7.5), (5.4, 12.2), (1.9, 7.5)],
          'Fermer l\'axe et provoquer des passes vers les coins, propices aux trappes.',
          'Équipe adverse qui joue par l\'axe et le poste haut.',
          'Lignes de passe coupées dans l\'axe ; trappes faciles sur les ailes.',
          'Coins et rebond défensif faibles ; demande un joueur du bas très mobile.',
          'Le joueur du bas couvre les deux coins ; l\'aile opposée redescend au rebond.')
zone_demo('zone-1-2-2', 'Zone 1-2-2', [(8.6, 7.5), (6.5, 4.4), (6.5, 10.6), (2.5, 4.7), (2.5, 10.3)],
          'Contester la circulation extérieure en gardant deux grands près du panier.',
          'Contre une équipe qui fait circuler le ballon autour de la ligne à 3 points.',
          'Pression sur la conduite de balle ; transition rapide possible.',
          'Le poste haut et le centre de la raquette sont exposés.',
          'Un joueur du bas monte sur le poste haut dès qu\'il reçoit.')
zone_demo('zone-2-1-2', 'Zone 2-1-2', [(6.4, 5.1), (6.4, 9.9), (3.9, 7.5), (1.9, 4.7), (1.9, 10.3)],
          'Équilibrer protection de la raquette et présence au poste haut.',
          'Adversaire qui attaque le poste haut et le jeu intérieur.',
          'Poste haut tenu ; bon rebond ; facile à apprendre.',
          'Ailes et coins à couvrir en glissant vite.',
          'Le joueur central ne doit pas être aspiré hors de la raquette.')
zone_demo('zone-1-1-3', 'Zone 1-1-3', [(8.6, 7.5), (5.5, 7.5), (2.3, 3.5), (1.9, 7.5), (2.3, 11.5)],
          'Ralentir la montée du ballon et densifier la ligne de fond.',
          'Variante de la 2-3 face à un meneur dominant.',
          'Pression sur le meneur ; trois joueurs au rebond.',
          'Ailes exposées ; demande des joueurs du bas qui sortent vite.',
          'Le joueur du milieu ferme le poste haut ; le haut de zone dirige le meneur vers un côté.')

# --- Défenses individuelles
MOTION_STEPS = [
    ('Mise en place', 'Chaque défenseur entre son joueur et le panier ; côté faible en aide.',
     {'1': TOP, '2': WING_R, '3': WING_L, '4': ELBOW_R, '5': BLOCK_L}, '1', ()),
    ('Passe sur l\'aile', 'Saut vers le ballon : tout le monde se recale sur la nouvelle position du ballon.',
     {'1': SLOT_L, '2': WING_R, '3': WING_L, '4': ELBOW_R, '5': BLOCK_L}, '2', ()),
    ('Coupe du passeur', 'Le défenseur du passeur passe entre lui et le ballon : pas de coupe devant.',
     {'1': (2.4, 8.6), '2': WING_R, '3': WING_L, '4': ELBOW_R, '5': BLOCK_L}, '2', ('1',)),
    ('Sortie et renversement', 'Le coupeur sort côté faible ; l\'aide se replace.',
     {'1': CORNER_L, '2': WING_R, '3': SLOT_L, '4': ELBOW_R, '5': BLOCK_L}, '4', ()),
]


def man_demo(key, name, opp, family, objective, usage, adv, dis, vig, court='HALF', steps=None):
    s = System(key, name, 'DEFENSE', family, court, objective, usage, adv, dis, vig, team='D')
    for label, note, pos, holder, cuts in (steps or MOTION_STEPS):
        s.step(label, note, pos, holder, 1800, opp=opp, cuts=cuts)
    LIB.append(s)


man_demo('man-half', 'Homme à homme demi-terrain', 'man', 'Individuelle',
         'Responsabiliser chaque défenseur sur un adversaire, avec aide collective côté faible.',
         'Défense de base, en attaque placée adverse.',
         'Responsabilités claires ; s\'adapte à tous les systèmes adverses.',
         'Exposé aux mismatchs et aux écrans répétés.',
         'Voir le ballon et son joueur ; sauter vers le ballon à chaque passe.')
man_demo('man-pressure', 'Pression sur le porteur', 'man-tight', 'Individuelle',
         'Empêcher le porteur de jouer confortablement et couper les lignes de passe proches.',
         'Fin de match, adversaire au meneur fragile, possessions courtes.',
         'Provoque pertes de balle et tirs forcés ; casse le rythme adverse.',
         'Expose aux coupes arrière et aux pénétrations ; coûteux en énergie.',
         'Pieds actifs, ne pas tendre les bras ; le dernier défenseur protège le cercle.')

FC_STEPS = [
    ('Remise en jeu', 'Prise en charge dès la ligne de fond adverse : chacun sur son joueur.',
     {'1': (26.6, 4.0), '2': (22.0, 11.5), '3': (17.0, 3.0), '4': (27.6, 9.0), '5': (15.0, 10.0)}, '4', ()),
    ('Ballon au meneur', 'Le défenseur du meneur le force vers la ligne de touche.',
     {'1': (24.5, 3.2), '2': (21.0, 11.0), '3': (16.0, 3.0), '4': (25.0, 8.0), '5': (14.5, 9.0)}, '1', ()),
    ('Montée du ballon', 'Pression jusqu\'au milieu de terrain ; aides en arrière.',
     {'1': (17.5, 2.6), '2': (16.0, 10.5), '3': (11.0, 2.2), '4': (19.0, 7.0), '5': (9.0, 9.5)}, '1', ()),
    ('Attaque placée', 'Repli en défense homme à homme demi-terrain.',
     {'1': (9.5, 6.0), '2': WING_R, '3': WING_L, '4': ELBOW_R, '5': BLOCK_L}, '1', ()),
]
man_demo('man-full', 'Homme à homme tout terrain', 'man', 'Individuelle',
         'Mettre la pression sur toute la longueur du terrain pour user le porteur et gagner du temps.',
         'Après panier marqué, adversaire au banc court ou au meneur unique.',
         'Raccourcit le temps d\'attaque ; provoque des pertes de balle.',
         'Une passe longue ou un écran casse la pression ; risque de fautes.',
         'Garder la profondeur : le défenseur le plus haut ne doit jamais être battu.', court='FULL', steps=FC_STEPS)
man_demo('man-deny', 'Homme à homme avec refus de ligne de passe', 'deny', 'Individuelle',
         'Refuser les passes vers les ailes pour sortir l\'adversaire de son système.',
         'Contre une équipe qui joue sur les ailes et les entrées au poste.',
         'Gêne la mise en place ; favorise les interceptions.',
         'Exposé aux coupes arrière.',
         'Main et pied dans la ligne de passe ; le côté faible protège la coupe arrière.')

# --- Défenses combinées
box = System('box-and-one', 'Box-and-One', 'DEFENSE', 'Combinées', 'HALF',
             'Neutraliser le meilleur joueur adverse avec un défenseur en individuelle, les quatre autres en carré.',
             'Adversaire dépendant d\'un seul scoreur.',
             'Sort le joueur clé du match ; surprend l\'adversaire.',
             'Les quatre autres attaquants ont de l\'espace ; vulnérable aux shooteurs secondaires.',
             'Le défenseur individuel refuse chaque ballon ; le carré glisse vers le ballon.', team='D')
BOX = [(5.6, 5.0), (5.6, 10.0), (2.1, 5.0), (2.1, 10.0)]
for holder, label, note in [('1', 'Mise en place', 'Le 1 colle le X2 (meilleur joueur) ; le carré protège la raquette.'),
                            ('3', 'Passe opposée', 'Refus permanent sur le X2 pendant que le carré glisse.'),
                            ('5', 'Entrée au poste', 'Le carré se resserre sur le poste bas.'),
                            ('4', 'Ballon dans le coin', 'Sortie du bas du carré ; le 1 suit toujours le X2.')]:
    att = {'1': TOP, '2': (6.2, 12.5) if holder in ('1', '5') else (4.0, 13.6), '3': WING_L, '4': SHORT_R, '5': BLOCK_L}
    z = zone_positions(BOX, att[holder])
    opp = {'1': lerp(lerp(att['2'], att[holder], 0.25), BASKET, 0.1), '2': z[0], '3': z[1], '4': z[2], '5': z[3]}
    box.step(label, note, att, holder, 1800, opp=opp)
LIB.append(box)

tri = System('triangle-and-two', 'Triangle-and-Two', 'DEFENSE', 'Combinées', 'HALF',
             'Suivre deux joueurs clés en individuelle, les trois autres en triangle dans la raquette.',
             'Adversaire avec deux scoreurs extérieurs.',
             'Neutralise deux joueurs dangereux ; raquette protégée.',
             'Le jeu intérieur adverse et les coins ont de l\'espace.',
             'La pointe du triangle tient le poste haut ; les deux bas couvrent les coins.', team='D')
TRI = [(5.0, 7.5), (2.1, 4.6), (2.1, 10.4)]
for holder, label, note in [('1', 'Mise en place', 'Le 1 et le 2 suivent X1 et X2 ; triangle dans la raquette.'),
                            ('2', 'Passe à un joueur suivi', 'Pression sur X2, le triangle glisse.'),
                            ('4', 'Ballon dans le coin', 'Le bas du triangle sort, la pointe redescend.')]:
    att = {'1': TOP if holder != '4' else SLOT_L, '2': WING_R, '3': WING_L, '4': SHORT_R, '5': BLOCK_L}
    z = zone_positions(TRI, att[holder])
    opp = {'1': lerp(att['1'], BASKET, 0.15), '2': lerp(att['2'], BASKET, 0.15), '3': z[0], '4': z[1], '5': z[2]}
    tri.step(label, note, att, holder, 1800, opp=opp)
LIB.append(tri)

mu = System('match-up', 'Match-up zone', 'DEFENSE', 'Combinées', 'HALF',
            'Défendre en zone tout en prenant en individuel le joueur qui entre dans sa zone.',
            'Contre une attaque de zone bien rodée ; pour brouiller les lectures adverses.',
            'Difficile à identifier ; combine aide de zone et pression individuelle.',
            'Demande beaucoup de communication et d\'expérience.',
            'Annoncer chaque changement de responsabilité ; personne sans adversaire.', team='D')
MU = [(6.1, 5.3), (6.1, 9.7), (2.3, 3.4), (2.0, 7.5), (2.3, 11.6)]
for holder, label, note in [('1', 'Prise en charge', 'Chacun prend le joueur de sa zone.'),
                            ('2', 'Passe sur l\'aile', 'Le joueur de la zone sort et prend le porteur en individuel.'),
                            ('3', 'Changement de côté', 'Les responsabilités changent selon les zones.')]:
    att = {'1': TOP, '2': WING_R, '3': WING_L, '4': SHORT_R, '5': (4.5, 7.5)}
    z = zone_positions(MU, att[holder])
    man = man_positions({str(i + 1): att[str(i + 1)] for i in range(5)}, holder)
    opp = {str(i + 1): lerp(z[i], man[str(i + 1)], 0.5) for i in range(5)}
    mu.step(label, note, att, holder, 1800, opp=opp)
LIB.append(mu)

# --- Autres défenses
press = System('press-full-2-2-1', 'Pressing tout terrain 2-2-1', 'DEFENSE', 'Autres', 'FULL',
               'Ralentir la remontée et provoquer des trappes le long de la ligne de touche.',
               'Après panier marqué, pour accélérer le rythme ou revenir au score.',
               'Provoque pertes de balle et décisions précipitées.',
               'Une passe dans l\'axe ou par-dessus la presse donne un surnombre adverse.',
               'Le dernier défenseur reste entre le ballon et le panier ; trappe sur la ligne de touche, jamais dans l\'axe.',
               team='D')
p_att = [
    ({'1': (25.5, 3.0), '2': (24.0, 12.0), '3': (17.0, 4.0), '4': (27.7, 8.0), '5': (13.0, 9.0)}, '4',
     {'1': (24.2, 5.2), '2': (24.2, 9.8), '3': (18.0, 3.5), '4': (17.5, 11.0), '5': (9.5, 7.5)}, 'Remise en jeu', 'Deux joueurs devant, deux au milieu, un en sécurité.'),
    ({'1': (25.0, 1.6), '2': (24.0, 12.0), '3': (17.0, 4.0), '4': (27.0, 7.0), '5': (13.0, 9.0)}, '1',
     {'1': (24.2, 2.6), '2': (23.6, 1.4), '3': (19.0, 3.0), '4': (19.5, 9.0), '5': (11.0, 5.0)}, 'Trappe', 'Trappe dans le coin arrière ; les autres coupent les lignes de passe proches.'),
    ({'1': (24.6, 1.5), '2': (22.0, 11.5), '3': (16.0, 2.5), '4': (25.0, 6.5), '5': (12.5, 8.5)}, '3',
     {'1': (20.0, 4.0), '2': (18.5, 1.6), '3': (16.8, 3.6), '4': (18.0, 8.5), '5': (10.0, 5.0)}, 'Passe le long de la ligne', 'Nouvelle trappe le long de la ligne de touche ; repli des deux premiers.'),
    ({'1': (16.0, 4.0), '2': (12.0, 11.0), '3': (9.0, 2.0), '4': (14.0, 7.0), '5': (5.0, 9.0)}, '3',
     {'1': (10.5, 5.5), '2': (8.5, 3.0), '3': lerp((9.0, 2.0), BASKET, 0.15), '4': (5.5, 10.5), '5': (2.5, 7.0)}, 'Repli', 'Presse passée : repli et défense demi-terrain.'),
]
for att, holder, opp, label, note in p_att:
    press.step(label, note, att, holder, 2000, opp=opp)
LIB.append(press)

half_press = System('press-half-1-3-1', 'Pressing demi-terrain 1-3-1', 'DEFENSE', 'Autres', 'FULL',
                    'Piéger le porteur dès le milieu de terrain avec une trappe sur la ligne médiane.',
                    'Contre une équipe lente à la remontée du ballon.',
                    'La ligne médiane sert de défenseur supplémentaire ; provoque des pertes de balle.',
                    'Coins et ligne de fond exposés si la trappe est battue.',
                    'Trappe au milieu de terrain ; le dernier défenseur couvre les deux coins.', team='D')
for att, holder, opp, label, note in [
    ({'1': (17.5, 7.5), '2': (16.0, 12.5), '3': (16.0, 2.5), '4': (11.0, 10.0), '5': (8.0, 5.0)}, '1',
     {'1': (15.0, 7.5), '2': (12.0, 2.5), '3': (11.5, 7.5), '4': (12.0, 12.5), '5': (4.0, 7.5)}, 'Mise en place', 'Pointe sur le porteur, trois joueurs sur la ligne médiane, un en sécurité.'),
    ({'1': (15.5, 12.0), '2': (16.0, 12.5), '3': (16.0, 2.5), '4': (11.0, 10.0), '5': (8.0, 5.0)}, '1',
     {'1': (15.0, 10.8), '2': (13.6, 2.8), '3': (12.0, 7.5), '4': (13.8, 13.2), '5': (5.0, 9.0)}, 'Trappe', 'Le porteur va vers la ligne de touche : trappe avec l\'aile.'),
    ({'1': (15.8, 12.5), '2': (11.0, 13.0), '3': (16.0, 2.5), '4': (8.0, 10.0), '5': (8.0, 5.0)}, '2',
     {'1': (13.5, 11.0), '2': (12.0, 4.0), '3': (9.5, 10.5), '4': (11.0, 13.4), '5': (3.0, 10.0)}, 'Rotation', 'Passe en avant : rotation vers le ballon, la sécurité couvre le coin.'),
]:
    half_press.step(label, note, att, holder, 2000, opp=opp)
LIB.append(half_press)

trans = System('transition-defense', 'Transition défensive', 'DEFENSE', 'Autres', 'FULL',
               'Revenir vite après une perte de balle ou un tir pour empêcher les paniers faciles.',
               'Chaque fin de possession offensive.',
               'Supprime les contre-attaques ; donne le temps d\'organiser la défense.',
               'Coûte des rebonds offensifs si trop de joueurs se replient.',
               'Courir vers le cercle d\'abord, regarder le ballon ensuite ; arrêter le porteur avant la ligne à 3 points.', team='D')
for att, holder, opp, label, note in [
    ({'1': (4.0, 9.0), '2': (8.0, 3.0), '3': (6.0, 12.0), '4': (9.0, 8.0), '5': (3.0, 6.0)}, '5',
     {'1': (8.5, 7.5), '2': (6.0, 3.5), '3': (4.5, 11.0), '4': (2.6, 8.4), '5': (2.0, 6.2)}, 'Perte de balle', 'Le ballon change de camp : premier réflexe, se replier.'),
    ({'1': (9.0, 9.0), '2': (12.0, 3.0), '3': (11.0, 12.0), '4': (8.0, 8.0), '5': (12.5, 6.0)}, '5',
     {'1': (14.0, 7.5), '2': (12.0, 2.5), '3': (13.0, 12.0), '4': (9.0, 8.0), '5': (6.0, 6.5)}, 'Sprint de repli', 'Deux joueurs sprintent vers le cercle, le meneur freine le porteur.'),
    ({'1': (17.0, 9.5), '2': (20.0, 3.0), '3': (19.5, 12.5), '4': (14.0, 8.0), '5': (19.0, 6.5)}, '5',
     {'1': (21.0, 7.5), '2': (24.0, 3.5), '3': (24.5, 11.0), '4': (19.0, 8.0), '5': (25.8, 7.5)}, 'Protection du cercle', 'Le premier replié protège le cercle ; les autres prennent les couloirs.'),
]:
    # ici, les adversaires attaquent le panier de gauche : on retourne le terrain
    trans.step(label, note, {k: (LENGTH - v[0], v[1]) for k, v in att.items()}, holder, 2100,
               opp={k: (LENGTH - v[0], v[1]) for k, v in opp.items()})
LIB.append(trans)

pnrd = System('pnr-defense', 'Défense du pick-and-roll', 'DEFENSE', 'Autres', 'HALF',
              'Contenir le porteur et le poseur d\'écran sans céder de tir ouvert ni de passe au roll.',
              'Contre chaque écran porteur adverse.',
              'Réponse claire et répétée ; l\'aide côté faible couvre le roll.',
              'Demande une communication parfaite entre les deux défenseurs impliqués.',
              'Le défenseur du poseur annonce l\'écran ; l\'aide du coin touche le roll.', team='D')
for att, holder, label, note, scr in [
    ({'1': TOP, '2': WING_R, '3': WING_L, '4': CORNER_L, '5': (7.6, 8.6)}, '1', 'Écran annoncé', 'Le 5 annonce l\'écran ; le 1 se place pour passer au-dessus.', ()),
    ({'1': (6.4, 11.0), '2': WING_R, '3': WING_L, '4': CORNER_L, '5': (4.0, 8.4)}, '1', 'Contournement', 'Le 1 passe au-dessus de l\'écran, le 5 recule (drop) pour contenir.', ('5',)),
    ({'1': (5.0, 12.0), '2': WING_R, '3': WING_L, '4': CORNER_L, '5': RIM}, '1', 'Roll couvert', 'L\'aide du côté faible touche le roll ; le 1 récupère son joueur.', ()),
]:
    opp = man_positions(att, holder)
    if label == 'Contournement':
        opp['5'] = (4.2, 8.2)
        opp['1'] = (6.9, 10.4)
    if label == 'Roll couvert':
        opp['4'] = (2.6, 6.6)
        opp['5'] = (3.8, 10.0)
    pnrd.step(label, note, att, holder, 1900, opp=opp, screens=scr)
LIB.append(pnrd)

sw = System('switch', 'Changement systématique (switch)', 'DEFENSE', 'Autres', 'HALF',
            'Échanger les responsabilités à chaque écran pour ne jamais laisser de joueur seul.',
            'Équipe aux gabarits proches ; fin de possession.',
            'Supprime l\'avantage des écrans ; simple à appliquer.',
            'Crée des mismatchs (grand sur petit) que l\'adversaire peut exploiter.',
            'Annoncer « change ! » à voix haute ; le défenseur du poseur sort fort sur le porteur.', team='D')
base = {'1': TOP, '2': WING_R, '3': WING_L, '4': ELBOW_R, '5': BLOCK_L}
sw.step('Écran sur le porteur', 'Le 4 adverse vient poser un écran au porteur.', {**base, '4': (7.9, 8.8)}, '1', 1800, opp='man', screens=())
sw.step('Changement', 'Les défenseurs 1 et 4 échangent : chacun prend l\'autre attaquant.', {**base, '1': (6.2, 11.0), '4': (4.2, 8.6)}, '1', 1800,
        opp='man', guard={'1': '4', '2': '2', '3': '3', '4': '1', '5': '5'})
sw.step('Mismatch défendu', 'Le grand tient le meneur à distance, le petit défend devant le poste.', {**base, '1': (5.6, 12.2), '4': (2.3, 8.9)}, '1', 1800,
        opp='man', guard={'1': '4', '2': '2', '3': '3', '4': '1', '5': '5'})
LIB.append(sw)

help_rot = System('help-rotation', 'Aide et rotation', 'DEFENSE', 'Autres', 'HALF',
                  'Stopper une pénétration par l\'aide puis tourner pour couvrir le joueur laissé libre.',
                  'Principe de toute défense, individuelle ou de zone.',
                  'Le cercle reste protégé même quand un défenseur est battu.',
                  'Chaque rotation laisse un joueur ouvert si elle est tardive.',
                  'L\'aide arrive avant le porteur ; la rotation se fait vers le joueur le plus proche du panier.', team='D')
for att, holder, label, note, opp in [
    ({'1': TOP, '2': WING_R, '3': WING_L, '4': CORNER_R, '5': CORNER_L}, '2', 'Pénétration par la ligne de fond', 'Le X2 bat son défenseur.', None),
    ({'1': TOP, '2': (2.4, 10.8), '3': WING_L, '4': CORNER_R, '5': CORNER_L}, '2', 'Aide', 'Le 5 quitte le coin opposé pour arrêter le porteur.',
     {'1': (7.4, 8.4), '2': (3.4, 11.6), '3': (4.6, 3.8), '4': (2.0, 13.0), '5': (2.0, 9.6)}),
    ({'1': TOP, '2': (2.4, 10.8), '3': WING_L, '4': CORNER_R, '5': CORNER_L}, '5', 'Rotation', 'Passe au coin : le 3 tourne vers le coin, le 1 descend sur l\'aile.',
     {'1': (5.2, 2.8), '2': (3.0, 9.8), '3': (1.8, 2.2), '4': (2.0, 12.6), '5': (2.6, 8.6)}),
]:
    help_rot.step(label, note, att, holder, 1900, opp=opp or 'man')
LIB.append(help_rot)

trap = System('trap', 'Trappe dans le coin', 'DEFENSE', 'Autres', 'HALF',
              'Enfermer le porteur dans le coin à deux défenseurs pour provoquer une perte de balle.',
              'Porteur qui dribble vers le coin ; besoin d\'un ballon perdu.',
              'Le coin et la ligne de fond limitent les solutions du porteur.',
              'Un attaquant est laissé libre : il faut couper les passes vers lui.',
              'Mains hautes dans la trappe, sans faute ; les trois autres défendent l\'axe et le côté faible.', team='D')
trap.step('Porteur vers le coin', 'Le X2 dribble vers le coin.', {'1': TOP, '2': WING_R, '3': WING_L, '4': ELBOW_R, '5': BLOCK_L}, '2', 1800, opp='man', dribble=('2',))
trap.step('Trappe', 'Le défenseur du 4 vient doubler : le porteur est enfermé.', {'1': TOP, '2': (1.2, 13.4), '3': WING_L, '4': ELBOW_R, '5': BLOCK_L}, '2', 1800,
          opp={'1': (6.6, 9.6), '2': (1.8, 12.6), '3': (4.2, 5.6), '4': (2.2, 13.6), '5': (2.8, 8.4)})
trap.step('Lignes de passe fermées', 'Le 1 coupe la passe vers l\'aile, le 5 et le 3 protègent la raquette.', {'1': (6.0, 11.4), '2': (1.0, 13.6), '3': WING_L, '4': ELBOW_R, '5': BLOCK_L}, '2', 1800,
          opp={'1': (5.0, 11.8), '2': (1.8, 13.0), '3': (4.4, 7.0), '4': (1.9, 12.4), '5': (2.6, 8.6)})
LIB.append(trap)

# ================================================================== SYSTÈMES OFFENSIFS (F-SYS-03)


def off(key, name, family, court, objective, usage, adv, dis, vig, steps, opp='man'):
    s = System(key, name, 'OFFENSE', family, court, objective, usage, adv, dis, vig)
    for st in steps:
        label, note, pos, ball = st[:4]
        kw = st[4] if len(st) > 4 else {}
        s.step(label, note, pos, ball, kw.pop('ms', 1900), opp=kw.pop('opp', opp), **kw)
    LIB.append(s)


F5 = {'1': TOP, '2': WING_R, '3': WING_L, '4': CORNER_R, '5': CORNER_L}
off('motion', 'Motion offense', 'Attaques organisées', 'HALF',
    'Créer des tirs par des principes (passer, couper, écran opposé) plutôt que par des schémas figés.',
    'Attaque placée de base, adaptée à tous les adversaires.',
    'Difficile à anticiper ; implique les cinq joueurs.',
    'Demande de bonnes lectures et du temps d\'apprentissage.',
    'Espacement de 4 à 5 m entre joueurs ; toujours remplacer le joueur qui coupe.',
    [('Mise en place', '4 extérieurs, 1 intérieur.', {'1': TOP, '2': WING_R, '3': WING_L, '4': CORNER_R, '5': BLOCK_L}, '1'),
     ('Passe et coupe', 'Le 1 passe au 2 et coupe vers le panier.', {'1': (2.6, 9.0), '2': WING_R, '3': WING_L, '4': CORNER_R, '5': BLOCK_L}, '2', {'cuts': ('1',)}),
     ('Remplacement', 'Le 3 remonte en tête, le 1 ressort côté opposé.', {'1': WING_L, '2': WING_R, '3': TOP, '4': CORNER_R, '5': BLOCK_L}, '2'),
     ('Écran opposé', 'Le 5 pose un écran pour le 1 qui remonte ; renversement.', {'1': SLOT_L, '2': WING_R, '3': TOP, '4': CORNER_R, '5': (3.6, 3.0)}, '3', {'screens': ('5',)}),
     ('Tir', 'Le 1 reçoit libre après l\'écran.', {'1': SLOT_L, '2': WING_R, '3': TOP, '4': CORNER_R, '5': (3.6, 3.0)}, '1')])
off('5-out', '5-Out', 'Attaques organisées', 'HALF',
    'Vider la raquette pour ouvrir les pénétrations et les coupes.',
    'Équipe sans pivot dominant, ou adversaire au pivot lent.',
    'Grands espaces pour attaquer le cercle ; chaque joueur est une menace.',
    'Peu de rebond offensif.',
    'Pénétrer et ressortir (drive and kick) ; remplir la place libérée.',
    [('Mise en place', 'Cinq joueurs à l\'extérieur.', F5, '1'),
     ('Pénétration', 'Le 1 attaque l\'intervalle ; les coins restent bas.', {**F5, '1': (3.4, 8.8)}, '1'),
     ('Ressortie', 'Passe au coin quand l\'aide arrive.', {**F5, '1': (3.4, 8.8), '2': (7.4, 11.2)}, '4'),
     ('Tir du coin', 'Le 4 tire, le 2 remplit l\'aile.', {**F5, '1': (2.8, 12.0), '2': WING_R}, '4')])
off('4-out-1-in', '4-Out 1-In', 'Attaques organisées', 'HALF',
    'Combiner un intérieur au poste bas et quatre joueurs extérieurs espacés.',
    'Équipe avec un pivot capable de jouer dos au panier.',
    'Équilibre entre jeu intérieur et tirs extérieurs.',
    'Le côté du pivot est encombré.',
    'Entrée au poste depuis l\'aile ; le côté faible se déplace pour l\'aide.',
    [('Mise en place', 'Quatre extérieurs, le 5 au poste bas.', {'1': TOP, '2': WING_R, '3': WING_L, '4': CORNER_L, '5': BLOCK_R}, '1'),
     ('Ballon sur l\'aile', 'Passe du 1 au 2, le 5 se démarque au poste.', {'1': SLOT_L, '2': WING_R, '3': WING_L, '4': CORNER_L, '5': (2.0, 9.8)}, '2'),
     ('Entrée au poste', 'Passe au 5 ; le 2 coupe ou se replace.', {'1': SLOT_L, '2': (6.4, 12.0), '3': WING_L, '4': CORNER_L, '5': (2.0, 9.8)}, '5'),
     ('Ressortie', 'Si l\'aide double, ressortie vers l\'extérieur côté faible.', {'1': SLOT_L, '2': (6.4, 12.0), '3': WING_L, '4': CORNER_L, '5': (2.0, 9.8)}, '3')])
off('3-out-2-in', '3-Out 2-In', 'Attaques organisées', 'HALF',
    'Utiliser deux intérieurs complémentaires avec trois extérieurs.',
    'Deux grands dominants ; adversaire petit.',
    'Rebond offensif ; jeu haut-bas.',
    'Espaces réduits pour les pénétrations.',
    'Les deux intérieurs ne se gênent pas : un haut, un bas.',
    [('Mise en place', 'Deux intérieurs aux postes bas.', {'1': TOP, '2': WING_R, '3': WING_L, '4': BLOCK_R, '5': BLOCK_L}, '1'),
     ('Montée au poste haut', 'Le 4 monte au poste haut et reçoit.', {'1': TOP, '2': WING_R, '3': WING_L, '4': HIGH, '5': BLOCK_L}, '4'),
     ('Haut-bas', 'Le 5 scelle son défenseur ; passe lobée du 4 au 5.', {'1': SLOT_R, '2': WING_R, '3': WING_L, '4': HIGH, '5': (2.2, 6.8)}, '5')])
off('flex', 'Flex', 'Attaques organisées', 'HALF',
    'Enchaîner écran de ligne de fond (flex) et écran vers le bas dans une continuité.',
    'Équipe disciplinée, contre une défense individuelle.',
    'Continuité qui se répète des deux côtés ; tirs proches du panier.',
    'Prévisible ; tous les joueurs doivent savoir poser et utiliser les écrans.',
    'Écran flex sur la ligne de fond, puis écran vers le bas pour le poseur.',
    [('Mise en place', 'Deux joueurs aux coudes, un au poste bas, un dans le coin.', {'1': ELBOW_L, '2': ELBOW_R, '3': WING_R, '4': BLOCK_L, '5': CORNER_R}, '1'),
     ('Renversement', 'Passe au 2 ; le 4 pose l\'écran flex pour le 5.', {'1': ELBOW_L, '2': ELBOW_R, '3': WING_R, '4': (1.4, 6.2), '5': CORNER_R}, '2', {'screens': ('4',)}),
     ('Coupe flex', 'Le 5 coupe sous l\'écran vers le cercle.', {'1': ELBOW_L, '2': ELBOW_R, '3': WING_R, '4': (1.4, 6.2), '5': (2.0, 5.2)}, '5', {'cuts': ('5',)}),
     ('Écran vers le bas', 'Le 1 pose un écran vers le bas pour le 4 qui remonte.', {'1': (2.4, 5.0), '2': ELBOW_R, '3': WING_R, '4': ELBOW_L, '5': (2.0, 5.2)}, '2', {'screens': ('1',)})])
off('princeton', 'Princeton', 'Attaques organisées', 'HALF',
    'Jouer autour d\'un pivot passeur au poste haut avec coupes arrière.',
    'Adversaire qui défend fort sur les lignes de passe.',
    'Punit la pression par des coupes arrière ; possessions longues.',
    'Demande des intérieurs passeurs et une grande patience.',
    'Le poste haut lit la coupe arrière ; les ailes coupent dès qu\'elles sont refusées.',
    [('Mise en place', 'Le 5 au poste haut, quatre joueurs à l\'extérieur.', {'1': SLOT_L, '2': SLOT_R, '3': WING_L, '4': WING_R, '5': HIGH}, '1'),
     ('Passe au poste haut', 'Le 1 donne au 5.', {'1': SLOT_L, '2': SLOT_R, '3': WING_L, '4': WING_R, '5': HIGH}, '5'),
     ('Coupe arrière', 'Le 4, refusé, coupe derrière son défenseur.', {'1': SLOT_L, '2': SLOT_R, '3': WING_L, '4': (2.0, 8.6), '5': HIGH}, '4', {'cuts': ('4',), 'opp': 'deny'})])
off('continuity', 'Continuité (passe et écran opposé)', 'Attaques organisées', 'HALF',
    'Répéter une même séquence de passes et d\'écrans jusqu\'à obtenir un tir ouvert.',
    'Équipe jeune ou rotation large : schéma simple à mémoriser.',
    'Facile à apprendre ; chacun occupe toutes les positions.',
    'Lisible par une défense préparée.',
    'Garder le tempo : passer, poser l\'écran opposé, ressortir.',
    [('Mise en place', '3 en haut, 2 dans les coins.', {'1': TOP, '2': SLOT_R, '3': SLOT_L, '4': CORNER_R, '5': CORNER_L}, '1'),
     ('Passe et écran', 'Le 1 passe au 2 et pose l\'écran pour le 3.', {'1': (6.8, 5.0), '2': SLOT_R, '3': SLOT_L, '4': CORNER_R, '5': CORNER_L}, '2', {'screens': ('1',)}),
     ('Sortie d\'écran', 'Le 3 se démarque au centre, le 1 ressort sur l\'aile.', {'1': SLOT_L, '2': SLOT_R, '3': TOP, '4': CORNER_R, '5': CORNER_L}, '3'),
     ('Recommencer', 'Même séquence côté opposé.', {'1': SLOT_L, '2': (6.8, 10.0), '3': TOP, '4': CORNER_R, '5': CORNER_L}, '1', {'screens': ('2',)})])

off('pick-and-roll', 'Pick and Roll', 'Systèmes', 'HALF',
    'Créer un 2 contre 1 entre le porteur et le poseur d\'écran qui plonge vers le cercle.',
    'Fin de possession, meneur créateur, pivot mobile.',
    'Action la plus efficace du basket moderne ; plusieurs lectures.',
    'Une défense qui change (switch) neutralise l\'avantage.',
    'Angle de l\'écran ; le roll part dès le contact ; les coins restent bas.',
    [('Mise en place', 'Le 5 monte poser l\'écran.', {'1': TOP, '2': WING_R, '3': WING_L, '4': CORNER_R, '5': BLOCK_L}, '1'),
     ('Écran', 'Écran porteur au-dessus de l\'arc.', {'1': TOP, '2': WING_R, '3': WING_L, '4': CORNER_R, '5': (7.8, 8.6)}, '1', {'screens': ('5',)}),
     ('Roll', 'Le 1 attaque, le 5 plonge vers le cercle.', {'1': (6.2, 11.0), '2': WING_R, '3': WING_L, '4': CORNER_R, '5': (3.2, 8.6)}, '1', {'cuts': ('5',)}),
     ('Passe au roll', 'Passe au 5 qui conclut.', {'1': (6.2, 11.0), '2': WING_R, '3': WING_L, '4': CORNER_R, '5': RIM}, '5')])
off('pick-and-pop', 'Pick and Pop', 'Systèmes', 'HALF',
    'Après l\'écran, le poseur s\'écarte pour un tir extérieur au lieu de plonger.',
    'Intérieur adroit à mi-distance ou à 3 points.',
    'Punit les défenses qui reculent (drop) ; écarte un grand de la raquette.',
    'Moins de pression sur le cercle.',
    'S\'écarter vers l\'espace libre, pieds prêts.',
    [('Écran', 'Le 4 pose l\'écran au porteur.', {'1': TOP, '2': WING_R, '3': WING_L, '4': (7.8, 6.4), '5': BLOCK_R}, '1', {'screens': ('4',)}),
     ('Pop', 'Le 1 attaque vers la droite, le 4 s\'écarte à 3 points.', {'1': (6.0, 10.2), '2': WING_R, '3': WING_L, '4': (7.6, 3.6), '5': BLOCK_R}, '1'),
     ('Tir', 'Passe au 4 qui tire.', {'1': (6.0, 10.2), '2': WING_R, '3': WING_L, '4': (7.6, 3.6), '5': BLOCK_R}, '4')])
off('give-and-go', 'Give and Go', 'Systèmes', 'HALF',
    'Passer puis couper immédiatement vers le panier pour recevoir en retour.',
    'Défenseur qui regarde le ballon après la passe.',
    'Simple, rapide, efficace contre une défense passive.',
    'Peu efficace contre un défenseur qui saute vers le ballon.',
    'Feinte avant la coupe ; couper devant si le défenseur recule.',
    [('Passe', 'Le 1 passe au 2 sur l\'aile.', {'1': TOP, '2': WING_R, '3': WING_L, '4': CORNER_R, '5': CORNER_L}, '2'),
     ('Coupe', 'Le 1 coupe vers le cercle.', {'1': (2.4, 8.4), '2': WING_R, '3': WING_L, '4': CORNER_R, '5': CORNER_L}, '2', {'cuts': ('1',)}),
     ('Retour', 'Le 2 rend le ballon au 1 qui marque.', {'1': RIM, '2': WING_R, '3': WING_L, '4': CORNER_R, '5': CORNER_L}, '1')])
off('backdoor', 'Backdoor Cut', 'Systèmes', 'HALF',
    'Couper derrière un défenseur qui refuse la ligne de passe.',
    'Défense agressive sur les ailes.',
    'Panier facile contre la sur-pression.',
    'Demande un passeur qui voit la coupe.',
    'Faire deux pas vers le ballon pour attirer le défenseur, puis couper derrière.',
    [('Refus', 'Le défenseur du 2 refuse la passe sur l\'aile.', {'1': TOP, '2': (6.4, 12.4), '3': WING_L, '4': CORNER_R, '5': HIGH}, '1', {'opp': 'deny'}),
     ('Coupe arrière', 'Le 2 coupe derrière vers le cercle.', {'1': TOP, '2': (2.0, 9.0), '3': WING_L, '4': CORNER_R, '5': HIGH}, '1', {'cuts': ('2',), 'opp': 'deny'}),
     ('Passe', 'Passe à terre au 2.', {'1': TOP, '2': RIM, '3': WING_L, '4': CORNER_R, '5': HIGH}, '2')])
off('isolation', 'Isolation', 'Systèmes', 'HALF',
    'Laisser le meilleur attaquant en 1 contre 1 sur un côté vidé.',
    'Mismatch favorable, fin de possession.',
    'Exploite directement un avantage individuel.',
    'Les quatre autres sont peu impliqués ; prévisible.',
    'Vider le côté du joueur isolé ; garder les shooteurs prêts côté faible.',
    [('Côté vidé', 'Le 3 a le ballon sur l\'aile gauche, les autres se décalent à droite.', {'1': SLOT_R, '2': WING_R, '3': WING_L, '4': CORNER_R, '5': BLOCK_R}, '3'),
     ('Un contre un', 'Le 3 attaque la ligne de fond.', {'1': SLOT_R, '2': WING_R, '3': (2.2, 4.4), '4': CORNER_R, '5': BLOCK_R}, '3'),
     ('Finition', 'Tir près du cercle ou ressortie si aide.', {'1': SLOT_R, '2': WING_R, '3': (1.8, 6.4), '4': CORNER_R, '5': BLOCK_R}, '3')])
off('post-up', 'Post-Up', 'Systèmes', 'HALF',
    'Jouer dos au panier au poste bas.',
    'Intérieur plus grand ou plus fort que son défenseur.',
    'Tirs proches, fautes provoquées.',
    'Facile à doubler si l\'espacement est mauvais.',
    'Sceller le défenseur avant la passe ; ressortir si l\'aide arrive.',
    [('Démarquage', 'Le 5 scelle son défenseur au poste bas.', {'1': TOP, '2': WING_R, '3': WING_L, '4': CORNER_L, '5': (2.4, 10.2)}, '2'),
     ('Entrée', 'Passe au poste.', {'1': TOP, '2': WING_R, '3': WING_L, '4': CORNER_L, '5': (2.4, 10.2)}, '5'),
     ('Mouvement dos au panier', 'Pivot vers le milieu et tir.', {'1': TOP, '2': WING_R, '3': WING_L, '4': CORNER_L, '5': (2.4, 8.4)}, '5')])
off('high-low', 'High-Low', 'Systèmes', 'HALF',
    'Passer du poste haut au poste bas par-dessus la défense.',
    'Deux intérieurs, défense qui joue devant le poste.',
    'Passe difficile à défendre ; panier près du cercle.',
    'Demande une passe lobée précise.',
    'Le poste bas scelle côté opposé au défenseur ; passe tôt.',
    [('Ballon au poste haut', 'Le 4 reçoit au coude.', {'1': SLOT_L, '2': WING_R, '3': WING_L, '4': HIGH, '5': BLOCK_R}, '4'),
     ('Sceller', 'Le 5 bloque son défenseur derrière lui.', {'1': SLOT_L, '2': WING_R, '3': WING_L, '4': HIGH, '5': (2.0, 8.4)}, '4'),
     ('Passe haut-bas', 'Passe lobée au 5.', {'1': SLOT_L, '2': WING_R, '3': WING_L, '4': HIGH, '5': (1.9, 7.9)}, '5')])
off('horns', 'Horns', 'Systèmes', 'HALF',
    'Créer un pick and roll axial avec deux options : le roll du pivot ou le pop de l\'ailier fort.',
    'Attaque placée, fin de possession.',
    'Espacement maximal ; deux lectures simples pour le meneur.',
    'Prévisible si utilisé trop souvent.',
    'Angle de l\'écran ; timing du roll ; ne pas quitter le corner trop tôt.',
    [('Mise en place', 'Deux grands aux coudes, shooteurs dans les coins.', {'1': (9.5, 7.5), '2': CORNER_L, '3': CORNER_R, '4': ELBOW_L, '5': ELBOW_R}, '1'),
     ('Écran', 'Le 5 monte poser l\'écran.', {'1': (9.5, 7.5), '2': CORNER_L, '3': CORNER_R, '4': ELBOW_L, '5': (8.7, 8.7)}, '1', {'screens': ('5',)}),
     ('Roll et pop', 'Le 1 attaque à droite, le 5 plonge, le 4 s\'écarte.', {'1': (5.6, 11.2), '2': CORNER_L, '3': CORNER_R, '4': (7.6, 3.4), '5': (2.2, 8.2)}, '1', {'cuts': ('5',)}),
     ('Finition', 'Passe au 5 au cercle.', {'1': (5.6, 11.2), '2': CORNER_L, '3': CORNER_R, '4': (7.6, 3.4), '5': (2.2, 8.2)}, '5')])
off('spain-pnr', 'Spain Pick and Roll', 'Systèmes', 'HALF',
    'Ajouter un écran dans le dos du défenseur du poseur pendant le pick and roll.',
    'Défense qui recule (drop) sur le pick and roll.',
    'Libère le roll ou le tireur qui pose l\'écran arrière.',
    'Timing exigeant pour trois joueurs.',
    'Le tireur pose l\'écran dans le dos au moment où le roll commence, puis s\'écarte à 3 points.',
    [('Mise en place', 'Le 5 pose l\'écran, le 2 attend en haut de la raquette.', {'1': TOP, '2': (4.2, 7.5), '3': CORNER_L, '4': CORNER_R, '5': (7.8, 8.4)}, '1', {'screens': ('5',)}),
     ('Écran arrière', 'Le 1 attaque ; le 2 pose l\'écran dans le dos du défenseur du 5.', {'1': (6.4, 10.8), '2': (5.0, 8.4), '3': CORNER_L, '4': CORNER_R, '5': (4.6, 8.2)}, '1', {'screens': ('2',), 'cuts': ('5',)}),
     ('Roll libre ou tir', 'Le 5 plonge libre, le 2 s\'écarte à 3 points.', {'1': (6.0, 11.4), '2': (8.4, 6.0), '3': CORNER_L, '4': CORNER_R, '5': RIM}, '5')])
off('dho', 'Dribble Handoff', 'Systèmes', 'HALF',
    'Transmettre le ballon de main à main en servant d\'écran au receveur.',
    'Intérieur passeur ; shooteur qui sort d\'écran.',
    'Combine écran et passe : tir ou pénétration immédiats.',
    'Perte de balle si le timing est mauvais.',
    'Le poseur protège le ballon, le receveur frôle son épaule.',
    [('Approche', 'Le 5 dribble vers le 2 sur l\'aile.', {'1': TOP, '2': WING_R, '3': WING_L, '4': CORNER_L, '5': (7.4, 10.2)}, '5'),
     ('Transmission', 'Le 2 vient prendre le ballon de main à main.', {'1': TOP, '2': (6.8, 11.0), '3': WING_L, '4': CORNER_L, '5': (6.8, 10.6)}, '2', {'screens': ('5',)}),
     ('Attaque', 'Le 2 attaque le cercle ou tire, le 5 plonge.', {'1': TOP, '2': (4.0, 9.6), '3': WING_L, '4': CORNER_L, '5': (2.6, 10.6)}, '2', {'cuts': ('5',)})])
off('fast-break', 'Contre-attaque (Fast Break)', 'Systèmes', 'FULL',
    'Marquer avant que la défense soit en place après un rebond ou une interception.',
    'Après chaque rebond défensif ou ballon volé.',
    'Paniers faciles ; épuise l\'adversaire.',
    'Pertes de balle si la remontée est précipitée.',
    'Première passe rapide ; remplir les trois couloirs.',
    [('Rebond', 'Le 5 prend le rebond défensif.', {'1': (23.5, 11.5), '2': (20.0, 13.4), '3': (20.0, 1.6), '4': (25.5, 9.5), '5': (26.0, 7.2)}, '5', {'opp': None}),
     ('Passe d\'ouverture', 'Passe au 1 sur le côté.', {'1': (23.5, 11.5), '2': (16.0, 13.4), '3': (16.0, 1.6), '4': (24.0, 9.0), '5': (25.0, 7.5)}, '1', {'opp': None}),
     ('Trois couloirs', 'Le 1 remonte par le centre, les ailes courent.', {'1': (13.0, 7.5), '2': (8.0, 13.4), '3': (8.0, 1.6), '4': (19.0, 8.0), '5': (21.0, 7.0)}, '1', {'opp': None}),
     ('Finition', 'Passe à l\'aile qui coupe vers le cercle.', {'1': (8.0, 7.5), '2': (2.4, 9.8), '3': (3.6, 2.0), '4': (13.0, 8.0), '5': (16.0, 7.0)}, '2', {'opp': None, 'cuts': ('2',)})])
off('secondary-break', 'Secondary Break', 'Systèmes', 'FULL',
    'Enchaîner la contre-attaque avec une action rapide quand la défense s\'est repliée.',
    'Quand la première vague est stoppée.',
    'Garde l\'avantage du rythme ; tirs avant que la défense s\'organise.',
    'Demande des intérieurs qui courent (remorque).',
    'La remorque arrive au poste haut ou pose un écran au porteur.',
    [('Première vague stoppée', 'La défense est revenue ; le 4 arrive en remorque.', {'1': (10.0, 7.5), '2': (2.2, 12.8), '3': (2.2, 2.2), '4': (16.0, 7.0), '5': (19.0, 8.0)}, '1', {'opp': 'man'}),
     ('Remorque', 'Le 4 pose l\'écran au porteur.', {'1': (9.6, 7.5), '2': WING_R, '3': WING_L, '4': (8.4, 8.6), '5': (12.0, 8.0)}, '1', {'opp': 'man', 'screens': ('4',)}),
     ('Pick and roll en mouvement', 'Le 1 attaque, le 4 plonge, le 5 arrive au poste haut.', {'1': (6.0, 10.8), '2': WING_R, '3': WING_L, '4': (2.6, 8.4), '5': HIGH}, '1', {'opp': 'man', 'cuts': ('4',)})])
off('transition', 'Transition offensive', 'Systèmes', 'FULL',
    'Passer de la défense à l\'attaque en occupant immédiatement les bons espaces.',
    'Chaque changement de possession.',
    'Attaque avant le repli défensif adverse.',
    'Exige une bonne condition physique.',
    'Chaque joueur connaît son couloir : meneur au centre, ailes larges, grands vers le cercle.',
    [('Récupération', 'Interception du 2 au milieu de terrain.', {'1': (18.0, 9.0), '2': (16.0, 5.0), '3': (20.0, 1.6), '4': (21.0, 10.0), '5': (24.0, 7.5)}, '2', {'opp': None}),
     ('Couloirs', 'Le 2 avance, ailes larges, le 5 file vers le cercle.', {'1': (12.0, 12.6), '2': (11.0, 6.0), '3': (10.0, 1.6), '4': (15.0, 9.0), '5': (16.0, 7.5)}, '2', {'opp': None}),
     ('Surnombre', 'Passe au 1 sur l\'aile qui attaque le cercle.', {'1': (4.0, 12.4), '2': (7.5, 7.0), '3': (3.0, 1.6), '4': (10.0, 9.0), '5': (10.0, 7.5)}, '1', {'opp': None, 'cuts': ('1',)})])


# ------------------------------------------------------------------ sortie
def main():
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    out = os.path.join(root, 'contracts', 'sport-profile', 'libraries', 'basketball.json')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    data = dict(schemaVersion=1, sport='basketball', version=1,
                description='Systèmes défensifs et offensifs livrés pré-animés (cahier des charges F-SYS-02 et F-SYS-03).',
                systems=[s.build() for s in LIB])
    keys = [s['key'] for s in data['systems']]
    assert len(keys) == len(set(keys)), 'clé en double'
    with open(out, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    d = sum(1 for s in data['systems'] if s['category'] == 'DEFENSE')
    print(f'{out} : {len(keys)} systèmes ({d} défensifs, {len(keys) - d} offensifs)')


if __name__ == '__main__':
    main()
