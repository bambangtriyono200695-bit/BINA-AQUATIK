import {
  getDayNameID,
  makeAttendanceUniqueKey,
  normalizeWhatsAppNumber,
  type Attendance,
  type Member,
  type SessionSlot,
} from '../types/club';

export const MANUAL_CARD_MARKER = 'Catatan Manual Kartu';

export interface SessionCardRow {
  number: number;
  attendance: Attendance | null;
  dayDateText: string;
  slotText: string;
  coachText: string;
  statusText: string;
  rawStatus: Attendance['status'] | '';
  notesText: string;
  isManual: boolean;
}

const SLOT_ORDER: Record<SessionSlot, number> = {
  Pagi: 0,
  Siang: 1,
  Sore: 2,
  Malam: 3,
};

export function formatShortDayDateID(dateStr: string): string {
  if (!dateStr) return '';
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  const dayName = getDayNameID(dateStr);
  const shortDate = parsed.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return `${dayName}, ${shortDate}`;
}

export function formatCoachLabel(rawName: string): string {
  const name = (rawName || '').trim();
  if (!name) return '-';
  if (/^coach\b/i.test(name)) return name;
  return `Coach ${name}`;
}

/**
 * Pure read-only mapper: builds exact `member.sessionQuota` rows from existing Attendance records.
 * Never mutates data, never triggers sync, never alters quota or honor calculations.
 */
export function buildSessionCardData(
  member: Member,
  attendance: Attendance[]
): {
  rows: SessionCardRow[];
  totalQuota: number;
  usedCount: number;
  remaining: number;
  isExhausted: boolean;
  otherStatusLogs: Attendance[];
} {
  const totalQuota = Math.max(0, Number(member.sessionQuota) || 0);
  const usedCount = Math.max(0, Number(member.sessionUsed) || 0);
  const remaining = Math.max(0, totalQuota - usedCount);
  const isExhausted = totalQuota > 0 && remaining === 0;
  const renewedDate = (member.packageRenewedDate || '').trim();

  // Read-only deduplication in memory using unique key (tanggal + sesi + kelas + athleteId)
  const deduped = new Map<string, Attendance>();
  for (const a of attendance) {
    if (a.memberId !== member.id) continue;
    if (renewedDate && a.sessionDate < renewedDate) continue;
    const key = makeAttendanceUniqueKey(
      a.sessionDate,
      a.sessionSlot || 'Sore',
      a.programLevel,
      a.memberId
    );
    const prev = deduped.get(key);
    if (!prev || (prev.status !== 'Hadir' && a.status === 'Hadir')) {
      deduped.set(key, a);
    }
  }

  const allSorted = Array.from(deduped.values()).sort((a, b) => {
    const cmp = a.sessionDate.localeCompare(b.sessionDate);
    if (cmp !== 0) return cmp;
    return (SLOT_ORDER[a.sessionSlot || 'Sore'] ?? 2) - (SLOT_ORDER[b.sessionSlot || 'Sore'] ?? 2);
  });

  // Include all 'Hadir' entries and any admin manual card entries, sorted oldest-first
  const eligibleForCard = allSorted.filter(
    (a) => a.status === 'Hadir' || a.materialCovered === MANUAL_CARD_MARKER
  );
  const otherStatusLogs = allSorted.filter(
    (a) => a.status !== 'Hadir' && a.materialCovered !== MANUAL_CARD_MARKER
  );

  // If historical records exceed the active quota, show the latest `totalQuota` eligible rows in order
  const rowsForCard =
    totalQuota > 0 && eligibleForCard.length > totalQuota
      ? eligibleForCard.slice(eligibleForCard.length - totalQuota)
      : eligibleForCard;

  const rowCount = Math.max(totalQuota, 1);
  const rows: SessionCardRow[] = [];
  for (let i = 0; i < rowCount; i++) {
    const att = rowsForCard[i] || null;
    const statusLabel = att ? (att.status === 'Alfa' ? 'Alpa' : att.status) : '';
    rows.push({
      number: i + 1,
      attendance: att,
      dayDateText: att ? formatShortDayDateID(att.sessionDate) : '',
      slotText: att ? att.sessionSlot || 'Sore' : '',
      coachText: att ? formatCoachLabel(att.coachName || member.coachName) : '',
      statusText: statusLabel,
      rawStatus: att ? att.status : '',
      notesText: att ? (att.notes || '').trim() : '',
      isManual: Boolean(att && att.materialCovered === MANUAL_CARD_MARKER),
    });
  }

  return {
    rows,
    totalQuota,
    usedCount,
    remaining,
    isExhausted,
    otherStatusLogs,
  };
}

