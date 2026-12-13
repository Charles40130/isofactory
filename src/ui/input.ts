import { worldToTile } from '../core/iso.ts';
import type { GridWorld } from '../sim/world.ts';
import type { Camera } from '../render/camera.ts';

export interface InputCallbacks {
  onTileClick?: (gx: number, gy: number, button: number) => void;
  onResetCamera?: () => void;
}

/**
 * Gestionnaire d'entrées souris & clavier pour la caméra et l'interaction grille :
 * - Survol précis via `camera.screenToWorld` + `worldToTile` (inversion `unproject` à z = 0)
 * - Déplacement panoramique : clic droit glissé, clic molette glissé, ou clic gauche glissé
 * - Clic court sur une case : sélectionne / interagit sans déclencher de déplacement involontaire
 * - Molette souris : zoom progressif centré sur le curseur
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
  private startScreenX: number = 0;
  private startScreenY: number = 0;
  private lastScreenX: number = 0;
  private lastScreenY: number = 0;
  private dragThresholdPx: number = 5;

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

  private bindEvents(): void {
    // Désactive le menu contextuel natif pour autoriser le panoramique (et plus tard la suppression) au clic droit
    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    this.canvas.addEventListener('mousedown', (e) => {
      const pos = this.getCanvasCoords(e);
      this.pointerDown = true;
      this.activeButton = e.button;
      this.startScreenX = pos.x;
      this.startScreenY = pos.y;
      this.lastScreenX = pos.x;
      this.lastScreenY = pos.y;
      this.isPanning = false;

      // Clic droit (2) ou molette (1) : intention panoramique immédiate
      if (e.button === 1 || e.button === 2) {
        this.canvas.style.cursor = 'grabbing';
      }
    });

    window.addEventListener('mousemove', (e) => {
      const pos = this.getCanvasCoords(e);

      if (this.pointerDown) {
        const dx = pos.x - this.lastScreenX;
        const dy = pos.y - this.lastScreenY;
        const totalDist = Math.hypot(pos.x - this.startScreenX, pos.y - this.startScreenY);

        if (!this.isPanning && totalDist >= this.dragThresholdPx) {
          this.isPanning = true;
          this.canvas.style.cursor = 'grabbing';
        }

        if (this.isPanning) {
          this.camera.pan(dx, dy);
        }

        this.lastScreenX = pos.x;
        this.lastScreenY = pos.y;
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
      this.canvas.style.cursor = 'grab';

      this.updateHover(pos.x, pos.y);

      if (!wasPanning && this.hoveredTile && this.callbacks.onTileClick) {
        this.callbacks.onTileClick(this.hoveredTile.gx, this.hoveredTile.gy, button);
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
      if (e.key === 'c' || e.key === 'C' || e.key === 'Home') {
        this.callbacks.onResetCamera?.();
      }
    });
  }
}
