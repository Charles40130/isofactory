import type { Direction, ToolKind } from '../core/types.ts';
import { DIR_VECTORS } from '../sim/entities.ts';

export interface ToolbarCallbacks {
  onSelectTool: (tool: ToolKind) => void;
  onRotate: () => void;
}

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
      const isActive = tool === activeTool;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    }

    if (this.dirLabelEl) {
      const info = DIR_VECTORS[dir];
      this.dirLabelEl.textContent = `${dir} · ${info.short}`;
    }
  }
}
