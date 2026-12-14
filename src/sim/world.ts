import type {
  CellData,
  CubeItem,
  Direction,
  Entity,
  EntityKind,
  SaleEvent,
} from '../core/types.ts';
import { MAX_TUNNEL_SPAN, stepInDirection } from './entities.ts';

export const RAW_CUBE_COLOR = '#e2e8f0';
export const PAINTED_CUBE_COLOR = '#f43f5e';
export const PRESSED_ONLY_COLOR = '#93c5fd';
export const PAINTED_AND_PRESSED_COLOR = '#fbbf24';

/**
 * Modèle logique pur de la grille 3D `grid[x][y][z]` et de la simulation à pas fixe (`stepTick`).
 *
 * Zéro superposition d'étages aériens encombrants : tous les bâtiments se posent proprement à `z = 0`,
 * et la couche `z = 1` de `grid[x][y][z]` est exploitée en interne comme second canal orthogonal
 * de l'**Échangeur Croisé 1×1 (`crossover`)**, permettant à deux flux perpendiculaires de traverser
 * la même case simultanément au même tick sans jamais se bloquer ni se mélanger !
 *
 * Blocs logistiques & machines supportés :
 * - **Distributeur (`source`)** : produit des cubes `$1`.
 * - **Tapis (`conveyor`)** : achemine les cubes dans sa direction `dir`.
 * - **Répartiteur (`splitter`)** : divise un flux entrant en alternance 50/50 entre sa sortie **Avant (`dir`)**
 *   et sa sortie **Droite (`(dir + 1) % 4`)** (avec report automatique sur l'autre branche si l'une est bloquée !).
 * - **Échangeur 1×1 (`crossover`)** : fait se croiser 2 lignes perpendiculaires en 1 seule case en conservant
 *   la direction d'arrivée (`travelDir`) de chaque cube.
 * - **Tunnel Entrée (`tunnel_in`) & Sortie (`tunnel_out`)** : fait plonger le cube sous le plateau (`z < 0`)
 *   et le téléporte proprement jusqu'à la bouche `tunnel_out` alignée dans la même direction (portée 1 à 4 cases).
 * - **Peintre (`painter`)** : colore le cube et multiplie sa valeur `×2`.
 * - **Presse (`press`)** : façonne un lingot poli et multiplie sa valeur `×3`.
 * - **Collecteur (`collector`)** : vend les cubes entrants (`+$`).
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
  public sourceSpawnPeriodTicks: number = 2;

  public money: number = 0;
  public totalSoldCubes: number = 0;

  private nextIdCounter: number = 1;

  constructor(width: number = 6, height: number = 6, maxLevels: number = 2) {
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

  public placeEntity(
    kind: EntityKind,
    gx: number,
    gy: number,
    gz: number = 0,
    dir: Direction = 1
  ): Entity | null {
    const cell = this.getCell(gx, gy, 0);
    if (!cell) return null;

    if (cell.entityId) {
      const existing = this.entities.get(cell.entityId);
      if (existing && existing.kind === kind && (kind === 'crossover' || kind === 'collector' || existing.dir === dir)) {
        return existing;
      }
      this.removeEntityAt(gx, gy, 0);
    }

    // Nettoyage des deux canaux d'items éventuels (0 et 1 pour crossover) si on remplace le bâtiment
    for (let z = 0; z < this.maxLevels; z++) {
      const c = this.getCell(gx, gy, z);
      if (c && c.itemId) {
        this.removeItem(c.itemId);
      }
    }

    const entity: Entity = {
      id: this.generateId('ent'),
      kind,
      gx,
      gy,
      gz: 0,
      dir,
      cooldownTicks: 0,
      lastActiveTick: -10,
      toggleIndex: 0,
    };

    this.entities.set(entity.id, entity);
    cell.entityId = entity.id;
    return entity;
  }

  public removeEntityAt(gx: number, gy: number, _gz: number = 0): boolean {
    const cell = this.getCell(gx, gy, 0);
    if (!cell) return false;

    let changed = false;
    for (let z = 0; z < this.maxLevels; z++) {
      const c = this.getCell(gx, gy, z);
      if (c && c.itemId) {
        this.removeItem(c.itemId);
        changed = true;
      }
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
   * Recherche la Bouche de Sortie (`tunnel_out`) appairée à une Bouche d'Entrée (`tunnel_in`) située en `(gx, gy)`
   * et orientée selon `dir`, dans un rayon de `1` à `MAX_TUNNEL_SPAN` cases franchies (soit distance `2..MAX_TUNNEL_SPAN+1`).
   * Si un autre `tunnel_in` de même axe s'interpose avant, la recherche s'arrête pour éviter les croisements ambigus.
   */
  public findPairedTunnelExit(gx: number, gy: number, dir: Direction): Entity | null {
    for (let dist = 1; dist <= MAX_TUNNEL_SPAN + 1; dist++) {
      const p = stepInDirection(gx, gy, dir, dist);
      if (!this.isInside(p.gx, p.gy, 0)) break;
      const ent = this.getEntityAt(p.gx, p.gy, 0);
      if (!ent) continue;
      if (ent.kind === 'tunnel_out' && ent.dir === dir) {
        return ent;
      }
      if (ent.kind === 'tunnel_in' && ent.dir === dir) {
        break;
      }
    }
    return null;
  }

  /**
   * Inversement, permet à une bouche `tunnel_out` de savoir quelle bouche `tunnel_in` est connectée à elle
   * (utile pour afficher l'aperçu du lien souterrain au survol !).
   */
  public findPairedTunnelEntry(gx: number, gy: number, dir: Direction): Entity | null {
    const backDir = ((dir + 2) % 4) as Direction;
    for (let dist = 1; dist <= MAX_TUNNEL_SPAN + 1; dist++) {
      const p = stepInDirection(gx, gy, backDir, dist);
      if (!this.isInside(p.gx, p.gy, 0)) break;
      const ent = this.getEntityAt(p.gx, p.gy, 0);
      if (!ent) continue;
      if (ent.kind === 'tunnel_out' && ent.dir === dir) {
        break;
      }
      if (ent.kind === 'tunnel_in' && ent.dir === dir) {
        return ent;
      }
    }
    return null;
  }

  /**
   * Indique si le bâtiment en `(gx, gy)` accepte un cube arrivant dans la direction `incomingDir`,
   * et retourne le canal `gz` de stockage sur cette case :
   * - `0` pour tous les bâtiments standards
   * - `incomingDir % 2` (`0` ou `1`) pour un Échangeur Croisé `crossover` (deux voies perpendiculaires indépendantes !)
   */
  public getAcceptanceSlot(
    gx: number,
    gy: number,
    incomingDir: Direction
  ): { gx: number; gy: number; gz: number } | null {
    const receiver = this.getEntityAt(gx, gy, 0);
    if (!receiver) return null;

    switch (receiver.kind) {
      case 'conveyor':
      case 'collector':
        return { gx, gy, gz: 0 };

      case 'crossover':
        // Canal 0 pour l'axe N-E / S-O (dirs 0 et 2), Canal 1 pour l'axe S-E / N-O (dirs 1 et 3)
        return { gx, gy, gz: incomingDir % 2 };

      case 'painter':
      case 'press':
      case 'tunnel_in':
      case 'splitter':
        // Bâtiments orientés à entrée arrière : acceptent les cubes alignés avec leur direction `dir`
        if (receiver.dir === incomingDir) {
          return { gx, gy, gz: 0 };
        }
        return null;

      case 'tunnel_out':
      case 'source':
        // Une sortie de tunnel ou une source n'acceptent pas d'entrée par la surface
        return null;
    }
  }

  /**
   * Retourne la liste ordonnée des sorties candidates `{ toGx, toGy, toGz, outDir, isTunnelJump }`
   * pour un cube donné posé sur `host` :
   * - Pour un `splitter`, renvoie `[sortie préférée, sortie secondaire]` selon `host.toggleIndex` (alternance 50/50 !).
   * - Pour un `crossover`, propulse le cube tout droit dans sa direction d'entrée `item.travelDir` !
   * - Pour un `tunnel_in`, propulse le cube sous terre directement vers la bouche `tunnel_out` appairée !
   */
  private getCandidateTargets(
    item: CubeItem,
    host: Entity
  ): Array<{
    toGx: number;
    toGy: number;
    toGz: number;
    outDir: Direction;
    isTunnelJump: boolean;
  }> {
    const candidates: Array<{
      toGx: number;
      toGy: number;
      toGz: number;
      outDir: Direction;
      isTunnelJump: boolean;
    }> = [];

    if (
      host.kind === 'conveyor' ||
      host.kind === 'painter' ||
      host.kind === 'press' ||
      host.kind === 'tunnel_out'
    ) {
      const next = stepInDirection(host.gx, host.gy, host.dir);
      const slot = this.getAcceptanceSlot(next.gx, next.gy, host.dir);
      if (slot) {
        candidates.push({
          toGx: slot.gx,
          toGy: slot.gy,
          toGz: slot.gz,
          outDir: host.dir,
          isTunnelJump: false,
        });
      }
      return candidates;
    }

    if (host.kind === 'crossover') {
      const dir = item.travelDir;
      const next = stepInDirection(host.gx, host.gy, dir);
      const slot = this.getAcceptanceSlot(next.gx, next.gy, dir);
      if (slot) {
        candidates.push({
          toGx: slot.gx,
          toGy: slot.gy,
          toGz: slot.gz,
          outDir: dir,
          isTunnelJump: false,
        });
      }
      return candidates;
    }

    if (host.kind === 'tunnel_in') {
      const exit = this.findPairedTunnelExit(host.gx, host.gy, host.dir);
      if (exit) {
        candidates.push({
          toGx: exit.gx,
          toGy: exit.gy,
          toGz: 0,
          outDir: exit.dir,
          isTunnelJump: true,
        });
      }
      return candidates;
    }

    if (host.kind === 'splitter') {
      // Le Répartiteur divise le flux entre Avant (dir) et Droite ((dir + 1) % 4), ou Gauche ((dir + 3) % 4) si connecté !
      // Mieux encore : un Répartiteur 3-voies intelligent ou 2-voies (Avant + Droite / Gauche) ?
      // Regardons les 3 sorties possibles hors entrée arrière (Avant, Droite, Gauche) :
      // s'il y a des bâtiments récepteurs connectés sur certaines de ces 3 faces (Avant, Droite, Gauche),
      // le Splitter répartit équitablement en tourniquet (round-robin) entre TOUTES les sorties valides branchées !
      // C'est ultra intuitif : que le joueur branche Gauche+Droite (T), Avant+Droite, ou Avant+Gauche+Droite (1->3), ça marche tout seul sans avoir besoin d'un "Splitter Gauche" et d'un "Splitter Droite" séparés !
      const frontDir = host.dir;
      const rightDir = ((host.dir + 1) % 4) as Direction;
      const leftDir = ((host.dir + 3) % 4) as Direction;
      const possibleDirs: Direction[] = [frontDir, rightDir, leftDir];

      const validBranches: Array<{
        toGx: number;
        toGy: number;
        toGz: number;
        outDir: Direction;
        isTunnelJump: boolean;
      }> = [];

      for (const d of possibleDirs) {
        const next = stepInDirection(host.gx, host.gy, d);
        const slot = this.getAcceptanceSlot(next.gx, next.gy, d);
        if (slot) {
          validBranches.push({
            toGx: slot.gx,
            toGy: slot.gy,
            toGz: slot.gz,
            outDir: d,
            isTunnelJump: false,
          });
        }
      }

      if (validBranches.length > 0) {
        const startIdx = host.toggleIndex % validBranches.length;
        for (let offset = 0; offset < validBranches.length; offset++) {
          candidates.push(validBranches[(startIdx + offset) % validBranches.length]);
        }
      }
      return candidates;
    }

    return candidates;
  }

  private applyMachineTransformation(item: CubeItem, machine: Entity): void {
    if (machine.kind === 'painter') {
      machine.lastActiveTick = this.tickCount;
      if (!item.painted) {
        item.painted = true;
        item.value *= 2;
      }
      item.color = item.pressed ? PAINTED_AND_PRESSED_COLOR : PAINTED_CUBE_COLOR;
    } else if (machine.kind === 'press') {
      machine.lastActiveTick = this.tickCount;
      if (!item.pressed) {
        item.pressed = true;
        item.value *= 3;
        item.heightScale = 0.52;
        item.widthScale = 1.22;
      }
      item.color = item.painted ? PAINTED_AND_PRESSED_COLOR : PRESSED_ONLY_COLOR;
    } else if (
      machine.kind === 'tunnel_in' ||
      machine.kind === 'tunnel_out' ||
      machine.kind === 'splitter' ||
      machine.kind === 'crossover'
    ) {
      machine.lastActiveTick = this.tickCount;
    }
  }

  public stepTick(): SaleEvent[] {
    this.tickCount += 1;
    const sales: SaleEvent[] = [];

    // 1. Figer la position de départ pour l'interpolation 60 FPS
    for (const item of this.items.values()) {
      item.prevGx = item.gx;
      item.prevGy = item.gy;
      item.prevGz = 0;
      item.spawnedThisTick = false;
      item.emergedFromTunnelThisTick = false;
    }

    // 2. Vente des cubes présents sur un Collecteur
    for (const item of [...this.items.values()]) {
      const host = this.getEntityAt(item.gx, item.gy, 0);
      if (host && host.kind === 'collector') {
        this.creditSale(item, sales);
      }
    }

    // 3. Résolution des déplacements (avec prise en charge du fallback de branche des Splitters)
    interface MoveIntent {
      item: CubeItem;
      host: Entity;
      fromKey: string;
      toGx: number;
      toGy: number;
      toGz: number;
      toKey: string;
      outDir: Direction;
      isTunnelJump: boolean;
    }

    const keyOf = (x: number, y: number, z: number) => `${x},${y},${z}`;

    // Map de tous les candidats par case source
    const allCandidatesByFrom = new Map<
      string,
      {
        item: CubeItem;
        host: Entity;
        options: Array<{
          toGx: number;
          toGy: number;
          toGz: number;
          outDir: Direction;
          isTunnelJump: boolean;
        }>;
      }
    >();

    for (const item of this.items.values()) {
      const host = this.getEntityAt(item.gx, item.gy, 0);
      if (!host) continue;
      const options = this.getCandidateTargets(item, host);
      if (options.length === 0) continue;
      allCandidatesByFrom.set(keyOf(item.gx, item.gy, item.gz), {
        item,
        host,
        options,
      });
    }

    // Sélection de l'option active : pour un Splitter, si la branche n°0 est occupée par un cube immobile,
    // on bascule automatiquement sur la branche secondaire libre !
    const claimedTargets = new Set<string>();
    const chosenIntents = new Map<string, MoveIntent>();

    // Première passe : enregistrer l'intention prioritaire (option 0)
    for (const [fromKey, entry] of allCandidatesByFrom.entries()) {
      const opt = entry.options[0];
      const toKey = keyOf(opt.toGx, opt.toGy, opt.toGz);
      if (claimedTargets.has(toKey)) {
        // Si collision immédiate et qu'une 2e branche de splitter existe, essayons la 2e
        const alt = entry.options.find(
          (o) => !claimedTargets.has(keyOf(o.toGx, o.toGy, o.toGz))
        );
        if (!alt) continue;
        const altKey = keyOf(alt.toGx, alt.toGy, alt.toGz);
        claimedTargets.add(altKey);
        chosenIntents.set(fromKey, {
          item: entry.item,
          host: entry.host,
          fromKey,
          ...alt,
          toKey: altKey,
        });
        continue;
      }
      claimedTargets.add(toKey);
      chosenIntents.set(fromKey, {
        item: entry.item,
        host: entry.host,
        fromKey,
        ...opt,
        toKey,
      });
    }

    const evaluateMoves = () => {
      const state = new Map<string, number>();
      const approved = new Map<string, boolean>();

      const canMove = (fromKey: string): boolean => {
        const st = state.get(fromKey) ?? 0;
        if (st === 2) return approved.get(fromKey) ?? false;
        if (st === 1) return true;

        const intent = chosenIntents.get(fromKey);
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
            ok = canMove(intent.toKey);
          }
        }

        state.set(fromKey, 2);
        approved.set(fromKey, ok);
        return ok;
      };

      for (const fromKey of chosenIntents.keys()) {
        canMove(fromKey);
      }
      return approved;
    };

    let approved = evaluateMoves();

    // Seconde chance pour les Splitters dont la branche prioritaire est bloquée en aval :
    // ils essaient leur branche alternative libre !
    let switchedBranch = false;
    for (const [fromKey, entry] of allCandidatesByFrom.entries()) {
      if (entry.options.length <= 1) continue;
      if (approved.get(fromKey)) continue;

      for (let i = 1; i < entry.options.length; i++) {
        const alt = entry.options[i];
        const altKey = keyOf(alt.toGx, alt.toGy, alt.toGz);
        if (claimedTargets.has(altKey)) continue;
        const targetCell = this.getCell(alt.toGx, alt.toGy, alt.toGz);
        if (targetCell && (targetCell.itemId === null || approved.get(altKey))) {
          const prev = chosenIntents.get(fromKey);
          if (prev) claimedTargets.delete(prev.toKey);
          claimedTargets.add(altKey);
          chosenIntents.set(fromKey, {
            item: entry.item,
            host: entry.host,
            fromKey,
            ...alt,
            toKey: altKey,
          });
          switchedBranch = true;
          break;
        }
      }
    }

    if (switchedBranch) {
      approved = evaluateMoves();
    }

    const movingIntents: MoveIntent[] = [];
    for (const [fromKey, intent] of chosenIntents.entries()) {
      if (approved.get(fromKey)) {
        movingIntents.push(intent);
      }
    }

    // Vider les cellules de départ
    for (const intent of movingIntents) {
      const oldCell = this.getCell(intent.item.gx, intent.item.gy, intent.item.gz);
      if (oldCell && oldCell.itemId === intent.item.id) {
        oldCell.itemId = null;
      }
      if (intent.host.kind === 'splitter') {
        intent.host.toggleIndex = (intent.host.toggleIndex + 1) % 6;
      }
    }

    // Remplir les cellules d'arrivée
    for (const intent of movingIntents) {
      const cube = intent.item;
      cube.gx = intent.toGx;
      cube.gy = intent.toGy;
      cube.gz = intent.toGz;
      cube.travelDir = intent.outDir;

      if (intent.isTunnelJump) {
        // Pour que le cube surgisse élégamment de la bouche `tunnel_out` sans voler en diagonale
        // à travers tout le plateau au-dessus des autres bâtiments !
        cube.prevGx = intent.toGx;
        cube.prevGy = intent.toGy;
        cube.emergedFromTunnelThisTick = true;
        intent.host.lastActiveTick = this.tickCount;
      }

      const newCell = this.getCell(intent.toGx, intent.toGy, intent.toGz);
      if (newCell) {
        newCell.itemId = cube.id;
      }

      const hostMachine = this.getEntityAt(intent.toGx, intent.toGy, 0);
      if (hostMachine) {
        this.applyMachineTransformation(cube, hostMachine);
      }
    }

    // 4. Génération de nouveaux cubes par les Distributeurs
    for (const entity of this.entities.values()) {
      if (entity.kind !== 'source') continue;

      if (entity.cooldownTicks > 0) {
        entity.cooldownTicks -= 1;
      }

      if (entity.cooldownTicks <= 0) {
        const out = stepInDirection(entity.gx, entity.gy, entity.dir);
        const slot = this.getAcceptanceSlot(out.gx, out.gy, entity.dir);
        if (!slot) continue;

        const targetCell = this.getCell(slot.gx, slot.gy, slot.gz);
        if (targetCell && targetCell.itemId === null) {
          const cube: CubeItem = {
            id: this.generateId('cube'),
            gx: slot.gx,
            gy: slot.gy,
            gz: slot.gz,
            prevGx: entity.gx,
            prevGy: entity.gy,
            prevGz: 0,
            travelDir: entity.dir,
            value: 1,
            color: RAW_CUBE_COLOR,
            heightScale: 1,
            widthScale: 1,
            painted: false,
            pressed: false,
            spawnedThisTick: true,
            emergedFromTunnelThisTick: false,
          };

          this.items.set(cube.id, cube);
          targetCell.itemId = cube.id;
          entity.cooldownTicks = this.sourceSpawnPeriodTicks;
          entity.lastActiveTick = this.tickCount;

          const outMachine = this.getEntityAt(slot.gx, slot.gy, 0);
          if (outMachine) {
            this.applyMachineTransformation(cube, outMachine);
          }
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
      gz: 0,
      amount: earned,
      painted: item.painted,
      pressed: item.pressed,
    });
    this.removeItem(item.id);
  }

  /**
   * Scène de démonstration mettant en scène de façon ultra-épurée (zéro superposition aérienne !) :
   * - Un **Répartiteur (`splitter`)** qui alimente deux branches
   * - Un **Peintre (`×2`)** et une **Presse (`×3`)**
   * - Un **Échangeur Croisé 1×1 (`crossover`)** où deux lignes perpendiculaires se croisent proprement à plat !
   */
  public seedStarterLine(): void {
    // Ligne principale (y = 2, direction 1 = Sud-Est) :
    // Source(0,2) -> Peintre(1,2) -> Échangeur 1×1 (2,2) -> Presse(3,2) -> Collecteur(4,2) ($6)
    this.placeEntity('source', 0, 2, 0, 1);
    this.placeEntity('painter', 1, 2, 0, 1);
    this.placeEntity('crossover', 2, 2, 0, 1);
    this.placeEntity('press', 3, 2, 0, 1);
    this.placeEntity('collector', 4, 2, 0, 1);

    // Ligne transversale croisant la première à plat en (2,2) (x = 2, direction 2 = Sud-Ouest) :
    // Source(2,0) -> Tapis(2,1) -> [traverse l'Échangeur (2,2)] -> Répartiteur(2,3)
    //   ├─ tout droit -> Collecteur(2,4)
    //   └─ à droite (dir 3 = N-O -> x=1, y=3) -> Collecteur(1,3)
    this.placeEntity('source', 2, 0, 0, 2);
    this.placeEntity('conveyor', 2, 1, 0, 2);
    this.placeEntity('splitter', 2, 3, 0, 2);
    this.placeEntity('collector', 2, 4, 0, 2);
    this.placeEntity('collector', 1, 3, 0, 3);
  }
}
