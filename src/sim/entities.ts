import type { Direction } from '../core/types.ts';

/**
 * Vecteurs unitaires de déplacement sur la grille selon la projection 2:1 :
 *   sx = (x - y) * HW
 *   sy = (x + y) * HH - z * ZH
 *
 * - 0 (Nord-Est)  : x + 0, y - 1 -> sx = +HW, sy = -HH (haut-droite)
 * - 1 (Sud-Est)   : x + 1, y + 0 -> sx = +HW, sy = +HH (bas-droite)
 * - 2 (Sud-Ouest) : x + 0, y + 1 -> sx = -HW, sy = +HH (bas-gauche)
 * - 3 (Nord-Ouest): x - 1, y + 0 -> sx = -HW, sy = -HH (haut-gauche)
 */
export const DIR_VECTORS: Record<Direction, { dx: number; dy: number; label: string; short: string }> = {
  0: { dx: 0, dy: -1, label: 'Nord-Est', short: 'N-E' },
  1: { dx: 1, dy: 0, label: 'Sud-Est', short: 'S-E' },
  2: { dx: 0, dy: 1, label: 'Sud-Ouest', short: 'S-O' },
  3: { dx: -1, dy: 0, label: 'Nord-Ouest', short: 'N-O' },
};

export function rotateDirectionCW(dir: Direction): Direction {
  return ((dir + 1) % 4) as Direction;
}

export function stepInDirection(
  gx: number,
  gy: number,
  dir: Direction
): { gx: number; gy: number } {
  const v = DIR_VECTORS[dir];
  return {
    gx: gx + v.dx,
    gy: gy + v.dy,
  };
}
