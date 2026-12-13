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

export type EntityKind = 'source' | 'conveyor' | 'collector';

export type ToolKind = EntityKind | 'eraser';

export interface Entity {
  id: string;
  kind: EntityKind;
  gx: number;
  gy: number;
  gz: number;
  dir: Direction;
  /** Compteur interne en ticks (ex. cadence de génération d'une Source) */
  cooldownTicks: number;
}

export interface CubeItem {
  id: string;
  /** Position grille logique actuelle (atteinte à la fin du tick en cours) */
  gx: number;
  gy: number;
  gz: number;
  /** Position grille au début du tick en cours (pour interpolation linéaire 60 FPS) */
  prevGx: number;
  prevGy: number;
  prevGz: number;
  /** Valeur marchande du cube ($1 de base) */
  value: number;
  /** Couleur hexadécimale du cube (préparé pour le Peintre) */
  color: string;
  /** Ratio de hauteur [0.4 .. 1.0] (préparé pour la Presse) */
  heightScale: number;
  /** Indique si le cube vient tout juste d'apparaître durant ce tick (animation de scale-in) */
  spawnedThisTick: boolean;
}

export interface SaleEvent {
  gx: number;
  gy: number;
  gz: number;
  amount: number;
}

export interface FloatingFeedback {
  id: string;
  /** Coordonnées monde continues au point d'apparition */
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
  /** Clé primaire : x + y + z (croissant : arrière vers avant) */
  depth: number;
  /** Clé secondaire pour départager deux couches à profondeur identique */
  layer: number;
  draw: (ctx: CanvasRenderingContext2D) => void;
}
