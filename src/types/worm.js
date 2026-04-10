// Worm Gear type — worm + worm wheel pair

import { generateGearProfile, validateGear, computeMeshOffsets } from '../gear-math.js';

const DEG = Math.PI / 180;

/** Generate a circle profile (for the worm end-view) */
function circleProfile(radius, numPoints = 80) {
  const pts = [];
  for (let i = 0; i <= numPoints; i++) {
    const a = (2 * Math.PI * i) / numPoints;
    pts.push({ x: radius * Math.cos(a), y: radius * Math.sin(a) });
  }
  return pts;
}

export default {
  id: 'worm',
  name: 'Worm Gear',
  icon: '\ud83e\ude9b',
  description: 'Worm and worm wheel pair for high-ratio right-angle drives',

  addLabel: null,
  canAdd: false,
  canRemove: false,
  minElements: 2,
  propagateParams: ['m', 'alphaDeg'],

  createElement(params, existing) {
    // Auto-creates worm + wheel pair
    if (existing.length === 0) {
      return {
        elementType: 'worm',
        m: params.m ?? 2,
        z: params.z ?? 1,  // z = number of starts for worm
        alphaDeg: params.alphaDeg ?? 20,
        x: 0,
        wormDiameter: params.wormDiameter ?? 20,
        color: '#ff8a65',
      };
    }
    return {
      elementType: 'wheel',
      m: existing[0].m,
      z: params.z ?? 30,
      alphaDeg: existing[0].alphaDeg,
      x: 0,
      color: '#4fc3f7',
    };
  },

  getDefaultElements() {
    return [
      { elementType: 'worm', m: 2, z: 2, alphaDeg: 20, x: 0, wormDiameter: 20 },
      { elementType: 'wheel', m: 2, z: 30, alphaDeg: 20, x: 0 },
    ];
  },

  getParamFields(element) {
    if (element.elementType === 'worm') {
      return [
        { key: 'm', label: 'Axial module', min: 0.1, max: 50, step: 0.1, unit: 'mm' },
        { key: 'z', label: 'Number of starts', min: 1, max: 8, step: 1, unit: '' },
        { key: 'alphaDeg', label: 'Pressure angle', min: 10, max: 35, step: 0.5, unit: '\u00b0' },
        { key: 'wormDiameter', label: 'Worm pitch diameter', min: 5, max: 500, step: 1, unit: 'mm' },
      ];
    }
    // wheel
    return [
      { key: 'z', label: 'Teeth', min: 10, max: 300, step: 1, unit: '' },
      { key: 'x', label: 'Profile shift', min: -0.5, max: 1.5, step: 0.01, unit: '' },
    ];
  },

  getParamValue(element, key) { return element[key]; },

  formatParamValue(key, val) {
    if (key === 'z' || key === 'wormDiameter') return String(Math.round(val));
    if (key === 'x') return val.toFixed(2);
    return val.toFixed(3);
  },

  generateProfile(element) {
    if (element.elementType === 'worm') {
      // Worm shown as end view (circle) with thread start markers
      const m = element.m;
      const ha = m;
      const hf = 1.25 * m;
      const ro = element.wormDiameter / 2 + ha;
      const ri = element.wormDiameter / 2 - hf;
      const profile = circleProfile(ro);
      const extraShapes = [
        { type: 'circle', cx: 0, cy: 0, r: ri, stroke: element.color, strokeWidth: m * 0.06, fill: 'none', strokeOpacity: 0.5 },
      ];
      // Thread start markers
      for (let i = 0; i < element.z; i++) {
        const a = (2 * Math.PI * i) / element.z;
        extraShapes.push({
          type: 'line',
          x1: ri * Math.cos(a), y1: ri * Math.sin(a),
          x2: ro * Math.cos(a), y2: ro * Math.sin(a),
          stroke: element.color, strokeWidth: m * 0.1, strokeOpacity: 0.7,
        });
      }
      const dims = {
        pitchDiameter: element.wormDiameter,
        pitchRadius: element.wormDiameter / 2,
        tipRadius: ro,
        rootRadius: ri,
        baseRadius: ri,
        addendum: ha, dedendum: hf,
        circularPitch: Math.PI * m,
        m: element.m, z: element.z, alphaDeg: element.alphaDeg, x: 0, alpha: element.alphaDeg * DEG,
        baseDiameter: element.wormDiameter * Math.cos(element.alphaDeg * DEG),
        tipDiameter: ro * 2, rootDiameter: ri * 2,
      };
      return { profile, dims, extraShapes };
    }

    // Wheel: standard spur profile (the wheel cross-section)
    const result = generateGearProfile(element.m, element.z, element.alphaDeg, element.x);
    return { profile: result.profile, dims: result.dims, extraShapes: [] };
  },

  computePositions(elements) {
    if (elements.length < 2) return;
    const worm = elements.find(e => e.elementType === 'worm');
    const wheel = elements.find(e => e.elementType === 'wheel');
    if (!worm || !wheel) return;
    worm.posX = 0; worm.posY = 0;
    const cd = worm.wormDiameter / 2 + wheel.m * wheel.z / 2;
    wheel.posX = cd; wheel.posY = 0;
  },

  computeMeshPhases(elements) {
    for (const el of elements) el.meshPhase = 0;
    if (elements.length >= 2) elements[1].meshPhase = Math.PI / elements[1].z;
  },

  getRotationSpeeds(elements, baseSpeed) {
    if (elements.length < 2) return elements.map(() => ({ speed: baseSpeed, meshPhase: 0 }));
    const worm = elements[0];
    const wheel = elements[1];
    const ratio = worm.z / wheel.z;
    return [
      { speed: baseSpeed, meshPhase: worm.meshPhase },
      { speed: -baseSpeed * ratio, meshPhase: wheel.meshPhase },
    ];
  },

  getDerivedValues(element, allElements) {
    if (element.elementType === 'worm') {
      const m = element.m;
      const lead = element.z * Math.PI * m;
      const lambda = Math.atan(lead / (Math.PI * element.wormDiameter)) / DEG;
      const wheel = allElements.find(e => e.elementType === 'wheel');
      const items = [
        ['Lead', lead.toFixed(2) + ' mm'],
        ['Lead angle (\u03bb)', lambda.toFixed(2) + '\u00b0'],
        ['Outer diameter', (element.wormDiameter + 2 * m).toFixed(2) + ' mm'],
        ['Root diameter', (element.wormDiameter - 2.5 * m).toFixed(2) + ' mm'],
      ];
      if (wheel) {
        const ratio = wheel.z / element.z;
        items.push(['Gear ratio', '1:' + ratio.toFixed(2)]);
      }
      return items;
    }
    // Wheel
    const d = element.dims;
    if (!d) return [];
    return [
      ['Pitch diameter', d.pitchDiameter.toFixed(3) + ' mm'],
      ['Tip diameter', d.tipDiameter.toFixed(3) + ' mm'],
      ['Root diameter', (d.rootRadius * 2).toFixed(3) + ' mm'],
    ];
  },

  validate(element, allElements) {
    if (element.elementType === 'worm') {
      const warnings = [];
      if (element.z < 1 || element.z > 8) warnings.push('Number of starts should be 1\u20138');
      if (element.wormDiameter < element.m * 4) warnings.push('Worm diameter is very small relative to module');
      return { valid: warnings.length === 0, warnings };
    }
    return validateGear(element.m, element.z, element.alphaDeg, element.x);
  },

  getRatios(elements) {
    if (elements.length < 2) return { pairs: [], overall: 1 };
    const worm = elements[0], wheel = elements[1];
    const ratio = wheel.z / worm.z;
    return {
      pairs: [{ from: worm.id, to: wheel.id, ratio }],
      overall: ratio,
    };
  },

  getMeshingStatus(elements) {
    if (elements.length < 2) return [];
    const a = elements[0], b = elements[1];
    const issues = [];
    if (Math.abs(a.m - b.m) > 0.001) issues.push('Module mismatch');
    return [{ gearA: a.id, gearB: b.id, valid: issues.length === 0, issues }];
  },

  solveConstraints(changed, params, locked) {
    // Simple: no complex constraint linking for worm — just return params as-is
    return { ...params, error: null };
  },

  getElementLabel(element) {
    if (element.elementType === 'worm') return 'Worm: ' + element.z + ' start' + (element.z > 1 ? 's' : '');
    return 'Wheel: z=' + element.z;
  },

  paramTooltips: {
    m: { title: 'Axial Module', desc: 'Module measured along the worm axis. Equal to the wheel\u2019s transverse module.' },
    z: { title: 'Number of Starts', desc: 'How many thread helices wrap around the worm. More starts = higher ratio per revolution but lower reduction.' },
    alphaDeg: { title: 'Pressure Angle', desc: 'Normal pressure angle of the thread form.' },
    wormDiameter: { title: 'Worm Pitch Diameter', desc: 'Pitch diameter of the worm cylinder. Affects lead angle and center distance.' },
    x: { title: 'Profile Shift', desc: 'Profile shift for the worm wheel.' },
  },

  derivedTooltips: {
    'Lead': { desc: 'Axial advance per worm revolution.', formula: 'L = n \u00d7 \u03c0 \u00d7 m' },
    'Lead angle (\u03bb)': { desc: 'Helix angle of the worm thread.', formula: '\u03bb = atan(L / (\u03c0 \u00d7 d\u2081))' },
    'Gear ratio': { desc: 'Speed reduction ratio.', formula: 'i = z\u2082 / n\u2081' },
  },
};
