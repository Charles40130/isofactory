import { project } from '../core/iso.ts';
import type { Vec2 } from '../core/types.ts';

/**
 * Caméra 2D interactive pilotant la vue isométrique :
 * - Transformation Monde -> Écran :
 *     screenX = worldX * zoom + offsetX
 *     screenY = worldY * zoom + offsetY
 * - Panoramique fluide (clic droit, clic molette, ou glisser clic gauche)
 * - Zoom centré exactement sur la position du curseur souris
 */
export class Camera {
  public offsetX: number = 0;
  public offsetY: number = 0;
  public zoom: number = 1.1;

  public readonly minZoom: number = 0.45;
  public readonly maxZoom: number = 2.6;

  /**
   * Centre proprement la caméra sur une grille de taille `gridWidth x gridHeight`.
   */
  public centerOnGrid(
    viewportWidth: number,
    viewportHeight: number,
    gridWidth: number,
    gridHeight: number
  ): void {
    const centerWorld = project(gridWidth / 2, gridHeight / 2, 0);
    // Légèrement remonté pour équilibrer visuellement l'épaisseur du socle diorama et le HUD
    this.offsetX = viewportWidth * 0.5 - centerWorld.x * this.zoom;
    this.offsetY = viewportHeight * 0.48 - centerWorld.y * this.zoom;
  }

  /**
   * Convertit des coordonnées écran (pixels CSS relatifs au canvas) vers l'espace monde 2D (avant unproject).
   */
  public screenToWorld(screenX: number, screenY: number): Vec2 {
    return {
      x: (screenX - this.offsetX) / this.zoom,
      y: (screenY - this.offsetY) / this.zoom,
    };
  }

  /**
   * Convertit des coordonnées de l'espace monde 2D vers l'écran (pixels CSS).
   */
  public worldToScreen(worldX: number, worldY: number): Vec2 {
    return {
      x: worldX * this.zoom + this.offsetX,
      y: worldY * this.zoom + this.offsetY,
    };
  }

  /**
   * Déplace la caméra de (dx, dy) en pixels CSS.
   */
  public pan(dx: number, dy: number): void {
    this.offsetX += dx;
    this.offsetY += dy;
  }

  /**
   * Applique un facteur de zoom tout en conservant immobile le point monde sous `(pivotScreenX, pivotScreenY)`.
   */
  public zoomAt(factor: number, pivotScreenX: number, pivotScreenY: number): void {
    const worldBefore = this.screenToWorld(pivotScreenX, pivotScreenY);
    const nextZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom * factor));
    if (nextZoom === this.zoom) return;

    this.zoom = nextZoom;
    this.offsetX = pivotScreenX - worldBefore.x * this.zoom;
    this.offsetY = pivotScreenY - worldBefore.y * this.zoom;
  }
}
