// Graphiques SVG minimalistes — aucune librairie externe,
// l'application doit continuer à fonctionner sans connexion.

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const Charts = {
  emptyMessage(text) {
    return `<p class="empty-message">${escapeHtml(text)}</p>`;
  },

  // Diagramme en barres — items: [{ label, value }]
  bars(items, { unit = '', height = 220 } = {}) {
    if (!items.length) return this.emptyMessage('Pas encore de données');
    if (items.every(i => !i.value)) return this.emptyMessage('Aucune production sur la période');

    const width = 640;
    const pad = { top: 20, right: 12, bottom: 34, left: 44 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const max = Math.max(...items.map(i => i.value));
    const step = plotW / items.length;
    const barW = Math.min(step * 0.62, 56);

    const bars = items.map((item, i) => {
      const h = max ? (item.value / max) * plotH : 0;
      const x = pad.left + step * i + (step - barW) / 2;
      const y = pad.top + plotH - h;
      const value = item.value
        ? `<text x="${x + barW / 2}" y="${y - 6}" class="chart-value">${item.value}</text>`
        : '';

      return `
        <rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="4" class="chart-bar">
          <title>${escapeHtml(item.label)}: ${item.value}${escapeHtml(unit)}</title>
        </rect>
        ${value}
        <text x="${x + barW / 2}" y="${height - 12}" class="chart-label">${escapeHtml(item.label)}</text>
      `;
    }).join('');

    return `
      <svg class="chart" viewBox="0 0 ${width} ${height}" role="img" preserveAspectRatio="xMidYMid meet">
        ${this.grid(pad, plotW, plotH, max, unit)}
        ${bars}
      </svg>
    `;
  },

  // Courbe — items: [{ label, value }] dans l'ordre chronologique
  line(items, { unit = '', height = 220 } = {}) {
    if (!items.length) return this.emptyMessage('Pas encore de données');

    const width = 640;
    const pad = { top: 20, right: 16, bottom: 34, left: 44 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const values = items.map(i => i.value);
    let min = Math.min(...values);
    let max = Math.max(...values);
    if (min === max) { min = Math.max(0, min - 1); max = max + 1; }

    const x = i => pad.left + (items.length === 1 ? plotW / 2 : (plotW * i) / (items.length - 1));
    const y = v => pad.top + plotH - ((v - min) / (max - min)) * plotH;

    const path = items.map((item, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(item.value).toFixed(1)}`).join(' ');
    const area = `${path} L ${x(items.length - 1).toFixed(1)} ${pad.top + plotH} L ${x(0).toFixed(1)} ${pad.top + plotH} Z`;

    const dots = items.map((item, i) => `
      <circle cx="${x(i).toFixed(1)}" cy="${y(item.value).toFixed(1)}" r="4" class="chart-dot">
        <title>${escapeHtml(item.label)}: ${item.value}${escapeHtml(unit)}</title>
      </circle>
    `).join('');

    // Une étiquette sur deux au-delà de 8 points, pour rester lisible
    const every = items.length > 8 ? Math.ceil(items.length / 6) : 1;
    const labels = items.map((item, i) => (
      i % every === 0 || i === items.length - 1
        ? `<text x="${x(i).toFixed(1)}" y="${height - 12}" class="chart-label">${escapeHtml(item.label)}</text>`
        : ''
    )).join('');

    return `
      <svg class="chart" viewBox="0 0 ${width} ${height}" role="img" preserveAspectRatio="xMidYMid meet">
        ${this.grid(pad, plotW, plotH, max, unit, min)}
        ${items.length > 1 ? `<path d="${area}" class="chart-area" />` : ''}
        <path d="${path}" class="chart-line" />
        ${dots}
        ${labels}
      </svg>
    `;
  },

  // Lignes horizontales de repère + graduations
  grid(pad, plotW, plotH, max, unit, min = 0) {
    const steps = 4;
    let out = '';
    for (let i = 0; i <= steps; i++) {
      const y = pad.top + (plotH * i) / steps;
      const value = min + ((max - min) * (steps - i)) / steps;
      const rounded = Math.round(value * 10) / 10;
      out += `
        <line x1="${pad.left}" y1="${y}" x2="${pad.left + plotW}" y2="${y}" class="chart-grid" />
        <text x="${pad.left - 8}" y="${y + 4}" class="chart-axis">${rounded}${escapeHtml(unit)}</text>
      `;
    }
    return out;
  },

  // Classement horizontal — items: [{ name, total }]
  ranking(items, unit = 'L') {
    if (!items.length) return this.emptyMessage('Aucune production sur les 30 derniers jours');

    const max = Math.max(...items.map(i => i.total));
    return `
      <div class="ranking">
        ${items.map((item, i) => `
          <div class="ranking-row">
            <span class="ranking-rank">${i + 1}</span>
            <span class="ranking-name">${escapeHtml(item.name)}</span>
            <span class="ranking-bar"><span style="width: ${max ? (item.total / max) * 100 : 0}%"></span></span>
            <span class="ranking-value">${item.total}${escapeHtml(unit)}</span>
          </div>
        `).join('')}
      </div>
    `;
  }
};
