import {
  DEFAULT_HONOR_RATES,
  makeAttendanceCoachDayKey,
  makeAttendanceUniqueKey,
  makeAuditSessionKey,
  makeHonorDocId,
  normalizeCoachName,
  resolveCoachEmailByAccount,
  type Attendance,
  type AuditResolvedSession,
  type CoachAccount,
  type CoachHonor,
  type Member,
  type ProgramLevel,
  type SessionSlot,
} from '../types/club';
import {
  computeMemberSessionSummary,
  isAdjustmentRow,
  isManualCardRow,
} from './sessionCardExport';

export interface HonorWithoutAttendanceIssue {
  honor: CoachHonor;
  matchedPresentCount: number;
  missingCount: number;
  matchedNames: string[];
}

export interface AttendanceWithoutHonorIssue {
  attendance: Attendance;
  memberName: string;
  expectedRate: number;
  reason: 'missing_email' | 'missing_honor' | 'count_mismatch';
  detail: string;
}

export interface DuplicateAttendanceIssue {
  key: string;
  kind: 'exact_slot' | 'same_coach_day';
  label: string;
  records: Attendance[];
}

export interface IncompleteAdjustmentIssue {
  member: Member;
  totalQuota: number;
  displayedUsed: number;
  realCount: number;
  materializedAdjCount: number;
  virtualAdjCount: number;
  adjustmentDocs: Attendance[];
}

export interface HiddenPreRenewalIssue {
  member: Member;
  renewedDate: string;
  records: Attendance[];
}

export interface AttendanceWithoutHonorGroup {
  sessionKey: string;
  sessionDate: string;
  sessionSlot: SessionSlot;
  programLevel: ProgramLevel;
  coachKey: string;
  coachName: string;
  hasMissingEmail: boolean;
  reasons: ('missing_email' | 'missing_honor' | 'count_mismatch')[];
  detail: string;
  memberNames: string[];
  issues: AttendanceWithoutHonorIssue[];
  resolvedInfo?: AuditResolvedSession;
}

export interface AttendanceAuditReport {
  honorsWithoutAttendance: HonorWithoutAttendanceIssue[];
  attendanceWithoutHonor: AttendanceWithoutHonorIssue[];
  attendanceWithoutHonorGroups: AttendanceWithoutHonorGroup[];
  resolvedAttendanceWithoutHonorGroups: (AttendanceWithoutHonorGroup & {
    resolvedInfo: AuditResolvedSession;
  })[];
  duplicateGroups: DuplicateAttendanceIssue[];
  incompleteAdjustments: IncompleteAdjustmentIssue[];
  hiddenBeforeRenewal: HiddenPreRenewalIssue[];
  totalIssues: number;
}