export function buildSessionCardWaPayload(
  phone: string,
  member: Member,
  rows: SessionCardRow[],
  totalQuota: number
): { url: string; message: string } {
  const displayName = (member.nickname || member.fullName || 'Ananda').trim();
  const filledLines = rows
    .filter((r) => r.attendance !== null)
    .map((r) => {
      const notePart = r.notesText ? ` (${r.notesText})` : '';
      return `${r.number}. ${r.dayDateText} - ${r.slotText} - ${r.coachText} - ${r.statusText}${notePart}`;
    });

  const logSection =
    filledLines.length > 0
      ? `\n\nKelas: ${member.programLevel}\n${filledLines.join('\n')}\n`
      : '\n';

  const message =
    `Halo Bunda, ini catatan pertemuan ${displayName} ya.` +
    logSection +
    `\nPaket ${totalQuota}x pertemuannya sudah selesai. Kalau mau lanjut, bisa perpanjang paketnya ya Bunda. Terima kasih.`;

  const waNum = normalizeWhatsAppNumber(phone);
  const url = waNum
    ? `https://wa.me/${waNum}?text=${encodeURIComponent(message)}`
    : `https://wa.me/?text=${encodeURIComponent(message)}`;

  return { url, message };
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (!text) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let clipped = text;
  while (clipped.length > 1 && ctx.measureText(`${clipped}...`).width > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  return `${clipped}...`;
}

/**
 * Render the session card directly onto a crisp 2x HTML5 Canvas and download as PNG.
 * Uses the exact real `/basc-logo.png` asset and avoids Tailwind v4 oklch() DOM-screenshot issues.
 */
export async function downloadSessionCardPng(params: {
  member: Member;
  rows: SessionCardRow[];
  totalQuota: number;
  usedCount: number;
  remaining: number;
  isExhausted: boolean;
}): Promise<void> {
  const { member, rows, totalQuota, usedCount, remaining, isExhausted } = params;
  const scale = 2;
  const width = 920;
  const padX = 36;
  const padTop = 32;
  const padBottom = 30;
  const headerBlockH = 122;
  const tableHeaderH = 44;
  const rowH = 46;
  const footerH = 68;
  const tableW = width - padX * 2;
  const height = padTop + headerBlockH + 18 + tableHeaderH + rows.length * rowH + footerH + padBottom;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung pembuatan gambar PNG.');
  }

  ctx.scale(scale, scale);

  // Outer card background
  ctx.fillStyle = '#FFFFFF';
  roundRectPath(ctx, 0, 0, width, height, 20);
  ctx.fill();

  // Subtle card border
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  roundRectPath(ctx, 1, 1, width - 2, height - 2, 20);
  ctx.stroke();

  // Real Bina Aquatic SC logo
  const logo = await loadImage('/basc-logo.png');
  const logoSize = 108;
  if (logo) {
    const ratio = logo.naturalWidth && logo.naturalHeight ? logo.naturalWidth / logo.naturalHeight : 1;
    const drawW = ratio >= 1 ? logoSize : logoSize * ratio;
    const drawH = ratio >= 1 ? logoSize / ratio : logoSize;
    ctx.drawImage(
      logo,
      padX + (logoSize - drawW) / 2,
      padTop + (headerBlockH - drawH) / 2,
      drawW,
      drawH
    );
  }

  // Title & divider line & student name
  const textX = padX + logoSize + 24;
  const maxTextW = width - textX - padX;
  ctx.fillStyle = '#0B2A59';
  ctx.font = '800 38px "Plus Jakarta Sans", Inter, system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText('Bina Aquatic SC', textX, padTop + 14);

  // Sky-blue divider under title
  ctx.fillStyle = '#8CCAE6';
  roundRectPath(ctx, textX, padTop + 62, Math.min(maxTextW, 420), 4, 2);
  ctx.fill();

  // Nama: <Name>, <Class>
  ctx.fillStyle = '#334155';
  ctx.font = '500 22px Inter, system-ui, -apple-system, sans-serif';
  const namePrefix = 'Nama: ';
  ctx.fillText(namePrefix, textX, padTop + 80);
  const prefixW = ctx.measureText(namePrefix).width;
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 22px Inter, system-ui, -apple-system, sans-serif';
  const studentLine = `${member.fullName}, ${member.programLevel}`;
  ctx.fillText(truncateText(ctx, studentLine, maxTextW - prefixW), textX + prefixW, padTop + 80);

  // Table geometry
  const tableY = padTop + headerBlockH + 18;
  const colDefs = [
    { key: 'no', label: 'No.', width: 52, align: 'center' as const },
    { key: 'date', label: 'Hari / Tanggal', width: 185, align: 'left' as const },
    { key: 'slot', label: 'Waktu', width: 78, align: 'center' as const },
    { key: 'coach', label: 'Coach', width: 195, align: 'left' as const },
    { key: 'status', label: 'Status', width: 112, align: 'center' as const },
    { key: 'notes', label: 'Keterangan', width: tableW - (52 + 185 + 78 + 195 + 112), align: 'left' as const },
  ];

  // Table header (deep navy)
  ctx.save();
  roundRectPath(ctx, padX, tableY, tableW, tableHeaderH + rows.length * rowH, 10);
  ctx.clip();

  ctx.fillStyle = '#0B2A59';
  ctx.fillRect(padX, tableY, tableW, tableHeaderH);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 15px Inter, system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  let curX = padX;
  for (const col of colDefs) {
    ctx.textAlign = col.align;
    const tx =
      col.align === 'center'
        ? curX + col.width / 2
        : curX + 12;
    ctx.fillText(col.label, tx, tableY + tableHeaderH / 2);
    curX += col.width;
  }

  // Table rows
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const ry = tableY + tableHeaderH + i * rowH;

    // Alternating row tint matching reference card
    ctx.fillStyle = i % 2 === 0 ? '#FFFFFF' : '#F2F7FC';
    ctx.fillRect(padX, ry, tableW, rowH);

    // Bottom divider
    ctx.strokeStyle = '#DCE6F1';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, ry + rowH);
    ctx.lineTo(padX + tableW, ry + rowH);
    ctx.stroke();

    // Vertical column dividers + text
    let cx = padX;
    for (let c = 0; c < colDefs.length; c++) {
      const col = colDefs[c];
      if (c > 0) {
        ctx.strokeStyle = '#E5EEF6';
        ctx.beginPath();
        ctx.moveTo(cx, ry);
        ctx.lineTo(cx, ry + rowH);
        ctx.stroke();
      }

      const midY = ry + rowH / 2;
      if (col.key === 'no') {
        ctx.fillStyle = '#0F172A';
        ctx.font = '700 15px Inter, system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(row.number), cx + col.width / 2, midY);
      } else if (col.key === 'date') {
        ctx.fillStyle = '#1E293B';
        ctx.font = '500 14px Inter, system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(truncateText(ctx, row.dayDateText, col.width - 20), cx + 12, midY);
      } else if (col.key === 'slot') {
        ctx.fillStyle = '#1E293B';
        ctx.font = '500 14px Inter, system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(truncateText(ctx, row.slotText, col.width - 12), cx + col.width / 2, midY);
      } else if (col.key === 'coach') {
        ctx.fillStyle = '#1E293B';
        ctx.font = '500 14px Inter, system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(truncateText(ctx, row.coachText, col.width - 20), cx + 12, midY);
      } else if (col.key === 'status') {
        if (row.rawStatus === 'Hadir') {
          // Green checkmark circle + Hadir
          const iconX = cx + 26;
          ctx.fillStyle = '#16A34A';
          ctx.beginPath();
          ctx.arc(iconX, midY, 10, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2.4;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(iconX - 4.2, midY + 0.2);
          ctx.lineTo(iconX - 1.2, midY + 3.4);
          ctx.lineTo(iconX + 4.4, midY - 3.2);
          ctx.stroke();

          ctx.fillStyle = '#15803D';
          ctx.font = '700 14px Inter, system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText('Hadir', iconX + 16, midY);
        } else if (row.statusText) {
          ctx.fillStyle =
            row.rawStatus === 'Izin'
              ? '#B45309'
              : row.rawStatus === 'Sakit'
                ? '#0369A1'
                : '#BE123C';
          ctx.font = '700 14px Inter, system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(row.statusText, cx + col.width / 2, midY);
        }
      } else if (col.key === 'notes') {
        ctx.fillStyle = '#475569';
        ctx.font = '400 13px Inter, system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(truncateText(ctx, row.notesText, col.width - 20), cx + 12, midY);
      }

      cx += col.width;
    }
  }
  ctx.restore();

  // Outer border for table
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.2;
  roundRectPath(ctx, padX, tableY, tableW, tableHeaderH + rows.length * rowH, 10);
  ctx.stroke();

  // Footer badge right-aligned
  const footerY = tableY + tableHeaderH + rows.length * rowH + 22;
  const badgeText = isExhausted
    ? `Sesi Habis ${totalQuota} dari ${totalQuota}`
    : `Sisa ${remaining} sesi`;
  ctx.font = '700 16px Inter, system-ui, -apple-system, sans-serif';
  const badgeTextW = ctx.measureText(badgeText).width;
  const badgePadL = isExhausted ? 40 : 18;
  const badgePadR = 18;
  const badgeW = badgeTextW + badgePadL + badgePadR;
  const badgeH = 38;
  const badgeX = padX + tableW - badgeW;

  ctx.fillStyle = isExhausted ? '#FEE2E2' : '#E0F2FE';
  roundRectPath(ctx, badgeX, footerY, badgeW, badgeH, 19);
  ctx.fill();
  ctx.strokeStyle = isExhausted ? '#FCA5A5' : '#7DD3FC';
  ctx.lineWidth = 1.2;
  roundRectPath(ctx, badgeX, footerY, badgeW, badgeH, 19);
  ctx.stroke();

  if (isExhausted) {
    const icX = badgeX + 20;
    const icY = footerY + badgeH / 2;
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(icX, icY, 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#DC2626';
    ctx.fillRect(icX - 1.1, icY - 5, 2.2, 6);
    ctx.beginPath();
    ctx.arc(icX, icY + 3.8, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = isExhausted ? '#B91C1C' : '#0369A1';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, badgeX + badgePadL, footerY + badgeH / 2 + 0.5);

  // Subtle summary on bottom left
  ctx.fillStyle = '#64748B';
  ctx.font = '500 13px Inter, system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(
    `Terpakai ${usedCount} dari ${totalQuota} pertemuan`,
    padX,
    footerY + badgeH / 2 + 0.5
  );

  // Trigger download
  const slug = (member.fullName || 'siswa')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'siswa';
  const fileName = `kartu-pertemuan-${slug}.png`;

  await new Promise<void>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Gagal membuat file gambar PNG.'));
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      resolve();
    }, 'image/png');
  });
}
