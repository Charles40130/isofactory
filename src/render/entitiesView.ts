import { hexToRgba, project, shadeColor } from '../core/iso.ts';
import type { CubeItem, Direction, Entity, EntityKind, Vec2 } from '../core/types.ts';
import { DIR_VECTORS } from '../sim/entities.ts';
import { drawIsoBox, drawIsoTileQuad, fillAndStrokePolygon } from './primitives.ts';

/** Hauteur de la surface supérieure d'un tapis roulant (en unités Z) */
export const BELT_TOP_Z = 0.14;

/** Connexions visuelles d'un tapis avec ses voisins directs */
export interface ConveyorConnections {
  hasBackInput: boolean;
  hasFrontOutput: boolean;
  hasLeftInput: boolean;
  hasRightInput: boolean;
}

const DEFAULT_CONNECTIONS: ConveyorConnections = {
  hasBackInput: false,
  hasFrontOutput: false,
  hasLeftInput: false,
  hasRightInput: false,
};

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
  const px = -dy;
  const py = dx;
  return {
    x: cx + u * dx + v * px,
    y: cy + u * dy + v * py,
  };
}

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

function drawOriented3DQuad(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  dir: Direction,
  uvzPoints: Array<[number, number, number]>,
  fillStyle: string,
  strokeStyle?: string,
  lineWidth: number = 0.8
): void {
  const pts: Vec2[] = uvzPoints.map(([u, v, z]) => {
    const g = localToGrid(gx, gy, u, v, dir);
    return project(g.x, g.y, z);
  });
  fillAndStrokePolygon(ctx, pts, fillStyle, strokeStyle, lineWidth);
}

function drawLocalBox(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  dir: Direction,
  u0: number,
  v0: number,
  z0: number,
  u1: number,
  v1: number,
  z1: number,
  baseColor: string,
  topColor?: string,
  strokeColor?: string
): void {
  const pA = localToGrid(gx, gy, u0, v0, dir);
  const pB = localToGrid(gx, gy, u1, v1, dir);
  drawIsoBox(
    ctx,
    Math.min(pA.x, pB.x),
    Math.min(pA.y, pB.y),
    z0,
    Math.max(pA.x, pB.x),
    Math.max(pA.y, pB.y),
    z1,
    {
      baseColor,
      topColor,
      strokeColor,
      lineWidth: 0.85,
    }
  );
}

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
  const chevron: Array<[number, number]> = [
    [o - 0.11 * s, -0.17 * s],
    [o + 0.04 * s, -0.17 * s],
    [o + 0.19 * s, 0],
    [o + 0.04 * s, 0.17 * s],
    [o - 0.11 * s, 0.17 * s],
    [o + 0.04 * s, 0],
  ];
  drawOrientedQuad(ctx, gx, gy, z, dir, chevron, color);
}

/**
 * Dessine un Tapis roulant (Conveyor) isométrique sans couture avec ses voisins.
 */
