const DEFAULT_DIRECTIONS = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1]
];

export const DEFAULT_COLLISION_OPTIONS = Object.freeze({
  maxAdjustmentRadius: 48,
  step: 8
});

function finiteNumber(value, field) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`${field} must be a finite number`);
  return parsed;
}

function positiveNumber(value, field) {
  const parsed = finiteNumber(value, field);
  if (parsed <= 0) throw new Error(`${field} must be greater than zero`);
  return parsed;
}

function nonNegativeNumber(value, field) {
  const parsed = finiteNumber(value, field);
  if (parsed < 0) throw new Error(`${field} must not be negative`);
  return parsed;
}

function normaliseAnchor(value) {
  const anchor = String(value || "start").toLowerCase();
  if (!["start", "middle", "end"].includes(anchor)) return "start";
  return anchor;
}

function labelMetrics(label) {
  const widthValue = nonNegativeNumber(label.width, `${label.id || "label"}.width`);
  const fontSize = Number(label.fontSize);
  const minimumWidth = Number.isFinite(fontSize) && fontSize > 0 ? fontSize * 0.1 : 0.1;
  const width = Math.max(widthValue, minimumWidth);
  const height = positiveNumber(label.height, `${label.id || "label"}.height`);
  const ascent = positiveNumber(label.ascent ?? height * 0.8, `${label.id || "label"}.ascent`);
  return {width, height, ascent};
}

export function labelBox(label, x = label.x, y = label.y) {
  const positionX = finiteNumber(x, `${label.id || "label"}.x`);
  const positionY = finiteNumber(y, `${label.id || "label"}.y`);
  const {width, height, ascent} = labelMetrics(label);
  const anchor = normaliseAnchor(label.textAnchor ?? label.style?.["text-anchor"] ?? label.style?.textAnchor);
  const left = anchor === "middle" ? positionX - width / 2 : anchor === "end" ? positionX - width : positionX;
  const top = positionY - ascent;
  return {left, top, right: left + width, bottom: top + height, width, height};
}

export function boxesOverlap(first, second) {
  return first.left < second.right && first.right > second.left && first.top < second.bottom && first.bottom > second.top;
}

function isInside(box, bounds) {
  if (!bounds) return true;
  return box.left >= bounds.left && box.top >= bounds.top && box.right <= bounds.right && box.bottom <= bounds.bottom;
}

function blockedBy(box, occupied, bounds) {
  const conflicts = occupied.filter(item => boxesOverlap(box, item.box)).map(item => item.id);
  if (!isInside(box, bounds)) conflicts.push("map-boundary");
  return conflicts;
}

function unique(values) {
  return [...new Set(values)];
}

function normaliseOptions(options = {}) {
  const maxAdjustmentRadius = positiveNumber(options.maxAdjustmentRadius ?? DEFAULT_COLLISION_OPTIONS.maxAdjustmentRadius, "maxAdjustmentRadius");
  const step = Math.min(positiveNumber(options.step ?? DEFAULT_COLLISION_OPTIONS.step, "step"), maxAdjustmentRadius);
  const directions = options.directions ?? DEFAULT_DIRECTIONS;
  if (!Array.isArray(directions) || directions.some(direction => !Array.isArray(direction) || direction.length !== 2)) {
    throw new Error("directions must be an array of [x, y] pairs");
  }
  return {maxAdjustmentRadius, step, directions};
}

export function resolveLabelCollisions(labels, bounds, options = {}) {
  if (!Array.isArray(labels)) throw new TypeError("labels must be an array");
  const settings = normaliseOptions(options);
  const occupied = [];
  const resolved = [];
  let collisionsDetected = 0;

  labels.forEach((label, index) => {
    if (!label || typeof label !== "object") throw new Error(`label ${index + 1} must be an object`);
    const id = String(label.id || `label-${index + 1}`);
    const originalX = finiteNumber(label.x, `${id}.x`);
    const originalY = finiteNumber(label.y, `${id}.y`);
    const originalBox = labelBox(label, originalX, originalY);
    const initialConflicts = blockedBy(originalBox, occupied, bounds);
    if (initialConflicts.length) collisionsDetected++;

    let finalX = originalX;
    let finalY = originalY;
    let finalBox = originalBox;
    let status = "unchanged";
    const blockedDuringSearch = new Set(initialConflicts);

    if (initialConflicts.length) {
      let placed = false;
      for (let distance = settings.step; distance <= settings.maxAdjustmentRadius && !placed; distance += settings.step) {
        for (const [directionX, directionY] of settings.directions) {
          const candidateX = originalX + directionX * distance;
          const candidateY = originalY + directionY * distance;
          const candidateBox = labelBox(label, candidateX, candidateY);
          const conflicts = blockedBy(candidateBox, occupied, bounds);
          conflicts.forEach(conflict => blockedDuringSearch.add(conflict));
          if (!conflicts.length) {
            finalX = candidateX;
            finalY = candidateY;
            finalBox = candidateBox;
            status = "adjusted";
            placed = true;
            break;
          }
        }
      }
      if (!placed) status = "unresolved";
    }

    const result = {
      ...label,
      id,
      x: finalX,
      y: finalY,
      originalX,
      originalY,
      box: finalBox,
      collisionStatus: status,
      conflicts: unique(initialConflicts),
      initialConflicts: unique(initialConflicts),
      blockedDuringSearch: unique([...blockedDuringSearch])
    };
    resolved.push(result);
    occupied.push({id, box: finalBox});
  });

  const report = {
    status: resolved.some(label => label.collisionStatus === "unresolved") ? "unresolved" : "pass",
    collisionsDetected,
    adjusted: resolved.filter(label => label.collisionStatus === "adjusted").length,
    unresolved: resolved.filter(label => label.collisionStatus === "unresolved").map(label => label.id),
    labels: resolved.map(label => ({
      id: label.id,
      name: label.name,
      measurement: label.measurement,
      collisionStatus: label.collisionStatus,
      original: {x: label.originalX, y: label.originalY},
      final: {x: label.x, y: label.y},
      conflicts: label.conflicts,
      initialConflicts: label.initialConflicts,
      blockedDuringSearch: label.blockedDuringSearch
    }))
  };

  return {labels: resolved, report};
}
