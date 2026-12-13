import type {
  CellData,
  CubeItem,
  Direction,
  Entity,
  EntityKind,
  SaleEvent,
} from '../core/types.ts';
import { stepInDirection } from './entities.ts';

/** Couleur par défaut d'un cube brut (ivoire/sable industriel chaud, très lisible) */
export const RAW_CUBE_COLOR = '#e2e8f0';

/**
 * Modèle logique pur de la grille 3D `grid[x][y][z]` et de la simulation à pas fixe (`stepTick`).
 * Totalement découplé du Canvas et du DOM.
 */
export class GridWorld {
  public width: number;
  public height: number;
  public maxLevels: number;
  public grid: CellData[][][];

  public entities: Map<string, Entity> = new Map();
  public items: Map<string, CubeItem> = new Map();

  public tickCount: number = 0;
  public tickIntervalMs: number = 500;

  /** Cadence de production des Distributeurs (en nombre de ticks entre deux cubes) */
  public sourceSpawnPeriodTicks: number = 2;

  /** Portefeuille du joueur ($ crédités par les Collecteurs) */
  public money: number = 0;
  public totalSoldCubes: number = 0;

  private nextIdCounter: number = 1;

  constructor(width: number = 6, height: number = 6, maxLevels: number = 3) {
    this.width = width;
    this.height = height;
    this.maxLevels = maxLevels;
    this.grid = this.createEmptyGrid(width, height, maxLevels);
  }