export function drawConveyor(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  gz: number,
  dir: Direction,
  tickAlpha: number,
  alpha: number = 1,
  conn: ConveyorConnections = DEFAULT_CONNECTIONS
): void {
  ctx.save();
  ctx.globalAlpha = alpha;

  const z0 = gz;
  const zBelt = gz + BELT_TOP_Z;

  const uMin = conn.hasBackInput ? -0.502 : -0.44;
  const uMax = conn.hasFrontOutput ? 0.502 : 0.44;

  const c1 = localToGrid(gx, gy, uMin, -0.44, dir);
  const c2 = localToGrid(gx, gy, uMax, 0.44, dir);
  drawIsoBox(
    ctx,
    Math.min(c1.x, c2.x),
    Math.min(c1.y, c2.y),
    z0,
    Math.max(c1.x, c2.x),
    Math.max(c1.y, c2.y),
    zBelt,
    {
      baseColor: '#475569',
      topColor: '#334155',
      leftColor: '#3b495e',
      rightColor: '#263142',
      strokeColor: '#1e293b',
      lineWidth: 0.75,
    }
  );

  if (conn.hasLeftInput) {
    const s1 = localToGrid(gx, gy, -0.44, -0.502, dir);
    const s2 = localToGrid(gx, gy, 0.44, -0.3, dir);
    drawIsoBox(
      ctx,
      Math.min(s1.x, s2.x),
      Math.min(s1.y, s2.y),
      z0,
      Math.max(s1.x, s2.x),
      Math.max(s1.y, s2.y),
      zBelt,
      {
        baseColor: '#475569',
        topColor: '#334155',
        strokeColor: '#1e293b',
        lineWidth: 0.6,
      }
    );
  }
  if (conn.hasRightInput) {
    const s1 = localToGrid(gx, gy, -0.44, 0.3, dir);
    const s2 = localToGrid(gx, gy, 0.44, 0.502, dir);
    drawIsoBox(
      ctx,
      Math.min(s1.x, s2.x),
      Math.min(s1.y, s2.y),
      z0,
      Math.max(s1.x, s2.x),
      Math.max(s1.y, s2.y),
      zBelt,
      {
        baseColor: '#475569',
        topColor: '#334155',
        strokeColor: '#1e293b',
        lineWidth: 0.6,
      }
    );
  }

  drawOrientedQuad(
    ctx,
    gx,
    gy,
    zBelt + 0.004,
    dir,
    [
      [uMin, -0.31],
      [uMax, -0.31],
      [uMax, 0.31],
      [uMin, 0.31],
    ],
    '#1e293b'
  );

  if (conn.hasLeftInput) {
    drawOrientedQuad(
      ctx,
      gx,
      gy,
      zBelt + 0.004,
      dir,
      [
        [-0.31, -0.505],
        [0.31, -0.505],
        [0.31, 0],
        [-0.31, 0],
      ],
      '#1e293b'
    );
  }
  if (conn.hasRightInput) {
    drawOrientedQuad(
      ctx,
      gx,
      gy,
      zBelt + 0.004,
      dir,
      [
        [-0.31, 0],
        [0.31, 0],
        [0.31, 0.505],
        [-0.31, 0.505],
      ],
      '#1e293b'
    );
  }

  const railColor = '#94a3b8';
  const railStroke = '#475569';

  if (!conn.hasLeftInput) {
    drawOrientedQuad(
      ctx,
      gx,
      gy,
      zBelt + 0.012,
      dir,
      [
        [uMin, -0.4],
        [uMax, -0.4],
        [uMax, -0.32],
        [uMin, -0.32],
      ],
      railColor,
      railStroke,
      0.55
    );
  } else {
    if (uMin < -0.32) {
      drawOrientedQuad(
        ctx,
        gx,
        gy,
        zBelt + 0.012,
        dir,
        [
          [uMin, -0.4],
          [-0.32, -0.4],
          [-0.32, -0.32],
          [uMin, -0.32],
        ],
        railColor,
        railStroke,
        0.55
      );
    }
    if (uMax > 0.32) {
      drawOrientedQuad(
        ctx,
        gx,
        gy,
        zBelt + 0.012,
        dir,
        [
          [0.32, -0.4],
          [uMax, -0.4],
          [uMax, -0.32],
          [0.32, -0.32],
        ],
        railColor,
        railStroke,
        0.55
      );
    }
  }

  if (!conn.hasRightInput) {
    drawOrientedQuad(
      ctx,
      gx,
      gy,
      zBelt + 0.012,
      dir,
      [
        [uMin, 0.32],
        [uMax, 0.32],
        [uMax, 0.4],
        [uMin, 0.4],
      ],
      railColor,
      railStroke,
      0.55
    );
  } else {
    if (uMin < -0.32) {
      drawOrientedQuad(
        ctx,
        gx,
        gy,
        zBelt + 0.012,
        dir,
        [
          [uMin, 0.32],
          [-0.32, 0.32],
          [-0.32, 0.4],
          [uMin, 0.4],
        ],
        railColor,
        railStroke,
        0.55
      );
    }
    if (uMax > 0.32) {
      drawOrientedQuad(
        ctx,
        gx,
        gy,
        zBelt + 0.012,
        dir,
        [
          [0.32, 0.32],
          [uMax, 0.32],
          [uMax, 0.4],
          [0.32, 0.4],
        ],
        railColor,
        railStroke,
        0.55
      );
    }
  }

  for (let i = 0; i < 2; i++) {
    const phase = (tickAlpha + i * 0.5) % 1;
    const u = -0.42 + phase * 0.84;
    const edgeFade = Math.sin(phase * Math.PI);
    drawDirectionChevron(
      ctx,
      gx,
      gy,
      zBelt + 0.013,
      dir,
      u,
      0.82,
      hexToRgba('#38bdf8', 0.3 + 0.55 * edgeFade)
    );
  }

  ctx.restore();
}

