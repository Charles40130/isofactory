import type { Direction, FloatingFeedback, SaleEvent, ToolKind } from './core/types.ts';
import { rotateDirectionCW } from './sim/entities.ts';
import { GridWorld } from './sim/world.ts';
import { Camera } from './render/camera.ts';
import { IsometricRenderer } from './render/renderer.ts';
import { InputController } from './ui/input.ts';
import { ToolbarUI } from './ui/toolbar.ts';

class IsoFactoryApp {
  private world: GridWorld;
  private camera: Camera;
  private renderer: IsometricRenderer;
  private input: InputController;
  private toolbar: ToolbarUI;

  private activeTool: ToolKind = 'conveyor';
  private placementDir: Direction = 1;

  private feedbacks: FloatingFeedback[] = [];
  private nextFeedbackId: number = 1;

  private lastFrameTimeMs: number = performance.now();
  private tickAccumulatorMs: number = 0;

  private moneyEl: HTMLElement | null;
  private coordsEl: HTMLElement | null;
  private zoomEl: HTMLElement | null;
  private gridSizeEl: HTMLElement | null;

  constructor() {
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
    if (!canvas) {
      throw new Error('Élément #game-canvas introuvable dans le DOM.');
    }

    this.world = new GridWorld(6, 6, 2);
    this.world.seedStarterLine();

    this.camera = new Camera();
    this.renderer = new IsometricRenderer(canvas);

    this.moneyEl = document.getElementById('hud-money');
    this.coordsEl = document.getElementById('hud-coords');
    this.zoomEl = document.getElementById('hud-zoom');
    this.gridSizeEl = document.getElementById('hud-grid-size');

    this.centerCamera();

    this.toolbar = new ToolbarUI({
      onSelectTool: (tool) => this.setTool(tool),
      onRotate: () => this.rotatePlacement(),
    });
    this.toolbar.sync(this.activeTool, this.placementDir);

    this.input = new InputController(canvas, this.camera, this.world, {
      onTileAction: (gx, gy, button) => this.handleTileAction(gx, gy, button),
      onRotate: () => this.rotatePlacement(),
      onSelectToolShortcut: (tool) => this.setTool(tool),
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
    this.updateDynamicHud();
    requestAnimationFrame((now) => this.loop(now));
  }

  private setTool(tool: ToolKind): void {
    this.activeTool = tool;
    this.toolbar.sync(this.activeTool, this.placementDir);
  }

  private rotatePlacement(): void {
    this.placementDir = rotateDirectionCW(this.placementDir);
    this.toolbar.sync(this.activeTool, this.placementDir);
  }

  private handleTileAction(gx: number, gy: number, button: number): void {
    if (button === 2 || this.activeTool === 'eraser') {
      this.world.removeEntityAt(gx, gy, 0);
      return;
    }

    if (button === 0) {
      this.world.placeEntity(this.activeTool, gx, gy, 0, this.placementDir);

      // Ergonomie bonus : quand on vient de poser une Entrée de Tunnel (`tunnel_in`),
      // on bascule automatiquement sur la Sortie de Tunnel (`tunnel_out`) dans la même direction !
      if (this.activeTool === 'tunnel_in') {
        this.setTool('tunnel_out');
      } else if (this.activeTool === 'tunnel_out') {
        this.setTool('tunnel_in');
      }
    }
  }

  private spawnSaleFeedbacks(sales: SaleEvent[]): void {
    for (const sale of sales) {
      const color =
        sale.painted && sale.pressed
          ? '#fbbf24'
          : sale.pressed
          ? '#c4b5fd'
          : sale.painted
          ? '#fda4af'
          : '#34d399';

      this.feedbacks.push({
        id: `fb_${this.nextFeedbackId++}`,
        wx: sale.gx,
        wy: sale.gy,
        wz: sale.gz,
        text: `+$${sale.amount}`,
        color,
        ageSec: 0,
        durationSec: 1.0,
      });
    }
  }

  private updateFeedbacks(dtSec: number): void {
    for (let i = this.feedbacks.length - 1; i >= 0; i--) {
      this.feedbacks[i].ageSec += dtSec;
      if (this.feedbacks[i].ageSec >= this.feedbacks[i].durationSec) {
        this.feedbacks.splice(i, 1);
      }
    }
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
    if (this.moneyEl) {
      this.moneyEl.textContent = `$${this.world.money}`;
    }
    if (this.coordsEl) {
      const h = this.input.hoveredTile;
      this.coordsEl.textContent = h ? `(${h.gx}, ${h.gy})` : 'Hors plateau';
    }
    if (this.zoomEl) {
      this.zoomEl.textContent = `${Math.round(this.camera.zoom * 100)}%`;
    }
  }

  private loop(nowMs: number): void {
    const dtMs = Math.min(100, Math.max(0, nowMs - this.lastFrameTimeMs));
    this.lastFrameTimeMs = nowMs;

    this.tickAccumulatorMs += dtMs;
    while (this.tickAccumulatorMs >= this.world.tickIntervalMs) {
      const sales = this.world.stepTick();
      this.spawnSaleFeedbacks(sales);
      this.tickAccumulatorMs -= this.world.tickIntervalMs;
    }

    this.updateFeedbacks(dtMs * 0.001);
    const tickAlpha = this.tickAccumulatorMs / this.world.tickIntervalMs;

    this.renderer.render(this.world, this.camera, {
      hoveredTile: this.input.hoveredTile,
      activeTool: this.activeTool,
      placementDir: this.placementDir,
      tickAlpha,
      timeSec: nowMs * 0.001,
      feedbacks: this.feedbacks,
    });

    this.updateDynamicHud();
    requestAnimationFrame((next) => this.loop(next));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new IsoFactoryApp();
});
