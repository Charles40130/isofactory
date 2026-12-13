/**
 * Types fondamentaux pour la séparation stricte Logique / Rendu.
 * Conçus dès le Jalon 1 pour accueillir la grille 3D grid[x][y][z] des jalons suivants.
 */

export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface GridCoord {
  gx: number;
  gy: number;
  gz: number;
}

/**
 * Orientations cardinales isométriques (pour le Jalon 2+) :
 * 0: Nord-Est (x - 1 ou y - 1 selon repère, défini de façon cohérente)
 * 1: Sud-Est
 * 2: Sud-Ouest
 * 3: Nord-Ouest
 */
export type Direction = 0 | 1 | 2 | 3;

export interface CellData {
  gx: number;
  gy: number;
  gz: number;
  /** Emplacement réservé pour les futures entités (machines, tapis, ponts...) */
  entityId: string | null;
}

export interface CameraState {
  /** Décalage monde -> écran en pixels CSS (avant ou après zoom selon convention) */
  offsetX: number;
  offsetY: number;
  /** Facteur de zoom */
  zoom: number;
}

/** Élément dessinable trié par profondeur (Algorithme du peintre) */
export interface RenderCommand {
  /** Clé primaire : gx + gy + gz (croissant : arrière vers avant) */
  depth: number;
  /** Clé secondaire pour départager deux couches sur la même tuile (ex. sol < ombre < machine < item) */
  layer: number;
  draw: (ctx: CanvasRenderingContext2D) => void;
}