/**
 * Dessine l'**Échangeur Croisé 1×1 (`crossover`)** :
 * Bloc bas plat à 4 voies croisées (`+`) avec petit dôme central directionnel ambre/acier.
 * Zéro superposition encombrante, lecture immédiate des 2 axes orthogonaux !
 */
export function drawCrossoverFloor(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  gz: number,
  tickAlpha: number,
  alpha: number = 1
): void {
  ctx.save();
  ctx.globalAlpha = alpha;

  const zBelt = gz + BELT_TOP_Z;

  // Socle carré pleine tuile affleurant aux tapis adjacents
  drawIsoBox(ctx, gx + 0.02, gy + 0.02, gz, gx + 0.98, gy + 0.98, zBelt, {
    baseColor: '#475569',
    topColor: '#334155',
    strokeColor: '#1e293b',
    lineWidth: 0.8,
  });

  // Deux bandes roulantes en croix '+' allant d'un bord à l'autre de la case
  drawOrientedQuad(
    ctx,
    gx,
    gy,
    zBelt + 0.004,
    0,
    [
      [-0.502, -0.3],
      [0.502, -0.3],
      [0.502, 0.3],
      [-0.502, 0.3],
    ],
    '#1e293b'
  );
  drawOrientedQuad(
    ctx,
    gx,
    gy,
    zBelt + 0.004,
    1,
    [
      [-0.502, -0.3],
      [0.502, -0.3],
      [0.502, 0.3],
      [-0.502, 0.3],
    ],
    '#1e293b'
  );

  // 4 plots d'angle biseautés ambrés qui guident les deux couloirs croisés
  const corners: Array<[number, number]> = [
    [0.03, 0.03],
    [0.81, 0.03],
    [0.03, 0.81],
    [0.81, 0.81],
  ];
  for (const [ox, oy] of corners) {
    drawIsoBox(ctx, gx + ox, gy + oy, zBelt, gx + ox + 0.16, gy + oy + 0.16, zBelt + 0.07, {
      baseColor: '#f59e0b',
      topColor: '#fde68a',
      strokeColor: '#78350f',
      lineWidth: 0.7,
    });
  }

  // Petit croisillon lumineux animé sur la plaque centrale d'aiguillage
  const pulse = 0.45 + 0.35 * Math.sin(tickAlpha * Math.PI * 2);
  drawIsoTileQuad(
    ctx,
    gx + 0.35,
    gy + 0.35,
    gx + 0.65,
    gy + 0.65,
    zBelt + 0.01,
    '#0f172a',
    hexToRgba('#fbbf24', pulse),
    1.2
  );

  // Petits repères croisés sur les 2 axes
  for (const d of [0, 1, 2, 3] as Direction[]) {
    drawDirectionChevron(
      ctx,
      gx,
      gy,
      zBelt + 0.012,
      d,
      0.32,
      0.48,
      hexToRgba('#fbbf24', 0.72)
    );
  }

  ctx.restore();
}

/**
 * Dessine le **Répartiteur (`splitter`)** :
 * Socle en T/croix à profil bas avec module d'aiguillage ambre/teal au centre et flèches vers les 3 sorties (Gauche / Avant / Droite).
 */
