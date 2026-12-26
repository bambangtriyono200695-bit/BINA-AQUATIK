import {
  formatDateID,
  getEffectiveInvoiceStatus,
  getGraceEndDate,
  resolveMemberIdentity,
  type Attendance,
  type CoachHonor,
  type Invoice,
  type Member,
} from '../types/club';

function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  // Protect Excel users against formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsvFile(filename: string, headers: string[], rows: unknown[][]): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  // UTF-8 BOM ensures Excel opens Indonesian accents cleanly
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function todayStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

export function exportMembersCsv(members: Member[]): void {
  downloadCsvFile(
    `data-anggota-basc-${todayStamp()}.csv`,
    [
      'Kode Anggota',
      'Nama Lengkap',
      'Nama Panggilan',
      'Jenis Kelamin',
      'Tahun Lahir',
      'Tanggal Lahir',
      'Kelas',
      'Kelompok',
      'Pelatih',
      'Tanggal Gabung',
      'Tanggal Pembayaran Pertama',
      'Status',
      'Kuota Sesi',
      'Sesi Terpakai',
      'Sisa Sesi',
    ],
    members.map((m) => [
      m.memberCode,
      m.fullName,
      m.nickname,
      m.gender,
      m.birthYear,
      m.birthDate || '',
      m.programLevel,
      m.groupName,
      m.coachName,
      m.joinDate,
      m.firstPaymentDate || '',
      m.status,
      m.sessionQuota,
      m.sessionUsed,
      m.sessionQuota > 0 ? Math.max(0, m.sessionQuota - m.sessionUsed) : '',
    ])
  );
}

export function exportInvoicesCsv(
  invoices: Invoice[],
  memberMap?: Map<string, Member>
): void {
  downloadCsvFile(
    `pembayaran-spp-basc-${todayStamp()}.csv`,
    [
      'No Invoice',
      'Kode Anggota',
      'Nama Atlet',
      'Kelas',
      'Kategori',
      'Periode',
      'Nominal (Rp)',
      'Batas Pembayaran',
      'Status',
      'Metode Pembayaran',
      'Tanggal Bayar',
      'Catatan',
    ],
    invoices.map((i) => {
      const id = memberMap ? resolveMemberIdentity(memberMap, i) : i;
      return [
        i.invoiceNumber,
        id.memberCode,
        id.memberName,
        id.programLevel,
        i.category,
        i.period,
        i.amount,
        i.dueDate ? formatDateID(getGraceEndDate(i.dueDate)) : '',
        getEffectiveInvoiceStatus(i),
        i.paymentMethod || '',
        i.paidDate || '',
        i.notes || '',
      ];
    })
  );
}

export function exportAttendanceCsv(
  attendance: Attendance[],
  memberMap?: Map<string, Member>
): void {
  downloadCsvFile(
    `absensi-basc-${todayStamp()}.csv`,
    [
      'Tanggal',
      'Sesi',
      'Kode Anggota',
      'Nama Atlet',
      'Kelas',
      'Status Kehadiran',
      'Pertemuan Ke',
      'Total Paket',
      'Coach Pengajar',
      'ID Coach',
      'Email Coach',
      'Materi',
      'Catatan',
    ],
    attendance.map((a) => {
      const id = memberMap ? resolveMemberIdentity(memberMap, a) : a;
      return [
        a.sessionDate,
        a.sessionSlot || 'Sore',
        id.memberCode,
        id.memberName,
        id.programLevel,
        a.status === 'Alfa' ? 'Tidak Hadir' : a.status,
        a.sessionNumber,
        a.totalSessions,
        a.coachName,
        a.coachId || '',
        a.coachEmail || '',
        a.materialCovered || '',
        a.notes || '',
      ];
    })
  );
}

export function exportCoachHonorsCsv(honors: CoachHonor[], periodLabel?: string): void {
  const suffix = periodLabel ? periodLabel.replace(/[^a-zA-Z0-9_-]/g, '-') : todayStamp();
  downloadCsvFile(
    `honor-pelatih-basc-${suffix}.csv`,
    [
      'Tanggal',
      'Hari',
      'Sesi',
      'Bulan',
      'Nama Pelatih',
      'Email Pelatih',
      'Kelas',
      'Skema Honor',
      'Jumlah Atlet Hadir',
      'Tarif (Rp)',
      'Total Honor (Rp)',
      'Status Pembayaran',
      'Tanggal Dibayar',
    ],
    honors.map((h) => [
      h.sessionDate,
      h.dayName,
      h.sessionSlot || 'Sore',
      h.monthKey,
      h.coachName,
      h.coachEmail,
      h.classLabel || h.programLevel,
      h.scheme === 'flat_sesi' ? 'Flat per Sesi' : 'Per Atlet Hadir',
      h.presentCount,
      h.rate,
      h.totalHonor,
      h.status,
      h.paidDate || '',
    ])
  );
}
