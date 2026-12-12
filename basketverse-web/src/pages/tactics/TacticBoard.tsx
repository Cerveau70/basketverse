/**
 * Terrain Konva du tableau tactique (F-TAC-01 à 04, F-TAC-08) : rendu des éléments et des tracés,
 * placement, glisser-déposer, tracés à main levée, gomme. Souris et tactile passent par les mêmes
 * événements de pointeur. Le rendu des trajectoires vient du moteur commun (engine/tactic).
 */
import type Konva from 'konva';
import { memo, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Arrow, Circle, Ellipse, Group, Label, Layer, Line, Rect, RegularPolygon, Stage, Tag, Text } from 'react-konva';
import { courtShapes, courtWindow, type CourtMode, type CourtShape } from '@/engine/tactic/court';
import { canHoldBall, clamp01, distM, isLine, isZone, type DrawingType, type ElementType, type FieldSpec, type TacticDrawing, type TacticElement, type TacticStep } from '@/engine/tactic/model';
import { lengthM, screenBar, simplify, subPath, zigzag } from '@/engine/tactic/paths';
import { denseOf, frameAt } from '@/engine/tactic/playback';
import { SKINS, magnetShades, type BoardSkin } from './boardSkins';
import { addDrawing, addElement, nextLabel, removeDrawing, removeElement, updateElement, type Selection, type Tool } from './editorStore';

export const COLORS = {
  floor: '#d9a066',
  paint: 'rgba(150, 62, 18, 0.28)',
  lines: '#ffffff',
  surround: '#2a2018',
  team: '#ff7a00',
  opponent: '#1f2937',
  ink: '#111111',
  ball: '#e0611b',
  cone: '#facc15',
  select: '#0ea5e9',
  zones: { ZONE_POSITION: '#ffffff', ZONE_SHOT: '#16a34a', ZONE_SCREEN: '#dc2626' } as Record<string, string>,
};

/** Rayons (m) des éléments sur le terrain. */
const R = { player: 0.42, ball: 0.2, cone: 0.32 };
/** Distance (m) de rattachement d'un tracé à l'élément sous le pointeur. */
const ATTACH_M = 0.9;
const ZONE_SIZE_M: Partial<Record<ElementType, number>> = { ZONE_POSITION: 2, ZONE_SHOT: 3, ZONE_SCREEN: 1.6 };

/** Couleur de texte lisible sur une couleur de fond (#rrggbb). */
export function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.55 ? '#111111' : '#ffffff';
}

interface Props {
  field: FieldSpec;
  mode: CourtMode;
  step: TacticStep;
  next?: TacticStep | undefined;
  /** Avancement de la lecture dans l'étape (0 : étape figée, modifiable) */
  u: number;
  animating: boolean;
  tool: Tool;
  selection: Selection;
  editable: boolean;
  stageRef: RefObject<Konva.Stage | null>;
  onChange: (fn: (s: TacticStep) => TacticStep) => void;
  onSelect: (s: Selection) => void;
  onToolDone?: (() => void) | undefined;
  /** Habillage : tableau blanc magnétique, tableau noir ou parquet (rendu seulement) */
  skin?: BoardSkin | undefined;
  /** Couleur du feutre pour les nouveaux tracés ; null : encre de l'habillage */
  penColor?: string | null | undefined;
}

/** Image du parquet, chargée une fois pour tous les tableaux (motif de l'habillage « parquet »). */
let parquetImg: HTMLImageElement | null = null;
function useParquet(enabled: boolean): HTMLImageElement | null {
  const [img, setImg] = useState<HTMLImageElement | null>(parquetImg?.complete ? parquetImg : null);
  useEffect(() => {
    if (!enabled || img) return;
    parquetImg ??= Object.assign(new Image(), { src: `${import.meta.env.BASE_URL}textures/parquet.jpg` });
    const el = parquetImg;
    if (el.complete && el.naturalWidth) { setImg(el); return; }
    const done = () => setImg(el);
    el.addEventListener('load', done, { once: true });
    return () => el.removeEventListener('load', done);
  }, [enabled, img]);
  return enabled ? img : null;
}