export function drawSplitterFloor(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  gz: number,
  dir: Direction,
  toggleIndex: number,
  alpha: number = 1
): void {
  ctx.save();
  ctx.globalAlpha = alpha;

  const zBelt = gz + BELT_TOP_Z;

  // Socle principal pleine largeur
  drawIsoBox(ctx, gx + 0.03, gy + 0.03, gz, gx + 0.97, gy + 0.97, zBelt, {
    baseColor: '#0d9488',
    topColor: '#115e59',
    strokeColor: '#042f2e',
    lineWidth: 0.85,
  });

  // Pistes noires : entrée arrière -> sortie avant + sorties latérales gauche & droite
  drawOrientedQuad(
    ctx,
    gx,
    gy,
    zBelt + 0.004,
    dir,
    [
      [-0.502, -0.3],
      [0.502, -0.3],
      [0.502, 0.3],
      [-0.502, 0.3],
    ],
    '#1e293b'
  );
  drawOrientedQuad(
    ctx,
    gx,
    gy,
    zBelt + 0.004,
    dir,
    [
      [-0.3, -0.502],
      [0.3, -0.502],
      [0.3, 0.502],
      [-0.3, 0.502],
    ],
    '#1e293b'
  );

  // Flèche blanche sur l'entrée arrière
  drawDirectionChevron(ctx, gx, gy, zBelt + 0.012, dir, -0.34, 0.55, '#99f6e4');

  // Flèches de sortie sur Avant, Droite et Gauche
  const rightDir = ((dir + 1) % 4) as Direction;
  const leftDir = ((dir + 3) % 4) as Direction;
  const outDirs: Direction[] = [dir, rightDir, leftDir];
  outDirs.forEach((d, idx) => {
    const isNext = toggleIndex % 3 === idx;
    drawDirectionChevron(
      ctx,
      gx,
      gy,
      zBelt + 0.013,
      d,
      0.34,
      0.55,
      isNext ? '#fde047' : 'rgba(94, 234, 212, 0.65)'
    );
  });

  ctx.restore();
}

/**
 * Capot bas d'aiguillage central du Répartiteur (dessiné légèrement au-dessus ou sous forme de balise compacte).
 */
export function drawSplitterCap(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  gz: number,
  dir: Direction,
  alpha: number = 1
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  const zBelt = gz + BELT_TOP_Z;

  // 2 petits boîtiers d'angle à l'arrière encadrant l'entrée sans couvrir les pistes !
  drawLocalBox(ctx, gx, gy, dir, -0.46, -0.46, zBelt, -0.31, -0.31, zBelt + 0.18, '#14b8a6', '#5eead4', '#042f2e');
  drawLocalBox(ctx, gx, gy, dir, -0.46, 0.31, zBelt, -0.31, 0.46, zBelt + 0.18, '#14b8a6', '#5eead4', '#042f2e');
  // 2 petits boîtiers d'angle à l'avant
  drawLocalBox(ctx, gx, gy, dir, 0.31, -0.46, zBelt, 0.46, -0.31, zBelt + 0.18, '#0d9488', '#2dd4bf', '#042f2e');
  drawLocalBox(ctx, gx, gy, dir, 0.31, 0.31, zBelt, 0.46, 0.46, zBelt + 0.18, '#0d9488', '#2dd4bf', '#042f2e');

  ctx.restore();
}

/**
 * Dessine la partie basse (trappe plongeante sous le plateau) d'une **Bouche de Tunnel souterrain**
 * (`isEntry = true` : `tunnel_in`, `isEntry = false` : `tunnel_out`).
 */
