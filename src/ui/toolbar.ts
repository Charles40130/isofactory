import type { Direction, ToolKind } from '../core/types.ts';
import { DIR_VECTORS } from '../sim/entities.ts';

export interface ToolbarCallbacks {
  onSelectTool: (tool: ToolKind) => void;
  onRotate: () => void;
}

/**
 * Pilote la barre d'outils inférieure du DOM (sélection des bâtiments, outil gomme et bouton Rotation R).
 */
export class ToolbarUI {
  private toolButtons: Map<ToolKind, HTMLButtonElement> = new Map();
  private rotateBtn: HTMLButtonElement | null;
  private dirLabelEl: HTMLElement | null;

  constructor(callbacks: ToolbarCallbacks) {
    const buttons = document.querySelectorAll<HTMLButtonElement>('[data-tool]');
    buttons.forEach((btn) => {
      const tool = btn.dataset.tool as ToolKind | undefined;
      if (!tool) return;
      this.toolButtons.set(tool, btn);
      btn.addEventListener('click', () => {
        callbacks.onSelectTool(tool);
      });
    });

    this.rotateBtn = document.getElementById('btn-rotate-tool') as HTMLButtonElement | null;
    this.dirLabelEl = document.getElementById('toolbar-dir-label');

    this.rotateBtn?.addEventListener('click', () => {
      callbacks.onRotate();
    });
  }

  public sync(activeTool: ToolKind, dir: Direction): void {
    for (const [tool, btn] of this.toolButtons.entries()) {
      btn.classList.toggle('active', tool === activeTool);
      btn.setAttribute('aria-pressed', String(tool === activeTool));
    }

    if (this.dirLabelEl) {
      const info = DIR_VECTORS[dir];
      this.dirLabelEl.textContent = `${dir} · ${info.short}`;
    }
  }
}
