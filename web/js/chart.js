// River chart: 3 tidal days back, 1 forward. Log scale from 50 to 20000 uS/cm.
const LO = Math.log10(50), HI = Math.log10(20000);

export function drawChart(cv, { river, seen, pump, now, lag, limit }) {
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height, padL = 64, padR = 12, padT = 12, padB = 28;
  const back = 3 * lag, fwd = 96;
  const from = now - back, span = back + fwd;
  const x = (i) => padL + ((i - from) / span) * (W - padL - padR);
  const y = (us) => {
    const v = Math.log10(Math.max(50, Math.min(20000, us)));
    return padT + (1 - (v - LO) / (HI - LO)) * (H - padT - padB);
  };
  ctx.clearRect(0, 0, W, H);
  ctx.font = '13px system-ui, sans-serif';
  // grid
  ctx.fillStyle = '#5d6d7e';
  for (const g of [100, 300, 1000, 3000, 10000]) {
    ctx.strokeStyle = '#eceff1';
    ctx.beginPath(); ctx.moveTo(padL, y(g)); ctx.lineTo(W - padR, y(g)); ctx.stroke();
    ctx.fillText(g.toLocaleString('en-US'), 6, y(g) + 4);
  }
  ctx.fillText('µS/cm', 6, H - 8);
  // pump bands
  ctx.fillStyle = '#abebc6';
  for (let i = Math.max(0, from); i <= now; i++)
    if (pump[i]) ctx.fillRect(x(i), padT, x(i + 1) - x(i) + 0.5, H - padT - padB);
  // now marker
  ctx.strokeStyle = '#17202a'; ctx.setLineDash([2, 3]);
  ctx.beginPath(); ctx.moveTo(x(now), padT); ctx.lineTo(x(now), H - padB); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#17202a'; ctx.fillText('now', x(now) + 4, H - 10);
  ctx.fillText('next 24 h', x(now + 30), padT + 14);
  // limit
  ctx.strokeStyle = '#c0392b'; ctx.setLineDash([6, 4]);
  ctx.beginPath(); ctx.moveTo(padL, y(limit)); ctx.lineTo(W - padR, y(limit)); ctx.stroke();
  ctx.setLineDash([]);
  const line = (arr, start, end, style, width, shift = 0, dash = []) => {
    ctx.strokeStyle = style; ctx.lineWidth = width; ctx.setLineDash(dash);
    ctx.beginPath();
    let pen = false;
    for (let i = start; i <= end; i++) {
      const v = arr[i - shift];
      if (v === undefined || v < 0) { pen = false; continue; }
      if (pen) ctx.lineTo(x(i), y(v)); else ctx.moveTo(x(i), y(v));
      pen = true;
    }
    ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1;
  };
  line(river, Math.max(0, from), now, '#a9cce3', 5);
  line(seen, Math.max(0, from), now, '#17202a', 1.6);
  line(seen, now + 1, now + fwd, '#2e86c1', 2, lag, [5, 4]);  // the device's forecast
}