export function drawTunnelFloor(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  gz: number,
  dir: Direction,
  isEntry: boolean,
  isPaired: boolean,
  tickAlpha: number,
  alpha: number = 1
): void {
  ctx.save();
  ctx.globalAlpha = alpha;

  const zBelt = gz + BELT_TOP_Z;

  // Socle périphérique en U
  drawIsoBox(ctx, gx + 0.04, gy + 0.04, gz, gx + 0.96, gy + 0.96, zBelt, {
    baseColor: '#475569',
    topColor: '#334155',
    strokeColor: '#1e293b',
    lineWidth: 0.8,
  });

  // Rampe plongeante vers l'ombre souterraine :
  // - Pour `tunnel_in` : entre à l'arrière (`u = -0.5` à `zBelt`) et plonge vers l'avant (`u = +0.25` à `z = 0.01`)
  // - Pour `tunnel_out`: monte depuis l'arrière (`u = -0.25` à `z = 0.01`) et sort à l'avant (`u = +0.5` à `zBelt`)
  const u0 = isEntry ? -0.502 : -0.25;
  const u1 = isEntry ? 0.25 : 0.502;
  const z0 = isEntry ? zBelt + 0.004 : gz + 0.015;
  const z1 = isEntry ? gz + 0.015 : zBelt + 0.004;

  // Puits sombre souterrain sous le capot
  drawOrientedQuad(
    ctx,
    gx,
    gy,
    zBelt + 0.003,
    dir,
    [
      [-0.36, -0.32],
      [0.36, -0.32],
      [0.36, 0.32],
      [-0.36, 0.32],
    ],
    '#090d16'
  );

  // Bande inclinée entrant/sortant du sous-sol
  drawOriented3DQuad(
    ctx,
    gx,
    gy,
    dir,
    [
      [u0, -0.3, z0],
      [u1, -0.3, z1],
      [u1, 0.3, z1],
      [u0, 0.3, z0],
    ],
    '#1e293b'
  );

  // Chevron lumineux entrant ou sortant
  const chevronU = isEntry ? -0.32 + tickAlpha * 0.28 : 0.04 + tickAlpha * 0.32;
  const accentColor = isPaired ? (isEntry ? '#fb923c' : '#38bdf8') : '#94a3b8';
  drawDirectionChevron(ctx, gx, gy, zBelt + 0.012, dir, chevronU, 0.72, accentColor);

  ctx.restore();
}

/**
 * Dessine le capot de bouche souterraine compact (hauteur modérée `0.48` façon bouche de métro industrielle)
 * qui masque proprement le cube au moment où il plonge sous le plateau !
 */
export function drawTunnelHood(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  gz: number,
  dir: Direction,
  isEntry: boolean,
  isPaired: boolean,
  alpha: number = 1
): void {
  ctx.save();
  ctx.globalAlpha = alpha;

  // Pour tunnel_in : le capot couvre la moitié AVANT [ -0.05 .. +0.44 ] (là où le cube s'enfonce sous terre)
  // Pour tunnel_out: le capot couvre la moitié ARRIÈRE [ -0.44 .. +0.05 ] (d'où le cube surgit)
  const uStart = isEntry ? -0.06 : -0.44;
  const uEnd = isEntry ? 0.44 : 0.06;

  const mainCol = isEntry ? '#ea580c' : '#0284c7';
  const topCol = isEntry ? '#fdba74' : '#7dd3fc';
  const strokeCol = isEntry ? '#7c2d12' : '#0c4a6e';

  // Parois latérales basses du tunnel
  drawLocalBox(ctx, gx, gy, dir, -0.44, -0.44, gz + BELT_TOP_Z, 0.44, -0.31, gz + 0.36, '#334155', '#64748b', '#0f172a');
  drawLocalBox(ctx, gx, gy, dir, -0.44, 0.31, gz + BELT_TOP_Z, 0.44, 0.44, gz + 0.36, '#334155', '#64748b', '#0f172a');

  // Capot cintré au-dessus du puits
  drawLocalBox(ctx, gx, gy, dir, uStart, -0.44, gz + BELT_TOP_Z, uEnd, 0.44, gz + 0.48, mainCol, topCol, strokeCol);

  // Voyant d'appairage sur le toit (vert émeraude = tunnel relié, gris/rouge = non relié)
  const ledColor = isPaired ? '#34d399' : '#f87171';
  const centerU = (uStart + uEnd) * 0.5;
  drawLocalBox(
    ctx,
    gx,
    gy,
    dir,
    centerU - 0.08,
    -0.08,
    gz + 0.48,
    centerU + 0.08,
    0.08,
    gz + 0.53,
    ledColor,
    shadeColor(ledColor, 0.3),
    '#0f172a'
  );

  // Petite flèche directionnelle sur le capot
  drawDirectionChevron(ctx, gx, gy, gz + 0.49, dir, centerU + (isEntry ? 0.1 : -0.1), 0.58, '#ffffff');

  ctx.restore();
}

