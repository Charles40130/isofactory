import { BOARD_THICKNESS_Z, computeDepth, hexToRgba, project } from '../core/iso.ts';
import type { RenderCommand } from '../core/types.ts';
import type { GridWorld } from '../sim/world.ts';
import type { Camera } from './camera.ts';
import {
  drawBoardDropShadow,
  drawIsoBox,
  drawIsoTileQuad,
  fillAndStrokePolygon,
} from './primitives.ts';

export interface RenderFrameState {
  hoveredTile: { gx: number; gy: number } | null;
  selectedTile: { gx: number; gy: number } | null;
  /** Progression interpolée [0, 1[ entre le tick précédent et le tick suivant */
  tickAlpha: number;
  /** Temps écoulé en secondes pour micro-animations douces (halo de survol) */
  timeSec: number;
}

/**
 * Moteur de rendu Canvas 2D haute densité (devicePixelRatio).
 * Respecte strictement :
 * - Séparation Logique / Rendu
 * - Projection dimétrique 2:1
 * - Algorithme du peintre par ordre croissant de (x + y + z)
 */
export class IsometricRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dpr: number = 1;
  private viewportWidth: number = 0;
  private viewportHeight: number = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('Impossible d’initialiser le contexte Canvas 2D.');
    }
    this.ctx = context;
    this.resize();
  }

  /**
   * Synchronise la résolution interne du `<canvas>` avec la taille CSS et `window.devicePixelRatio`.
   */
  public resize(): { width: number; height: number } {
    this.dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));
    const rect = this.canvas.getBoundingClientRect();
    this.viewportWidth = Math.max(1, Math.floor(rect.width));
    this.viewportHeight = Math.max(1, Math.floor(rect.height));

    const targetW = Math.floor(this.viewportWidth * this.dpr);
    const targetH = Math.floor(this.viewportHeight * this.dpr);

    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    return { width: this.viewportWidth, height: this.viewportHeight };
  }

  public getViewportSize(): { width: number; height: number } {
    return { width: this.viewportWidth, height: this.viewportHeight };
  }

  /**
   * Rendu complet d'une frame à 60 FPS.
   */
  public render(world: GridWorld, camera: Camera, state: RenderFrameState): void {
    const ctx = this.ctx;
    const w = this.viewportWidth;
    const h = this.viewportHeight;

    // 1. Nettoyage & fond d'atelier diorama (en coordonnées écran CSS * DPR)
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawBackground(ctx, w, h);

    // 2. Passage dans le repère Monde transformé par la caméra
    ctx.save();
    ctx.translate(camera.offsetX, camera.offsetY);
    ctx.scale(camera.zoom, camera.zoom);

    // 3. Ombre portée globale sous la maquette
    drawBoardDropShadow(ctx, world.width, world.height, -BOARD_THICKNESS_Z);

    // 4. Construction de la file de rendu triée par profondeur (Algorithme du peintre : x + y + z)
    const commands: RenderCommand[] = [];

    for (let gx = 0; gx < world.width; gx++) {
      for (let gy = 0; gy < world.height; gy++) {
        const isCheckerAlt = (gx + gy) % 2 === 1;
        const isHovered =
          state.hoveredTile !== null &&
          state.hoveredTile.gx === gx &&
          state.hoveredTile.gy === gy;
        const isSelected =
          state.selectedTile !== null &&
          state.selectedTile.gx === gx &&
          state.selectedTile.gy === gy;

        // Tuile du plateau avec son épaisseur (socle diorama de z = -BOARD_THICKNESS_Z à z = 0)
        // Clé de profondeur : (gx + gy + (-1)) pour être dessinée avant toute entité posée à z >= 0
        commands.push({
          depth: computeDepth(gx, gy, -1),
          layer: 0,
          draw: (c) => {
            this.drawDioramaFoundationTile(
              c,
              gx,
              gy,
              world.width,
              world.height,
              isCheckerAlt,
              isHovered,
              isSelected,
              state.timeSec
            );
          },
        });
      }
    }

    // Repères cardinaux subtils autour du plateau (N-E, S-E, S-O, N-O) pour préparer l'orientation des bâtiments
    this.drawCardinalHints(ctx, world.width, world.height);

    // Tri croissant strict sur `depth = x + y + z`, puis `layer`
    commands.sort((a, b) => a.depth - b.depth || a.layer - b.layer);

    for (let i = 0; i < commands.length; i++) {
      commands[i].draw(ctx);
    }

    // 5. Curseur volumétrique de survol à z = 0 (dessiné par-dessus sa tuile)
    if (state.hoveredTile && world.isInside(state.hoveredTile.gx, state.hoveredTile.gy, 0)) {
      this.drawHoverReticle(ctx, state.hoveredTile.gx, state.hoveredTile.gy, state.timeSec);
    }

    ctx.restore();
  }

  /**
   * Fond dégradé radial moderne mettant en valeur les teintes claires/contrastées de la maquette.
   */
  private drawBackground(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      Math.min(width, height) * 0.08,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.85
    );
    grad.addColorStop(0, '#1c2638');
    grad.addColorStop(0.55, '#131a28');
    grad.addColorStop(1, '#0b101a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Trame de points subtile style plan d'architecte
    const step = 32;
    ctx.fillStyle = 'rgba(148, 163, 184, 0.07)';
    for (let x = 16; x < width; x += step) {
      for (let y = 16; y < height; y += step) {
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }
  }

  /**
   * Dessine une case du plateau `6x6` avec épaisseur de socle stratifié (couche terre/béton + dalle industrielle).
   */
  private drawDioramaFoundationTile(
    ctx: CanvasRenderingContext2D,
    gx: number,
    gy: number,
    gridW: number,
    gridH: number,
    isAlt: boolean,
    isHovered: boolean,
    isSelected: boolean,
    timeSec: number
  ): void {
    const zTop = 0;
    const zMid = -0.16;
    const zBot = -BOARD_THICKNESS_Z;

    // Couche inférieure du socle (béton sombre architectural, visible sur les bords Sud-Ouest et Sud-Est)
    const isSouthWestEdge = gy === gridH - 1;
    const isSouthEastEdge = gx === gridW - 1;

    if (isSouthWestEdge || isSouthEastEdge) {
      drawIsoBox(ctx, gx, gy, zBot, gx + 1, gy + 1, zMid, {
        baseColor: '#334155',
        topColor: '#334155',
        leftColor: '#3b4a61',
        rightColor: '#243042',
        strokeColor: '#1e293b',
        lineWidth: 0.9,
      });
    }

    // Dalle supérieure de la case (damier doux maquette : ardoise claire / perle industrielle)
    let topColor = isAlt ? '#d8e1ec' : '#e6edf6';
    if (isSelected) {
      topColor = '#bae6fd';
    }
    if (isHovered) {
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 5);
      topColor = pulse > 0.5 ? '#fef3c7' : '#fde68a';
    }

    drawIsoBox(ctx, gx, gy, zMid, gx + 1, gy + 1, zTop, {
      baseColor: '#94a3b8',
      topColor,
      leftColor: isAlt ? '#8b9bb0' : '#9aa9bd',
      rightColor: isAlt ? '#64748b' : '#718298',
      strokeColor: '#475569',
      lineWidth: 0.85,
    });

    // Détail maquette : léger chanfrein intérieur sur la dalle
    const inset = 0.08;
    drawIsoTileQuad(
      ctx,
      gx + inset,
      gy + inset,
      gx + 1 - inset,
      gy + 1 - inset,
      zTop,
      'rgba(255, 255, 255, 0.12)',
      isHovered ? 'rgba(245, 158, 11, 0.65)' : 'rgba(100, 116, 139, 0.22)',
      0.75
    );
  }

  /**
   * Dessine un réticule isométrique lumineux flottant légèrement au-dessus de la case survolée.
   */
  private drawHoverReticle(
    ctx: CanvasRenderingContext2D,
    gx: number,
    gy: number,
    timeSec: number
  ): void {
    const hoverFloatZ = 0.03 + Math.sin(timeSec * 4.5) * 0.015;
    const pulseAlpha = 0.72 + Math.sin(timeSec * 4.5) * 0.18;

    // Halo ambré/cyan contrasté sur les bords de la tuile
    const p0 = project(gx, gy, hoverFloatZ);
    const p1 = project(gx + 1, gy, hoverFloatZ);
    const p2 = project(gx + 1, gy + 1, hoverFloatZ);
    const p3 = project(gx, gy + 1, hoverFloatZ);

    fillAndStrokePolygon(
      ctx,
      [p0, p1, p2, p3],
      hexToRgba('#f59e0b', 0.14),
      hexToRgba('#fbbf24', pulseAlpha),
      2.2
    );
  }

  /**
   * Affiche de discrets repères d'axes autour du plateau pour faciliter la lecture spatiale.
   */
  private drawCardinalHints(
    ctx: CanvasRenderingContext2D,
    gridW: number,
    gridH: number
  ): void {
    ctx.save();
    ctx.font = '600 11px Inter, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';

    const ne = project(gridW * 0.5, -0.55, 0);
    const se = project(gridW + 0.55, gridH * 0.5, 0);
    const sw = project(gridW * 0.5, gridH + 0.75, -0.2);
    const nw = project(-0.55, gridH * 0.5, 0);

    ctx.fillText('N-E', ne.x, ne.y);
    ctx.fillText('S-E', se.x, se.y);
    ctx.fillText('S-O', sw.x, sw.y);
    ctx.fillText('N-O', nw.x, nw.y);
    ctx.restore();
  }
}
