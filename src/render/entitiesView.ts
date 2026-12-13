import { hexToRgba, project, shadeColor } from '../core/iso.ts';
import type { CubeItem, Direction, Entity, EntityKind, Vec2 } from '../core/types.ts';
import { DIR_VECTORS } from '../sim/entities.ts';
import { drawIsoBox, drawIsoTileQuad, fillAndStrokePolygon } from './primitives.ts';

/** Hauteur de la surface supérieure d'un tapis roulant (en unités Z) */
export const BELT_TOP_Z = 0.14;

/** Connexions visuelles d'un tapis avec ses voisins directs au même niveau Z */
export interface ConveyorConnections {
  /** Un tapis ou une source déverse sur notre entrée arrière (u = -0.5) */
  hasBackInput: boolean;
  /** Notre sortie avant (u = +0.5) alimente un tapis ou un collecteur */
  hasFrontOutput: boolean;
  /** Un voisin déverse par notre flanc gauche (v = -0.5) */
  hasLeftInput: boolean;
  /** Un voisin déverse par notre flanc droit (v = +0.5) */
  hasRightInput: boolean;
}

const DEFAULT_CONNECTIONS: ConveyorConnections = {
  hasBackInput: false,
  hasFrontOutput: false,
  hasLeftInput: false,
  hasRightInput: false,
};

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
 * Dessine un Tapis roulant (Conveyor) isométrique sans couture avec ses voisins :
 * - Prolonge le châssis, la bande noire et les rails jusqu'à `±0.5` lorsqu'il est connecté
 * - Ouvre proprement le rail latéral lorsqu'un tapis perpendiculaire vient s'y brancher (virage / jonction T)
 * - Anime les chevrons sur un cycle continu `[0..1]` à travers les jonctions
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

  // Châssis métallique (calcul de la boîte englobante alignée sur la grille incluant les jonctions)
  const c1 = localToGrid(gx, gy, uMin, -0.44, dir);
  const c2 = localToGrid(gx, gy, uMax, 0.44, dir);
  const bx0 = Math.min(c1.x, c2.x);
  const bx1 = Math.max(c1.x, c2.x);
  const by0 = Math.min(c1.y, c2.y);
  const by1 = Math.max(c1.y, c2.y);

  drawIsoBox(ctx, bx0, by0, z0, bx1, by1, zBelt, {
    baseColor: '#475569',
    topColor: '#334155',
    leftColor: '#3b495e',
    rightColor: '#263142',
    strokeColor: '#1e293b',
    lineWidth: 0.75,
  });

  // Si un tapis arrive de gauche ou de droite (virage), on étend une semelle latérale jusqu'au bord de la tuile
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
        leftColor: '#3b495e',
        rightColor: '#263142',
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
        leftColor: '#3b495e',
        rightColor: '#263142',
        strokeColor: '#1e293b',
        lineWidth: 0.6,
      }
    );
  }

  // Bande de roulement noire continue (sans trait transversal aux extrémités connectées !)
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

  // Raccord de bande latérale en cas de virage entrant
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

  // Rails de guidage latéraux (ouverts sur le côté si un tapis perpendiculaire s'y branche)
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
    // Petits coins de rails laissant le couloir de -0.32 à +0.32 ouvert à gauche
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

  // Chevrons lumineux synchronisés sur la longueur complète [-0.5 .. +0.5] :
  // quand un chevron quitte u = +0.5 d'une tuile, le chevron suivant entre à u = -0.5 de la tuile suivante !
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
 * Dessine un Distributeur (Source) avec une rampe de sortie à hauteur exacte de tapis (`BELT_TOP_Z`).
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

  // Amorçage de tapis intégré sous la bouche de sortie (jusqu'au bord +0.5 de la tuile)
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

  // Socle principal
  drawIsoBox(ctx, gx + 0.1, gy + 0.1, z0, gx + 0.9, gy + 0.9, z0 + 0.16, {
    baseColor: '#334155',
    strokeColor: '#0f172a',
    lineWidth: 0.9,
  });

  // Arche / bouche d'éjection encadrant la sortie (hauteur suffisante pour laisser sortir un cube)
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

  // Corps principal du Distributeur
  drawIsoBox(ctx, gx + 0.15, gy + 0.15, z0 + 0.16, gx + 0.85, gy + 0.85, z0 + 0.74, {
    baseColor: '#0ea5e9',
    topColor: '#7dd3fc',
    leftColor: '#0ea5e9',
    rightColor: '#0369a1',
    strokeColor: '#0c4a6e',
    lineWidth: 1,
  });

  // Capot supérieur + flèche d'orientation
  drawIsoBox(ctx, gx + 0.27, gy + 0.27, z0 + 0.74, gx + 0.73, gy + 0.73, z0 + 0.86, {
    baseColor: '#1e293b',
    topColor: '#334155',
    strokeColor: '#0f172a',
    lineWidth: 0.85,
  });

  drawDirectionChevron(ctx, gx, gy, z0 + 0.87, dir, 0.02, 0.95, '#fef08a');

  ctx.restore();
}

