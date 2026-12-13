# IsoFactory

Prototype de jeu web de gestion de chaîne de production en **3D isométrique** (style maquette / diorama, façon mini-Factorio / Tycoon incrémental).

## Caractéristiques techniques
- **Stack :** HTML5, CSS3, TypeScript ES2022+ sur `<canvas>` 2D haute densité (`devicePixelRatio`).
- **Zéro dépendance externe :** Calcul mathématique pur en projection dimétrique `2:1` (`HW = 48`, `HH = 24`, `ZH = 32`) et tri en profondeur par algorithme du peintre (`x + y + z`).
- **Architecture découplée :** Simulation logique sur grille 3D `grid[x][y][z]` à pas fixe (`tick`) et rendu fluide à `60 FPS` avec interpolation linéaire (`lerp`).

## Démarrage rapide

Prérequis : **Node.js >= 22.6** (aucun `npm install` requis).

```bash
npm start
```

Puis ouvrir `http://127.0.0.1:3080`.

## Tests unitaires

```bash
npm test
```
