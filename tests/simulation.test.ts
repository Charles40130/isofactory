import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { GridWorld } from '../src/sim/world.ts';
import { rotateDirectionCW, stepInDirection } from '../src/sim/entities.ts';
import { project } from '../src/core/iso.ts';

describe('Entités de base & Boucle de simulation (Tick)', () => {
  it('vérifie la correspondance géométrique des 4 orientations isométriques (0:NE, 1:SE, 2:SO, 3:NO)', () => {
    const origin = project(2, 2, 0);

    // 0: Nord-Est -> à droite (sx > origin.x) et en haut (sy < origin.y)
    const neGrid = stepInDirection(2, 2, 0);
    const neScr = project(neGrid.gx, neGrid.gy, 0);
    assert.ok(neScr.x > origin.x && neScr.y < origin.y);

    // 1: Sud-Est -> à droite (sx > origin.x) et en bas (sy > origin.y)
    const seGrid = stepInDirection(2, 2, 1);
    const seScr = project(seGrid.gx, seGrid.gy, 0);
    assert.ok(seScr.x > origin.x && seScr.y > origin.y);

    // 2: Sud-Ouest -> à gauche (sx < origin.x) et en bas (sy > origin.y)
    const swGrid = stepInDirection(2, 2, 2);
    const swScr = project(swGrid.gx, swGrid.gy, 0);
    assert.ok(swScr.x < origin.x && swScr.y > origin.y);

    // 3: Nord-Ouest -> à gauche (sx < origin.x) et en haut (sy < origin.y)
    const nwGrid = stepInDirection(2, 2, 3);
    const nwScr = project(nwGrid.gx, nwGrid.gy, 0);
    assert.ok(nwScr.x < origin.x && nwScr.y < origin.y);

    assert.equal(rotateDirectionCW(0), 1);
    assert.equal(rotateDirectionCW(3), 0);
  });

  it('produit, transporte et vend un cube de bout en bout (Source -> Tapis -> Collecteur)', () => {
    const world = new GridWorld(6, 6, 3);
    world.sourceSpawnPeriodTicks = 2;

    // Source en (1,2) -> Tapis en (2,2) -> Collecteur en (3,2) (Direction 1 = Sud-Est : x+1)
    world.placeEntity('source', 1, 2, 0, 1);
    world.placeEntity('conveyor', 2, 2, 0, 1);
    world.placeEntity('collector', 3, 2, 0, 1);

    // Tick 1 : la Source émet son premier cube directement sur la sortie (2,2) avec prevGx=1
    let sales = world.stepTick();
    assert.equal(sales.length, 0);
    const cubeAtBelt = world.getItemAt(2, 2, 0);
    assert.ok(cubeAtBelt, 'Un cube doit être présent sur le tapis (2,2)');
    assert.equal(cubeAtBelt.prevGx, 1);
    assert.equal(cubeAtBelt.gx, 2);
    assert.equal(cubeAtBelt.value, 1);

    // Tick 2 : le tapis pousse le cube vers le Collecteur (3,2) (interpolation prevGx=2 -> gx=3)
    sales = world.stepTick();
    assert.equal(sales.length, 0);
    const cubeAtCollector = world.getItemAt(3, 2, 0);
    assert.ok(cubeAtCollector, 'Le cube doit entrer sur le collecteur (3,2)');
    assert.equal(cubeAtCollector.prevGx, 2);
    assert.equal(cubeAtCollector.gx, 3);

    // Tick 3 : le Collecteur absorbe le cube arrivé, crédite +$1, et la Source émet un 2e cube
    sales = world.stepTick();
    assert.equal(sales.length, 1);
    assert.equal(sales[0].amount, 1);
    assert.equal(sales[0].gx, 3);
    assert.equal(world.money, 1);
    assert.equal(world.totalSoldCubes, 1);
    assert.ok(world.getItemAt(2, 2, 0), 'Un second cube doit avoir été généré sur (2,2)');
  });

  it('bloque proprement les cubes sur un tapis en impasse sans les faire sortir de la grille ni les écraser', () => {
    const world = new GridWorld(6, 6, 3);
    world.sourceSpawnPeriodTicks = 1;

    // Source (0,0) -> Tapis (1,0) -> Tapis (2,0) [impasse : rien en (3,0)]
    world.placeEntity('source', 0, 0, 0, 1);
    world.placeEntity('conveyor', 1, 0, 0, 1);
    world.placeEntity('conveyor', 2, 0, 0, 1);

    for (let i = 0; i < 6; i++) {
      world.stepTick();
    }

    // Les deux tapis doivent être pleins (1 cube chacun max) et aucun cube en (3,0)
    assert.equal(world.items.size, 2);
    assert.ok(world.getItemAt(1, 0, 0));
    assert.ok(world.getItemAt(2, 0, 0));
    assert.equal(world.getItemAt(3, 0, 0), null);
  });

  it('permet la suppression propre d’un bâtiment et du cube qu’il porte', () => {
    const world = new GridWorld(6, 6, 3);
    world.placeEntity('source', 1, 1, 0, 1);
    world.placeEntity('conveyor', 2, 1, 0, 1);
    world.stepTick();

    assert.equal(world.items.size, 1);
    const removed = world.removeEntityAt(2, 1, 0);
    assert.equal(removed, true);
    assert.equal(world.getEntityAt(2, 1, 0), null);
    assert.equal(world.items.size, 0);
  });
});