/**
 * Dessine un Collecteur (Vendeur) aligné à hauteur de tapis (`BELT_TOP_Z`) pour que les cubes
 * glissent sans marche d'escalier jusque dans le puits central avant d'y plonger.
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
  const zRim = z0 + BELT_TOP_Z + 0.02;

  // Socle externe émeraude affleurant au niveau des tapis adjacents
  drawIsoBox(ctx, gx + 0.02, gy + 0.02, z0, gx + 0.98, gy + 0.98, z0 + BELT_TOP_Z, {
    baseColor: '#10b981',
    topColor: '#34d399',
    leftColor: '#10b981',
    rightColor: '#047857',
    strokeColor: '#064e3b',
    lineWidth: 0.95,
  });

  // Cadre doré biseauté autour de la trémie
  drawIsoBox(ctx, gx + 0.14, gy + 0.14, z0 + BELT_TOP_Z, gx + 0.86, gy + 0.86, zRim, {
    baseColor: '#f59e0b',
    topColor: '#fcd34d',
    leftColor: '#f59e0b',
    rightColor: '#b45309',
    strokeColor: '#78350f',
    lineWidth: 0.85,
  });

  // Puits sombre absorbant au centre avec halo pulsant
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

  // Symbole '$' discret au fond du puits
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
  conveyorConn?: ConveyorConnections
): void {
  switch (kind) {
    case 'source':
      drawSource(ctx, gx, gy, gz, dir, alpha);
      break;
    case 'conveyor':
      drawConveyor(ctx, gx, gy, gz, dir, tickAlpha, alpha, conveyorConn);
      break;
    case 'collector':
      drawCollector(ctx, gx, gy, gz, timeSec, alpha);
      break;
  }
}

/**
 * Dessine un Cube de production interpolé à ses coordonnées continues `(wx, wy, wz)`.
 * Supporte `sinkOffsetZ` pour faire plonger doucement le cube dans le puits du Collecteur.
 */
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

  const half = 0.17 * scaleFactor;
  const height = 0.34 * item.heightScale * scaleFactor;
  const cx = wx + 0.5;
  const cy = wy + 0.5;
  const surfaceZ = wz + BELT_TOP_Z + 0.012;
  const baseZ = surfaceZ - sinkOffsetZ;

  // Ombre portée douce du cube sur la bande du tapis
  if (sinkOffsetZ < 0.08) {
    drawIsoTileQuad(
      ctx,
      cx - half * 1.1,
      cy - half * 1.1,
      cx + half * 1.1,
      cy + half * 1.1,
      surfaceZ - 0.006,
      hexToRgba('#0f172a', 0.34 * (1 - sinkOffsetZ * 8))
    );
  }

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