export function drawMachineTunnelFloor(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  gz: number,
  dir: Direction,
  tickAlpha: number,
  alpha: number = 1
): void {
  drawConveyor(ctx, gx, gy, gz, dir, tickAlpha, alpha, {
    hasBackInput: true,
    hasFrontOutput: true,
    hasLeftInput: false,
    hasRightInput: false,
  });
}

export function drawPainterArch(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  gz: number,
  dir: Direction,
  isRecentlyActive: boolean,
  tickAlpha: number,
  alpha: number = 1
): void {
  ctx.save();
  ctx.globalAlpha = alpha;

  const zBase = gz + BELT_TOP_Z;

  drawLocalBox(ctx, gx, gy, dir, -0.32, -0.46, gz, 0.32, -0.31, gz + 0.72, '#e11d48', '#fb7185', '#881337');
  drawLocalBox(ctx, gx, gy, dir, -0.32, 0.31, gz, 0.32, 0.46, gz + 0.72, '#e11d48', '#fb7185', '#881337');

  if (isRecentlyActive) {
    const sprayAlpha = 0.25 + 0.25 * Math.sin(tickAlpha * Math.PI);
    drawLocalBox(
      ctx,
      gx,
      gy,
      dir,
      -0.2,
      -0.24,
      zBase + 0.05,
      0.2,
      0.24,
      gz + 0.52,
      hexToRgba('#fb7185', sprayAlpha),
      hexToRgba('#fda4af', sprayAlpha),
      'rgba(244, 63, 94, 0.2)'
    );
  }

  drawLocalBox(ctx, gx, gy, dir, -0.34, -0.46, gz + 0.56, 0.34, 0.46, gz + 0.78, '#f43f5e', '#fda4af', '#881337');
  drawLocalBox(ctx, gx, gy, dir, -0.18, -0.22, gz + 0.78, 0.18, 0.22, gz + 0.92, '#fdf2f8', '#ffffff', '#9f1239');
  drawDirectionChevron(ctx, gx, gy, gz + 0.93, dir, 0.02, 0.75, '#e11d48');

  ctx.restore();
}

