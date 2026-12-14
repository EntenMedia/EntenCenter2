import {
  DEFAULT_DESIGN5_TILES,
  DESIGN5_TILE_SIZES,
  Design5TileConfig,
  Design5TileId,
  Design5TileSize,
} from '../types/marcente';

export interface PlacedDesign5Tile {
  tile: Design5TileConfig;
  col: number; // 0-basiert
  row: number; // 0-basiert
  colSpan: number;
  rowSpan: number;
}

export interface PackedDesign5Grid {
  cols: number;
  rows: number;
  placed: PlacedDesign5Tile[];
}

export function parseDesign5TileSize(size: Design5TileSize): { w: number; h: number } {
  switch (size) {
    case '2x1':
      return { w: 2, h: 1 };
    case '1x2':
      return { w: 1, h: 2 };
    case '2x2':
      return { w: 2, h: 2 };
    case '3x2':
      return { w: 3, h: 2 };
    case '1x1':
    default:
      return { w: 1, h: 1 };
  }
}

export function getAllowedDesign5TileSizes(cols: number): Design5TileSize[] {
  return DESIGN5_TILE_SIZES.filter((size) => {
    const { w } = parseDesign5TileSize(size);
    return w <= cols;
  });
}

export function formatDesign5TileSizeLabel(size: Design5TileSize): string {
  switch (size) {
    case '1x1':
      return '1×1';
    case '2x1':
      return '2×1';
    case '1x2':
      return '1×2';
    case '2x2':
      return '2×2';
    case '3x2':
      return '3×2';
  }
}

/**
 * Platziert alle sichtbaren Kacheln ohne Überlappung und ohne unnötige Lücken
 * im vorgegebenen Spaltenraster (6 = TV/breiter Desktop, 4 = Tablet, 2 = Handy).
 */
export function packDesign5Grid(
  tiles: ReadonlyArray<Design5TileConfig>,
  cols: number,
  blockedTileIds?: ReadonlySet<Design5TileId>
): PackedDesign5Grid {
  const safeCols = Math.max(2, Math.min(6, cols));
  const occupied: boolean[][] = [];

  const ensureRows = (neededRows: number) => {
    while (occupied.length < neededRows) {
      occupied.push(new Array<boolean>(safeCols).fill(false));
    }
  };

  const canPlaceAt = (startCol: number, startRow: number, w: number, h: number): boolean => {
    if (startCol + w > safeCols) return false;
    ensureRows(startRow + h);
    for (let r = startRow; r < startRow + h; r++) {
      for (let c = startCol; c < startCol + w; c++) {
        if (occupied[r][c]) return false;
      }
    }
    return true;
  };

  const markOccupied = (startCol: number, startRow: number, w: number, h: number) => {
    ensureRows(startRow + h);
    for (let r = startRow; r < startRow + h; r++) {
      for (let c = startCol; c < startCol + w; c++) {
        occupied[r][c] = true;
      }
    }
  };

  const placed: PlacedDesign5Tile[] = [];
  let maxRow = 0;

  for (const tile of tiles) {
    if (tile.hidden) continue;
    if (blockedTileIds?.has(tile.id)) continue;

    const rawDim = parseDesign5TileSize(tile.size);
    const w = Math.min(rawDim.w, safeCols);
    const h = rawDim.h;

    let placedRow = 0;
    let placedCol = 0;
    let found = false;

    for (let r = 0; r < 64 && !found; r++) {
      for (let c = 0; c <= safeCols - w; c++) {
        if (canPlaceAt(c, r, w, h)) {
          placedCol = c;
          placedRow = r;
          found = true;
          break;
        }
      }
    }

    markOccupied(placedCol, placedRow, w, h);
    maxRow = Math.max(maxRow, placedRow + h);
    placed.push({
      tile,
      col: placedCol,
      row: placedRow,
      colSpan: w,
      rowSpan: h,
    });
  }

  return {
    cols: safeCols,
    rows: Math.max(1, maxRow),
    placed,
  };
}

/**
 * Verschiebt eine gegriffene Kachel im Raster per D-Pad-Richtung (links/rechts/hoch/runter)
 * und rückt das übrige Raster automatisch überlappungsfrei nach.
 */
