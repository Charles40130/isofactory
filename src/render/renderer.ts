import {
  BOARD_THICKNESS_Z,
  computeDepth,
  hexToRgba,
  lerp,
  project,
} from '../core/iso.ts';
import type {
  Direction,
  EntityKind,
  FloatingFeedback,
  RenderCommand,
  ToolKind,
} from '../core/types.ts';
import { stepInDirection } from '../sim/entities.ts';
import type { GridWorld } from '../sim/world.ts';
import type { Camera } from './camera.ts';
import {
  type ConveyorConnections,
  drawCrossoverFloor,
  drawCubeItem,
  drawEntityModel,
  drawMachineTunnelFloor,
  drawPainterArch,
  drawPressArch,
  drawSplitterCap,
  drawSplitterFloor,
  drawTunnelFloor,
  drawTunnelHood,
} from './entitiesView.ts';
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
  tickAlpha: number;
  timeSec: number;
  feedbacks: FloatingFeedback[];
}

/**
 * Moteur de rendu Canvas 2D haute densité.
 * - Tout le réseau logistique évolue proprement à plat (`z = 0`) sans ponts aériens qui occultent la vue.
 * - Les liaisons souterraines des Tunnels (`tunnel_in` -> `tunnel_out`) sont visualisées par un arc pointillé
 *   lumineux discret sous le curseur lors de la pose ou du survol d'une bouche de tunnel !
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

  /**
   * Indique si le voisin `neighbor` situé dans la direction relative `flowDir` déverse effectivement vers `(gx, gy)`.
   */
  private doesNeighborOutputTowards(
    neighborKind: EntityKind,
    neighborDir: Direction,
    flowDir: Direction
  ): boolean {
    if (
      neighborKind === 'conveyor' ||
      neighborKind === 'source' ||
      neighborKind === 'painter' ||
      neighborKind === 'press' ||
      neighborKind === 'tunnel_out'
    ) {
      return neighborDir === flowDir;
    }
    if (neighborKind === 'crossover') {
      return true;
    }
    if (neighborKind === 'splitter') {
      // Un splitter a 3 sorties (tout sauf son entrée arrière `(neighborDir + 2) % 4`)
      const splitterBack = ((neighborDir + 2) % 4) as Direction;
      return flowDir !== splitterBack;
    }
    return false;
  }

  private getConveyorConnections(
    world: GridWorld,
    gx: number,
    gy: number,
    dir: Direction
  ): ConveyorConnections {
    const frontPos = stepInDirection(gx, gy, dir);
    const hasFrontOutput = world.getAcceptanceSlot(frontPos.gx, frontPos.gy, dir) !== null;

    const backDir = ((dir + 2) % 4) as Direction;
    const backPos = stepInDirection(gx, gy, backDir);
    const backEnt = world.getEntityAt(backPos.gx, backPos.gy, 0);
    const hasBackInput =
      backEnt !== null && this.doesNeighborOutputTowards(backEnt.kind, backEnt.dir, dir);

    const leftSideDir = ((dir + 3) % 4) as Direction;
    const intoFromLeftDir = ((dir + 1) % 4) as Direction;
    const leftPos = stepInDirection(gx, gy, leftSideDir);
    const leftEnt = world.getEntityAt(leftPos.gx, leftPos.gy, 0);
    const hasLeftInput =
      leftEnt !== null &&
      this.doesNeighborOutputTowards(leftEnt.kind, leftEnt.dir, intoFromLeftDir);

    const rightSideDir = ((dir + 1) % 4) as Direction;
    const intoFromRightDir = ((dir + 3) % 4) as Direction;
    const rightPos = stepInDirection(gx, gy, rightSideDir);
    const rightEnt = world.getEntityAt(rightPos.gx, rightPos.gy, 0);
    const hasRightInput =
      rightEnt !== null &&
      this.doesNeighborOutputTowards(rightEnt.kind, rightEnt.dir, intoFromRightDir);

    return {
      hasBackInput,
      hasFrontOutput,
      hasLeftInput,
      hasRightInput,
    };
  }

  public render(world: GridWorld, camera: Camera, state: RenderFrameState): void {
    const ctx = this.ctx;
    const w = this.viewportWidth;
    const h = this.viewportHeight;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawBackground(ctx, w, h);

    ctx.save();
    ctx.translate(camera.offsetX, camera.offsetY);
    ctx.scale(camera.zoom, camera.zoom);

    drawBoardDropShadow(ctx, world.width, world.height, -BOARD_THICKNESS_Z);
    this.drawCardinalHints(ctx, world.width, world.height);

    // 1. Fondation du plateau
    const tileCommands: RenderCommand[] = [];
    for (let gx = 0; gx < world.width; gx++) {
      for (let gy = 0; gy < world.height; gy++) {
        const isCheckerAlt = (gx + gy) % 2 === 1;
        const isHovered =
          state.hoveredTile !== null &&
          state.hoveredTile.gx === gx &&
          state.hoveredTile.gy === gy;

        tileCommands.push({
          depth: computeDepth(gx, gy, 0),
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
    tileCommands.sort((a, b) => a.depth - b.depth);
    for (let i = 0; i < tileCommands.length; i++) {
      tileCommands[i].draw(ctx);
    }

    // 2. Séparation Plancher Logistique (tapis, embases de machines, crossover, splitter) / Volumes 3D (cubes, arches, capots)
    const floorCommands: RenderCommand[] = [];
    const volumeCommands: RenderCommand[] = [];

    for (const entity of world.entities.values()) {
      const isRecentlyActive = entity.lastActiveTick === world.tickCount;
      const baseDepth = computeDepth(entity.gx + 0.5, entity.gy + 0.5, 0);

      switch (entity.kind) {
        case 'conveyor': {
          const conn = this.getConveyorConnections(world, entity.gx, entity.gy, entity.dir);
          floorCommands.push({
            depth: baseDepth,
            layer: 0,
            draw: (c) =>
              drawEntityModel(
                c,
                'conveyor',
                entity.gx,
                entity.gy,
                0,
                entity.dir,
                state.tickAlpha,
                state.timeSec,
                1,
                conn
              ),
          });
          break;
        }

        case 'collector': {
          floorCommands.push({
            depth: baseDepth,
            layer: 0,
            draw: (c) =>
              drawEntityModel(
                c,
                'collector',
                entity.gx,
                entity.gy,
                0,
                entity.dir,
                state.tickAlpha,
                state.timeSec,
                1
              ),
          });
          break;
        }

        case 'crossover': {
          floorCommands.push({
            depth: baseDepth,
            layer: 0,
            draw: (c) =>
              drawCrossoverFloor(c, entity.gx, entity.gy, 0, state.tickAlpha, 1),
          });
          break;
        }

        case 'splitter': {
          floorCommands.push({
            depth: baseDepth,
            layer: 0,
            draw: (c) =>
              drawSplitterFloor(
                c,
                entity.gx,
                entity.gy,
                0,
                entity.dir,
                entity.toggleIndex,
                1
              ),
          });
          volumeCommands.push({
            depth: baseDepth + 0.05,
            layer: 1.5,
            draw: (c) => drawSplitterCap(c, entity.gx, entity.gy, 0, entity.dir, 1),
          });
          break;
        }

        case 'tunnel_in':
        case 'tunnel_out': {
          const isEntry = entity.kind === 'tunnel_in';
          const paired = isEntry
            ? world.findPairedTunnelExit(entity.gx, entity.gy, entity.dir) !== null
            : world.findPairedTunnelEntry(entity.gx, entity.gy, entity.dir) !== null;

          floorCommands.push({
            depth: baseDepth,
            layer: 0,
            draw: (c) =>
              drawTunnelFloor(
                c,
                entity.gx,
                entity.gy,
                0,
                entity.dir,
                isEntry,
                paired,
                state.tickAlpha,
                1
              ),
          });
          volumeCommands.push({
            depth: baseDepth + 0.12,
            layer: 2,
            draw: (c) =>
              drawTunnelHood(c, entity.gx, entity.gy, 0, entity.dir, isEntry, paired, 1),
          });
          break;
        }

        case 'painter':
        case 'press': {
          const kind = entity.kind;
          floorCommands.push({
            depth: baseDepth,
            layer: 0,
            draw: (c) =>
              drawMachineTunnelFloor(c, entity.gx, entity.gy, 0, entity.dir, state.tickAlpha, 1),
          });
          volumeCommands.push({
            depth: baseDepth + 0.15,
            layer: 2,
            draw: (c) => {
              if (kind === 'painter') {
                drawPainterArch(
                  c,
                  entity.gx,
                  entity.gy,
                  0,
                  entity.dir,
                  isRecentlyActive,
                  state.tickAlpha,
                  1
                );
              } else {
                drawPressArch(
                  c,
                  entity.gx,
                  entity.gy,
                  0,
                  entity.dir,
                  isRecentlyActive,
                  state.tickAlpha,
                  1
                );
              }
            },
          });
          break;
        }

        case 'source': {
          volumeCommands.push({
            depth: baseDepth,
            layer: 1,
            draw: (c) =>
              drawEntityModel(
                c,
                'source',
                entity.gx,
                entity.gy,
                0,
                entity.dir,
                state.tickAlpha,
                state.timeSec,
                1
              ),
          });
          break;
        }
      }
    }

    // 3. Cubes en mouvement interpolés à 60 FPS
    for (const item of world.items.values()) {
      let wx = lerp(item.prevGx, item.gx, state.tickAlpha);
      let wy = lerp(item.prevGy, item.gy, state.tickAlpha);
      let scaleFactor = item.spawnedThisTick
        ? Math.min(1, 0.72 + state.tickAlpha * 1.12)
        : 1;
      let sinkOffsetZ = 0;

      const hostEntity = world.getEntityAt(item.gx, item.gy, 0);

      // Plongée dans le Collecteur
      if (hostEntity && hostEntity.kind === 'collector' && state.tickAlpha > 0.72) {
        const absorbT = (state.tickAlpha - 0.72) / 0.28;
        scaleFactor = 1 - absorbT * 0.65;
        sinkOffsetZ = absorbT * 0.13;
      }

      // Plongée souterraine douce en entrant dans `tunnel_in`
      if (hostEntity && hostEntity.kind === 'tunnel_in' && state.tickAlpha > 0.45) {
        const diveT = (state.tickAlpha - 0.45) / 0.55;
        sinkOffsetZ = diveT * 0.14;
        scaleFactor = 1 - diveT * 0.35;
      }

      // Émergence souterraine douce en sortant d'un `tunnel_out`
      if (item.emergedFromTunnelThisTick) {
        const backDir = ((item.travelDir + 2) % 4) as Direction;
        const behind = stepInDirection(item.gx, item.gy, backDir);
        const startX = lerp(behind.gx, item.gx, 0.75);
        const startY = lerp(behind.gy, item.gy, 0.75);
        wx = lerp(startX, item.gx, state.tickAlpha);
        wy = lerp(startY, item.gy, state.tickAlpha);
        const riseT = Math.min(1, state.tickAlpha * 1.6);
        sinkOffsetZ = (1 - riseT) * 0.12;
        scaleFactor = 0.7 + riseT * 0.3;
      }

      // Si deux cubes se croisent simultanément au même tick sur un Échangeur 1×1,
      // l'un des deux axes passe avec un imperceptible surhaussement (+0.04) pour éviter tout Z-fighting
      const crossoverLift =
        hostEntity && hostEntity.kind === 'crossover' && item.gz === 1
          ? Math.sin(state.tickAlpha * Math.PI) * 0.06
          : 0;

      volumeCommands.push({
        depth: computeDepth(wx + 0.5, wy + 0.5, crossoverLift),
        layer: 1,
        draw: (c) => {
          drawCubeItem(c, item, wx, wy, crossoverLift, scaleFactor, sinkOffsetZ);
        },
      });
    }

    // 4. Aperçu fantôme (Ghost) sous le curseur
    if (
      state.hoveredTile &&
      world.isInside(state.hoveredTile.gx, state.hoveredTile.gy, 0) &&
      state.activeTool !== 'eraser'
    ) {
      const { gx, gy } = state.hoveredTile;
      const toolKind = state.activeTool;
      const conn =
        toolKind === 'conveyor'
          ? this.getConveyorConnections(world, gx, gy, state.placementDir)
          : undefined;
      const isPairedGhost =
        toolKind === 'tunnel_in'
          ? world.findPairedTunnelExit(gx, gy, state.placementDir) !== null
          : toolKind === 'tunnel_out'
          ? world.findPairedTunnelEntry(gx, gy, state.placementDir) !== null
          : false;

      const ghostCmd: RenderCommand = {
        depth: computeDepth(gx + 0.5, gy + 0.5, 0) + 0.18,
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
            0.58,
            conn,
            isPairedGhost
          );
        },
      };

      if (toolKind === 'conveyor' || toolKind === 'collector' || toolKind === 'crossover') {
        floorCommands.push(ghostCmd);
      } else {
        volumeCommands.push(ghostCmd);
      }
    }

    floorCommands.sort((a, b) => a.depth - b.depth || a.layer - b.layer);
    for (let i = 0; i < floorCommands.length; i++) {
      floorCommands[i].draw(ctx);
    }

    volumeCommands.sort((a, b) => a.depth - b.depth || a.layer - b.layer);
    for (let i = 0; i < volumeCommands.length; i++) {
      volumeCommands[i].draw(ctx);
    }

    // 5. Indicateur de liaison souterraine en pointillés (uniquement au survol d'un tunnel ou lors de la pose d'un tunnel)
    this.drawTunnelUndergroundLinks(ctx, world, state);

    // 6. Réticule de survol
    if (state.hoveredTile && world.isInside(state.hoveredTile.gx, state.hoveredTile.gy, 0)) {
      this.drawHoverReticle(
        ctx,
        state.hoveredTile.gx,
        state.hoveredTile.gy,
        state.activeTool === 'eraser',
        state.timeSec
      );
    }

    // 7. Feedbacks flottants (+$1, +$2, +$6...)
    for (const fb of state.feedbacks) {
      this.drawFloatingFeedback(ctx, fb);
    }

    ctx.restore();
  }

  /**
   * Trace un discret conduit pointillé cyan/orange entre une entrée et une sortie de tunnel appairées
   * lorsque le joueur survole un tunnel ou a sélectionné l'outil Tunnel !
   */
  private drawTunnelUndergroundLinks(
    ctx: CanvasRenderingContext2D,
    world: GridWorld,
    state: RenderFrameState
  ): void {
    const isTunnelTool =
      state.activeTool === 'tunnel_in' || state.activeTool === 'tunnel_out';
    const hoveredEnt = state.hoveredTile
      ? world.getEntityAt(state.hoveredTile.gx, state.hoveredTile.gy, 0)
      : null;
    const isHoveringTunnel =
      hoveredEnt !== null &&
      (hoveredEnt.kind === 'tunnel_in' || hoveredEnt.kind === 'tunnel_out');

    if (!isTunnelTool && !isHoveringTunnel) return;

    const drawLink = (x0: number, y0: number, x1: number, y1: number, active: boolean) => {
      const p0 = project(x0 + 0.5, y0 + 0.5, 0.22);
      const p1 = project(x1 + 0.5, y1 + 0.5, 0.22);

      ctx.save();
      ctx.strokeStyle = active ? 'rgba(52, 211, 153, 0.85)' : 'rgba(56, 189, 248, 0.5)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([6, 5]);
      ctx.lineDashOffset = -state.timeSec * 28;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();

      for (const p of [p0, p1]) {
        ctx.setLineDash([]);
        ctx.fillStyle = active ? '#34d399' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    // Liens existants sur la carte
    for (const ent of world.entities.values()) {
      if (ent.kind !== 'tunnel_in') continue;
      const exit = world.findPairedTunnelExit(ent.gx, ent.gy, ent.dir);
      if (exit) {
        const isHighlighted =
          hoveredEnt?.id === ent.id || hoveredEnt?.id === exit.id;
        drawLink(ent.gx, ent.gy, exit.gx, exit.gy, isHighlighted);
      }
    }

    // Aperçu en temps réel si l'outil actif est `tunnel_in` ou `tunnel_out` au-dessus d'une case !
    if (state.hoveredTile && isTunnelTool) {
      const { gx, gy } = state.hoveredTile;
      if (state.activeTool === 'tunnel_in') {
        const exit = world.findPairedTunnelExit(gx, gy, state.placementDir);
        if (exit) drawLink(gx, gy, exit.gx, exit.gy, true);
      } else if (state.activeTool === 'tunnel_out') {
        const entry = world.findPairedTunnelEntry(gx, gy, state.placementDir);
        if (entry) drawLink(entry.gx, entry.gy, gx, gy, true);
      }
    }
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
    const pulseAlpha = 0.75 + Math.sin(timeSec * 4.5) * 0.18;

    const p0 = project(gx, gy, hoverFloatZ);
    const p1 = project(gx + 1, gy, hoverFloatZ);
    const p2 = project(gx + 1, gy + 1, hoverFloatZ);
    const p3 = project(gx, gy + 1, hoverFloatZ);

    const fillHex = isEraser ? '#ef4444' : '#f59e0b';
    const strokeHex = isEraser ? '#f87171' : '#fbbf24';

    fillAndStrokePolygon(
      ctx,
      [p0, p1, p2, p3],
      hexToRgba(fillHex, 0.14),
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
