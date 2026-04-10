// Belt Drive type — pulleys connected by a belt

const DEG = Math.PI / 180;
const COLORS = ['#4fc3f7','#ff8a65','#81c784','#ba68c8','#fff176','#f06292','#4db6ac','#e57373'];

/** Generate a circle profile */
function circleProfile(radius, numPoints = 80) {
  const pts = [];
  for (let i = 0; i <= numPoints; i++) {
    const a = (2 * Math.PI * i) / numPoints;
    pts.push({ x: radius * Math.cos(a), y: radius * Math.sin(a) });
  }
  return pts;
}

/** Compute external tangent points between two circles */
function externalTangent(x1, y1, r1, x2, y2, r2) {
  const dx = x2 - x1, dy = y2 - y1;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < Math.abs(r1 - r2) + 0.01) return null;
  const alpha = Math.atan2(dy, dx);
  const beta = Math.acos(Math.min(1, Math.max(-1, (r1 - r2) / d)));

  return {
    upper: {
      x1: x1 + r1 * Math.cos(alpha + beta + Math.PI / 2),
      y1: y1 + r1 * Math.sin(alpha + beta + Math.PI / 2),
      x2: x2 + r2 * Math.cos(alpha + beta + Math.PI / 2),
      y2: y2 + r2 * Math.sin(alpha + beta + Math.PI / 2),
    },
    lower: {
      x1: x1 + r1 * Math.cos(alpha - beta - Math.PI / 2),
      y1: y1 + r1 * Math.sin(alpha - beta - Math.PI / 2),
      x2: x2 + r2 * Math.cos(alpha - beta - Math.PI / 2),
      y2: y2 + r2 * Math.sin(alpha - beta - Math.PI / 2),
    },
  };
}

