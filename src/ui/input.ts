import { worldToTile } from '../core/iso.ts';
import type { GridWorld } from '../sim/world.ts';
import type { Camera } from '../render/camera.ts';
import type { ToolKind } from '../core/types.ts';

export interface InputCallbacks {
  /** Action sur une tuile (clic gauche = pose/gomme, clic droit court = suppression) */
  onTileAction?: (gx: number, gy: number, button: number) => void;
  onRotate?: () => void;
  onSelectToolShortcut?: (tool: ToolKind) => void;
  onResetCamera?: () => void;
}

/**
 * Gestionnaire d'entrées souris & clavier :
 * - Clic gauche (court ou glissé sur les cases) : pose l'outil actif (peinture de tapis fluide !)
 * - Clic droit glissé (> 5 px) ou Clic molette glissé : panoramique caméra
 * - Clic droit court (< 5 px) sur une case : supprime immédiatement le bâtiment sous le curseur
 * - Molette : zoom centré sur le curseur
 * - Touche `R` : pivote l'orientation de pose (`0 -> 1 -> 2 -> 3`)
 * - Touches `1-4` : sélection rapide d'outil
 */
export class InputController {
  private canvas: HTMLCanvasElement;
  private camera: Camera;
  private world: GridWorld;
  private callbacks: InputCallbacks;

  public hoveredTile: { gx: number; gy: number } | null = null;
  public isPanning: boolean = false;

  private pointerDown: boolean = false;
  private activeButton: number = -1;
  private spacePressed: boolean = false;
  private startScreenX: number = 0;
  private startScreenY: number = 0;
  private lastScreenX: number = 0;
  private lastScreenY: number = 0;
  private lastPaintedTileKey: string | null = null;
  private readonly dragThresholdPx: number = 5;

  constructor(
    canvas: HTMLCanvasElement,
    camera: Camera,
    world: GridWorld,
    callbacks: InputCallbacks = {}
  ) {
    this.canvas = canvas;
    this.camera = camera;
    this.world = world;
    this.callbacks = callbacks;

    this.bindEvents();
  }

  private getCanvasCoords(e: MouseEvent | WheelEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  private updateHover(screenX: number, screenY: number): void {
    const worldPos = this.camera.screenToWorld(screenX, screenY);
    const { gx, gy } = worldToTile(worldPos.x, worldPos.y, 0);

    if (this.world.isInside(gx, gy, 0)) {
      this.hoveredTile = { gx, gy };
    } else {
      this.hoveredTile = null;
    }
  }

  private tryPaintCurrentTile(button: number): void {
    if (!this.hoveredTile) return;
    const key = `${this.hoveredTile.gx},${this.hoveredTile.gy}`;
    if (this.lastPaintedTileKey === key) return;
    this.lastPaintedTileKey = key;
    this.callbacks.onTileAction?.(this.hoveredTile.gx, this.hoveredTile.gy, button);
  }

  private bindEvents(): void {
    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    this.canvas.addEventListener('mousedown', (e) => {
      const pos = this.getCanvasCoords(e);
      this.updateHover(pos.x, pos.y);

      this.pointerDown = true;
      this.activeButton = e.button;
      this.startScreenX = pos.x;
      this.startScreenY = pos.y;
      this.lastScreenX = pos.x;
      this.lastScreenY = pos.y;
      this.isPanning = false;
      this.lastPaintedTileKey = null;

      // Clic molette (1) ou Espace + Clic gauche : panoramique immédiat
      if (e.button === 1 || (e.button === 0 && this.spacePressed)) {
        this.isPanning = true;
        this.canvas.style.cursor = 'grabbing';
        return;
      }

      // Clic gauche sur le plateau : pose immédiate (et peinture continue si on glisse sur d'autres cases)
      // Si clic gauche HORS du plateau : permet aussi de glisser pour déplacer la caméra !
      if (e.button === 0 && this.hoveredTile) {
        this.tryPaintCurrentTile(0);
      }
    });

    window.addEventListener('mousemove', (e) => {
      const pos = this.getCanvasCoords(e);

      if (this.pointerDown) {
        const dx = pos.x - this.lastScreenX;
        const dy = pos.y - this.lastScreenY;
        const totalDist = Math.hypot(pos.x - this.startScreenX, pos.y - this.startScreenY);

        // Panoramique au clic droit glissé, clic molette, ou clic gauche démarré hors du plateau
        const wantsPan =
          this.activeButton === 1 ||
          this.activeButton === 2 ||
          (this.activeButton === 0 && this.spacePressed) ||
          (this.activeButton === 0 && this.lastPaintedTileKey === null);

        if (wantsPan && !this.isPanning && totalDist >= this.dragThresholdPx) {
          this.isPanning = true;
          this.canvas.style.cursor = 'grabbing';
        }

        if (this.isPanning) {
          this.camera.pan(dx, dy);
          this.lastScreenX = pos.x;
          this.lastScreenY = pos.y;
          this.updateHover(pos.x, pos.y);
          return;
        }

        this.lastScreenX = pos.x;
        this.lastScreenY = pos.y;
        this.updateHover(pos.x, pos.y);

        // Peinture continue de tapis / gomme au clic gauche maintenu
        if (this.activeButton === 0 && this.lastPaintedTileKey !== null) {
          this.tryPaintCurrentTile(0);
        }
        return;
      }

      this.updateHover(pos.x, pos.y);
    });

    window.addEventListener('mouseup', (e) => {
      if (!this.pointerDown) return;
      const pos = this.getCanvasCoords(e);
      const wasPanning = this.isPanning;
      const button = this.activeButton;

      this.pointerDown = false;
      this.isPanning = false;
      this.activeButton = -1;
      this.lastPaintedTileKey = null;
      this.canvas.style.cursor = 'crosshair';

      this.updateHover(pos.x, pos.y);

      // Clic droit court (sans glisser la caméra) -> supprime le bâtiment sur la case
      if (!wasPanning && button === 2 && this.hoveredTile) {
        this.callbacks.onTileAction?.(this.hoveredTile.gx, this.hoveredTile.gy, 2);
      }
    });

    this.canvas.addEventListener('mouseleave', () => {
      if (!this.pointerDown) {
        this.hoveredTile = null;
      }
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const pos = this.getCanvasCoords(e);
        const zoomStep = e.deltaY < 0 ? 1.12 : 1 / 1.12;
        this.camera.zoomAt(zoomStep, pos.x, pos.y);
        this.updateHover(pos.x, pos.y);
      },
      { passive: false }
    );

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') {
        this.spacePressed = true;
      }
      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        this.callbacks.onRotate?.();
      } else if (e.key === '1') {
        this.callbacks.onSelectToolShortcut?.('source');
      } else if (e.key === '2') {
        this.callbacks.onSelectToolShortcut?.('conveyor');
      } else if (e.key === '3') {
        this.callbacks.onSelectToolShortcut?.('collector');
      } else if (e.key === '4' || e.key === 'Delete' || e.key === 'Backspace') {
        this.callbacks.onSelectToolShortcut?.('eraser');
      } else if (e.key === 'c' || e.key === 'C' || e.key === 'Home') {
        this.callbacks.onResetCamera?.();
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        this.spacePressed = false;
      }
    });
  }
}
