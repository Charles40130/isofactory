import { hexToRgba, project, shadeColor } from '../core/iso.ts';
import type { CubeItem, Direction, Entity, EntityKind, Vec2 } from '../core/types.ts';
import { DIR_VECTORS } from '../sim/entities.ts';
import { drawIsoBox, drawIsoTileQuad, fillAndStrokePolygon } from './primitives.ts';

/** Hauteur de la surface supérieure d'un tapis roulant (en unités Z) */
export const BELT_TOP_Z = 0.14;

/**
 * Transforme des coordonnées locales `(u, v)` centrées dans `[-0.5, 0.5]` sur une tuile `(gx, gy)`
 * selon l'orientation `dir` :
 * - `u` : axe longitudinal dans le sens du flux (`-0.5` = arrière/entrée, `+0.5` = avant/sortie)
 * - `v` : axe transversal (`-0.5` = gauche, `+0.5` = droite)
 */
export function localToGrid(
  gx: number,
  gy: number,
  u: number,
  v: number,
  dir: Direction
): { x: number; y: number } {
  const cx = gx + 0.5;
  const cy = gy + 0.5;
  const { dx, dy } = DIR_VECTORS[dir];
  // Vecteur perpendiculaire à droite dans le plan grille : (-dy, dx)
  const px = -dy;
  const py = dx;
  return {
    x: cx + u * dx + v * px,
    y: cy + u * dy + v * py,
  };
}

/**
 * Dessine un polygone plat orienté sur la face horizontale `z` à partir de sommets locaux `(u, v)`.
 */
function drawOrientedQuad(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  z: number,
  dir: Direction,
  uvPoints: Array<[number, number]>,
  fillStyle: string,
  strokeStyle?: string,
  lineWidth: number = 0.8
): void {
  const pts: Vec2[] = uvPoints.map(([u, v]) => {
    const g = localToGrid(gx, gy, u, v, dir);
    return project(g.x, g.y, z);
  });
  fillAndStrokePolygon(ctx, pts, fillStyle, strokeStyle, lineWidth);
}

/**
 * Dessine une flèche directionnelle plate à la hauteur `z` orientée selon `dir`.
 */
export function drawDirectionChevron(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  z: number,
  dir: Direction,
  offsetU: number,
  scale: number,
  color: string
): void {
  const s = scale;
  const o = offsetU;
  // Chevron en forme de flèche pointant vers +u
  const chevron: Array<[number, number]> = [
    [o - 0.12 * s, -0.18 * s],
    [o + 0.04 * s, -0.18 * s],
    [o + 0.2 * s, 0],
    [o + 0.04 * s, 0.18 * s],
    [o - 0.12 * s, 0.18 * s],
    [o + 0.04 * s, 0],
  ];
  drawOrientedQuad(ctx, gx, gy, z, dir, chevron, color);
}

/**
 * Dessine un Tapis roulant (Conveyor) isométrique avec rails latéraux et chevrons animés.
 */
