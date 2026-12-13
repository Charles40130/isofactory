import type { CellData } from '../core/types.ts';

/**
 * Modèle logique pur de la grille 3D : grid[x][y][z].
 * Totalement découplé du Canvas et du DOM.
 */
export class GridWorld {
  public width: number;
  public height: number;
  public maxLevels: number;
  public grid: CellData[][][];

  public tickCount: number = 0;
  public readonly tickIntervalMs: number = 500;

  constructor(width: number = 6, height: number = 6, maxLevels: number = 3) {
    this.width = width;
    this.height = height;
    this.maxLevels = maxLevels;
    this.grid = this.createEmptyGrid(width, height, maxLevels);
  }

  private createEmptyGrid(w: number, h: number, d: number): CellData[][][] {
    const cells: CellData[][][] = [];
    for (let x = 0; x < w; x++) {
      const col: CellData[][] = [];
      for (let y = 0; y < h; y++) {
        const stack: CellData[] = [];
        for (let z = 0; z < d; z++) {
          stack.push({
            gx: x,
            gy: y,
            gz: z,
            entityId: null,
          });
        }
        col.push(stack);
      }
      cells.push(col);
    }
    return cells;
  }

  public isInside(gx: number, gy: number, gz: number = 0): boolean {
    return (
      gx >= 0 &&
      gx < this.width &&
      gy >= 0 &&
      gy < this.height &&
      gz >= 0 &&
      gz < this.maxLevels
    );
  }

  public getCell(gx: number, gy: number, gz: number = 0): CellData | null {
    if (!this.isInside(gx, gy, gz)) return null;
    return this.grid[gx][gy][gz];
  }

  /**
   * Pas de simulation logique fixe (préparé pour le Jalon 2).
   */
  public stepTick(): void {
    this.tickCount += 1;
  }
}