export function moveDesign5TileByDirection(
  tiles: ReadonlyArray<Design5TileConfig>,
  tileId: Design5TileId,
  direction: 'left' | 'right' | 'up' | 'down',
  cols: number,
  blockedTileIds?: ReadonlySet<Design5TileId>
): Design5TileConfig[] {
  const packed = packDesign5Grid(tiles, cols, blockedTileIds);
  const current = packed.placed.find((p) => p.tile.id === tileId);
  if (!current) return [...tiles];

  const curCx = current.col + current.colSpan * 0.5;
  const curCy = current.row + current.rowSpan * 0.5;

  let targetPlaced: PlacedDesign5Tile | null = null;

  if (direction === 'left' || direction === 'right') {
    // Bevorzuge Kachel in derselben Zeilenhöhe links/rechts; sonst Nachbar in Lesereihenfolge
    let bestScore = Number.POSITIVE_INFINITY;
    for (const cand of packed.placed) {
      if (cand.tile.id === tileId) continue;
      const candCx = cand.col + cand.colSpan * 0.5;
      const candCy = cand.row + cand.rowSpan * 0.5;
      if (direction === 'left' && candCx >= curCx - 0.05) continue;
      if (direction === 'right' && candCx <= curCx + 0.05) continue;

      const rowOverlap =
        Math.min(current.row + current.rowSpan, cand.row + cand.rowSpan) -
        Math.max(current.row, cand.row);
      const dx = Math.abs(candCx - curCx);
      const dy = Math.abs(candCy - curCy);
      const penalty = rowOverlap > 0 ? 0 : 100;
      const score = penalty + dx + dy * 2.5;
      if (score < bestScore) {
        bestScore = score;
        targetPlaced = cand;
      }
    }

    // Fallback: direktes Verschieben in der Listenreihenfolge (über Zeilenumbruch)
    if (!targetPlaced) {
      const visibleIds = packed.placed.map((p) => p.tile.id);
      const visIdx = visibleIds.indexOf(tileId);
      const nextVisIdx =
        direction === 'left' ? Math.max(0, visIdx - 1) : Math.min(visibleIds.length - 1, visIdx + 1);
      if (nextVisIdx !== visIdx) {
        return reorderDesign5TilesByIds(tiles, tileId, visibleIds[nextVisIdx]);
      }
      return [...tiles];
    }
  } else {
    let bestScore = Number.POSITIVE_INFINITY;
    for (const cand of packed.placed) {
      if (cand.tile.id === tileId) continue;
      const candCx = cand.col + cand.colSpan * 0.5;
      const candCy = cand.row + cand.rowSpan * 0.5;
      if (direction === 'up' && candCy >= curCy - 0.05) continue;
      if (direction === 'down' && candCy <= curCy + 0.05) continue;

      const colOverlap =
        Math.min(current.col + current.colSpan, cand.col + cand.colSpan) -
        Math.max(current.col, cand.col);
      const dx = Math.abs(candCx - curCx);
      const dy = Math.abs(candCy - curCy);
      const penalty = colOverlap > 0 ? 0 : 100;
      const score = penalty + dy + dx * 2.5;
      if (score < bestScore) {
        bestScore = score;
        targetPlaced = cand;
      }
    }
  }

  if (!targetPlaced) return [...tiles];
  return reorderDesign5TilesByIds(tiles, tileId, targetPlaced.tile.id);
}

/**
 * Verschiebt `sourceId` an die Position von `targetId` (Touch-Drag oder D-Pad-Tausch).
 */
export function reorderDesign5TilesByIds(
  tiles: ReadonlyArray<Design5TileConfig>,
  sourceId: Design5TileId,
  targetId: Design5TileId
): Design5TileConfig[] {
  if (sourceId === targetId) return [...tiles];
  const next = tiles.map((t) => ({ ...t }));
  const fromIdx = next.findIndex((t) => t.id === sourceId);
  const toIdx = next.findIndex((t) => t.id === targetId);
  if (fromIdx === -1 || toIdx === -1) return next;
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function resizeDesign5Tile(
  tiles: ReadonlyArray<Design5TileConfig>,
  tileId: Design5TileId,
  nextSize: Design5TileSize,
  cols: number
): Design5TileConfig[] {
  const allowed = getAllowedDesign5TileSizes(cols);
  if (!allowed.includes(nextSize)) return [...tiles];
  return tiles.map((t) => (t.id === tileId ? { ...t, size: nextSize } : { ...t }));
}

export function setDesign5TileHidden(
  tiles: ReadonlyArray<Design5TileConfig>,
  tileId: Design5TileId,
  hidden: boolean
): Design5TileConfig[] {
  if (hidden) {
    const visibleCount = tiles.filter((t) => !t.hidden).length;
    if (visibleCount <= 1) {
      return [...tiles];
    }
  }
  return tiles.map((t) => {
    if (t.id !== tileId) return { ...t };
    const clone = { ...t };
    if (hidden) {
      clone.hidden = true;
    } else {
      delete clone.hidden;
    }
    return clone;
  });
}

export function setDesign5TileColor(
  tiles: ReadonlyArray<Design5TileConfig>,
  tileId: Design5TileId,
  colorHex: string | undefined
): Design5TileConfig[] {
  return tiles.map((t) => {
    if (t.id !== tileId) return { ...t };
    const clone = { ...t };
    if (colorHex) {
      clone.color = colorHex;
    } else {
      delete clone.color;
    }
    return clone;
  });
}

export function resetDesign5TilesToDefault(): Design5TileConfig[] {
  return DEFAULT_DESIGN5_TILES.map((t) => ({ ...t }));
}