export function drawConveyor(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  gz: number,
  dir: Direction,
  tickAlpha: number,
  alpha: number = 1
): void {
  ctx.save();
  ctx.globalAlpha = alpha;

  const z0 = gz;
  const zBelt = gz + BELT_TOP_Z;

  // Châssis métallique du tapis
  drawIsoBox(ctx, gx + 0.06, gy + 0.06, z0, gx + 0.94, gy + 0.94, zBelt, {
    baseColor: '#475569',
    topColor: '#334155',
    leftColor: '#3b495e',
    rightColor: '#263142',
    strokeColor: '#1e293b',
    lineWidth: 0.9,
  });

  // Bande de roulement centrale sombre
  drawOrientedQuad(
    ctx,
    gx,
    gy,
    zBelt + 0.004,
    dir,
    [
      [-0.46, -0.31],
      [0.46, -0.31],
      [0.46, 0.31],
      [-0.46, 0.31],
    ],
    '#1e293b',
    '#0f172a',
    0.7
  );

  // Rails de guidage latéraux (acier clair bleuté)
  const railColor = '#94a3b8';
  const railStroke = '#475569';
  drawOrientedQuad(
    ctx,
    gx,
    gy,
    zBelt + 0.012,
    dir,
    [
      [-0.45, -0.4],
      [0.45, -0.4],
      [0.45, -0.32],
      [-0.45, -0.32],
    ],
    railColor,
    railStroke,
    0.6
  );
  drawOrientedQuad(
    ctx,
    gx,
    gy,
    zBelt + 0.012,
    dir,
    [
      [-0.45, 0.32],
      [0.45, 0.32],
      [0.45, 0.4],
      [-0.45, 0.4],
    ],
    railColor,
    railStroke,
    0.6
  );

  // 2 chevrons lumineux qui défilent en continu avec tickAlpha dans la direction du flux
  for (let i = 0; i < 2; i++) {
    const phase = (tickAlpha + i * 0.5) % 1;
    const u = -0.32 + phase * 0.64;
    // Fondu doux aux extrémités du tapis
    const edgeFade = Math.sin(phase * Math.PI);
    drawDirectionChevron(
      ctx,
      gx,
      gy,
      zBelt + 0.015,
      dir,
      u,
      0.85,
      hexToRgba('#38bdf8', 0.35 + 0.55 * edgeFade)
    );
  }

  ctx.restore();
}

/**
 * Dessine un Distributeur (Source) : bloc industriel bleu/cyan avec bouche de sortie orientée.
 */
export function drawSource(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  gz: number,
  dir: Direction,
  alpha: number = 1
): void {
  ctx.save();
  ctx.globalAlpha = alpha;

  const z0 = gz;

  // Ombre au sol
  drawIsoTileQuad(
    ctx,
    gx + 0.06,
    gy + 0.06,
    gx + 0.96,
    gy + 0.96,
    z0 + 0.003,
    'rgba(15, 23, 42, 0.32)'
  );

  // Socle lourd
  drawIsoBox(ctx, gx + 0.08, gy + 0.08, z0, gx + 0.92, gy + 0.92, z0 + 0.16, {
    baseColor: '#334155',
    strokeColor: '#0f172a',
    lineWidth: 0.9,
  });

  // Rampe / bouche d'éjection orientée vers la case cible
  const outCenter = localToGrid(gx, gy, 0.34, 0, dir);
  drawIsoBox(
    ctx,
    outCenter.x - 0.17,
    outCenter.y - 0.17,
    z0 + 0.08,
    outCenter.x + 0.17,
    outCenter.y + 0.17,
    z0 + 0.34,
    {
      baseColor: '#0284c7',
      topColor: '#38bdf8',
      strokeColor: '#0c4a6e',
      lineWidth: 0.9,
    }
  );

  // Corps principal du Distributeur
  drawIsoBox(ctx, gx + 0.14, gy + 0.14, z0 + 0.16, gx + 0.86, gy + 0.86, z0 + 0.72, {
    baseColor: '#0ea5e9',
    topColor: '#7dd3fc',
    leftColor: '#0ea5e9',
    rightColor: '#0369a1',
    strokeColor: '#0c4a6e',
    lineWidth: 1,
  });

  // Trémie / capot supérieur + flèche directionnelle claire sur le toit
  drawIsoBox(ctx, gx + 0.26, gy + 0.26, z0 + 0.72, gx + 0.74, gy + 0.74, z0 + 0.84, {
    baseColor: '#1e293b',
    topColor: '#334155',
    strokeColor: '#0f172a',
    lineWidth: 0.85,
  });

  drawDirectionChevron(ctx, gx, gy, z0 + 0.85, dir, 0.02, 0.95, '#fef08a');

  ctx.restore();
}

/**
 * Dessine un Collecteur (Vendeur) : trémie émeraude/dorée absorbant les cubes avec indicateur $.
 */
