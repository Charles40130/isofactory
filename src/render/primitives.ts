import { project, shadeColor, hexToRgba } from '../core/iso.ts';
import type { Vec2 } from '../core/types.ts';

export interface IsoBoxOptions {
  /** Couleur de base (appliquée à la face avant-gauche, éclairage standard) */
  baseColor: string;
  /** Couleur optionnelle forcée pour la face supérieure */
  topColor?: string;
  /** Couleur optionnelle forcée pour la face avant-gauche (Sud-Ouest : y = y1) */
  leftColor?: string;
  /** Couleur optionnelle forcée pour la face avant-droite (Sud-Est : x = x1) */
  rightColor?: string;
  /** Couleur du contour géométrique */
  strokeColor?: string;
  /** Épaisseur du contour (en pixels monde) */
  lineWidth?: number;
}

/**
 * Trace un polygone fermé à partir d'une liste de sommets projetés.
 */
export function fillAndStrokePolygon(
  ctx: CanvasRenderingContext2D,
  points: Vec2[],
  fillStyle: string,
  strokeStyle?: string,
  lineWidth: number = 1
): void {
  if (points.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    ctx.lineTo(points[i].x, points[i].y);
  }
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();

  if (strokeStyle && lineWidth > 0) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

/**
 * Dessine un pavé 3D isométrique complet (3 faces visibles éclairées façon maquette/diorama)
 * défini dans l'espace grille continu :
 *   x in [x0, x1], y in [y0, y1], z in [z0, z1]
 *
 * Orientation des faces visibles (caméra regardant depuis Sud-Est/Sud-Ouest vers le Nord) :
 * - Face supérieure   : z = z1 (la plus lumineuse, lumière zénithale Nord-Ouest)
 * - Face avant-gauche : y = y1 (éclairage intermédiaire, normale Sud-Ouest)
 * - Face avant-droite : x = x1 (ombre propre douce, normale Sud-Est)
 */
export function drawIsoBox(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  options: IsoBoxOptions
): void {
  const {
    baseColor,
    topColor = shadeColor(baseColor, 0.24),
    leftColor = baseColor,
    rightColor = shadeColor(baseColor, -0.22),
    strokeColor = shadeColor(baseColor, -0.42),
    lineWidth = 1,
  } = options;

  // Face avant-gauche (y = y1, x de x0 à x1, z de z0 à z1)
  const leftFace: Vec2[] = [
    project(x0, y1, z0),
    project(x1, y1, z0),
    project(x1, y1, z1),
    project(x0, y1, z1),
  ];
  fillAndStrokePolygon(ctx, leftFace, leftColor, strokeColor, lineWidth);

  // Face avant-droite (x = x1, y de y0 à y1, z de z0 à z1)
  const rightFace: Vec2[] = [
    project(x1, y1, z0),
    project(x1, y0, z0),
    project(x1, y0, z1),
    project(x1, y1, z1),
  ];
  fillAndStrokePolygon(ctx, rightFace, rightColor, strokeColor, lineWidth);

  // Face supérieure (z = z1)
  const topFace: Vec2[] = [
    project(x0, y0, z1),
    project(x1, y0, z1),
    project(x1, y1, z1),
    project(x0, y1, z1),
  ];
  fillAndStrokePolygon(ctx, topFace, topColor, strokeColor, lineWidth);
}

/**
 * Dessine un losange plat sur un niveau `z` donné (ex. surface de tuile, ombre, sélection).
 */
export function drawIsoTileQuad(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  z: number,
  fillStyle: string,
  strokeStyle?: string,
  lineWidth: number = 1
): void {
  const quad: Vec2[] = [
    project(x0, y0, z),
    project(x1, y0, z),
    project(x1, y1, z),
    project(x0, y1, z),
  ];
  fillAndStrokePolygon(ctx, quad, fillStyle, strokeStyle, lineWidth);
}

/**
 * Dessine une ombre portée douce sous l'ensemble du plateau diorama pour lui donner un effet flottant.
 */
export function drawBoardDropShadow(
  ctx: CanvasRenderingContext2D,
  gridWidth: number,
  gridHeight: number,
  zBottom: number
): void {
  const shadowZ = zBottom - 0.35;
  const pad = 0.18;

  ctx.save();
  ctx.filter = 'blur(14px)';
  drawIsoTileQuad(
    ctx,
    -pad + 0.12,
    -pad + 0.12,
    gridWidth + pad + 0.12,
    gridHeight + pad + 0.12,
    shadowZ,
    hexToRgba('#060b16', 0.55)
  );
  ctx.restore();
}
