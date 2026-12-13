import { GridWorld } from './sim/world.ts';
import { Camera } from './render/camera.ts';
import { IsometricRenderer } from './render/renderer.ts';
import { InputController } from './ui/input.ts';

class IsoFactoryApp {
  private world: GridWorld;
  private camera: Camera;
  private renderer: IsometricRenderer;
  private input: InputController;

  private selectedTile: { gx: number; gy: number } | null = null;
  private lastFrameTimeMs: number = performance.now();
  private tickAccumulatorMs: number = 0;

  // Éléments HUD légers (Jalon 1)
  private coordsEl: HTMLElement | null;
  private zoomEl: HTMLElement | null;
  private gridSizeEl: HTMLElement | null;

  constructor() {
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
    if (!canvas) {
      throw new Error('Élément #game-canvas introuvable dans le DOM.');
    }

    // Grille de départ 6x6 (3 niveaux Z prêts pour la verticalité du Jalon 3)
    this.world = new GridWorld(6, 6, 3);
    this.camera = new Camera();
    this.renderer = new IsometricRenderer(canvas);

    this.coordsEl = document.getElementById('hud-coords');
    this.zoomEl = document.getElementById('hud-zoom');
    this.gridSizeEl = document.getElementById('hud-grid-size');

    // Centrage initial de la caméra sur le plateau 6x6
    this.centerCamera();

    this.input = new InputController(canvas, this.camera, this.world, {
      onTileClick: (gx, gy, button) => {
        if (button === 0) {
          this.selectedTile = { gx, gy };
        } else if (button === 2) {
          this.selectedTile = null;
        }
      },
      onResetCamera: () => {
        this.camera.zoom = 1.1;
        this.centerCamera();
      },
    });

    const resetCamBtn = document.getElementById('btn-center-camera');
    resetCamBtn?.addEventListener('click', () => {
      this.camera.zoom = 1.1;
      this.centerCamera();
    });

    window.addEventListener('resize', () => {
      this.renderer.resize();
    });

    this.updateStaticHud();
    requestAnimationFrame((now) => this.loop(now));
  }

  private centerCamera(): void {
    const { width, height } = this.renderer.getViewportSize();
    this.camera.centerOnGrid(width, height, this.world.width, this.world.height);
  }

  private updateStaticHud(): void {
    if (this.gridSizeEl) {
      this.gridSizeEl.textContent = `${this.world.width}×${this.world.height}`;
    }
  }

  private updateDynamicHud(): void {
    if (this.coordsEl) {
      const h = this.input.hoveredTile;
      this.coordsEl.textContent = h ? `(${h.gx}, ${h.gy}, z:0)` : 'Hors plateau';
    }
    if (this.zoomEl) {
      this.zoomEl.textContent = `${Math.round(this.camera.zoom * 100)}%`;
    }
  }

  /**
   * Boucle principale :
   * - Accumulateur à pas fixe (`tickIntervalMs = 500 ms`) pour la logique
   * - Rendu à 60 FPS avec facteur d'interpolation `tickAlpha` in [0, 1[
   */
  private loop(nowMs: number): void {
    const dtMs = Math.min(100, Math.max(0, nowMs - this.lastFrameTimeMs));
    this.lastFrameTimeMs = nowMs;

    this.tickAccumulatorMs += dtMs;
    while (this.tickAccumulatorMs >= this.world.tickIntervalMs) {
      this.world.stepTick();
      this.tickAccumulatorMs -= this.world.tickIntervalMs;
    }

    const tickAlpha = this.tickAccumulatorMs / this.world.tickIntervalMs;

    this.renderer.render(this.world, this.camera, {
      hoveredTile: this.input.hoveredTile,
      selectedTile: this.selectedTile,
      tickAlpha,
      timeSec: nowMs * 0.001,
    });

    this.updateDynamicHud();
    requestAnimationFrame((next) => this.loop(next));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new IsoFactoryApp();
});