export function drawPressArch(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  gz: number,
  dir: Direction,
  isRecentlyActive: boolean,
  tickAlpha: number,
  alpha: number = 1
): void {
  ctx.save();
  ctx.globalAlpha = alpha;

  drawLocalBox(ctx, gx, gy, dir, -0.34, -0.47, gz, 0.34, -0.31, gz + 0.78, '#6d28d9', '#a78bfa', '#3b0764');
  drawLocalBox(ctx, gx, gy, dir, -0.34, 0.31, gz, 0.34, 0.47, gz + 0.78, '#6d28d9', '#a78bfa', '#3b0764');

  const strokeDrop = isRecentlyActive ? Math.sin(tickAlpha * Math.PI) * 0.22 : 0;
  const headBottomZ = gz + 0.54 - strokeDrop;

  drawLocalBox(
    ctx,
    gx,
    gy,
    dir,
    -0.22,
    -0.24,
    headBottomZ,
    0.22,
    0.24,
    gz + 0.62,
    '#cbd5e1',
    '#f1f5f9',
    '#334155'
  );

  drawLocalBox(ctx, gx, gy, dir, -0.36, -0.47, gz + 0.62, 0.36, 0.47, gz + 0.84, '#7c3aed', '#c4b5fd', '#3b0764');

  const rodTopZ = gz + 0.98 - strokeDrop * 0.45;
  drawLocalBox(ctx, gx, gy, dir, -0.14, -0.14, gz + 0.84, 0.14, 0.14, rodTopZ, '#f59e0b', '#fde68a', '#78350f');
  drawDirectionChevron(ctx, gx, gy, rodTopZ + 0.01, dir, 0.02, 0.72, '#3b0764');

  ctx.restore();
}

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

  drawIsoTileQuad(
    ctx,
    gx + 0.06,
    gy + 0.06,
    gx + 0.96,
    gy + 0.96,
    z0 + 0.003,
    'rgba(15, 23, 42, 0.32)'
  );

  const rampA = localToGrid(gx, gy, 0.1, -0.34, dir);
  const rampB = localToGrid(gx, gy, 0.502, 0.34, dir);
  drawIsoBox(
    ctx,
    Math.min(rampA.x, rampB.x),
    Math.min(rampA.y, rampB.y),
    z0,
    Math.max(rampA.x, rampB.x),
    Math.max(rampA.y, rampB.y),
    z0 + BELT_TOP_Z,
    {
      baseColor: '#334155',
      topColor: '#1e293b',
      strokeColor: '#0f172a',
      lineWidth: 0.75,
    }
  );

  drawIsoBox(ctx, gx + 0.1, gy + 0.1, z0, gx + 0.9, gy + 0.9, z0 + 0.16, {
    baseColor: '#334155',
    strokeColor: '#0f172a',
    lineWidth: 0.9,
  });

  const outCenter = localToGrid(gx, gy, 0.31, 0, dir);
  drawIsoBox(
    ctx,
    outCenter.x - 0.22,
    outCenter.y - 0.22,
    z0 + BELT_TOP_Z,
    outCenter.x + 0.22,
    outCenter.y + 0.22,
    z0 + 0.54,
    {
      baseColor: '#0284c7',
      topColor: '#38bdf8',
      strokeColor: '#0c4a6e',
      lineWidth: 0.9,
    }
  );

  drawIsoBox(ctx, gx + 0.15, gy + 0.15, z0 + 0.16, gx + 0.85, gy + 0.85, z0 + 0.74, {
    baseColor: '#0ea5e9',
    topColor: '#7dd3fc',
    leftColor: '#0ea5e9',
    rightColor: '#0369a1',
    strokeColor: '#0c4a6e',
    lineWidth: 1,
  });

  drawIsoBox(ctx, gx + 0.27, gy + 0.27, z0 + 0.74, gx + 0.73, gy + 0.73, z0 + 0.86, {
    baseColor: '#1e293b',
    topColor: '#334155',
    strokeColor: '#0f172a',
    lineWidth: 0.85,
  });

  drawDirectionChevron(ctx, gx, gy, z0 + 0.87, dir, 0.02, 0.95, '#fef08a');

  ctx.restore();
}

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
  const zRim = z0 + BELT_TOP_Z + 0.02;

  drawIsoBox(ctx, gx + 0.02, gy + 0.02, z0, gx + 0.98, gy + 0.98, z0 + BELT_TOP_Z, {
    baseColor: '#10b981',
    topColor: '#34d399',
    leftColor: '#10b981',
    rightColor: '#047857',
    strokeColor: '#064e3b',
    lineWidth: 0.95,
  });

  drawIsoBox(ctx, gx + 0.14, gy + 0.14, z0 + BELT_TOP_Z, gx + 0.86, gy + 0.86, zRim, {
    baseColor: '#f59e0b',
    topColor: '#fcd34d',
    leftColor: '#f59e0b',
    rightColor: '#b45309',
    strokeColor: '#78350f',
    lineWidth: 0.85,
  });

  const glow = 0.22 + 0.12 * Math.sin(timeSec * 4);
  drawIsoTileQuad(
    ctx,
    gx + 0.22,
    gy + 0.22,
    gx + 0.78,
    gy + 0.78,
    zRim + 0.004,
    '#051e16',
    '#047857',
    0.8
  );
  drawIsoTileQuad(
    ctx,
    gx + 0.3,
    gy + 0.3,
    gx + 0.7,
    gy + 0.7,
    zRim + 0.008,
    hexToRgba('#34d399', glow)
  );

  const center = project(gx + 0.5, gy + 0.5, zRim + 0.012);
  ctx.font = '800 13px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(253, 230, 138, 0.88)';
  ctx.fillText('$', center.x, center.y);

  ctx.restore();
}

