// ---------------------------------------------------------------------------
// Markdown shortcode pre-processing.
// Renders reusable figure/timeline/divider components from .md content.
//
// Supported shortcodes:
//   {{timeline lineColor="#3E7C78" ...}}
//   ### Panel title
//   Panel body
//   {{/timeline}}
//
//   {{barchart max="100" caption="..." ariaLabel="..." trackColor="#EEF1F4" barColor="#3E7C78" maxWidth="420px"}}
//   label | value | displayText | color
//   {{/barchart}}
//
//   {{donut centerValue="24" centerLabel="hours" caption="..." ariaLabel="..."`
//            "trackColor="#E8ECEF" maxWidth="420px"}}
//   label | value | color
//   {{/donut}}
//
//   {{divider}}
//
// Every returned block contains no blank lines, because marked v15 ends raw
// HTML blocks on a blank line and would emit the rest as literal text.
// ---------------------------------------------------------------------------

const COLOR_RE = /^(#[\da-fA-F]{3,8}|var\(--[\w-]+\)|[a-zA-Z]+)$/;
const LENGTH_RE = /^[\d.]+(px|rem|em|%)$/i;
const DEFAULT_DONUT_COLORS = ['#172B3A', '#3E7C78', '#C9A227', '#344B5E', '#6b7a87'];

function parseAttrs(attrsStr) {
  const attrs = {};
  for (const [, key, value] of attrsStr.matchAll(/(\w+)="([^"]*)"/g)) {
    attrs[key] = value;
  }
  return attrs;
}

function validColor(value, fallback) {
  return COLOR_RE.test(value || '') ? value : fallback;
}

function validLength(value, fallback) {
  return LENGTH_RE.test(value || '') ? value : fallback;
}

