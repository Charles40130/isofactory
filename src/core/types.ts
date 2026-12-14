/**
 * Types fondamentaux pour la séparation stricte Logique / Rendu.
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
 * Orientations cardinales isométriques :
 * - 0 : Nord-Est  (dy = -1, en haut à droite à l'écran)
 * - 1 : Sud-Est   (dx = +1, en bas à droite à l'écran)
 * - 2 : Sud-Ouest (dy = +1, en bas à gauche à l'écran)
 * - 3 : Nord-Ouest(dx = -1, en haut à gauche à l'écran)
 */
export type Direction = 0 | 1 | 2 | 3;

export type EntityKind =
  | 'source'
  | 'conveyor'
  | 'splitter'
  | 'crossover'
  | 'tunnel_in'
  | 'tunnel_out'
  | 'painter'
  | 'press'
  | 'collector';

export type ToolKind = EntityKind | 'eraser';

export interface Entity {
  id: string;
  kind: EntityKind;
  gx: number;
  gy: number;
  gz: number;
  dir: Direction;
  /** Compteur interne en ticks (cadence de génération d'une Source) */
  cooldownTicks: number;
  /** Dernier tick d'activité (animations Presse / Peintre / Tunnel) */
  lastActiveTick: number;
  /** Mémoire d'alternance pour le Répartiteur (Splitter : alterne sortie avant / sortie droite) */
  toggleIndex: number;
}

export interface CubeItem {
  id: string;
  /** Position grille logique actuelle (atteinte à la fin du tick en cours) */
  gx: number;
  gy: number;
  /** Canal logique sur la case : 0 = standard (ou axe pair N-E/S-O sur un crossover), 1 = axe impair S-E/N-O sur un crossover */
  gz: number;
  /** Position grille au début du tick en cours (pour interpolation linéaire 60 FPS) */
  prevGx: number;
  prevGy: number;
  prevGz: number;
  /** Direction dans laquelle ce cube est entré dans sa case actuelle (indispensable pour traverser l'Échangeur 1x1 tout droit !) */
  travelDir: Direction;
  /** Valeur marchande du cube ($1 de base) */
  value: number;
  /** Couleur hexadécimale actuelle du cube */
  color: string;
  /** Ratio de hauteur [0.45 .. 1.0] (réduit par la Presse) */
  heightScale: number;
  /** Ratio de largeur [1.0 .. 1.25] (élargi en lingot par la Presse) */
  widthScale: number;
  painted: boolean;
  pressed: boolean;
  /** Indique si le cube vient tout juste d'apparaître depuis une Source */
  spawnedThisTick: boolean;
  /** Indique si le cube vient de surgir d'une Bouche de Sortie de Tunnel souterrain ce tick */
  emergedFromTunnelThisTick: boolean;
}

export interface SaleEvent {
  gx: number;
  gy: number;
  gz: number;
  amount: number;
  painted: boolean;
  pressed: boolean;
}

export interface FloatingFeedback {
  id: string;
  wx: number;
  wy: number;
  wz: number;
  text: string;
  color: string;
  ageSec: number;
  durationSec: number;
}

export interface CellData {
  gx: number;
  gy: number;
  gz: number;
  entityId: string | null;
  itemId: string | null;
}

export interface CameraState {
  offsetX: number;
  offsetY: number;
  zoom: number;
}

/** Élément dessinable trié par profondeur (Algorithme du peintre) */
export interface RenderCommand {
  depth: number;
  layer: number;
  draw: (ctx: CanvasRenderingContext2D) => void;
}