export function drawCollector(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  gz: number,
  timeSec: number,
  alpha: number = 1
): void {
  ctx.save();
  ctx.globalAlpha = alpha;

  const z0 = gz;

  // Socle externe émeraude industriel
  drawIsoBox(ctx, gx + 0.06, gy + 0.06, z0, gx + 0.94, gy + 0.94, z0 + 0.28, {
    baseColor: '#10b981',
    topColor: '#34d399',
    leftColor: '#10b981',
    rightColor: '#047857',
    strokeColor: '#064e3b',
    lineWidth: 1,
  });

  // Rebord doré du puits de collecte
  drawIsoBox(ctx, gx + 0.15, gy + 0.15, z0 + 0.28, gx + 0.85, gy + 0.85, z0 + 0.35, {
    baseColor: '#f59e0b',
    topColor: '#fcd34d',
    leftColor: '#f59e0b',
    rightColor: '#b45309',
    strokeColor: '#78350f',
    lineWidth: 0.85,
  });

  // Puits sombre absorbant au centre avec léger halo pulsant
  const glow = 0.22 + 0.12 * Math.sin(timeSec * 4);
  drawIsoTileQuad(
    ctx,
    gx + 0.24,
    gy + 0.24,
    gx + 0.76,
    gy + 0.76,
    z0 + 0.355,
    '#06281e',
    '#047857',
    0.8
  );
  drawIsoTileQuad(
    ctx,
    gx + 0.31,
    gy + 0.31,
    gx + 0.69,
    gy + 0.69,
    z0 + 0.36,
    hexToRgba('#34d399', glow)
  );

  // Petit symbole '$' sur le centre du puits
  const center = project(gx + 0.5, gy + 0.5, z0 + 0.37);
  ctx.font = '800 13px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fde68a';
  ctx.fillText('$', center.x, center.y);

  ctx.restore();
}

/**
 * Dispatcher générique pour dessiner n'importe quelle entité (ou son aperçu fantôme avant pose).
 */
export function drawEntityModel(
  ctx: CanvasRenderingContext2D,
  kind: EntityKind,
  gx: number,
  gy: number,
  gz: number,
  dir: Direction,
  tickAlpha: number,
  timeSec: number,
  alpha: number = 1
): void {
  switch (kind) {
    case 'source':
      drawSource(ctx, gx, gy, gz, dir, alpha);
      break;
    case 'conveyor':
      drawConveyor(ctx, gx, gy, gz, dir, tickAlpha, alpha);
      break;
    case 'collector':
      drawCollector(ctx, gx, gy, gz, timeSec, alpha);
      break;
  }
}

/**
 * Dessine un Cube de production interpolé à ses coordonnées continues `(wx, wy, wz)`.
 */
export function drawCubeItem(
  ctx: CanvasRenderingContext2D,
  item: CubeItem,
  wx: number,
  wy: number,
  wz: number,
  scaleFactor: number = 1
): void {
  const half = 0.17 * scaleFactor;
  const height = 0.34 * item.heightScale * scaleFactor;
  const cx = wx + 0.5;
  const cy = wy + 0.5;
  const baseZ = wz + BELT_TOP_Z + 0.015;

  // Ombre portée douce du cube sur le tapis
  drawIsoTileQuad(
    ctx,
    cx - half * 1.08,
    cy - half * 1.08,
    cx + half * 1.08,
    cy + half * 1.08,
    baseZ - 0.008,
    'rgba(15, 23, 42, 0.35)'
  );

  // Pavé 3D éclairé du cube
  drawIsoBox(ctx, cx - half, cy - half, baseZ, cx + half, cy + half, baseZ + height, {
    baseColor: item.color,
    topColor: shadeColor(item.color, 0.22),
    leftColor: shadeColor(item.color, -0.05),
    rightColor: shadeColor(item.color, -0.24),
    strokeColor: shadeColor(item.color, -0.48),
    lineWidth: 0.95,
  });
}

export function getEntityDisplayLabel(entity: Entity): string {
  switch (entity.kind) {
    case 'source':
      return 'Distributeur';
    case 'conveyor':
      return 'Tapis roulant';
    case 'collector':
      return 'Collecteur';
  }
}
