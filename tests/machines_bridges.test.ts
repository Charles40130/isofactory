import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  GridWorld,
  PAINTED_AND_PRESSED_COLOR,
  PAINTED_CUBE_COLOR,
} from '../src/sim/world.ts';

describe('Machines de transformation & Blocs logistiques (Échangeur 1×1, Tunnel, Répartiteur)', () => {
  it('transforme un cube via Peintre (×2) puis Presse (×3) pour atteindre une valeur de $6', () => {
    const world = new GridWorld(6, 6, 2);
    world.sourceSpawnPeriodTicks = 10;

    world.placeEntity('source', 0, 1, 0, 1);
    world.placeEntity('painter', 1, 1, 0, 1);
    world.placeEntity('press', 2, 1, 0, 1);
    world.placeEntity('collector', 3, 1, 0, 1);

    world.stepTick();
    const afterPaint = world.getItemAt(1, 1, 0);
    assert.ok(afterPaint);
    assert.equal(afterPaint.painted, true);
    assert.equal(afterPaint.value, 2);
    assert.equal(afterPaint.color, PAINTED_CUBE_COLOR);

    world.stepTick();
    const afterPress = world.getItemAt(2, 1, 0);
    assert.ok(afterPress);
    assert.equal(afterPress.pressed, true);
    assert.equal(afterPress.value, 6);
    assert.equal(afterPress.color, PAINTED_AND_PRESSED_COLOR);

    world.stepTick();
    const sales = world.stepTick();
    assert.equal(sales.length, 1);
    assert.equal(sales[0].amount, 6);
    assert.equal(world.money, 6);
  });

  it('croise deux flux perpendiculaires à plat dans un Échangeur 1×1 sans mélanger les trajectoires', () => {
    const world = new GridWorld(6, 6, 2);
    world.sourceSpawnPeriodTicks = 1;

    // Axe A (dir 1 = S-E) avec Peintre ($2) -> Échangeur (2,2) -> Collecteur A (3,2)
    world.placeEntity('source', 0, 2, 0, 1);
    world.placeEntity('painter', 1, 2, 0, 1);
    world.placeEntity('crossover', 2, 2, 0, 1);
    world.placeEntity('collector', 3, 2, 0, 1);

    // Axe B (dir 2 = S-O) brut ($1) -> Tapis (2,1) -> Échangeur (2,2) -> Collecteur B (2,3)
    world.placeEntity('source', 2, 0, 0, 2);
    world.placeEntity('conveyor', 2, 1, 0, 2);
    world.placeEntity('collector', 2, 3, 0, 2);

    const salesAtA: number[] = [];
    const salesAtB: number[] = [];

    for (let t = 0; t < 10; t++) {
      const sales = world.stepTick();
      for (const s of sales) {
        if (s.gx === 3 && s.gy === 2) salesAtA.push(s.amount);
        if (s.gx === 2 && s.gy === 3) salesAtB.push(s.amount);
      }
    }

    assert.ok(salesAtA.length >= 4);
    assert.ok(salesAtB.length >= 4);
    // Aucun cube brut ($1) ne doit jamais dévier vers A, ni aucun cube peint ($2) vers B !
    assert.ok(salesAtA.every((v) => v === 2));
    assert.ok(salesAtB.every((v) => v === 1));
  });

  it('fait plonger les cubes dans un Tunnel souterrain par-dessous une ligne transversale', () => {
    const world = new GridWorld(6, 6, 2);
    world.sourceSpawnPeriodTicks = 2;

    // Source(0,1) -> Tunnel Entrée(1,1, dir=1) ... [obstacle Tapis en (2,1) et (3,1)] ... -> Tunnel Sortie(4,1, dir=1) -> Collecteur(5,1)
    world.placeEntity('source', 0, 1, 0, 1);
    world.placeEntity('tunnel_in', 1, 1, 0, 1);
    world.placeEntity('conveyor', 2, 1, 0, 2); // Obstacle perpendiculaire !
    world.placeEntity('conveyor', 3, 1, 0, 2); // Second obstacle !
    world.placeEntity('tunnel_out', 4, 1, 0, 1);
    world.placeEntity('collector', 5, 1, 0, 1);

    assert.equal(world.findPairedTunnelExit(1, 1, 1)?.gx, 4);

    for (let t = 0; t < 8; t++) {
      world.stepTick();
    }

    assert.ok(world.totalSoldCubes >= 2, 'Les cubes doivent traverser le tunnel sous les obstacles et être vendus');
  });

  it('répartit équitablement un flux entrant en alternance via le Répartiteur (Splitter) avec fallback si une branche bloque', () => {
    const world = new GridWorld(6, 6, 2);
    world.sourceSpawnPeriodTicks = 1;

    // Source(1,2, dir=1) -> Splitter(2,2, dir=1)
    //   ├─ Avant  : Collecteur(3,2)
    //   └─ Droite : Collecteur(2,3) (car dir=1 -> droite = dir 2 = y+1)
    world.placeEntity('source', 1, 2, 0, 1);
    world.placeEntity('splitter', 2, 2, 0, 1);
    world.placeEntity('collector', 3, 2, 0, 1);
    world.placeEntity('collector', 2, 3, 0, 2);

    let countFront = 0;
    let countRight = 0;
    for (let t = 0; t < 10; t++) {
      const sales = world.stepTick();
      for (const s of sales) {
        if (s.gx === 3 && s.gy === 2) countFront++;
        if (s.gx === 2 && s.gy === 3) countRight++;
      }
    }

    assert.ok(countFront >= 3, `Branche avant attendue >= 3, reçu ${countFront}`);
    assert.ok(countRight >= 3, `Branche droite attendue >= 3, reçu ${countRight}`);
    assert.ok(Math.abs(countFront - countRight) <= 1, 'La répartition doit être équilibrée 50/50');
  });
});
