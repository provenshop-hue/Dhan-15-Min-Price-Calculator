import { jsPDF } from 'jspdf';
import type { FiiDiiAnalysisEvaluationRow, FiiDiiSuperAiAnalysis } from '../types';

function pdfSafe(input: unknown): string {
  return String(input ?? '')
    .replace(/₹/g, 'Rs.')
    .replace(/Δ/g, 'd')
    .replace(/[–—]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/•/g, '-')
    .replace(/→/g, '->')
    .replace(/↑/g, 'UP')
    .replace(/↓/g, 'DOWN')
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .replace(/\s+\n/g, '\n')
    .trim();
}

function fmtCr(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  const sign = val > 0 ? '+' : val < 0 ? '-' : '';
  return `${sign}Rs.${Math.abs(val).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} Cr`;
}

function fmtNum(val: number | null | undefined, digits = 2, suffix = ''): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  return `${val.toLocaleString('en-IN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}${suffix}`;
}

function fmtPct(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  return `${val >= 0 ? '+' : ''}${val.toFixed(2)}%`;
}

function fmtK(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  return `${Math.round(val / 1000)}k`;
}

export function exportFiiDiiDayAnalysisPdf(
  analysis: FiiDiiSuperAiAnalysis,
  evaluationRow?: FiiDiiAnalysisEvaluationRow | null,
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 12;
  const contentW = pageW - margin * 2;
  let y = 12;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 14) {
      doc.addPage();
      y = 14;
    }
  };

  const drawSectionTitle = (title: string) => {
    ensureSpace(10);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);
    doc.text(pdfSafe(title).toUpperCase(), margin, y);
    y += 1.5;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.line(margin, y, pageW - margin, y);
    y += 4.5;
  };

  const drawWrappedTextBox = (
    text: string,
    opts?: { fill?: [number, number, number]; border?: [number, number, number]; textColor?: [number, number, number]; fontSize?: number; label?: string },
  ) => {
    const safe = pdfSafe(text);
    if (!safe) return;
    const fontSize = opts?.fontSize ?? 8.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    const lines = doc.splitTextToSize(safe, contentW - 6);
    const lineH = fontSize * 0.48;
    const labelH = opts?.label ? 4.5 : 0;
    const boxH = lines.length * lineH + labelH + 5;
    ensureSpace(boxH + 3);

    const fill = opts?.fill ?? [248, 250, 252];
    const border = opts?.border ?? [226, 232, 240];
    const tc = opts?.textColor ?? [51, 65, 85];

    doc.setFillColor(fill[0], fill[1], fill[2]);
    doc.setDrawColor(border[0], border[1], border[2]);
    doc.setLineWidth(0.25);
    doc.roundedRect(margin, y, contentW, boxH, 1.5, 1.5, 'FD');

    let ty = y + 4.2;
    if (opts?.label) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(tc[0], tc[1], tc[2]);
      doc.text(pdfSafe(opts.label).toUpperCase(), margin + 3, ty);
      ty += 4;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(tc[0], tc[1], tc[2]);
    doc.text(lines, margin + 3, ty);
    y += boxH + 4;
  };

  // --- Header Banner ---
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(margin, y, contentW, 21, 2, 2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text('FII / DII Super AI Institutional Analysis', margin + 5, y + 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  const generatedStr = new Date(analysis.analyzedAt).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  doc.text(
    pdfSafe(`Session: ${analysis.displayDate} (${analysis.date})  |  Generated: ${generatedStr}`),
    margin + 5,
    y + 13.8,
  );
  doc.setTextColor(165, 180, 252);
  doc.setFontSize(7.8);
  doc.text(
    pdfSafe(
      `${analysis.analystLabel}  |  ${analysis.contextSnapshot.expiryLabel || (analysis.contextSnapshot.isExpiryDay ? 'Expiry Day' : 'Non-Expiry')}  |  Hedging: ${analysis.contextSnapshot.filteredIntent}`,
    ),
    margin + 5,
    y + 18.2,
  );
  y += 26;

  // --- Two-Column Probability Summary ---
  ensureSpace(44);
  const colGap = 4;
  const colW = (contentW - colGap) / 2;

  // Left card: Full Session
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, colW, 38, 1.8, 1.8, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('NEXT-SESSION FULL-DAY ODDS', margin + 3.5, y + 5);
  doc.setFontSize(8.5);
  const stanceColor: [number, number, number] = analysis.overallStance.includes('BULLISH')
    ? [4, 120, 87]
    : analysis.overallStance.includes('BEARISH')
      ? [190, 18, 60]
      : [51, 65, 85];
  doc.setTextColor(stanceColor[0], stanceColor[1], stanceColor[2]);
  doc.text(pdfSafe(analysis.overallStance), margin + colW - 3.5, y + 5, { align: 'right' });

  doc.setFontSize(22);
  doc.setTextColor(4, 120, 87);
  doc.text(`${analysis.bullishPct}%`, margin + 4, y + 16);
  doc.setFontSize(7.5);
  doc.text('BULLISH', margin + 4, y + 20.5);

  doc.setFontSize(22);
  doc.setTextColor(190, 18, 60);
  doc.text(`${analysis.bearishPct}%`, margin + colW - 4, y + 16, { align: 'right' });
  doc.setFontSize(7.5);
  doc.text('BEARISH', margin + colW - 4, y + 20.5, { align: 'right' });

  // Horizontal bar
  const barX = margin + 4;
  const barW = colW - 8;
  const barY = y + 23.5;
  doc.setFillColor(225, 29, 72);
  doc.rect(barX, barY, barW, 3.5, 'F');
  doc.setFillColor(16, 185, 129);
  doc.rect(barX, barY, (barW * analysis.bullishPct) / 100, 3.5, 'F');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Confidence: ${analysis.confidenceLevel}`, margin + 4, y + 31);
  if (analysis.regimeBaseRate) {
    const delta = analysis.baseRateDeltaFullDay ?? 0;
    doc.text(
      pdfSafe(
        `180D Base: ${analysis.regimeBaseRate.baseFullDayBullishPct}%B / ${analysis.regimeBaseRate.baseFullDayBearishPct}%S (AI ${delta >= 0 ? '+' : ''}${delta} pts, ${analysis.regimeBaseRate.sampleSize} analogs)`,
      ),
      margin + 4,
      y + 35,
    );
  }

  // Right card: First 60 Minutes
  const rx = margin + colW + colGap;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(rx, y, colW, 38, 1.8, 1.8, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('FIRST 60 MIN (09:15-10:15 IST)', rx + 3.5, y + 5);

  const m60Color: [number, number, number] =
    analysis.first60MinMove === 'BULLISH'
      ? [4, 120, 87]
      : analysis.first60MinMove === 'BEARISH'
        ? [190, 18, 60]
        : [180, 83, 9];
  doc.setTextColor(m60Color[0], m60Color[1], m60Color[2]);
  const m60Label =
    analysis.first60MinMove === 'VOLATILE_NEUTRAL' ? 'VOLATILE / CHOP' : analysis.first60MinMove;
  doc.text(m60Label, rx + colW - 3.5, y + 5, { align: 'right' });

  doc.setFontSize(22);
  doc.setTextColor(4, 120, 87);
  doc.text(`${analysis.first60MinBullishPct}%`, rx + 4, y + 16);
  doc.setFontSize(7.5);
  doc.text('OPEN BULL', rx + 4, y + 20.5);

  doc.setFontSize(22);
  doc.setTextColor(190, 18, 60);
  doc.text(`${analysis.first60MinBearishPct}%`, rx + colW - 4, y + 16, { align: 'right' });
  doc.setFontSize(7.5);
  doc.text('OPEN BEAR', rx + colW - 4, y + 20.5, { align: 'right' });

  const rBarX = rx + 4;
  doc.setFillColor(225, 29, 72);
  doc.rect(rBarX, barY, barW, 3.5, 'F');
  doc.setFillColor(16, 185, 129);
  doc.rect(rBarX, barY, (barW * analysis.first60MinBullishPct) / 100, 3.5, 'F');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  if (analysis.regimeBaseRate) {
    const b60 =
      analysis.regimeBaseRate.baseFirst60BullishPct !== null
        ? `${analysis.regimeBaseRate.baseFirst60BullishPct}%B / ${analysis.regimeBaseRate.baseFirst60BearishPct}%S`
        : 'N/A';
    doc.text(pdfSafe(`60m Base Rate: ${b60}`), rx + 4, y + 31);
    doc.text(
      pdfSafe(
        `Avg Gap: ${fmtPct(analysis.regimeBaseRate.avgGapPct)}  |  Gap-Fade: ${analysis.regimeBaseRate.gapFadeRatePct !== null ? `${analysis.regimeBaseRate.gapFadeRatePct}%` : 'N/A'}`,
      ),
      rx + 4,
      y + 35,
    );
  }
  y += 43;

  // Optional Actual Outcome Bar if graded
  if (evaluationRow) {
    drawWrappedTextBox(
      `Next Day (${evaluationRow.nextTradingDate || 'Pending'}): Actual Return ${evaluationRow.actualNextDayReturnPct !== null ? fmtPct(evaluationRow.actualNextDayReturnPct) : 'Pending'} [${evaluationRow.fullDayOutcome}]  |  First 60m Actual: ${evaluationRow.actualFirst60ReturnPct !== null ? fmtPct(evaluationRow.actualFirst60ReturnPct) : 'Pending'} [${evaluationRow.first60Outcome}]  |  Open Gap: ${evaluationRow.actualGapPct !== null ? fmtPct(evaluationRow.actualGapPct) : 'N/A'}`,
      {
        fill: [238, 242, 255],
        border: [199, 210, 254],
        textColor: [49, 46, 129],
        label: 'Verified Actual Next-Session Outcome',
        fontSize: 8,
      },
    );
  }

  // --- Executive Thesis & Playbook ---
  drawSectionTitle('Executive Thesis & Opening-Hour Playbook');
  drawWrappedTextBox(analysis.executiveSummary, { label: 'Full-Session Thesis' });
  if (analysis.adjustmentNotes) {
    drawWrappedTextBox(analysis.adjustmentNotes, {
      fill: [238, 242, 255],
      border: [199, 210, 254],
      textColor: [55, 48, 163],
      label: 'Calibration Adjustment vs 180-Day Base Rate',
      fontSize: 8,
    });
  }
  drawWrappedTextBox(`${analysis.first60MinHeadline}\n${analysis.first60MinPlaybook}`, {
    fill: [240, 253, 244],
    border: [187, 247, 208],
    textColor: [20, 83, 45],
    label: 'First 60 Minutes Playbook (09:15-10:15 AM IST)',
  });

  if (analysis.indianNewsSummary) {
    drawSectionTitle(
      `Indian Market News Catalysts${analysis.indianNewsTargetDate ? ` (For ${analysis.indianNewsTargetDate} Open)` : ''}`,
    );
    drawWrappedTextBox(analysis.indianNewsSummary, {
      fill: [238, 242, 255],
      border: [199, 210, 254],
      textColor: [30, 41, 59],
      label: 'Pre-Open & Domestic Headlines Factored Into Opening Move',
      fontSize: 7.9,
    });
  }

  // --- Key Metrics Grid ---
  drawSectionTitle('Institutional Flow & Market Snapshot');
  const s = analysis.contextSnapshot;
  const kvPairs: Array<[string, string]> = [
    ['FII Cash Net', fmtCr(s.fiiCash)],
    ['DII Cash Net', fmtCr(s.diiCash)],
    ['Combined Cash', fmtCr(s.combinedCash)],
    ['FII Index Futures', fmtCr(s.fiiIndexFutures)],
    ['FII Stock Futures', fmtCr(s.fiiStockFutures)],
    ['FII Options Net', fmtCr(s.fiiIndexOptions)],
    [
      'FII Long/Short Ratio',
      s.fiiLongShortRatio !== null
        ? `${s.fiiLongShortRatio.toFixed(2)} (${s.deltaLongShortRatio !== null ? `${s.deltaLongShortRatio >= 0 ? '+' : ''}${s.deltaLongShortRatio.toFixed(2)} d` : 'N/A'})`
        : 'N/A',
    ],
    ['India VIX', s.indiaVix !== null ? `${s.indiaVix.toFixed(2)} (${fmtPct(s.indiaVixChangePct)})` : 'N/A'],
    [
      'NIFTY Close / 20-EMA',
      s.niftyClose !== null
        ? `${fmtNum(s.niftyClose)} (${s.niftyAboveEma20 === true ? 'Above EMA' : s.niftyAboveEma20 === false ? 'Below EMA' : 'N/A'})`
        : 'N/A',
    ],
    ['3D / 5D FII Cash', `${fmtCr(s.rolling3dFiiCash)} / ${fmtCr(s.rolling5dFiiCash)}`],
    ['FII Put L / Call S', `${fmtK(s.fiiIndexPutLong)} / ${fmtK(s.fiiIndexCallShort)}`],
    ['PRO Call S / Put S', `${fmtK(s.proIndexCallShort)} / ${fmtK(s.proIndexPutShort)}`],
  ];

  const gridCols = 3;
  const cellW = (contentW - (gridCols - 1) * 2.5) / gridCols;
  const cellH = 10.5;
  const rowsCount = Math.ceil(kvPairs.length / gridCols);
  ensureSpace(rowsCount * (cellH + 2) + 4);

  kvPairs.forEach(([k, v], idx) => {
    const col = idx % gridCols;
    const row = Math.floor(idx / gridCols);
    const x = margin + col * (cellW + 2.5);
    const cy = y + row * (cellH + 2);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, cy, cellW, cellH, 1, 1, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(pdfSafe(k).toUpperCase(), x + 2.5, cy + 3.8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(15, 23, 42);
    doc.text(pdfSafe(v), x + 2.5, cy + 8);
  });
  y += rowsCount * (cellH + 2) + 4;

  // --- Overnight Macro Cues ---
  if (analysis.macroCues) {
    drawSectionTitle('Overnight Macro Cues');
    const m = analysis.macroCues;
    const macroPairs: Array<[string, string]> = [
      ['S&P 500', `${fmtNum(m.sp500?.close)} (${fmtPct(m.sp500?.changePct)})`],
      ['Nasdaq Fut', `${fmtNum(m.nasdaqFutures?.close)} (${fmtPct(m.nasdaqFutures?.changePct)})`],
      ['USD / INR', `${fmtNum(m.usdInr?.close)} (${fmtPct(m.usdInr?.changePct)})`],
      ['DXY Index', `${fmtNum(m.dxy?.close)} (${fmtPct(m.dxy?.changePct)})`],
      ['Brent Crude', m.brentCrude?.close !== null && m.brentCrude?.close !== undefined ? `$${m.brentCrude.close.toFixed(1)} (${fmtPct(m.brentCrude.changePct)})` : 'N/A'],
      ['US 10Y Yield', m.us10yYield?.close !== null && m.us10yYield?.close !== undefined ? `${m.us10yYield.close.toFixed(2)}%` : 'N/A'],
    ];
    const mCellH = 9.8;
    const mRows = Math.ceil(macroPairs.length / gridCols);
    ensureSpace(mRows * (mCellH + 2) + 4);
    macroPairs.forEach(([k, v], idx) => {
      const col = idx % gridCols;
      const row = Math.floor(idx / gridCols);
      const x = margin + col * (cellW + 2.5);
      const cy = y + row * (mCellH + 2);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(x, cy, cellW, mCellH, 1, 1, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(pdfSafe(k).toUpperCase(), x + 2.5, cy + 3.6);
      doc.setFontSize(7.8);
      doc.setTextColor(15, 23, 42);
      doc.text(pdfSafe(v), x + 2.5, cy + 7.6);
    });
    y += mRows * (mCellH + 2) + 4;
  }

  // --- Drivers & Risk Warnings ---
  drawSectionTitle('Key Drivers & Risks');
  const drawBulletList = (title: string, items: string[], fill: [number, number, number], border: [number, number, number], tc: [number, number, number]) => {
    const body = items.length > 0 ? items.map((i) => `- ${i}`).join('\n') : '- None flagged.';
    drawWrappedTextBox(body, { fill, border, textColor: tc, label: title, fontSize: 8 });
  };
  drawBulletList('Bullish Drivers', analysis.bullishDrivers, [240, 253, 244], [187, 247, 208], [20, 83, 45]);
  drawBulletList('Bearish Drivers', analysis.bearishDrivers, [255, 241, 242], [254, 205, 211], [136, 19, 55]);
  drawBulletList('Risks & Traps to Watch', analysis.riskWarnings, [255, 251, 235], [253, 230, 138], [120, 53, 15]);

  // --- Tactical Execution Plan ---
  drawSectionTitle('Tactical Execution & Confirmation Plan');
  drawWrappedTextBox(analysis.keyLevelsAndPlan, {
    fill: [15, 23, 42],
    border: [15, 23, 42],
    textColor: [241, 245, 249],
    label: 'Actionable Checklist',
    fontSize: 8.3,
  });

  // --- Historical Regime Analogs Table ---
  if (analysis.regimeBaseRate && analysis.regimeBaseRate.analogs.length > 0) {
    drawSectionTitle('Closest 180-Day Historical Regime Analogs');
    const headers = ['Session', 'Match', 'FII Cash', 'FII Fut', 'L/S', 'Open Gap', 'First 60m', 'Next Day'];
    const colWidths = [28, 14, 29, 29, 14, 24, 24, 24];
    const rowH = 6.2;
    ensureSpace((analysis.regimeBaseRate.analogs.length + 2) * rowH + 4);

    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, contentW, rowH, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(71, 85, 105);
    let hx = margin + 1.5;
    headers.forEach((h, i) => {
      doc.text(h, hx, y + 4.2);
      hx += colWidths[i];
    });
    y += rowH;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.9);
    analysis.regimeBaseRate.analogs.forEach((a, idx) => {
      ensureSpace(rowH + 1);
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, contentW, rowH, 'F');
      }
      const vals = [
        pdfSafe(a.displayDate),
        `${a.similarityScore}%`,
        pdfSafe(fmtCr(a.fiiCash)),
        pdfSafe(fmtCr(a.fiiIndexFutures)),
        a.fiiLongShortRatio !== null ? a.fiiLongShortRatio.toFixed(2) : 'N/A',
        fmtPct(a.gapPct),
        fmtPct(a.first60ReturnPct),
        fmtPct(a.nextDayReturnPct),
      ];
      let vx = margin + 1.5;
      doc.setTextColor(30, 41, 59);
      vals.forEach((val, i) => {
        doc.text(val, vx, y + 4.2);
        vx += colWidths[i];
      });
      y += rowH;
    });
  }

  // --- Footer on every page ---
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(margin, pageH - 10, pageW - margin, pageH - 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `FII/DII Institutional Flow Briefing - ${analysis.date}  |  For educational & analytical reference only.`,
      margin,
      pageH - 6,
    );
    doc.text(`Page ${p} of ${totalPages}`, pageW - margin, pageH - 6, { align: 'right' });
  }

  doc.save(`FII-DII-Analysis-${analysis.date}.pdf`);
}