export default {
  id: 'belt',
  name: 'Belt Drive',
  icon: '\u26d3',
  description: 'Pulleys connected by a belt for non-contact power transmission',

  addLabel: '+ Add Pulley',
  canAdd: true,
  canRemove: true,
  minElements: 1,
  propagateParams: [],

  createElement(params, existing) {
    return {
      elementType: 'pulley',
      diameter: params.diameter ?? (existing.length === 0 ? 60 : 40),
      color: COLORS[existing.length % COLORS.length],
      // No gear-specific params
      m: 1, z: 1, alphaDeg: 20, x: 0, // dummy values for compatibility
    };
  },

  getParamFields(element) {
    return [
      { key: 'diameter', label: 'Diameter', min: 5, max: 1000, step: 1, unit: 'mm' },
    ];
  },

  getParamValue(element, key) { return element[key]; },

  formatParamValue(key, val) {
    return val.toFixed(1);
  },

  generateProfile(element) {
    const r = element.diameter / 2;
    const profile = circleProfile(r);
    // Add hub detail
    const extraShapes = [
      { type: 'circle', cx: 0, cy: 0, r: r * 0.3, stroke: element.color, strokeWidth: r * 0.03, fill: 'none', strokeOpacity: 0.5 },
      // Spokes
      { type: 'line', x1: -r * 0.3, y1: 0, x2: -r * 0.8, y2: 0, stroke: element.color, strokeWidth: r * 0.02, strokeOpacity: 0.3 },
      { type: 'line', x1: r * 0.3, y1: 0, x2: r * 0.8, y2: 0, stroke: element.color, strokeWidth: r * 0.02, strokeOpacity: 0.3 },
      { type: 'line', x1: 0, y1: -r * 0.3, x2: 0, y2: -r * 0.8, stroke: element.color, strokeWidth: r * 0.02, strokeOpacity: 0.3 },
      { type: 'line', x1: 0, y1: r * 0.3, x2: 0, y2: r * 0.8, stroke: element.color, strokeWidth: r * 0.02, strokeOpacity: 0.3 },
    ];
    const dims = {
      pitchDiameter: element.diameter,
      pitchRadius: r,
      tipRadius: r,
      rootRadius: r * 0.9,
      baseRadius: r * 0.9,
      m: 1, z: 1, alphaDeg: 20, x: 0, alpha: 20 * DEG,
      addendum: 0, dedendum: 0, circularPitch: 0,
      baseDiameter: element.diameter, tipDiameter: element.diameter, rootDiameter: element.diameter * 0.9,
    };
    return { profile, dims, extraShapes };
  },

  computePositions(elements) {
    let x = 0;
    for (let i = 0; i < elements.length; i++) {
      elements[i].posX = x;
      elements[i].posY = 0;
      if (i < elements.length - 1) {
        const r1 = elements[i].diameter / 2;
        const r2 = elements[i + 1].diameter / 2;
        x += Math.max(r1, r2) * 2 + Math.max(r1, r2);
      }
    }
  },

  computeMeshPhases(elements) {
    for (const el of elements) el.meshPhase = 0;
  },

  getRotationSpeeds(elements, baseSpeed) {
    if (elements.length === 0) return [];
    const d0 = elements[0].diameter;
    return elements.map((el) => {
      // Open belt — same direction, speed inversely proportional to diameter
      const speed = baseSpeed * d0 / el.diameter;
      return { speed, meshPhase: 0 };
    });
  },

  getSystemShapes(elements) {
    // Draw belt lines between consecutive pulleys
    const shapes = [];
    for (let i = 0; i < elements.length - 1; i++) {
      const a = elements[i], b = elements[i + 1];
      const r1 = a.diameter / 2, r2 = b.diameter / 2;
      const tangent = externalTangent(a.posX, a.posY, r1, b.posX, b.posY, r2);
      if (tangent) {
        shapes.push({
          type: 'line',
          x1: tangent.upper.x1, y1: tangent.upper.y1,
          x2: tangent.upper.x2, y2: tangent.upper.y2,
          stroke: '#aaa', strokeWidth: 0.5,
        });
        shapes.push({
          type: 'line',
          x1: tangent.lower.x1, y1: tangent.lower.y1,
          x2: tangent.lower.x2, y2: tangent.lower.y2,
          stroke: '#aaa', strokeWidth: 0.5,
        });
      }
    }
    return shapes;
  },

  getDerivedValues(element, allElements) {
    const items = [
      ['Diameter', element.diameter.toFixed(1) + ' mm'],
      ['Circumference', (Math.PI * element.diameter).toFixed(1) + ' mm'],
    ];
    if (allElements.length >= 2) {
      const d0 = allElements[0].diameter;
      const ratio = d0 / element.diameter;
      items.push(['Speed ratio (vs first)', ratio.toFixed(4)]);
    }
    return items;
  },

  validate(element) {
    const warnings = [];
    if (element.diameter <= 0) warnings.push('Diameter must be positive');
    return { valid: warnings.length === 0, warnings };
  },

  getRatios(elements) {
    const pairs = [];
    let overall = 1;
    for (let i = 1; i < elements.length; i++) {
      const ratio = elements[i - 1].diameter / elements[i].diameter;
      pairs.push({ from: elements[i - 1].id, to: elements[i].id, ratio });
      overall *= ratio;
    }
    return { pairs, overall };
  },

  getMeshingStatus() { return []; },

  solveConstraints(changed, params, locked) {
    return { ...params, error: null };
  },

  getElementLabel(element) {
    return 'Pulley ' + element.id + ': \u00d8' + element.diameter.toFixed(0) + 'mm';
  },

  paramTooltips: {
    diameter: { title: 'Pulley Diameter', desc: 'Pitch diameter of the pulley. Speed ratio is inversely proportional to diameter.' },
  },

  derivedTooltips: {
    'Speed ratio (vs first)': { desc: 'Rotation speed of this pulley relative to the driver pulley.', formula: 'i = d\u2081 / d\u2082' },
  },
};
