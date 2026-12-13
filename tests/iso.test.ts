import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { HW, HH, ZH, project, unproject, worldToTile, computeDepth } from '../src/core/iso.ts';
import { Camera } from '../src/render/camera.ts';
import { GridWorld } from '../src/sim/world.ts';

describe('Jalon 1 — Mathématiques isométriques 2:1 & Caméra', () => {
  it('vérifie les constantes HW=48, HH=24, ZH=32 et la projection de base', () => {
    assert.equal(HW, 48);
    assert.equal(HH, 24);
    assert.equal(ZH, 32);

    const p0 = project(0, 0, 0);
    assert.deepEqual(p0, { x: 0, y: 0 });

    const p1 = project(2, 1, 0);
    assert.deepEqual(p1, { x: (2 - 1) * 48, y: (2 + 1) * 24 });

    const pElevated = project(2, 1, 2);
    assert.deepEqual(pElevated, { x: 48, y: 72 - 64 });
  });

  it('garantit que unproject est l’inverse exact de project à z = 0 et z > 0', () => {
    const samples = [
      { x: 0, y: 0, z: 0 },
      { x: 3.5, y: 2.25, z: 0 },
      { x: 5.99, y: 0.01, z: 0 },
      { x: 4.2, y: 1.8, z: 1 },
    ];

    for (const s of samples) {
      const scr = project(s.x, s.y, s.z);
      const inv = unproject(scr.x, scr.y, s.z);
      assert.ok(Math.abs(inv.x - s.x) < 1e-9, `x attendu ${s.x}, obtenu ${inv.x}`);
      assert.ok(Math.abs(inv.y - s.y) < 1e-9, `y attendu ${s.y}, obtenu ${inv.y}`);
    }
  });

  it('identifie la bonne case entière via worldToTile sur toute la grille 6x6', () => {
    for (let gx = 0; gx < 6; gx++) {
      for (let gy = 0; gy < 6; gy++) {
        // Centre géométrique de la case (gx + 0.5, gy + 0.5)
        const center = project(gx + 0.5, gy + 0.5, 0);
        const tile = worldToTile(center.x, center.y, 0);
        assert.deepEqual(tile, { gx, gy });
      }
    }
  });

  it('conserve le point monde invariant sous le curseur lors d’un zoom caméra', () => {
    const cam = new Camera();
    cam.centerOnGrid(1280, 720, 6, 6);

    const cursorX = 740;
    const cursorY = 390;
    const before = cam.screenToWorld(cursorX, cursorY);

    cam.zoomAt(1.35, cursorX, cursorY);
    const afterZoomIn = cam.screenToWorld(cursorX, cursorY);

    assert.ok(Math.abs(before.x - afterZoomIn.x) < 1e-9);
    assert.ok(Math.abs(before.y - afterZoomIn.y) < 1e-9);

    cam.zoomAt(0.7, cursorX, cursorY);
    const afterZoomOut = cam.screenToWorld(cursorX, cursorY);

    assert.ok(Math.abs(before.x - afterZoomOut.x) < 1e-9);
    assert.ok(Math.abs(before.y - afterZoomOut.y) < 1e-9);
  });

  it('initialise une grille logique 6x6x3 valide et trie les profondeurs x + y + z', () => {
    const world = new GridWorld(6, 6, 3);
    assert.equal(world.width, 6);
    assert.equal(world.height, 6);
    assert.equal(world.isInside(0, 0, 0), true);
    assert.equal(world.isInside(5, 5, 2), true);
    assert.equal(world.isInside(6, 0, 0), false);
    assert.equal(world.isInside(-1, 2, 0), false);
    assert.ok(computeDepth(0, 0, 0) < computeDepth(1, 0, 0));
    assert.ok(computeDepth(2, 2, 0) < computeDepth(2, 2, 1));
  });
});
