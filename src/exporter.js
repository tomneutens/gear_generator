// exporter.js — SVG and DXF export

import Drawing from 'dxf-writer';

/**
 * Export gear train as SVG file and trigger download.
 */
export function exportSVG(renderer) {
  const svgString = renderer.getExportSVG();
  if (!svgString) return;
  downloadBlob(svgString, 'gears.svg', 'image/svg+xml');
}

/**
 * Export gear train as DXF file and trigger download.
 */
export function exportDXF(gearTrain) {
  if (!gearTrain || gearTrain.gears.length === 0) return;

  const d = new Drawing();
  d.setUnits('Millimeters');

  for (let i = 0; i < gearTrain.gears.length; i++) {
    const gear = gearTrain.gears[i];
    const label = gear.elementType || 'gear';
    const layerName = `${label}_${i + 1}`;
    d.addLayer(layerName, Drawing.ACI.WHITE, 'CONTINUOUS');
    d.setActiveLayer(layerName);

    // Transform profile points to world position (with rotation)
    const cosR = Math.cos(gear.rotation);
    const sinR = Math.sin(gear.rotation);
    const pts = gear.profile.map(p => {
      const rx = p.x * cosR - p.y * sinR;
      const ry = p.x * sinR + p.y * cosR;
      return [rx + gear.posX, ry + gear.posY];
    });

    // Draw as closed polyline
    d.drawPolyline(pts, true);

    // Center point marker
    const mScale = gear.dims.m || gear.dims.pitchRadius * 0.05 || 1;
    d.drawCircle(gear.posX, gear.posY, mScale * 1.5);

    // Center cross
    const cs = mScale * 0.8;
    d.drawLine(gear.posX - cs, gear.posY, gear.posX + cs, gear.posY);
    d.drawLine(gear.posX, gear.posY - cs, gear.posX, gear.posY + cs);

    // Extra shapes (e.g., ring body, worm bore, hub/spokes)
    if (gear.extraShapes) {
      for (const s of gear.extraShapes) {
        if (s.type === 'circle') {
          const cx = (s.cx || 0) * cosR - (s.cy || 0) * sinR + gear.posX;
          const cy = (s.cx || 0) * sinR + (s.cy || 0) * cosR + gear.posY;
          d.drawCircle(cx, cy, s.r);
        } else if (s.type === 'line') {
          const ax = s.x1 * cosR - s.y1 * sinR + gear.posX;
          const ay = s.x1 * sinR + s.y1 * cosR + gear.posY;
          const bx = s.x2 * cosR - s.y2 * sinR + gear.posX;
          const by = s.x2 * sinR + s.y2 * cosR + gear.posY;
          d.drawLine(ax, ay, bx, by);
        }
      }
    }
  }

  // System shapes (belt lines, etc.)
  const sysShapes = gearTrain.getSystemShapes();
  if (sysShapes.length > 0) {
    d.addLayer('System', Drawing.ACI.WHITE, 'CONTINUOUS');
    d.setActiveLayer('System');
    for (const s of sysShapes) {
      if (s.type === 'line') {
        d.drawLine(s.x1, s.y1, s.x2, s.y2);
      } else if (s.type === 'circle') {
        d.drawCircle(s.cx || 0, s.cy || 0, s.r);
      }
    }
  }

  const dxfString = d.toDxfString();
  downloadBlob(dxfString, 'gears.dxf', 'application/dxf');
}

function downloadBlob(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