export function buildAttendanceAuditReport(params: {
  members: Member[];
  attendance: Attendance[];
  coachHonors: CoachHonor[];
  coachAccounts: CoachAccount[];
  resolvedAuditSessions?: AuditResolvedSession[];
}): AttendanceAuditReport {
  const { members, attendance, coachHonors, coachAccounts, resolvedAuditSessions = [] } = params;

  const memberMap = new Map<string, Member>();
  for (const m of members) memberMap.set(m.id, m);

  const accountMap = new Map<string, CoachAccount>();
  for (const acc of coachAccounts) {
    accountMap.set(acc.email.trim().toLowerCase(), acc);
  }

  const resolveEmail = (rawEmail?: string | null, rawName?: string | null): string =>
    resolveCoachEmailByAccount(coachAccounts, rawEmail, rawName);

  const getRate = (coachEmail: string, level: ProgramLevel): number => {
    const acc = accountMap.get(coachEmail.trim().toLowerCase());
    if (
      acc?.honorRates &&
      Object.prototype.hasOwnProperty.call(acc.honorRates, level) &&
      acc.honorRates[level] !== undefined
    ) {
      return Math.max(0, Number(acc.honorRates[level]) || 0);
    }
    return Number(DEFAULT_HONOR_RATES[level] ?? 0);
  };

  // Index real non-manual 'Hadir' attendance rows by honor doc ID (using normalized coach account resolution)
  const presentByHonorId = new Map<string, { ids: Set<string>; names: Map<string, string> }>();
  for (const a of attendance) {
    if (a.status !== 'Hadir') continue;
    if (isAdjustmentRow(a)) continue;
    const email = resolveEmail(a.coachEmail, a.coachName);
    if (!email) continue;
    const slot: SessionSlot = a.sessionSlot || 'Sore';
    const honorId = makeHonorDocId(email, a.sessionDate, a.programLevel, slot);
    const bucket = presentByHonorId.get(honorId) || {
      ids: new Set<string>(),
      names: new Map<string, string>(),
    };
    const key = (a.memberId || a.memberCode || a.memberName || a.id).trim();
    const resolvedName = memberMap.get(a.memberId)?.fullName || a.memberName;
    bucket.ids.add(key);
    bucket.names.set(key, resolvedName);
    presentByHonorId.set(honorId, bucket);
  }

  // Index coach_honors by ID and also by resolved canonical honor key
  const honorById = new Map<string, CoachHonor>();
  for (const h of coachHonors) {
    honorById.set(h.id, h);
    const hEmail = resolveEmail(h.coachEmail, h.coachName);
    if (hEmail) {
      const canonicalKey = makeHonorDocId(hEmail, h.sessionDate, h.programLevel, h.sessionSlot || 'Sore');
      if (!honorById.has(canonicalKey)) {
        honorById.set(canonicalKey, h);
      }
    }
  }

  // 1. Honor tanpa pertemuan siswa
  const honorsWithoutAttendance: HonorWithoutAttendanceIssue[] = [];
  for (const h of coachHonors) {
    if ((h.presentCount || 0) <= 0 && (h.totalHonor || 0) <= 0) continue;
    const hEmail = resolveEmail(h.coachEmail, h.coachName);
    const canonicalKey = hEmail
      ? makeHonorDocId(hEmail, h.sessionDate, h.programLevel, h.sessionSlot || 'Sore')
      : '';
    const bucket = presentByHonorId.get(h.id) || (canonicalKey ? presentByHonorId.get(canonicalKey) : undefined);
    const matchedPresentCount = bucket ? bucket.ids.size : 0;
    const missingCount = Math.max(0, (h.presentCount || 0) - matchedPresentCount);
    if (missingCount > 0) {
      honorsWithoutAttendance.push({
        honor: h,
        matchedPresentCount,
        missingCount,
        matchedNames: bucket ? Array.from(bucket.names.values()).sort((x, y) => x.localeCompare(y, 'id-ID')) : [],
      });
    }
  }
  honorsWithoutAttendance.sort((a, b) => b.honor.sessionDate.localeCompare(a.honor.sessionDate));

  // 2. Pertemuan siswa tanpa honor
  const attendanceWithoutHonor: AttendanceWithoutHonorIssue[] = [];
  for (const a of attendance) {
    if (a.status !== 'Hadir') continue;
    if (isManualCardRow(a) || isAdjustmentRow(a)) continue;
    const email = resolveEmail(a.coachEmail, a.coachName);
    const memberName = memberMap.get(a.memberId)?.fullName || a.memberName;
    const expectedRate = getRate(email, a.programLevel);
    if (expectedRate <= 0) continue; // e.g., Pemula Rp0 / Lanjutan Rp0

    if (!email) {
      attendanceWithoutHonor.push({
        attendance: a,
        memberName,
        expectedRate,
        reason: 'missing_email',
        detail: 'Catatan absensi ini tidak memiliki akun/email pelatih sehingga honor tidak tercatat.',
      });
      continue;
    }

    const slot: SessionSlot = a.sessionSlot || 'Sore';
    const honorId = makeHonorDocId(email, a.sessionDate, a.programLevel, slot);
    const honor = honorById.get(honorId);
    if (!honor || ((honor.presentCount || 0) === 0 && (honor.totalHonor || 0) === 0)) {
      attendanceWithoutHonor.push({
        attendance: a,
        memberName,
        expectedRate,
        reason: 'missing_honor',
        detail: `Belum ada catatan honor untuk ${a.coachName || email} sesi ${slot} kelas ${a.programLevel}.`,
      });
      continue;
    }

    const bucket = presentByHonorId.get(honorId);
    const realPresent = bucket ? bucket.ids.size : 0;
    if (honor.presentCount < realPresent) {
      attendanceWithoutHonor.push({
        attendance: a,
        memberName,
        expectedRate,
        reason: 'count_mismatch',
        detail: `Honor tercatat ${honor.presentCount} hadir, padahal ada ${realPresent} siswa hadir.`,
      });
    }
  }
  attendanceWithoutHonor.sort((a, b) => b.attendance.sessionDate.localeCompare(a.attendance.sessionDate));

  // 3. Catatan dobel (exact slot OR same coach + date + class + student)
  const exactMap = new Map<string, Attendance[]>();
  const coachDayMap = new Map<string, Attendance[]>();
  for (const a of attendance) {
    if (!a.memberId || !a.sessionDate) continue;
    if (isAdjustmentRow(a)) continue;
    const exactKey = makeAttendanceUniqueKey(
      a.sessionDate,
      a.sessionSlot || 'Sore',
      a.programLevel,
      a.memberId
    );
    const exList = exactMap.get(exactKey) || [];
    exList.push(a);
    exactMap.set(exactKey, exList);

    const coachKey = resolveEmail(a.coachEmail, a.coachName) || normalizeCoachName(a.coachName);
    if (coachKey && !isManualCardRow(a)) {
      const cdKey = makeAttendanceCoachDayKey(a.sessionDate, a.programLevel, coachKey, a.memberId);
      const cdList = coachDayMap.get(cdKey) || [];
      cdList.push(a);
      coachDayMap.set(cdKey, cdList);
    }
  }

  const duplicateGroups: DuplicateAttendanceIssue[] = [];
  const exactDupIds = new Set<string>();
  for (const [key, records] of exactMap.entries()) {
    if (records.length <= 1) continue;
    for (const r of records) exactDupIds.add(r.id);
    const sample = records[0];
    const name = memberMap.get(sample.memberId)?.fullName || sample.memberName;
    duplicateGroups.push({
      key,
      kind: 'exact_slot',
      label: `${name} · ${sample.sessionDate} · Sesi ${sample.sessionSlot || 'Sore'} · ${sample.programLevel}`,
      records,
    });
  }
  for (const [key, records] of coachDayMap.entries()) {
    if (records.length <= 1) continue;
    // Skip if every single doc is already grouped as an exact slot duplicate
    const distinctSlots = new Set(records.map((r) => r.sessionSlot || 'Sore'));
    if (distinctSlots.size <= 1 && records.every((r) => exactDupIds.has(r.id))) continue;
    const sample = records[0];
    const name = memberMap.get(sample.memberId)?.fullName || sample.memberName;
    duplicateGroups.push({
      key: `cd_${key}`,
      kind: 'same_coach_day',
      label: `${name} · ${sample.sessionDate} · ${sample.coachName || sample.coachEmail} · ${sample.programLevel} (beda sesi di hari sama)`,
      records,
    });
  }

  // 4. Baris penyesuaian belum dilengkapi + 5. Real rows hidden before packageRenewedDate
  const incompleteAdjustments: IncompleteAdjustmentIssue[] = [];
  const hiddenBeforeRenewal: HiddenPreRenewalIssue[] = [];
  for (const m of members) {
    const summary = computeMemberSessionSummary(m, attendance);
    if (m.sessionQuota > 0 && (summary.virtualAdjustmentCount > 0 || summary.adjustmentDocsCount > 0)) {
      incompleteAdjustments.push({
        member: m,
        totalQuota: summary.totalQuota,
        displayedUsed: summary.usedCount,
        realCount: summary.realCount,
        materializedAdjCount: summary.adjustmentDocsCount,
        virtualAdjCount: summary.virtualAdjustmentCount,
        adjustmentDocs: summary.adjustmentDocs,
      });
    }
    if (summary.hiddenBeforeRenewalLogs.length > 0 && m.packageRenewedDate) {
      hiddenBeforeRenewal.push({
        member: m,
        renewedDate: m.packageRenewedDate,
        records: summary.hiddenBeforeRenewalLogs,
      });
    }
  }
  incompleteAdjustments.sort((a, b) => a.member.fullName.localeCompare(b.member.fullName, 'id-ID'));

  // Group Pertemuan Siswa Tanpa Honor by (tanggal + sesi + kelas + pelatih)
  const resolvedMap = new Map<string, AuditResolvedSession>();
  for (const r of resolvedAuditSessions) {
    resolvedMap.set(r.sessionKey || r.id, r);
  }

  const groupMap = new Map<string, AttendanceWithoutHonorGroup>();
  for (const issue of attendanceWithoutHonor) {
    const a = issue.attendance;
    const slot: SessionSlot = a.sessionSlot || 'Sore';
    const resolvedEmail = resolveEmail(a.coachEmail, a.coachName);
    const coachKey = resolvedEmail || normalizeCoachName(a.coachName) || 'tanpa_coach';
    const accName = resolvedEmail ? accountMap.get(resolvedEmail)?.name : undefined;
    const coachName = accName || a.coachName || 'Tanpa Coach';
    const sessionKey = makeAuditSessionKey(a.sessionDate, slot, a.programLevel, coachKey);

    const existing = groupMap.get(sessionKey) || {
      sessionKey,
      sessionDate: a.sessionDate,
      sessionSlot: slot,
      programLevel: a.programLevel,
      coachKey,
      coachName,
      hasMissingEmail: false,
      reasons: [],
      detail: issue.detail,
      memberNames: [],
      issues: [],
      resolvedInfo: resolvedMap.get(sessionKey),
    };
    if (issue.reason === 'missing_email') existing.hasMissingEmail = true;
    if (!existing.reasons.includes(issue.reason)) existing.reasons.push(issue.reason);
    if (!existing.memberNames.includes(issue.memberName)) {
      existing.memberNames.push(issue.memberName);
    }
    existing.issues.push(issue);
    groupMap.set(sessionKey, existing);
  }

  const attendanceWithoutHonorGroups: AttendanceWithoutHonorGroup[] = [];
  const resolvedAttendanceWithoutHonorGroups: (AttendanceWithoutHonorGroup & {
    resolvedInfo: AuditResolvedSession;
  })[] = [];

  for (const g of groupMap.values()) {
    g.memberNames.sort((x, y) => x.localeCompare(y, 'id-ID'));
    if (g.resolvedInfo) {
      resolvedAttendanceWithoutHonorGroups.push({
        ...g,
        resolvedInfo: g.resolvedInfo,
      });
    } else {
      attendanceWithoutHonorGroups.push(g);
    }
  }

  attendanceWithoutHonorGroups.sort(
    (a, b) =>
      b.sessionDate.localeCompare(a.sessionDate) ||
      b.sessionSlot.localeCompare(a.sessionSlot) ||
      a.coachName.localeCompare(b.coachName, 'id-ID')
  );
  resolvedAttendanceWithoutHonorGroups.sort(
    (a, b) =>
      b.sessionDate.localeCompare(a.sessionDate) ||
      b.sessionSlot.localeCompare(a.sessionSlot) ||
      a.coachName.localeCompare(b.coachName, 'id-ID')
  );

  // Also include any previously resolved sessions whose attendance rows aren't currently flagged
  // so admins can always inspect and undo their marker.
  const seenResolvedKeys = new Set(resolvedAttendanceWithoutHonorGroups.map((g) => g.sessionKey));
  for (const r of resolvedAuditSessions) {
    const key = r.sessionKey || r.id;
    if (seenResolvedKeys.has(key)) continue;
    resolvedAttendanceWithoutHonorGroups.push({
      sessionKey: key,
      sessionDate: r.sessionDate,
      sessionSlot: r.sessionSlot,
      programLevel: r.programLevel,
      coachKey: r.coachKey,
      coachName: r.coachName,
      hasMissingEmail: false,
      reasons: [],
      detail: 'Sudah ditandai selesai oleh admin.',
      memberNames: r.memberNames
        ? r.memberNames.split(',').map((s) => s.trim()).filter(Boolean)
        : [],
      issues: [],
      resolvedInfo: r,
    });
  }

  const totalIssues =
    honorsWithoutAttendance.length +
    attendanceWithoutHonorGroups.length +
    duplicateGroups.length +
    incompleteAdjustments.length +
    hiddenBeforeRenewal.length;

  return {
    honorsWithoutAttendance,
    attendanceWithoutHonor,
    attendanceWithoutHonorGroups,
    resolvedAttendanceWithoutHonorGroups,
    duplicateGroups,
    incompleteAdjustments,
    hiddenBeforeRenewal,
    totalIssues,
  };
}