export function drawEntityModel(
  ctx: CanvasRenderingContext2D,
  kind: EntityKind,
  gx: number,
  gy: number,
  gz: number,
  dir: Direction,
  tickAlpha: number,
  timeSec: number,
  alpha: number = 1,
  conveyorConn?: ConveyorConnections,
  isPairedTunnel: boolean = false
): void {
  switch (kind) {
    case 'source':
      drawSource(ctx, gx, gy, gz, dir, alpha);
      break;
    case 'conveyor':
      drawConveyor(ctx, gx, gy, gz, dir, tickAlpha, alpha, conveyorConn);
      break;
    case 'splitter':
      drawSplitterFloor(ctx, gx, gy, gz, dir, 0, alpha);
      drawSplitterCap(ctx, gx, gy, gz, dir, alpha);
      break;
    case 'crossover':
      drawCrossoverFloor(ctx, gx, gy, gz, tickAlpha, alpha);
      break;
    case 'tunnel_in':
      drawTunnelFloor(ctx, gx, gy, gz, dir, true, isPairedTunnel, tickAlpha, alpha);
      drawTunnelHood(ctx, gx, gy, gz, dir, true, isPairedTunnel, alpha);
      break;
    case 'tunnel_out':
      drawTunnelFloor(ctx, gx, gy, gz, dir, false, isPairedTunnel, tickAlpha, alpha);
      drawTunnelHood(ctx, gx, gy, gz, dir, false, isPairedTunnel, alpha);
      break;
    case 'painter':
      drawMachineTunnelFloor(ctx, gx, gy, gz, dir, tickAlpha, alpha);
      drawPainterArch(ctx, gx, gy, gz, dir, false, tickAlpha, alpha);
      break;
    case 'press':
      drawMachineTunnelFloor(ctx, gx, gy, gz, dir, tickAlpha, alpha);
      drawPressArch(ctx, gx, gy, gz, dir, false, tickAlpha, alpha);
      break;
    case 'collector':
      drawCollector(ctx, gx, gy, gz, timeSec, alpha);
      break;
  }
}

export function drawCubeItem(
  ctx: CanvasRenderingContext2D,
  item: CubeItem,
  wx: number,
  wy: number,
  wz: number,
  scaleFactor: number = 1,
  sinkOffsetZ: number = 0
): void {
  if (scaleFactor <= 0.02) return;

  const half = 0.17 * item.widthScale * scaleFactor;
  const height = 0.34 * item.heightScale * scaleFactor;
  const cx = wx + 0.5;
  const cy = wy + 0.5;
  const surfaceZ = wz + BELT_TOP_Z + 0.012;
  const baseZ = Math.max(0.01, surfaceZ - sinkOffsetZ);

  if (sinkOffsetZ < 0.06) {
    drawIsoTileQuad(
      ctx,
      cx - half * 1.1,
      cy - half * 1.1,
      cx + half * 1.1,
      cy + half * 1.1,
      surfaceZ - 0.006,
      hexToRgba('#0f172a', 0.34 * (1 - sinkOffsetZ * 12))
    );
  }

  const topHighlight = item.pressed ? 0.34 : 0.22;

  drawIsoBox(ctx, cx - half, cy - half, baseZ, cx + half, cy + half, baseZ + height, {
    baseColor: item.color,
    topColor: shadeColor(item.color, topHighlight),
    leftColor: shadeColor(item.color, -0.05),
    rightColor: shadeColor(item.color, -0.24),
    strokeColor: shadeColor(item.color, -0.48),
    lineWidth: 0.95,
  });

  if (item.pressed) {
    const inner = half * 0.58;
    drawIsoTileQuad(
      ctx,
      cx - inner,
      cy - inner,
      cx + inner,
      cy + inner,
      baseZ + height + 0.002,
      'rgba(255, 255, 255, 0.28)'
    );
  }
}

export function getEntityDisplayLabel(entity: Entity): string {
  switch (entity.kind) {
    case 'source':
      return 'Distributeur';
    case 'conveyor':
      return 'Tapis roulant';
    case 'splitter':
      return 'Répartiteur';
    case 'crossover':
      return 'Échangeur 1×1';
    case 'tunnel_in':
      return 'Tunnel (Entrée)';
    case 'tunnel_out':
      return 'Tunnel (Sortie)';
    case 'painter':
      return 'Peintre (×2)';
    case 'press':
      return 'Presse (×3)';
    case 'collector':
      return 'Collecteur';
  }
}
