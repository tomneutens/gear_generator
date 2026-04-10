// Planetary (Epicyclic) Gear type — sun + planets + ring

import {
  gearDimensions, validateGear, generateGearProfile,
  generateInternalGearProfile, inv
} from '../gear-math.js';

const DEG = Math.PI / 180;

export default {
  id: 'planetary',
  name: 'Planetary Gear',
  icon: '\u2609',
  description: 'Epicyclic gear set: sun + planets + internal ring gear',

  addLabel: '+ Add Planet',
  canAdd: true,
  canRemove: true,
  minElements: 3, // sun + 1 planet + ring minimum
  propagateParams: ['m', 'alphaDeg'],

  createElement(params, existing) {
    const sun = existing.find(e => e.elementType === 'sun');

    // Explicit element type (used by getDefaultElements init)
    if (params.elementType === 'sun' || existing.length === 0) {
      return {
        elementType: 'sun',
        m: params.m ?? 2,
        z: params.z ?? 20,
        alphaDeg: params.alphaDeg ?? 20,
        x: params.x ?? 0,
        color: '#fff176',
      };
    }

    if (params.elementType === 'ring') {
      const planet = existing.find(e => e.elementType === 'planet');
      const zp = planet ? planet.z : (params.z ? (params.z - (sun ? sun.z : 20)) / 2 : 10);
      return {
        elementType: 'ring',
        m: sun ? sun.m : (params.m ?? 2),
        z: params.z ?? ((sun ? sun.z : 20) + 2 * zp),
        alphaDeg: sun ? sun.alphaDeg : (params.alphaDeg ?? 20),
        x: 0,
        color: '#8899aa',
      };
    }

    // Default: create planet (explicit or "Add Planet" button)
    const firstPlanet = existing.find(e => e.elementType === 'planet');
    return {
      elementType: 'planet',
      m: sun ? sun.m : (params.m ?? 2),
      z: params.z ?? (firstPlanet ? firstPlanet.z : 10),
      alphaDeg: sun ? sun.alphaDeg : (params.alphaDeg ?? 20),
      x: params.x ?? (firstPlanet ? firstPlanet.x : 0),
      color: '#4fc3f7',
    };
  },

  getDefaultElements() {
    return [
      { elementType: 'sun', m: 2, z: 20, alphaDeg: 20, x: 0 },
      { elementType: 'planet', m: 2, z: 10, alphaDeg: 20, x: 0 },
      { elementType: 'planet', m: 2, z: 10, alphaDeg: 20, x: 0 },
      { elementType: 'planet', m: 2, z: 10, alphaDeg: 20, x: 0 },
      { elementType: 'ring', m: 2, z: 40, alphaDeg: 20, x: 0 },
    ];
  },

  getParamFields(element) {
    if (element.elementType === 'ring') {
      return [
        { key: 'z', label: 'Ring teeth (derived)', min: 4, max: 600, step: 1, unit: '', readonly: true },
      ];
    }
    if (element.elementType === 'sun') {
      return [
        { key: 'm', label: 'Module', min: 0.1, max: 50, step: 0.1, unit: 'mm' },
        { key: 'z', label: 'Sun teeth', min: 4, max: 300, step: 1, unit: '' },
        { key: 'alphaDeg', label: 'Pressure angle', min: 10, max: 35, step: 0.5, unit: '\u00b0' },
        { key: 'x', label: 'Profile shift', min: -0.5, max: 1.5, step: 0.01, unit: '' },
      ];
    }
    // planet
    return [
      { key: 'z', label: 'Planet teeth', min: 4, max: 300, step: 1, unit: '' },
      { key: 'x', label: 'Profile shift', min: -0.5, max: 1.5, step: 0.01, unit: '' },
    ];
  },

  getParamValue(element, key) { return element[key]; },

  formatParamValue(key, val) {
    if (key === 'z') return String(Math.round(val));
    if (key === 'x') return val.toFixed(2);
    return val.toFixed(3);
  },

  generateProfile(element) {
    if (element.elementType === 'ring') {
      const result = generateInternalGearProfile(element.m, element.z, element.alphaDeg, element.x);
      // Add outer ring body circle
      const outerR = result.dims.rootRadius + 2 * element.m;
      const extraShapes = [{
        type: 'circle', cx: 0, cy: 0, r: outerR,
        stroke: element.color, strokeWidth: element.m * 0.08, fill: 'none',
      }];
      return { profile: result.profile, dims: result.dims, extraShapes };
    }
    const result = generateGearProfile(element.m, element.z, element.alphaDeg, element.x);
    return { profile: result.profile, dims: result.dims, extraShapes: [] };
  },

  computePositions(elements) {
    const sun = elements.find(e => e.elementType === 'sun');
    const planets = elements.filter(e => e.elementType === 'planet');
    const ring = elements.find(e => e.elementType === 'ring');
    if (!sun) return;

    sun.posX = 0; sun.posY = 0;
    if (ring) { ring.posX = 0; ring.posY = 0; }

    // Planets arranged equally around the sun
    const numPlanets = planets.length;
    if (numPlanets === 0) return;
    const cd = (sun.z + planets[0].z) * sun.m / 2; // center distance sun-to-planet
    for (let i = 0; i < numPlanets; i++) {
      const angle = (2 * Math.PI * i) / numPlanets;
      planets[i].posX = cd * Math.cos(angle);
      planets[i].posY = cd * Math.sin(angle);
    }
  },

  computeMeshPhases(elements) {
    const sun = elements.find(e => e.elementType === 'sun');
    const planets = elements.filter(e => e.elementType === 'planet');
    const ring = elements.find(e => e.elementType === 'ring');

    if (sun) sun.meshPhase = 0;
    if (ring) ring.meshPhase = 0;

    // Each planet needs a phase offset to mesh with sun
    for (let i = 0; i < planets.length; i++) {
      const orbitAngle = (2 * Math.PI * i) / planets.length;
      // The sun tooth at orbitAngle faces the planet; the planet needs a space there
      // Planet mesh phase = half tooth pitch to interleave
      planets[i].meshPhase = Math.PI / planets[i].z;
      planets[i]._orbitAngle = orbitAngle;
    }
  },

  getRotationSpeeds(elements, baseSpeed) {
    const sun = elements.find(e => e.elementType === 'sun');
    const planets = elements.filter(e => e.elementType === 'planet');
    const ring = elements.find(e => e.elementType === 'ring');

    if (!sun || planets.length === 0) {
      return elements.map(() => ({ speed: baseSpeed, meshPhase: 0 }));
    }

    const zs = sun.z;
    const zp = planets[0].z;
    const zr = ring ? ring.z : zs + 2 * zp;

    // Ring fixed configuration
    const wSun = baseSpeed;
    const wCarrier = wSun * zs / (zs + zr);
    const wPlanetAbs = wCarrier - (wSun - wCarrier) * zs / zp;

    return elements.map(el => {
      if (el.elementType === 'sun') {
        return { speed: wSun, meshPhase: el.meshPhase };
      }
      if (el.elementType === 'ring') {
        return { speed: 0, meshPhase: el.meshPhase };
      }
      // Planet — needs orbital motion
      const cd = (zs + zp) * sun.m / 2;
      return {
        speed: wPlanetAbs,
        meshPhase: el.meshPhase,
        orbit: {
          cx: sun.posX, cy: sun.posY,
          r: cd,
          speed: wCarrier,
          phase: el._orbitAngle || 0,
        },
      };
    });
  },

  getDerivedValues(element, allElements) {
    const d = element.dims;
    if (!d) return [];
    const sun = allElements.find(e => e.elementType === 'sun');
    const planets = allElements.filter(e => e.elementType === 'planet');
    const ring = allElements.find(e => e.elementType === 'ring');

    const items = [];
    if (element.elementType === 'ring') {
      items.push(['Ring teeth', String(element.z)]);
      items.push(['Inner tip diameter', (d.tipRadius * 2).toFixed(2) + ' mm']);
      items.push(['Inner root diameter', (d.rootRadius * 2).toFixed(2) + ' mm']);
    } else {
      items.push(['Pitch diameter', d.pitchDiameter.toFixed(3) + ' mm']);
      items.push(['Tip diameter', d.tipDiameter.toFixed(3) + ' mm']);
    }

    if (sun && ring) {
      const ratio = sun.z + ring.z;
      items.push(['Overall ratio (carrier/sun)', (sun.z / ratio).toFixed(4)]);
      const numP = planets.length;
      const assembly = (sun.z + ring.z) % numP;
      items.push(['Assembly check', assembly === 0 ? '\u2713 OK (' + numP + ' planets)' : '\u2717 Fail (' + numP + ' planets)']);
    }
    return items;
  },

  validate(element, allElements) {
    const warnings = [];
    if (element.elementType === 'ring') {
      const sun = allElements.find(e => e.elementType === 'sun');
      const planet = allElements.find(e => e.elementType === 'planet');
      if (sun && planet) {
        const expected = sun.z + 2 * planet.z;
        if (element.z !== expected) {
          warnings.push('Ring teeth should be ' + expected + ' (z_sun + 2\u00d7z_planet)');
        }
      }
      return { valid: warnings.length === 0, warnings };
    }
    const result = validateGear(element.m, element.z, element.alphaDeg, element.x);
    // Check planetary assembly condition
    const sun = allElements.find(e => e.elementType === 'sun');
    const ring = allElements.find(e => e.elementType === 'ring');
    const planets = allElements.filter(e => e.elementType === 'planet');
    if (sun && ring && planets.length > 0) {
      if ((sun.z + ring.z) % planets.length !== 0) {
        result.warnings.push('Assembly condition not met: (z_sun + z_ring) must be divisible by number of planets');
        result.valid = false;
      }
    }
    return result;
  },

  getRatios(elements) {
    const sun = elements.find(e => e.elementType === 'sun');
    const ring = elements.find(e => e.elementType === 'ring');
    if (!sun || !ring) return { pairs: [], overall: 1 };
    const carrierRatio = sun.z / (sun.z + ring.z);
    return {
      pairs: [
        { from: sun.id, to: ring.id, ratio: -ring.z / sun.z, label: 'Sun \u2192 Ring (fixed)' },
      ],
      overall: carrierRatio,
      overallLabel: 'Carrier/Sun',
    };
  },

  getMeshingStatus(elements) {
    const results = [];
    const sun = elements.find(e => e.elementType === 'sun');
    const planet = elements.find(e => e.elementType === 'planet');
    const ring = elements.find(e => e.elementType === 'ring');
    if (sun && planet) {
      const issues = [];
      if (Math.abs(sun.m - planet.m) > 0.001) issues.push('Module mismatch');
      results.push({ gearA: sun.id, gearB: planet.id, valid: issues.length === 0, issues, label: 'Sun \u2194 Planet' });
    }
    if (planet && ring) {
      const issues = [];
      if (Math.abs(planet.m - ring.m) > 0.001) issues.push('Module mismatch');
      if (ring.z !== sun.z + 2 * planet.z) issues.push('Ring teeth \u2260 z_sun + 2\u00d7z_planet');
      results.push({ gearA: planet.id, gearB: ring.id, valid: issues.length === 0, issues, label: 'Planet \u2194 Ring' });
    }
    return results;
  },

  solveConstraints(changed, params, locked) {
    return { ...params, error: null };
  },

  // Called by gear-train after updateGear to maintain planetary constraints
  afterUpdate(changedId, elements) {
    const sun = elements.find(e => e.elementType === 'sun');
    const planets = elements.filter(e => e.elementType === 'planet');
    const ring = elements.find(e => e.elementType === 'ring');
    if (!sun || !ring || planets.length === 0) return;

    // Propagate module and pressure angle
    const m = sun.m;
    const alpha = sun.alphaDeg;
    for (const p of planets) { p.m = m; p.alphaDeg = alpha; }
    ring.m = m; ring.alphaDeg = alpha;

    // If sun or planet z changed, update ring z
    ring.z = sun.z + 2 * planets[0].z;

    // Sync all planet z to match first planet
    const zp = planets[0].z;
    for (const p of planets) { p.z = zp; p.x = planets[0].x; }
  },

  getElementLabel(element) {
    const labels = { sun: '\u2609 Sun', planet: '\u26ab Planet', ring: '\u25ef Ring' };
    return (labels[element.elementType] || 'Element') + ': z=' + element.z;
  },

  paramTooltips: {
    m: { title: 'Module', desc: 'Shared module for all gears in the planetary set.' },
    z: { title: 'Teeth', desc: 'Tooth count. Ring teeth = sun teeth + 2 \u00d7 planet teeth.' },
    alphaDeg: { title: 'Pressure Angle', desc: 'Shared pressure angle for all gears.' },
    x: { title: 'Profile Shift', desc: 'Profile shift coefficient.' },
  },

  derivedTooltips: {
    'Overall ratio (carrier/sun)': { desc: 'Speed ratio of carrier output to sun input (ring fixed).', formula: 'i = z_s / (z_s + z_r)' },
    'Assembly check': { desc: 'Planets can be equally spaced only if (z_sun + z_ring) is divisible by the number of planets.' },
  },
};
