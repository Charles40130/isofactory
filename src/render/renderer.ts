import {
  BOARD_THICKNESS_Z,
  computeDepth,
  hexToRgba,
  lerp,
  project,
} from '../core/iso.ts';
import type {
  Direction,
  FloatingFeedback,
  RenderCommand,
  ToolKind,
} from '../core/types.ts';
import type { GridWorld } from '../sim/world.ts';
import type { Camera } from './camera.ts';
import { drawCubeItem, drawEntityModel } from './entitiesView.ts';
import {
  drawBoardDropShadow,
  drawIsoBox,
  drawIsoTileQuad,
  fillAndStrokePolygon,
} from './primitives.ts';

export interface RenderFrameState {
  hoveredTile: { gx: number; gy: number } | null;
  activeTool: ToolKind;
  placementDir: Direction;
  /** Progression interpolée [0, 1[ entre le tick précédent et le tick suivant */
  tickAlpha: number;
  /** Temps écoulé en secondes pour micro-animations douces */
  timeSec: number;
  /** Feedbacks visuels flottants (ex. +$1 au-dessus des collecteurs) */
  feedbacks: FloatingFeedback[];
}

/**
 * Moteur de rendu Canvas 2D haute densité (devicePixelRatio).
 * - Séparation stricte Logique / Rendu
 * - Interpolation linéaire (`lerp`) des cubes entre `prevG*` et `g*`
 * - Algorithme du peintre par ordre croissant de `(x + y + z)`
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

  public render(world: GridWorld, camera: Camera, state: RenderFrameState): void {
    const ctx = this.ctx;
    const w = this.viewportWidth;
    const h = this.viewportHeight;

    // 1. Fond d'atelier diorama
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawBackground(ctx, w, h);

    // 2. Passage dans le repère Monde transformé par la caméra
    ctx.save();
    ctx.translate(camera.offsetX, camera.offsetY);
    ctx.scale(camera.zoom, camera.zoom);

    // 3. Ombre portée globale sous la maquette
    drawBoardDropShadow(ctx, world.width, world.height, -BOARD_THICKNESS_Z);

    // 4. Repères cardinaux subtils autour du plateau
    this.drawCardinalHints(ctx, world.width, world.height);

    // 5. File de rendu triée par profondeur (Algorithme du peintre : x + y + z)
    const commands: RenderCommand[] = [];

    // 5a. Dalles du plateau 6x6
    for (let gx = 0; gx < world.width; gx++) {
      for (let gy = 0; gy < world.height; gy++) {
        const isCheckerAlt = (gx + gy) % 2 === 1;
        const isHovered =
          state.hoveredTile !== null &&
          state.hoveredTile.gx === gx &&
          state.hoveredTile.gy === gy;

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
              state.activeTool,
              state.timeSec
            );
          },
        });
      }
    }

    // 5b. Entités posées sur la grille (Sources, Tapis, Collecteurs)
    for (const entity of world.entities.values()) {
      // Les tapis sont plats (layer 1) afin que les cubes entrants/sortants passent toujours par-dessus eux ;
      // les machines hautes (Source) utilisent leur vraie profondeur (gx + gy + gz) au layer 2.
      const entityLayer = entity.kind === 'conveyor' ? 1 : entity.kind === 'collector' ? 1.5 : 2.5;
      commands.push({
        depth: computeDepth(entity.gx, entity.gy, entity.gz),
        layer: entityLayer,
        draw: (c) => {
          drawEntityModel(
            c,
            entity.kind,
            entity.gx,
            entity.gy,
            entity.gz,
            entity.dir,
            state.tickAlpha,
            state.timeSec,
            1
          );
        },
      });
    }

    // 5c. Cubes en mouvement interpolés linéairement (lerp) à 60 FPS
    // Utilisation d'un léger lissage smoothstep optionnel ou lerp pur comme demandé : `lerp` pur !
    for (const item of world.items.values()) {
      const wx = lerp(item.prevGx, item.gx, state.tickAlpha);
      const wy = lerp(item.prevGy, item.gy, state.tickAlpha);
      const wz = lerp(item.prevGz, item.gz, state.tickAlpha);

      // Animation douce d'éjection quand le cube sort d'une Source
      const scaleFactor = item.spawnedThisTick
        ? Math.min(1, 0.45 + state.tickAlpha * 0.85)
        : 1;

      commands.push({
        depth: computeDepth(wx, wy, wz),
        layer: 2,
        draw: (c) => {
          drawCubeItem(c, item, wx, wy, wz, scaleFactor);
        },
      });
    }

    // 5d. Aperçu fantôme (Ghost) du bâtiment sélectionné sous le curseur souris
    if (state.hoveredTile && world.isInside(state.hoveredTile.gx, state.hoveredTile.gy, 0)) {
      const { gx, gy } = state.hoveredTile;
      if (state.activeTool !== 'eraser') {
        const toolKind = state.activeTool;
        commands.push({
          depth: computeDepth(gx, gy, 0),
          layer: 3,
          draw: (c) => {
            drawEntityModel(
              c,
              toolKind,
              gx,
              gy,
              0,
              state.placementDir,
              state.tickAlpha,
              state.timeSec,
              0.58
            );
          },
        });
      }
    }

    // Tri croissant strict sur `depth = x + y + z`, puis `layer`
    commands.sort((a, b) => a.depth - b.depth || a.layer - b.layer);

    for (let i = 0; i < commands.length; i++) {
      commands[i].draw(ctx);
    }

    // 6. Réticule de survol (ambre en mode pose, rouge corail en mode gomme)
    if (state.hoveredTile && world.isInside(state.hoveredTile.gx, state.hoveredTile.gy, 0)) {
      this.drawHoverReticle(
        ctx,
        state.hoveredTile.gx,
        state.hoveredTile.gy,
        state.activeTool === 'eraser',
        state.timeSec
      );
    }

    // 7. Feedbacks flottants (+$1) au-dessus des Collecteurs
    for (const fb of state.feedbacks) {
      this.drawFloatingFeedback(ctx, fb);
    }

    ctx.restore();
  }

  private drawFloatingFeedback(ctx: CanvasRenderingContext2D, fb: FloatingFeedback): void {
    const t = Math.min(1, fb.ageSec / fb.durationSec);
    const alpha = 1 - Math.pow(t, 1.6);
    const riseZ = fb.wz + 0.55 + t * 0.95;
    const pos = project(fb.wx + 0.5, fb.wy + 0.5, riseZ);

    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.font = '800 15px Inter, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Contour sombre pour lisibilité parfaite sur fond clair ou foncé
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.lineJoin = 'round';
    ctx.strokeText(fb.text, pos.x, pos.y);

    ctx.fillStyle = fb.color;
    ctx.fillText(fb.text, pos.x, pos.y);
    ctx.restore();
  }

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

    const step = 32;
    ctx.fillStyle = 'rgba(148, 163, 184, 0.07)';
    for (let x = 16; x < width; x += step) {
      for (let y = 16; y < height; y += step) {
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }
  }

  private drawDioramaFoundationTile(
    ctx: CanvasRenderingContext2D,
    gx: number,
    gy: number,
    gridW: number,
    gridH: number,
    isAlt: boolean,
    isHovered: boolean,
    activeTool: ToolKind,
    timeSec: number
  ): void {
    const zTop = 0;
    const zMid = -0.16;
    const zBot = -BOARD_THICKNESS_Z;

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

    let topColor = isAlt ? '#d8e1ec' : '#e6edf6';
    if (isHovered) {
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 5);
      if (activeTool === 'eraser') {
        topColor = pulse > 0.5 ? '#fecaca' : '#fca5a5';
      } else {
        topColor = pulse > 0.5 ? '#fef3c7' : '#fde68a';
      }
    }

    drawIsoBox(ctx, gx, gy, zMid, gx + 1, gy + 1, zTop, {
      baseColor: '#94a3b8',
      topColor,
      leftColor: isAlt ? '#8b9bb0' : '#9aa9bd',
      rightColor: isAlt ? '#64748b' : '#718298',
      strokeColor: '#475569',
      lineWidth: 0.85,
    });

    const inset = 0.08;
    drawIsoTileQuad(
      ctx,
      gx + inset,
      gy + inset,
      gx + 1 - inset,
      gy + 1 - inset,
      zTop,
      'rgba(255, 255, 255, 0.12)',
      isHovered
        ? activeTool === 'eraser'
          ? 'rgba(239, 68, 68, 0.65)'
          : 'rgba(245, 158, 11, 0.65)'
        : 'rgba(100, 116, 139, 0.22)',
      0.75
    );
  }

  private drawHoverReticle(
    ctx: CanvasRenderingContext2D,
    gx: number,
    gy: number,
    isEraser: boolean,
    timeSec: number
  ): void {
    const hoverFloatZ = 0.025 + Math.sin(timeSec * 4.5) * 0.012;
    const pulseAlpha = 0.72 + Math.sin(timeSec * 4.5) * 0.18;

    const p0 = project(gx, gy, hoverFloatZ);
    const p1 = project(gx + 1, gy, hoverFloatZ);
    const p2 = project(gx + 1, gy + 1, hoverFloatZ);
    const p3 = project(gx, gy + 1, hoverFloatZ);

    const fillHex = isEraser ? '#ef4444' : '#f59e0b';
    const strokeHex = isEraser ? '#f87171' : '#fbbf24';

    fillAndStrokePolygon(
      ctx,
      [p0, p1, p2, p3],
      hexToRgba(fillHex, 0.13),
      hexToRgba(strokeHex, pulseAlpha),
      2.2
    );
  }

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

    ctx.fillText('0 · N-E', ne.x, ne.y);
    ctx.fillText('1 · S-E', se.x, se.y);
    ctx.fillText('2 · S-O', sw.x, sw.y);
    ctx.fillText('3 · N-O', nw.x, nw.y);
    ctx.restore();
  }
}
