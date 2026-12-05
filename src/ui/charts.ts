import type { MonthlySnapshot } from '../sim/types';

function formatCompactTL(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}K`;
  return `${sign}${Math.round(abs)}`;
}

/**
 * Son 12 aylık Gelir vs. Gider çubuk grafiği (renk körlüğü dostu mavi/kiremit paleti).
 */
export function renderRevenueExpenseChart(
  history: MonthlySnapshot[],
  currentRev: number,
  currentExp: number
): string {
  const points = [
    ...history.slice(-11).map((h) => ({
      label: `${h.month}`,
      rev: h.revenue,
      exp: h.expenses,
    })),
    { label: 'Bu', rev: Math.round(currentRev), exp: Math.round(currentExp) },
  ];

  const maxVal = Math.max(10000, ...points.flatMap((p) => [p.rev, p.exp]));
  const w = 340;
  const h = 136;
  const padL = 38;
  const padR = 8;
  const padT = 12;
  const padB = 22;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const groupW = plotW / Math.max(points.length, 1);
  const barW = Math.max(4, Math.min(11, groupW * 0.36));

  const bars = points
    .map((p, i) => {
      const gx = padL + i * groupW + groupW / 2;
      const revH = (p.rev / maxVal) * plotH;
      const expH = (p.exp / maxVal) * plotH;
      return `
        <rect x="${(gx - barW - 1).toFixed(1)}" y="${(padT + plotH - revH).toFixed(1)}" width="${barW.toFixed(1)}" height="${revH.toFixed(1)}" rx="2" fill="#2f6fb0" />
        <rect x="${(gx + 1).toFixed(1)}" y="${(padT + plotH - expH).toFixed(1)}" width="${barW.toFixed(1)}" height="${expH.toFixed(1)}" rx="2" fill="#c0532a" />
        <text x="${gx.toFixed(1)}" y="${h - 6}" text-anchor="middle" font-size="9" fill="var(--text-muted)">${p.label}</text>
      `;
    })
    .join('');

  return `
    <div class="chart-box">
      <div class="row" style="margin-bottom:4px; font-size:11.5px;">
        <strong>Aylık Gelir / Gider</strong>
        <span style="color:var(--text-muted);">
          <span style="color:#2f6fb0;">■</span> Gelir
          <span style="color:#c0532a; margin-left:6px;">■</span> Gider
        </span>
      </div>
      <svg viewBox="0 0 ${w} ${h}" class="svg-chart" role="img" aria-label="Aylık Gelir ve Gider Grafiği">
        <line x1="${padL}" y1="${padT}" x2="${w - padR}" y2="${padT}" stroke="var(--border-color)" stroke-dasharray="3 3" />
        <line x1="${padL}" y1="${padT + plotH / 2}" x2="${w - padR}" y2="${padT + plotH / 2}" stroke="var(--border-color)" stroke-dasharray="3 3" />
        <line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="var(--border-color)" />
        <text x="${padL - 4}" y="${padT + 4}" text-anchor="end" font-size="9" fill="var(--text-muted)">${formatCompactTL(maxVal)}</text>
        <text x="${padL - 4}" y="${padT + plotH / 2 + 3}" text-anchor="end" font-size="9" fill="var(--text-muted)">${formatCompactTL(maxVal / 2)}</text>
        <text x="${padL - 4}" y="${padT + plotH}" text-anchor="end" font-size="9" fill="var(--text-muted)">0</text>
        ${bars}
      </svg>
    </div>
  `;
}

/**
 * Son 12 aylık Nakit Bakiyesi çizgi grafiği.
 */
export function renderBalanceChart(history: MonthlySnapshot[], currentMoney: number): string {
  const vals = [...history.slice(-11).map((h) => h.money), Math.round(currentMoney)];
  if (vals.length === 1) vals.unshift(vals[0]);

  const minVal = Math.min(0, ...vals);
  const maxVal = Math.max(25000, ...vals);
  const span = Math.max(1, maxVal - minVal);

  const w = 340;
  const h = 116;
  const padL = 38;
  const padR = 10;
  const padT = 12;
  const padB = 16;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const coords = vals.map((v, i) => {
    const x = padL + (i / (vals.length - 1)) * plotW;
    const y = padT + plotH - ((v - minVal) / span) * plotH;
    return { x, y };
  });

  const linePts = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const areaPts = `${padL},${padT + plotH} ${linePts} ${padL + plotW},${padT + plotH}`;
  const zeroY = padT + plotH - ((0 - minVal) / span) * plotH;

  return `
    <div class="chart-box">
      <div class="row" style="margin-bottom:4px; font-size:11.5px;">
        <strong>Nakit Bakiyesi Eğrisi</strong>
        <span style="color:var(--text-muted);">Güncel: ${formatCompactTL(currentMoney)} ₺</span>
      </div>
      <svg viewBox="0 0 ${w} ${h}" class="svg-chart" role="img" aria-label="Nakit Bakiyesi Grafiği">
        <line x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${w - padR}" y2="${zeroY.toFixed(1)}" stroke="var(--border-color)" stroke-dasharray="3 3" />
        <polygon points="${areaPts}" fill="rgba(47, 111, 176, 0.18)" />
        <polyline points="${linePts}" fill="none" stroke="#2f6fb0" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" />
        <text x="${padL - 4}" y="${padT + 4}" text-anchor="end" font-size="9" fill="var(--text-muted)">${formatCompactTL(maxVal)}</text>
        <text x="${padL - 4}" y="${padT + plotH}" text-anchor="end" font-size="9" fill="var(--text-muted)">${formatCompactTL(minVal)}</text>
      </svg>
    </div>
  `;
}
