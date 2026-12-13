import type { Vec2 } from './types.ts';

/**
 * Constantes officielles de projection dimétrique 2:1
 * - HW : Demi-largeur d'une tuile (48 px) -> largeur totale = 96 px
 * - HH : Demi-hauteur d'une tuile (24 px) -> hauteur losange = 48 px
 * - ZH : Hauteur verticale d'un niveau z (32 px)
 */
export const HW = 48;
export const HH = 24;
export const ZH = 32;

/** Épaisseur visuelle du socle du plateau (en unités de niveau Z) */
export const BOARD_THICKNESS_Z = 0.65;

/**
 * Projette une coordonnée monde/grille continue (x, y, z) vers l'espace monde 2D (sx, sy).
 *
 * Convention :
 * - Le point (x, y, z) avec x, y entiers correspond au sommet HAUT du losange de la case (x, y) au niveau z :
 *   - Sommet Nord (haut)   : (x,     y,     z)
 *   - Sommet Est  (droite) : (x + 1, y,     z)
 *   - Sommet Sud  (bas)    : (x + 1, y + 1, z)
 *   - Sommet Ouest(gauche) : (x,     y + 1, z)
 *   - Centre de la case    : (x + 0.5, y + 0.5, z)
 *
 * Formules :
 *   sx = (x - y) * HW
 *   sy = (x + y) * HH - z * ZH
 */
export function project(x: number, y: number, z: number = 0): Vec2 {
  return {
    x: (x - y) * HW,
    y: (x + y) * HH - z * ZH,
  };
}

/**
 * Inverse la projection (sx, sy) de l'espace monde 2D vers les coordonnées continues de grille (x, y)
 * sur un plan horizontal de hauteur `z` (par défaut z = 0).
 *
 * Démonstration :
 *   sx / HW = x - y
 *   (sy + z * ZH) / HH = x + y
 * D'où :
 *   x = 0.5 * (sx / HW + (sy + z * ZH) / HH)
 *   y = 0.5 * ((sy + z * ZH) / HH - sx / HW)
 */
export function unproject(sx: number, sy: number, z: number = 0): Vec2 {
  const adjustedY = sy + z * ZH;
  const nx = sx / HW;
  const ny = adjustedY / HH;
  return {
    x: (nx + ny) * 0.5,
    y: (ny - nx) * 0.5,
  };
}

/**
 * Convertit un point de l'espace monde 2D (sx, sy) en indices entiers de case (gx, gy) au niveau z = 0.
 */
export function worldToTile(sx: number, sy: number, z: number = 0): { gx: number; gy: number } {
  const p = unproject(sx, sy, z);
  return {
    gx: Math.floor(p.x),
    gy: Math.floor(p.y),
  };
}

/**
 * Calcule la clé de profondeur pour l'algorithme du peintre : (x + y + z).
 */
export function computeDepth(x: number, y: number, z: number = 0): number {
  return x + y + z;
}

/**
 * Utilitaires de manipulation de couleurs hexadécimales pour l'éclairage des 3 faces d'un pavé diorama.
 */
export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean;
  const num = parseInt(full, 16) || 0;
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

/**
 * Éclaircit (`amount > 0`) ou assombrit (`amount < 0`) une couleur hexadécimale.
 */
export function shadeColor(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  if (amount >= 0) {
    return rgbToHex(
      r + (255 - r) * amount,
      g + (255 - g) * amount,
      b + (255 - b) * amount
    );
  }
  const factor = 1 + amount;
  return rgbToHex(r * factor, g * factor, b * factor);
}

export function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Interpolation linéaire (utilisée entre deux ticks logiques à 60 FPS).
 */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