  private generateId(prefix: string): string {
    return `${prefix}_${this.nextIdCounter++}`;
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
            itemId: null,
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

  public getEntityAt(gx: number, gy: number, gz: number = 0): Entity | null {
    const cell = this.getCell(gx, gy, gz);
    if (!cell || !cell.entityId) return null;
    return this.entities.get(cell.entityId) ?? null;
  }

  public getItemAt(gx: number, gy: number, gz: number = 0): CubeItem | null {
    const cell = this.getCell(gx, gy, gz);
    if (!cell || !cell.itemId) return null;
    return this.items.get(cell.itemId) ?? null;
  }

  /**
   * Pose ou remplace un bâtiment sur la case `(gx, gy, gz)`.
   */
  public placeEntity(
    kind: EntityKind,
    gx: number,
    gy: number,
    gz: number,
    dir: Direction
  ): Entity | null {
    const cell = this.getCell(gx, gy, gz);
    if (!cell) return null;

    // Si une entité identique même direction est déjà là, rien à faire
    if (cell.entityId) {
      const existing = this.entities.get(cell.entityId);
      if (existing && existing.kind === kind && existing.dir === dir) {
        return existing;
      }
      this.removeEntityAt(gx, gy, gz);
    }

    // Nettoyage d'un éventuel cube résiduel si on pose une Source ou un Collecteur dessus
    if (cell.itemId && (kind === 'source' || kind === 'collector')) {
      this.removeItem(cell.itemId);
    }

    const entity: Entity = {
      id: this.generateId('ent'),
      kind,
      gx,
      gy,
      gz,
      dir,
      cooldownTicks: 0,
    };

    this.entities.set(entity.id, entity);
    cell.entityId = entity.id;
    return entity;
  }

  /**
   * Supprime l'entité (et tout cube posé sur cette case) en `(gx, gy, gz)`.
   */
  public removeEntityAt(gx: number, gy: number, gz: number = 0): boolean {
    const cell = this.getCell(gx, gy, gz);
    if (!cell) return false;

    let changed = false;
    if (cell.itemId) {
      this.removeItem(cell.itemId);
      changed = true;
    }

    if (cell.entityId) {
      this.entities.delete(cell.entityId);
      cell.entityId = null;
      changed = true;
    }

    return changed;
  }

  private removeItem(itemId: string): void {
    const item = this.items.get(itemId);
    if (!item) return;
    const cell = this.getCell(item.gx, item.gy, item.gz);
    if (cell && cell.itemId === itemId) {
      cell.itemId = null;
    }
    this.items.delete(itemId);
  }

  /**
   * Indique si une case `(gx, gy, gz)` peut recevoir un cube transporté par un tapis ou émis par une source.
   * Un cube ne sort jamais dans le vide : il doit atterrir sur un Tapis ou un Collecteur.
   */
  private canAcceptIncomingCube(gx: number, gy: number, gz: number): boolean {
    const entity = this.getEntityAt(gx, gy, gz);
    if (!entity) return false;
    return entity.kind === 'conveyor' || entity.kind === 'collector';
  }

  /**
   * Exécute un pas de simulation discret (`tick`) et retourne les ventes réalisées durant ce tick
   * pour permettre au moteur de rendu d'afficher les feedbacks flottants (`+$1`).
   */
  public stepTick(): SaleEvent[] {
    this.tickCount += 1;
    const sales: SaleEvent[] = [];

    // 1. Figer la position de départ de tous les cubes existants pour l'interpolation 60 FPS
    for (const item of this.items.values()) {
      item.prevGx = item.gx;
      item.prevGy = item.gy;
      item.prevGz = item.gz;
      item.spawnedThisTick = false;
    }

    // 2. Absorbption éventuelle de cubes déjà présents sur un Collecteur
    for (const item of [...this.items.values()]) {
      const host = this.getEntityAt(item.gx, item.gy, item.gz);
      if (host && host.kind === 'collector') {
        this.creditSale(item, sales);
      }
    }

    // 3. Résolution déterministe des déplacements sur les Tapis roulants
    // Un cube sur un tapis désire avancer vers la case cible dans la direction du tapis.
    // Un Collecteur a une capacité d'absorption immédiate en fin de mouvement (ou au tick suivant ?
    // Pour qu'on voie le cube glisser fluidement JUSQU'AU centre du Collecteur avec lerp,
    // le cube entre sur la case du Collecteur pendant ce tick, et est absorbé dès son arrivée / début du tick suivant,
    // OU absorbé à l'entrée si le collecteur est libre !
    // Mieux : le cube avance SUR la case du Collecteur (donc `lerp` de prevGx -> collector.gx pendant tout le tick !),
    // puis au début du tick suivant (étape 2 ci-dessus) il est absorbé et déclenche `+$1` pile quand il touche le cœur du Collecteur !)
    interface MoveIntent {
      item: CubeItem;
      fromKey: string;
      toGx: number;
      toGy: number;
      toGz: number;
      toKey: string;
    }

    const keyOf = (x: number, y: number, z: number) => `${x},${y},${z}`;
    const intentsByFrom = new Map<string, MoveIntent>();
    const incomingCount = new Map<string, number>();

    for (const item of this.items.values()) {
      const host = this.getEntityAt(item.gx, item.gy, item.gz);
      if (!host || host.kind !== 'conveyor') continue;

      const next = stepInDirection(item.gx, item.gy, host.dir);
      const toGz = item.gz;
      if (!this.isInside(next.gx, next.gy, toGz)) continue;
      if (!this.canAcceptIncomingCube(next.gx, next.gy, toGz)) continue;

      const fromKey = keyOf(item.gx, item.gy, item.gz);
      const toKey = keyOf(next.gx, next.gy, toGz);

      intentsByFrom.set(fromKey, {
        item,
        fromKey,
        toGx: next.gx,
        toGy: next.gy,
        toGz,
        toKey,
      });
      incomingCount.set(toKey, (incomingCount.get(toKey) ?? 0) + 1);
    }

    // Résolution des conflits : si 2 tapis convergent vers la même case cible au même tick,
    // on n'autorise qu'un seul candidat déterministe (ordre de lecture) pour éviter toute superposition.
    const claimedTargets = new Set<string>();
    const filteredIntents = new Map<string, MoveIntent>();
    for (const [fromKey, intent] of intentsByFrom.entries()) {
      if (claimedTargets.has(intent.toKey)) continue;
      claimedTargets.add(intent.toKey);
      filteredIntents.set(fromKey, intent);
    }

    // Évaluation récursive de libération de case (gère les trains continus ET les boucles fermées de tapis !)
    // États : 0 = non évalué, 1 = en cours (cycle détecté -> un anneau fermé tourne librement), 2 = évalué
    const state = new Map<string, number>();
    const approved = new Map<string, boolean>();

    const canMove = (fromKey: string): boolean => {
      const st = state.get(fromKey) ?? 0;
      if (st === 2) return approved.get(fromKey) ?? false;
      if (st === 1) {
        // Cycle complet de tapis : chaque cube cède sa place au suivant simultanément
        return true;
      }

      const intent = filteredIntents.get(fromKey);
      if (!intent) {
        state.set(fromKey, 2);
        approved.set(fromKey, false);
        return false;
      }

      state.set(fromKey, 1);
      const targetCell = this.getCell(intent.toGx, intent.toGy, intent.toGz);
      let ok = false;

      if (targetCell) {
        if (targetCell.itemId === null) {
          ok = true;
        } else {
          // La case cible contient un cube : elle ne sera libre que si ce cube avance lui aussi ce tick
          ok = canMove(intent.toKey);
        }
      }

      state.set(fromKey, 2);
      approved.set(fromKey, ok);
      return ok;
    };

    for (const fromKey of filteredIntents.keys()) {
      canMove(fromKey);
    }

    // Application simultanée de tous les déplacements approuvés
    const movingIntents: MoveIntent[] = [];
    for (const [fromKey, intent] of filteredIntents.entries()) {
      if (approved.get(fromKey)) {
        movingIntents.push(intent);
      }
    }

    // D'abord vider les anciennes cases
    for (const intent of movingIntents) {
      const oldCell = this.getCell(intent.item.gx, intent.item.gy, intent.item.gz);
      if (oldCell && oldCell.itemId === intent.item.id) {
        oldCell.itemId = null;
      }
    }

    // Puis remplir les nouvelles cases
    for (const intent of movingIntents) {
      intent.item.gx = intent.toGx;
      intent.item.gy = intent.toGy;
      intent.item.gz = intent.toGz;
      const newCell = this.getCell(intent.toGx, intent.toGy, intent.toGz);
      if (newCell) {
        newCell.itemId = intent.item.id;
      }
    }

    // 4. Génération de nouveaux cubes par les Distributeurs (Sources)
    for (const entity of this.entities.values()) {
      if (entity.kind !== 'source') continue;

      if (entity.cooldownTicks > 0) {
        entity.cooldownTicks -= 1;
      }

      if (entity.cooldownTicks <= 0) {
        const out = stepInDirection(entity.gx, entity.gy, entity.dir);
        const outGz = entity.gz;
        const targetCell = this.getCell(out.gx, out.gy, outGz);

        if (
          targetCell &&
          targetCell.itemId === null &&
          this.canAcceptIncomingCube(out.gx, out.gy, outGz)
        ) {
          const cube: CubeItem = {
            id: this.generateId('cube'),
            gx: out.gx,
            gy: out.gy,
            gz: outGz,
            // Part depuis le cœur du Distributeur pour glisser vers la première case !
            prevGx: entity.gx,
            prevGy: entity.gy,
            prevGz: entity.gz,
            value: 1,
            color: RAW_CUBE_COLOR,
            heightScale: 1,
            spawnedThisTick: true,
          };

          this.items.set(cube.id, cube);
          targetCell.itemId = cube.id;
          // Prochaine émission dans `sourceSpawnPeriodTicks` ticks
          entity.cooldownTicks = this.sourceSpawnPeriodTicks;
        }
      }
    }

    return sales;
  }

  private creditSale(item: CubeItem, sales: SaleEvent[]): void {
    const earned = item.value;
    this.money += earned;
    this.totalSoldCubes += 1;
    sales.push({
      gx: item.gx,
      gy: item.gy,
      gz: item.gz,
      amount: earned,
    });
    this.removeItem(item.id);
  }

  /**
   * Crée une petite ligne de démonstration initiale au lancement pour illustrer immédiatement la boucle.
   */
  public seedStarterLine(): void {
    this.placeEntity('source', 1, 2, 0, 1);    // Source orientée Sud-Est (x+1)
    this.placeEntity('conveyor', 2, 2, 0, 1);  // Tapis -> (3,2)
    this.placeEntity('conveyor', 3, 2, 0, 1);  // Tapis -> (4,2)
    this.placeEntity('collector', 4, 2, 0, 1); // Collecteur en (4,2)
  }
}