export function TacticBoard({ field, mode, step, next, u, animating, tool, selection, editable, stageRef, onChange, onSelect, onToolDone, skin = 'parquet', penColor = null }: Props) {
  const pal = SKINS[skin];
  const parquet = useParquet(skin === 'parquet');
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 480 });
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const [draft, setDraft] = useState<number[] | null>(null);
  const draftRef = useRef<number[] | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setSize({ w: Math.max(200, Math.floor(width)), h: Math.max(160, Math.floor(height)) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ---- Repère : mètres ↔ pixels
  const win = courtWindow(field, mode);
  const scale = Math.min(size.w / win.w, size.h / win.h);
  const ox = (size.w - win.w * scale) / 2;
  const oy = (size.h - win.h * scale) / 2;
  const mx = (m: number) => ox + (m - win.x0) * scale;
  const my = (m: number) => oy + (m - win.y0) * scale;
  const px = (x: number) => mx(x * field.lengthM);
  const py = (y: number) => my(y * field.widthM);
  const toPx = (pts: readonly number[]) => pts.map((v, i) => (i % 2 === 0 ? px(v) : py(v)));
  const fromPointer = (): { x: number; y: number } | null => {
    const p = stageRef.current?.getPointerPosition();
    if (!p) return null;
    return { x: clamp01(((p.x - ox) / scale + win.x0) / field.lengthM), y: clamp01(((p.y - oy) / scale + win.y0) / field.widthM) };
  };
  const r = (m: number, min: number) => Math.max(min, m * scale);

  const interactive = editable && !animating;

  // Zone utile du terrain, lue par l'export (image recadrée sans les marges)
  const crop = { x: mx(win.x0), y: my(win.y0), width: win.w * scale, height: win.h * scale };
  useEffect(() => {
    stageRef.current?.setAttr('exportRect', crop);
  });

  // ---- Éléments affichés : image de la lecture, ou étape figée avec le glisser en cours
  const shown = useMemo(() => {
    if (animating) return frameAt(step, next, u, field);
    const reveal: Record<string, number> = {};
    for (const d of step.drawings) reveal[d.id] = 1;
    let elements = step.elements;
    if (drag) {
      const moved = step.elements.find((e) => e.id === drag.id);
      if (moved) {
        const dx = drag.x - moved.x;
        const dy = drag.y - moved.y;
        elements = step.elements.map((e) =>
          e.id === drag.id ? { ...e, x: drag.x, y: drag.y } : e.type === 'BALL' && e.holderId === drag.id ? { ...e, x: e.x + dx, y: e.y + dy } : e,
        );
      }
    }
    return { elements, reveal };
  }, [animating, step, next, u, field, drag]);

  // ---- Interactions
  const elementAt = (x: number, y: number, accept: (e: TacticElement) => boolean): TacticElement | undefined => {
    let best: TacticElement | undefined;
    let bestD = ATTACH_M;
    for (const e of step.elements) {
      if (!accept(e)) continue;
      const d = distM(field, e.x, e.y, x, y);
      if (d <= bestD) {
        best = e;
        bestD = d;
      }
    }
    return best;
  };

  const place = (type: ElementType, x: number, y: number) => {
    onChange((s) => {
      if (type === 'BALL') {
        const holder = elementAt(x, y, (e) => canHoldBall(e.type));
        return addElement(s, holder
          ? { type, x: clamp01(holder.x + 0.3 / field.lengthM), y: clamp01(holder.y + 0.3 / field.widthM), holderId: holder.id }
          : { type, x, y });
      }
      const size = ZONE_SIZE_M[type];
      if (size) return addElement(s, { type, x, y, w: size / field.lengthM, h: size / field.widthM });
      return addElement(s, { type, x, y, label: nextLabel(s, type) });
    });
  };

  const finishLine = (type: DrawingType, raw: number[]) => {
    const pts = simplify(raw, field);
    if (lengthM(pts, field) < 0.6) return;
    const sx = pts[0] as number;
    const sy = pts[1] as number;
    let elementId: string | undefined;
    if (type === 'PASS') {
      // passe rattachée au ballon : départ sur le ballon, sur son porteur, ou au bout du déplacement du porteur
      const balls = step.elements.filter((b) => b.type === 'BALL');
      const holderEnd = (b: TacticElement) => {
        const mv = step.drawings.find((d) => d.elementId === b.holderId && d.type !== 'PASS' && d.type !== 'TEXT');
        const n = mv?.points.length ?? 0;
        return mv ? { x: mv.points[n - 2] as number, y: mv.points[n - 1] as number } : null;
      };
      let ball = elementAt(sx, sy, (e) => e.type === 'BALL') ?? balls.find((b) => b.holderId && elementAt(sx, sy, (e) => e.id === b.holderId));
      if (ball) {
        const end = holderEnd(ball);
        pts[0] = end ? end.x : ball.x;
        pts[1] = end ? end.y : ball.y;
      } else {
        ball = balls.find((b) => {
          const end = holderEnd(b);
          return end !== null && distM(field, end.x, end.y, sx, sy) <= ATTACH_M;
        });
        const end = ball ? holderEnd(ball) : null;
        if (end) {
          pts[0] = end.x;
          pts[1] = end.y;
        }
      }
      if (ball) elementId = ball.id;
      // fin de passe aimantée sur le receveur
      const ex = pts[pts.length - 2] as number;
      const ey = pts[pts.length - 1] as number;
      const receiver = elementAt(ex, ey, (e) => canHoldBall(e.type) && e.id !== ball?.holderId);
      if (receiver) {
        pts[pts.length - 2] = receiver.x;
        pts[pts.length - 1] = receiver.y;
      }
    } else {
      const owner = elementAt(sx, sy, (e) => canHoldBall(e.type) || e.type === 'CONE');
      if (owner) {
        elementId = owner.id;
        pts[0] = owner.x;
        pts[1] = owner.y;
      }
    }
    onChange((s) => {
      // un seul tracé de mouvement par élément et par étape : le nouveau remplace l'ancien
      let base = s;
      if (elementId) {
        const replaced = s.drawings.filter((d) => d.elementId === elementId && (type === 'PASS') === (d.type === 'PASS'));
        for (const d of replaced) base = removeDrawing(base, d.id);
      }
      return addDrawing(base, { type, points: pts, elementId, ...(penColor ? { color: penColor } : {}) });
    });
  };

  const onPointerDown = () => {
    if (!interactive) return;
    const p = fromPointer();
    if (!p) return;
    if (tool === 'select' || tool === 'erase') return;
    if (tool === 'TEXT') {
      let id = '';
      onChange((s) => {
        const res = addDrawing(s, { type: 'TEXT', points: [p.x, p.y], text: 'Annotation', ...(penColor ? { color: penColor } : {}) });
        id = res.drawings[res.drawings.length - 1]?.id ?? '';
        return res;
      });
      if (id) onSelect({ kind: 'drawing', id });
      onToolDone?.();
      return;
    }
    if (isLine(tool as DrawingType) && ['MOVE', 'PASS', 'DRIBBLE', 'RUN', 'SCREEN'].includes(tool)) {
      draftRef.current = [p.x, p.y];
      setDraft([p.x, p.y]);
      return;
    }
    place(tool as ElementType, p.x, p.y);
  };

  const onPointerMove = () => {
    const cur = draftRef.current;
    if (!cur) return;
    const p = fromPointer();
    if (!p) return;
    const lx = cur[cur.length - 2] as number;
    const ly = cur[cur.length - 1] as number;
    if (distM(field, lx, ly, p.x, p.y) < 0.12) return;
    const nextPts = [...cur, p.x, p.y];
    draftRef.current = nextPts;
    setDraft(nextPts);
  };

  const onPointerUp = () => {
    const cur = draftRef.current;
    draftRef.current = null;
    setDraft(null);
    if (cur && cur.length >= 4) finishLine(tool as DrawingType, cur);
  };

  const clickElement = (id: string) => {
    if (!interactive) return;
    if (tool === 'erase') onChange((s) => removeElement(s, id));
    else if (tool === 'select') onSelect({ kind: 'element', id });
  };
  const clickDrawing = (id: string) => {
    if (!interactive) return;
    if (tool === 'erase') onChange((s) => removeDrawing(s, id));
    else if (tool === 'select') onSelect({ kind: 'drawing', id });
  };

  const endDrag = (id: string, x: number, y: number) => {
    setDrag(null);
    // position d'origine (l'élément affiché suit déjà le glisser)
    const e = step.elements.find((el) => el.id === id);
    if (!e) return;
    x = clamp01(x);
    y = clamp01(y);
    if (distM(field, e.x, e.y, x, y) < 0.02) return;
    onChange((s) => {
      const dx = x - e.x;
      const dy = y - e.y;
      let res = updateElement(s, e.id, { x, y });
      // le ballon suit son porteur ; le départ des tracés suit l'élément
      res = {
        ...res,
        elements: res.elements.map((b) => (b.type === 'BALL' && b.holderId === e.id ? { ...b, x: clamp01(b.x + dx), y: clamp01(b.y + dy) } : b)),
        drawings: res.drawings.map((d) => {
          const follows = d.elementId === e.id || (d.type === 'PASS' && res.elements.some((b) => b.id === d.elementId && b.holderId === e.id));
          if (!follows) return d;
          const pts = [...d.points];
          pts[0] = clamp01((pts[0] as number) + dx);
          pts[1] = clamp01((pts[1] as number) + dy);
          return { ...d, points: pts };
        }),
      };
      if (e.type === 'BALL') {
        const holder = res.elements.find((h) => canHoldBall(h.type) && distM(field, h.x, h.y, x, y) <= ATTACH_M);
        res = updateElement(res, e.id, { holderId: holder?.id });
      }
      return res;
    });
  };

  // ---- Rendu
  const court = useMemo(() => courtShapes(field), [field]);
  const lineW = Math.max(1.5, 0.06 * scale);
  const playerR = r(R.player, 11);
  const draggable = interactive && tool === 'select';

  const renderDrawing = (d: TacticDrawing) => {
    const selected = selection?.kind === 'drawing' && selection.id === d.id;
    const color = d.color ?? pal.ink;
    if (d.type === 'TEXT') {
      return (
        <Label key={d.id} x={px(d.points[0] as number)} y={py(d.points[1] as number)} {...(interactive ? { onClick: () => clickDrawing(d.id), onTap: () => clickDrawing(d.id) } : {})}
          draggable={draggable}
          onDragEnd={(ev) => {
            const x = clamp01(((ev.target.x() - ox) / scale + win.x0) / field.lengthM);
            const y = clamp01(((ev.target.y() - oy) / scale + win.y0) / field.widthM);
            onChange((s) => ({ ...s, drawings: s.drawings.map((q) => (q.id === d.id ? { ...q, points: [x, y] } : q)) }));
          }}>
          <Tag fill="rgba(255,255,255,0.92)" stroke={selected ? COLORS.select : color} strokeWidth={selected ? 2.5 : 1} cornerRadius={4} />
          <Text text={d.text ?? ''} fontSize={Math.max(12, 0.5 * scale)} fontStyle="bold" fill={color} padding={5} fontFamily="Inter, system-ui, sans-serif" />
        </Label>
      );
    }
    const dense = denseOf(d.points, field);
    const total = lengthM(dense, field);
    const owner = d.elementId ? step.elements.find((e) => e.id === d.elementId) : undefined;
    const startM = owner && owner.type !== 'BALL' ? R.player + 0.05 : owner?.type === 'BALL' ? R.ball + 0.05 : 0;
    const u0 = total > 0 ? Math.min(0.4, startM / total) : 0;
    const progress = shown.reveal[d.id] ?? 1;
    const parts: { pts: number[]; opacity: number }[] = animating
      ? [{ pts: subPath(dense, u0, 1, field), opacity: 0.22 }, ...(progress > u0 ? [{ pts: subPath(dense, u0, progress, field), opacity: 1 }] : [])]
      : [{ pts: subPath(dense, u0, 1, field), opacity: 1 }];
    const w = Math.max(2, 0.09 * scale) * (selected ? 1.6 : 1);
    const head = Math.max(8, 0.38 * scale);
    return (
      <Group key={d.id} {...(interactive ? { onClick: () => clickDrawing(d.id), onTap: () => clickDrawing(d.id) } : {})}>
        {selected && <Line points={toPx(subPath(dense, u0, 1, field))} stroke={COLORS.select} strokeWidth={w + 6} opacity={0.45} lineCap="round" lineJoin="round" listening={false} />}
        {parts.map((part, i) => {
          const common = { stroke: color, fill: color, strokeWidth: w, opacity: part.opacity, lineCap: 'round' as const, lineJoin: 'round' as const, hitStrokeWidth: 18, perfectDrawEnabled: false };
          const full = i === 0 && part.opacity === 1;
          const isEnd = !animating || i === parts.length - 1;
          if (d.type === 'SCREEN') {
            const bar = screenBar(part.pts, field);
            return (
              <Group key={i}>
                <Line points={toPx(part.pts)} {...common} />
                {(full || (animating && progress >= 1)) && bar.length === 4 && <Line points={toPx(bar)} {...common} strokeWidth={w * 1.4} />}
              </Group>
            );
          }
          const pts = d.type === 'DRIBBLE' ? zigzag(part.pts, field) : part.pts;
          const dash = d.type === 'PASS' ? [0.35 * scale, 0.25 * scale] : d.type === 'RUN' ? [0.04 * scale, 0.22 * scale] : [];
          return <Arrow key={i} points={toPx(pts)} dash={dash} pointerLength={isEnd ? head : 0} pointerWidth={isEnd ? head * 0.9 : 0} {...common} />;
        })}
      </Group>
    );
  };

  const renderElement = (e: TacticElement) => {
    const selected = selection?.kind === 'element' && selection.id === e.id;
    // Gestionnaires seulement si le terrain est modifiable : en lecture, react-konva n'a pas à les
    // détacher et rattacher à chaque image (ils seraient de toute façon sans effet).
    const common = !interactive ? { x: px(e.x), y: py(e.y) } : {
      x: px(e.x),
      y: py(e.y),
      draggable: draggable && !(drag && drag.id !== e.id),
      onClick: () => clickElement(e.id),
      onTap: () => clickElement(e.id),
      onDragStart: () => onSelect({ kind: 'element', id: e.id }),
      onDragMove: (ev: Konva.KonvaEventObject<DragEvent>) =>
        setDrag({ id: e.id, x: clamp01(((ev.target.x() - ox) / scale + win.x0) / field.lengthM), y: clamp01(((ev.target.y() - oy) / scale + win.y0) / field.widthM) }),
      onDragEnd: (ev: Konva.KonvaEventObject<DragEvent>) =>
        endDrag(e.id, ((ev.target.x() - ox) / scale + win.x0) / field.lengthM, ((ev.target.y() - oy) / scale + win.y0) / field.widthM),
    };
    const ring = selected ? { stroke: COLORS.select, strokeWidth: 3.5 } : {};
    if (isZone(e.type)) {
      const w = (e.w ?? 0.05) * field.lengthM * scale;
      const h = (e.h ?? 0.1) * field.widthM * scale;
      const c = e.color ?? COLORS.zones[e.type] ?? '#ffffff';
      return (
        <Group key={e.id} {...common}>
          <Rect x={-w / 2} y={-h / 2} width={w} height={h} fill={c} opacity={0.3} cornerRadius={Math.min(w, h) * 0.15} />
          <Rect x={-w / 2} y={-h / 2} width={w} height={h} stroke={selected ? COLORS.select : c} strokeWidth={selected ? 3 : 2} dash={[8, 6]} cornerRadius={Math.min(w, h) * 0.15} />
        </Group>
      );
    }
    if (e.type === 'BALL') {
      const br = r(R.ball, 6);
      return (
        <Group key={e.id} {...common}>
          <Ellipse radiusX={br} radiusY={br * 0.95} x={br * 0.2} y={br * 0.3} fill="#000" opacity={pal.shadow} listening={false} />
          <Circle radius={br} fillRadialGradientStartPoint={{ x: -br * 0.35, y: -br * 0.4 }} fillRadialGradientStartRadius={0}
            fillRadialGradientEndPoint={{ x: 0, y: 0 }} fillRadialGradientEndRadius={br * 1.05}
            fillRadialGradientColorStops={[0, '#ffa15e', 0.6, e.color ?? COLORS.ball, 1, '#8a3307']} stroke={COLORS.ink} strokeWidth={1.2} {...(selected ? ring : {})} />
          <Line points={[-br, 0, br, 0]} stroke={COLORS.ink} strokeWidth={1} listening={false} />
          <Line points={[0, -br, 0, br]} stroke={COLORS.ink} strokeWidth={1} listening={false} />
        </Group>
      );
    }
    if (e.type === 'CONE') {
      return (
        <Group key={e.id} {...common}>
          <RegularPolygon sides={3} radius={r(R.cone, 9)} fill={e.color ?? COLORS.cone} stroke={selected ? COLORS.select : COLORS.ink} strokeWidth={selected ? 3 : 1.5} />
        </Group>
      );
    }
    const fill = e.color ?? (e.type === 'OPPONENT' ? pal.opponent : pal.team);
    const label = e.label ?? '';
    const sh = magnetShades(fill);
    return (
      <Group key={e.id} {...common}>
        {/* Aimant : ombre portée décalée (sans flou, NF-01), dôme en dégradé radial, liseré et reflet */}
        <Ellipse radiusX={playerR * 1.04} radiusY={playerR * 0.98} x={playerR * 0.14} y={playerR * 0.24} fill="#000" opacity={pal.shadow} listening={false} perfectDrawEnabled={false} />
        <Circle radius={playerR} perfectDrawEnabled={false}
          fillRadialGradientStartPoint={{ x: -playerR * 0.35, y: -playerR * 0.4 }} fillRadialGradientStartRadius={0}
          fillRadialGradientEndPoint={{ x: 0, y: 0 }} fillRadialGradientEndRadius={playerR * 1.05}
          fillRadialGradientColorStops={[0, sh.light, 0.55, sh.base, 1, sh.dark]}
          stroke={selected ? COLORS.select : pal.rim} strokeWidth={selected ? 3.5 : Math.max(1, playerR * 0.08)} />
        <Ellipse radiusX={playerR * 0.42} radiusY={playerR * 0.22} x={-playerR * 0.3} y={-playerR * 0.45} rotation={-28} fill="#ffffff" opacity={0.35} listening={false} perfectDrawEnabled={false} />
        <Text text={label} width={playerR * 2} height={playerR * 2} x={-playerR} y={-playerR} align="center" verticalAlign="middle"
          fontSize={playerR * (label.length > 2 ? 0.72 : 0.98)} fontStyle="bold" fill={inkOn(fill)} fontFamily="Inter, system-ui, sans-serif" listening={false} />
      </Group>
    );
  };

  const order = (t: ElementType) => (isZone(t) ? 0 : t === 'CONE' ? 1 : t === 'BALL' ? 3 : 2);
  const elements = [...shown.elements].sort((a, b) => order(a.type) - order(b.type));
  const cursor = !interactive ? 'default' : tool === 'select' ? 'default' : tool === 'erase' ? 'not-allowed' : 'crosshair';

  return (
    <div ref={box} className="absolute inset-0 touch-none select-none" style={{ cursor }}>
      <Stage ref={stageRef} width={size.w} height={size.h} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
        onPointerLeave={onPointerUp}
        onClick={(ev) => { if (ev.target === ev.target.getStage() || ev.target.name() === 'floor') onSelect(null); }}
        onTap={(ev) => { if (ev.target === ev.target.getStage() || ev.target.name() === 'floor') onSelect(null); }}>
        <Layer listening={false}>
          <Rect width={size.w} height={size.h} fill={pal.surround} />
        </Layer>
        <CourtLayer court={court} lengthM={field.lengthM} widthM={field.widthM} x0={win.x0} y0={win.y0} w={win.w} h={win.h} ox={ox} oy={oy} scale={scale} lineW={lineW}
          floor={pal.floor} lines={pal.lines} paint={pal.paint} wood={parquet} />
        {/* Pendant la lecture, rien n'est cliquable : Konva ne redessine pas la carte de détection des clics */}
        <Layer listening={interactive} clipX={mx(win.x0)} clipY={my(win.y0)} clipWidth={win.w * scale} clipHeight={win.h * scale}>
          {elements.filter((e) => isZone(e.type)).map(renderElement)}
          {step.drawings.map(renderDrawing)}
          {elements.filter((e) => !isZone(e.type)).map(renderElement)}
          {draft && draft.length >= 4 && (
            <Line points={toPx(draft)} stroke={COLORS.select} strokeWidth={Math.max(2, 0.09 * scale)} dash={[6, 6]} lineCap="round" lineJoin="round" listening={false} />
          )}
        </Layer>
      </Stage>
    </div>
  );
}

/**
 * Terrain : immobile pendant la lecture. Composant mémorisé à props primitives, pour que Konva ne repeigne pas
 * ses dizaines de tracés à chaque image (NF-01 : 60 i/s avec 30 éléments animés).
 */
const CourtLayer = memo(function CourtLayer({ court, lengthM, widthM, x0, y0, w, h, ox, oy, scale, lineW, floor, lines, paint, wood }: {
  court: CourtShape[]; lengthM: number; widthM: number; x0: number; y0: number; w: number; h: number; ox: number; oy: number; scale: number; lineW: number;
  floor: string; lines: string; paint: string; wood: HTMLImageElement | null;
}) {
  // Lames d'environ 25 cm à l'écran : la texture (lames de 24 px) est mise à l'échelle du terrain
  const woodScale = (0.25 * scale) / 24;
  const mx = (m: number) => ox + (m - x0) * scale;
  const my = (m: number) => oy + (m - y0) * scale;
  return (
    <Layer clipX={mx(x0)} clipY={my(y0)} clipWidth={w * scale} clipHeight={h * scale}>
      <Rect name="floor" x={mx(0)} y={my(0)} width={lengthM * scale} height={widthM * scale} fill={floor}
        {...(wood ? { fillPriority: 'pattern', fillPatternImage: wood, fillPatternScale: { x: woodScale, y: woodScale }, fillPatternRepeat: 'repeat' } : {})} />
      {court.map((s, i) => {
        if (s.kind === 'rect') return <Rect key={i} x={mx(s.x)} y={my(s.y)} width={s.w * scale} height={s.h * scale} stroke={lines} strokeWidth={lineW} fill={s.fill ? paint : ''} listening={false} perfectDrawEnabled={false} />;
        if (s.kind === 'circle') return <Circle key={i} x={mx(s.x)} y={my(s.y)} radius={s.r * scale} stroke={lines} strokeWidth={lineW} listening={false} perfectDrawEnabled={false} />;
        return <Line key={i} points={s.points.map((v, j) => (j % 2 === 0 ? mx(v) : my(v)))} stroke={lines} strokeWidth={lineW} dash={s.dash ? [lineW * 3, lineW * 3] : []} listening={false} perfectDrawEnabled={false} />;
      })}
    </Layer>
  );
});
