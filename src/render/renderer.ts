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
import { stepInDirection } from '../sim/entities.ts';
import type { GridWorld } from '../sim/world.ts';
import type { Camera } from './camera.ts';
import {
  type ConveyorConnections,
  drawCubeItem,
  drawEntityModel,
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
  /** Progression interpolée [0, 1[ entre le tick précédent et le tick suivant */
  tickAlpha: number;
  /** Temps écoulé en secondes pour micro-animations douces */
  timeSec: number;
  /** Feedbacks visuels flottants (ex. +$1 au-dessus des collecteurs) */
  feedbacks: FloatingFeedback[];
}

/**
 * Moteur de rendu Canvas 2D haute densité (devicePixelRatio).
 *
 * Hiérarchie de profondeur sans saut d'occlusion :
 * Pour chaque niveau vertical `z`, un tapis ou la dalle d'un collecteur constituent le **plancher** de cet étage
 * (`zFloor = z`), tandis que les cubes et les machines hautes (Distributeurs) résident dans le **volume** de cet étage.
 * En séparant par étage `z` le plancher (tapis/collecteurs) des volumes (cubes + machines hautes triés entre eux
 * par `wx + wy + wz`), un cube glissant d'un tapis `(x, y)` vers `(x+1, y)` ne passe plus jamais sous le tapis suivant !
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
   * Calcule les jonctions d'un tapis en `(gx, gy, gz)` avec ses 4 voisins cardinaux
   * afin de relier les bandes roulantes et ouvrir les rails dans les virages.
   */
  private getConveyorConnections(
    world: GridWorld,
    gx: number,
    gy: number,
    gz: number,
    dir: Direction
  ): ConveyorConnections {
    // Sortie avant (dans la direction `dir`)
    const frontPos = stepInDirection(gx, gy, dir);
    const frontEnt = world.getEntityAt(frontPos.gx, frontPos.gy, gz);
    const hasFrontOutput =
      frontEnt !== null &&
      (frontEnt.kind === 'conveyor' || frontEnt.kind === 'collector');

    // Entrée arrière (voisin situé dans la direction opposée `(dir + 2) % 4` qui pointe vers `dir`)
    const backDir = ((dir + 2) % 4) as Direction;
    const backPos = stepInDirection(gx, gy, backDir);
    const backEnt = world.getEntityAt(backPos.gx, backPos.gy, gz);
    const hasBackInput =
      backEnt !== null &&
      (backEnt.kind === 'conveyor' || backEnt.kind === 'source') &&
      backEnt.dir === dir;

    // Flanc gauche : situé en `(dir + 3) % 4`, doit pointer vers `(dir + 1) % 4` pour entrer chez nous
    const leftSideDir = ((dir + 3) % 4) as Direction;
    const intoFromLeftDir = ((dir + 1) % 4) as Direction;
    const leftPos = stepInDirection(gx, gy, leftSideDir);
    const leftEnt = world.getEntityAt(leftPos.gx, leftPos.gy, gz);
    const hasLeftInput =
      leftEnt !== null &&
      (leftEnt.kind === 'conveyor' || leftEnt.kind === 'source') &&
      leftEnt.dir === intoFromLeftDir;

    // Flanc droit : situé en `(dir + 1) % 4`, doit pointer vers `(dir + 3) % 4` pour entrer chez nous
    const rightSideDir = ((dir + 1) % 4) as Direction;
    const intoFromRightDir = ((dir + 3) % 4) as Direction;
    const rightPos = stepInDirection(gx, gy, rightSideDir);
    const rightEnt = world.getEntityAt(rightPos.gx, rightPos.gy, gz);
    const hasRightInput =
      rightEnt !== null &&
      (rightEnt.kind === 'conveyor' || rightEnt.kind === 'source') &&
      rightEnt.dir === intoFromRightDir;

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

    // 1. Fond d'atelier diorama
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawBackground(ctx, w, h);

    // 2. Passage dans le repère Monde transformé par la caméra
    ctx.save();
    ctx.translate(camera.offsetX, camera.offsetY);
    ctx.scale(camera.zoom, camera.zoom);

    // 3. Ombre portée globale sous la maquette + repères cardinaux
    drawBoardDropShadow(ctx, world.width, world.height, -BOARD_THICKNESS_Z);
    this.drawCardinalHints(ctx, world.width, world.height);

    // 4. Passe de fondation : Dalles du plateau 6x6 triées par (gx + gy)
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

    // 5. Rendu structuré par étage Z (0 .. maxLevels - 1) :
    //    À chaque étage `gz` :
    //      a) Les entités "plancher" de l'étage (Tapis roulants & Collecteurs) triées par (gx + gy + gz)
    //      b) Les volumes 3D de l'étage (Cubes en transit + Machines hautes + Fantôme) triés par (wx + wy + wz)
    //    Ainsi :
    //      - Un cube à l'étage `gz` glisse TOUJOURS par-dessus tous les tapis jointifs de l'étage `gz` (zéro clipping/téléportation !)
    //      - Un futur pont à `gz = 1` sera dessiné APRÈS tous les cubes de `gz = 0`, passant proprement au-dessus d'eux !
    for (let level = 0; level < world.maxLevels; level++) {
      const floorCommands: RenderCommand[] = [];
      const volumeCommands: RenderCommand[] = [];

      // Entités posées à cet étage
      for (const entity of world.entities.values()) {
        if (entity.gz !== level) continue;

        if (entity.kind === 'conveyor' || entity.kind === 'collector') {
          const conn =
            entity.kind === 'conveyor'
              ? this.getConveyorConnections(world, entity.gx, entity.gy, entity.gz, entity.dir)
              : undefined;

          floorCommands.push({
            depth: computeDepth(entity.gx + 0.5, entity.gy + 0.5, entity.gz),
            layer: 0,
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
                1,
                conn
              );
            },
          });
        } else {
          // Machine haute (ex. Distributeur, et au Jalon 3 Peintre / Presse) :
          // profondeur évaluée au centre de l'empreinte au sol `(gx + 0.5, gy + 0.5, gz)`
          volumeCommands.push({
            depth: computeDepth(entity.gx + 0.5, entity.gy + 0.5, entity.gz),
            layer: 1,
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
      }

      // Cubes évoluant à cet étage, interpolés linéairement (`lerp`) entre `prevG*` et `g*`
      for (const item of world.items.values()) {
        const wz = lerp(item.prevGz, item.gz, state.tickAlpha);
        if (Math.round(wz) !== level) continue;

        const wx = lerp(item.prevGx, item.gx, state.tickAlpha);
        const wy = lerp(item.prevGy, item.gy, state.tickAlpha);

        // Si le cube vient d'être éjecté d'un Distributeur ce tick, il monte en échelle sur les 25 premiers %
        // (pendant qu'il est encore à l'intérieur de l'arche de la Source) puis conserve exactement 1.0 :
        // sa vitesse de translation reste ainsi 100 % identique à celle du tapis suivant (aucune cassure de vitesse !)
        let scaleFactor = item.spawnedThisTick
          ? Math.min(1, 0.72 + state.tickAlpha * 1.12)
          : 1;
        let sinkOffsetZ = 0;

        // Si le cube entre dans un Collecteur, il glisse à vitesse constante jusqu'au puits,
        // puis plonge et rétrécit doucement dans la trémie sur les derniers 28 % du tick
        const targetEntity = world.getEntityAt(item.gx, item.gy, item.gz);
        if (targetEntity && targetEntity.kind === 'collector' && state.tickAlpha > 0.72) {
          const absorbT = (state.tickAlpha - 0.72) / 0.28;
          scaleFactor = 1 - absorbT * 0.65;
          sinkOffsetZ = absorbT * 0.14;
        }

        // Si le cube sort d'une Source (ex. vers le Nord-Est ou Nord-Ouest, derrière la Source en profondeur),
        // dès qu'il franchit la bouche (`tickAlpha > 0.28`) il est hors du corps principal et ne doit pas être masqué
        // de façon abrupte ; en dessous de 0.28, la profondeur naturelle `(wx + wy + wz)` le laisse sous le capot !
        volumeCommands.push({
          depth: computeDepth(wx + 0.5, wy + 0.5, wz),
          layer: 1,
          draw: (c) => {
            drawCubeItem(c, item, wx, wy, wz, scaleFactor, sinkOffsetZ);
          },
        });
      }

      // Aperçu fantôme (Ghost) à l'étage 0
      if (
        level === 0 &&
        state.hoveredTile &&
        world.isInside(state.hoveredTile.gx, state.hoveredTile.gy, 0) &&
        state.activeTool !== 'eraser'
      ) {
        const { gx, gy } = state.hoveredTile;
        const toolKind = state.activeTool;
        const isFloorGhost = toolKind === 'conveyor' || toolKind === 'collector';
        const conn =
          toolKind === 'conveyor'
            ? this.getConveyorConnections(world, gx, gy, 0, state.placementDir)
            : undefined;

        const ghostCmd: RenderCommand = {
          depth: computeDepth(gx + 0.5, gy + 0.5, 0),
          layer: 2,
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
              conn
            );
          },
        };

        if (isFloorGhost) {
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
    }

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

    // 7. Feedbacks flottants (+$1)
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