function parseNumber(value, fallback) {
  if (value == null || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function parseRows(body, minFields, shortcodeName) {
  const rows = body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split('|').map((part) => part.trim()));

  if (!rows.length) {
    throw new Error(`{{${shortcodeName}}} requires at least one data row.`);
  }
  for (const row of rows) {
    if (row.length < minFields) {
      throw new Error(`{{${shortcodeName}}} row must have at least ${minFields} fields: ${row.join(' | ')}`);
    }
  }
  return rows;
}

function chartFigure({ svg, caption, maxWidth, escapeHtml }) {
  let html = `<figure class="chart-figure" style="max-width:${maxWidth};">`;
  html += svg;
  if (caption) {
    html += `<figcaption>${escapeHtml(caption)}</figcaption>`;
  }
  html += `</figure>`;
  return html;
}

function renderTimeline(attrsStr, body, deps) {
  const { marked, postProcessHtml, escapeHtml } = deps;
  const attrs = parseAttrs(attrsStr);

  const colorOk = COLOR_RE.test(attrs.lineColor || '');
  const widthOk = LENGTH_RE.test(attrs.lineWidth || '');
  const styleOk = ['solid', 'dashed', 'dotted'].includes(attrs.lineStyle || '');
  const gapOk = LENGTH_RE.test(attrs.gap || '');

  const lineColor = colorOk ? attrs.lineColor : 'var(--rl-accent)';
  const lineWidth = widthOk ? attrs.lineWidth : '6px';
  const lineStyle = styleOk ? attrs.lineStyle : 'solid';
  const gap = gapOk ? attrs.gap : '2rem';
  const caption = attrs.caption || '';

  const styleAttr = `style="--tl-color: ${lineColor}; --tl-width: ${lineWidth}; --tl-style: ${lineStyle}; --tl-gap: ${gap};"`;

  const panels = [];
  const parts = body.split(/\n###\s+/);
  for (let i = 1; i < parts.length; i++) {
    const section = parts[i];
    const newlineIdx = section.indexOf('\n');
    const title = newlineIdx === -1 ? section.trim() : section.slice(0, newlineIdx).trim();
    const bodyText = newlineIdx === -1 ? '' : section.slice(newlineIdx + 1).trimStart();
    const bodyHtml = postProcessHtml(marked.parse(bodyText)).replace(/\n{2,}/g, '\n').trim();
    panels.push({ title, bodyHtml });
  }

  let html = `<figure class="timeline" ${styleAttr}>`;
  html += `<div class="timeline-track">`;
  html += `<div class="timeline-items">`;
  for (const panel of panels) {
    html += `<div class="timeline-item">`;
    html += `<div class="timeline-dot"></div>`;
    html += `<div class="timeline-connector"></div>`;
    html += `<div class="timeline-panel">`;
    html += `<h4>${escapeHtml(panel.title)}</h4>`;
    html += panel.bodyHtml;
    html += `</div>`;
    html += `</div>`;
  }
  html += `</div>`;
  html += `</div>`;
  if (caption) {
    html += `<figcaption class="timeline-caption">${escapeHtml(caption)}</figcaption>`;
  }
  html += `</figure>`;
  return html;
}

function renderBarChart(attrsStr, body, deps) {
  const { escapeHtml } = deps;
  const attrs = parseAttrs(attrsStr);
  const defaultColor = validColor(attrs.barColor, '#3E7C78');
  const trackColor = validColor(attrs.trackColor, '#EEF1F4');
  const maxWidth = validLength(attrs.maxWidth, '420px');

  const rows = parseRows(body, 2, 'barchart').map(([label, rawValue, displayText, rawColor]) => {
    const value = parseNumber(rawValue, null);
    if (value === null) {
      throw new Error(`{{barchart}} has an invalid numeric value row: ${label}`);
    }
    return {
      label,
      value,
      display: displayText || rawValue,
      color: validColor(rawColor, defaultColor),
    };
  });

  const autoMax = Math.max(...rows.map((row) => row.value), 1);
  const requestedMax = parseNumber(attrs.max, null);
  const max = requestedMax && requestedMax > 0 ? requestedMax : autoMax;

  const height = rows.length * 60 + 10;
  let svg = `<svg viewBox="0 0 460 ${height}" width="100%" role="img" aria-label="${escapeHtml(attrs.ariaLabel || attrs.caption || 'Bar chart')}" style="max-width:${maxWidth};margin:0 auto;display:block;">`;
  rows.forEach((row, i) => {
    const y = 38 + i * 60;
    const labelY = y + 16;
    const filledWidth = Math.max(0, Math.min(300, (row.value / max) * 300));
    const barLabel = escapeHtml(row.display);
    svg += `<text x="0" y="${labelY}" font-size="13" font-weight="600" fill="#344B5E" font-family="Inter, system-ui, sans-serif">${escapeHtml(row.label)}</text>`;
    svg += `<rect x="105" y="${y}" width="300" height="22" rx="6" fill="${trackColor}"/>`;
    svg += `<rect x="105" y="${y}" width="${filledWidth.toFixed(1)}" height="22" rx="6" fill="${row.color}"/>`;
    if (filledWidth >= 56) {
      svg += `<text x="117" y="${labelY}" font-size="13" font-weight="700" fill="#ffffff" font-family="Inter, system-ui, sans-serif">${barLabel}</text>`;
    } else {
      svg += `<text x="${(113 + filledWidth).toFixed(1)}" y="${labelY}" font-size="13" font-weight="700" fill="#344B5E" font-family="Inter, system-ui, sans-serif">${barLabel}</text>`;
    }
  });
  svg += `</svg>`;

  return chartFigure({ svg, caption: attrs.caption, maxWidth, escapeHtml });
}

function renderDonut(attrsStr, body, deps) {
  const { escapeHtml } = deps;
  const attrs = parseAttrs(attrsStr);
  const trackColor = validColor(attrs.trackColor, '#E8ECEF');
  const maxWidth = validLength(attrs.maxWidth, '420px');

  const rows = parseRows(body, 2, 'donut').map(([label, rawValue, rawColor], index) => {
    const value = parseNumber(rawValue, null);
    if (value === null) {
      throw new Error(`{{donut}} has an invalid numeric value row: ${label}`);
    }
    const fallback = DEFAULT_DONUT_COLORS[index % DEFAULT_DONUT_COLORS.length];
    return { label, value, color: validColor(rawColor, fallback) };
  });

  const total = rows.reduce((sum, row) => sum + row.value, 0);
  if (!(total > 0)) {
    throw new Error('{{donut}} requires the values to sum to more than zero.');
  }

  const r = 78;
  const cx = 110;
  const circumference = 2 * Math.PI * r;
  const height = Math.max(220, rows.length * 40 + 40);
  const cy = height / 2;

  let svg = `<svg viewBox="0 0 440 ${height}" width="100%" role="img" aria-label="${escapeHtml(attrs.ariaLabel || attrs.caption || 'Donut chart')}" style="max-width:${maxWidth};margin:0 auto;display:block;">`;
  svg += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${trackColor}" stroke-width="28"/>`;

  let angle = -90;
  for (const row of rows) {
    const fraction = row.value / total;
    const dash = fraction * circumference;
    const gap = circumference - dash;
    svg += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${row.color}" stroke-width="28" stroke-dasharray="${dash.toFixed(1)} ${gap.toFixed(1)}" transform="rotate(${angle.toFixed(2)} ${cx} ${cy})"/>`;
    angle += fraction * 360;
  }

  if (attrs.centerValue) {
    svg += `<text x="${cx}" y="${(cy - 4).toFixed(1)}" text-anchor="middle" font-size="30" font-weight="800" fill="#172B3A" font-family="Inter, system-ui, sans-serif">${escapeHtml(attrs.centerValue)}</text>`;
  }
  if (attrs.centerLabel) {
    svg += `<text x="${cx}" y="${(cy + 20).toFixed(1)}" text-anchor="middle" font-size="13" fill="#6b7a87" font-family="Inter, system-ui, sans-serif">${escapeHtml(attrs.centerLabel)}</text>`;
  }

  const legendStartY = cy - ((rows.length - 1) * 40) / 2;
  rows.forEach((row, i) => {
    const y = legendStartY + i * 40;
    svg += `<circle cx="238" cy="${y.toFixed(1)}" r="7" fill="${row.color}"/>`;
    svg += `<text x="256" y="${(y + 5).toFixed(1)}" font-size="13" font-weight="600" fill="#344B5E" font-family="Inter, system-ui, sans-serif">${escapeHtml(row.label)}</text>`;
  });
  svg += `</svg>`;

  return chartFigure({ svg, caption: attrs.caption, maxWidth, escapeHtml });
}

export function preprocessShortcodes(markdown, deps) {
  let output = markdown;

  output = output.replace(
    /\{\{timeline\b([^}]*)\}\}([\s\S]*?)\{\{\/timeline\}\}/g,
    (match, attrsStr, body) => renderTimeline(attrsStr, body, deps)
  );

  output = output.replace(
    /\{\{barchart\b([^}]*)\}\}([\s\S]*?)\{\{\/barchart\}\}/g,
    (match, attrsStr, body) => renderBarChart(attrsStr, body, deps)
  );

  output = output.replace(
    /\{\{donut\b([^}]*)\}\}([\s\S]*?)\{\{\/donut\}\}/g,
    (match, attrsStr, body) => renderDonut(attrsStr, body, deps)
  );

  output = output.replace(
    /\{\{divider(?:\s*\/)?\}\}/g,
    () => '<div class="article-divider" aria-hidden="true"><span class="article-divider-line"></span><span class="article-divider-diamond"></span><span class="article-divider-line"></span></div>'
  );

  return output;
}
