import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  CheckCircle2,
  Download,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ATTENDANCE_STATUSES,
  BEGINNER_MATERIALS,
  DEFAULT_HONOR_RATES,
  FLAT_COMBINED_ATHLETE_LEVELS,
  formatDateID,
  formatRupiah,
  getDayNameID,
  getDefaultPackageQuota,
  getHonorSchemeForLevel,
  isPackageLevel,
  makeAttendanceUniqueKey,
  normalizeCoachName,
  PROGRAM_LEVELS,
  resolveMemberIdentity,
  SESSION_SLOTS,
  type Attendance,
  type AttendanceDeletionLog,
  type AttendanceStatus,
  type AuditResolvedSession,
  type Coach,
  type CoachAccount,
  type CoachHonor,
  type Member,
  type MemberPrivateContact,
  type ProgramLevel,
  type Schedule,
  type SessionSlot,
} from '../types/club';
import {
  cleanupDuplicateAttendanceRecords,
  correctMemberSessionQuota,
  deleteAttendanceRecord,
  DuplicateAttendanceError,
  formatFriendlyError,
  renewMemberPackage,
  saveBatchAttendanceAtomic,
  saveSingleAttendanceAtomic,
  syncCoachHonorsForDate,
} from '../services/clubService';
import { exportAttendanceCsv } from '../utils/exportCsv';
import { computeMemberSessionSummary } from '../utils/sessionCardExport';
import { buildAttendanceAuditReport } from '../utils/attendanceAudit';
import {
  EmptyState,
  FieldLabel,
  inputClass,
  levelTextColor,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
  statusTextColor,
} from './UI';
import { WhatsAppReminderModal } from './WhatsAppReminderModal';
import { SessionCardModal } from './SessionCardModal';
import { AttendanceAuditPanel } from './AttendanceAuditPanel';

interface AttendanceViewProps {
  members: Member[];
  attendance: Attendance[];
  schedules?: Schedule[];
  coachHonors?: CoachHonor[];
  deletionLogs?: AttendanceDeletionLog[];
  resolvedAuditSessions?: AuditResolvedSession[];
  memberContacts?: Record<string, MemberPrivateContact>;
  coachAccounts?: CoachAccount[];
  coaches?: Coach[];
  isCoachOnly?: boolean;
  coachId?: string;
  coachEmail?: string;
  coachDisplayName?: string;
  assignedLevels?: ProgramLevel[];
  honorRates?: Partial<Record<ProgramLevel, number>>;
  onRefreshData: () => Promise<void>;
}

interface CoachOption {
  value: string; // email if account, or `name::CoachName` if directory-only
  coachId: string;
  email: string;
  name: string;
  assignedLevels?: ProgramLevel[];
}

const ID_DAYS_ORDER = ['minggu', 'senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu'];

function scheduleMatchesDay(dayOfWeek: string, targetDayName: string): boolean {
  const raw = (dayOfWeek || '').toLowerCase().trim();
  const target = (targetDayName || '').toLowerCase().trim();
  if (!raw || !target) return false;
  if (raw.includes('setiap hari')) return true;
  if (raw.includes(target)) return true;

  const rangeMatch = raw.match(
    /(minggu|senin|selasa|rabu|kamis|jumat|sabtu)\s*(?:[-–—]|s\/?d\.?|sampai|hingga)\s*(minggu|senin|selasa|rabu|kamis|jumat|sabtu)/
  );
  if (rangeMatch) {
    const startIdx = ID_DAYS_ORDER.indexOf(rangeMatch[1]);
    const endIdx = ID_DAYS_ORDER.indexOf(rangeMatch[2]);
    const targetIdx = ID_DAYS_ORDER.indexOf(target);
    if (startIdx >= 0 && endIdx >= 0 && targetIdx >= 0) {
      if (startIdx <= endIdx) {
        return targetIdx >= startIdx && targetIdx <= endIdx;
      }
      return targetIdx >= startIdx || targetIdx <= endIdx;
    }
  }
  return false;
}

function slotFromStartTime(startTime: string): SessionSlot {
  const match = (startTime || '').trim().match(/^(\d{1,2})[:.]/);
  const hour = match ? parseInt(match[1], 10) : 15;
  if (hour < 12) return 'Pagi';
  if (hour < 15) return 'Siang';
  if (hour < 18) return 'Sore';
  return 'Malam';
}

function inferSlotFromSchedule(
  schedules: Schedule[],
  dateStr: string,
  level: ProgramLevel
): SessionSlot {
  if (!schedules.length || !dateStr) return 'Sore';
  const dayName = getDayNameID(dateStr);
  const dayMatches = schedules.filter((s) => scheduleMatchesDay(s.dayOfWeek, dayName));
  if (dayMatches.length === 0) return 'Sore';
  const exact = dayMatches.find((s) => s.programLevel === level);
  if (exact) return slotFromStartTime(exact.startTime);
  const allLevel = dayMatches.find((s) => s.programLevel === 'Semua Level');
  if (allLevel) return slotFromStartTime(allLevel.startTime);
  return 'Sore';
}

export function AttendanceView({
  members,
  attendance,
  schedules = [],
  coachHonors = [],
  deletionLogs = [],
  resolvedAuditSessions = [],
  memberContacts = {},
  coachAccounts = [],
  coaches = [],
  isCoachOnly = false,
  coachId,
  coachEmail,
  coachDisplayName,
  assignedLevels,
  honorRates,
  onRefreshData,
}: AttendanceViewProps) {
  const [activeTab, setActiveTab] = useState<'absensi' | 'audit'>('absensi');
  const [packageSearch, setPackageSearch] = useState('');
  const [packageQuickFilter, setPackageQuickFilter] = useState<
    'semua' | 'habis' | 'sisa1' | 'melebihi'
  >('semua');
  const inFlightRef = useRef(false);

  const auditCount = useMemo(() => {
    if (isCoachOnly) return 0;
    return buildAttendanceAuditReport({
      members,
      attendance,
      coachHonors,
      coachAccounts,
      resolvedAuditSessions,
    }).totalIssues;
  }, [isCoachOnly, members, attendance, coachHonors, coachAccounts, resolvedAuditSessions]);
  const allowedLevels = useMemo<ProgramLevel[]>(() => {
    if (isCoachOnly && assignedLevels && assignedLevels.length > 0) {
      const filtered = assignedLevels.filter((lvl) => lvl !== 'Lanjutan');
      return filtered.length > 0 ? filtered : [...PROGRAM_LEVELS];
    }
    return [...PROGRAM_LEVELS];
  }, [isCoachOnly, assignedLevels]);

  const hasRestrictedLevels = Boolean(
    isCoachOnly && assignedLevels && assignedLevels.filter((lvl) => lvl !== 'Lanjutan').length > 0
  );

  // Build coach selector options strictly UNIQUE per coach email (or normalized name if directory-only)
  const coachOptions = useMemo<CoachOption[]>(() => {
    const byKey = new Map<string, CoachOption>();
    const seenEmails = new Set<string>();
    const seenNormNames = new Set<string>();

    // Merge biodata assignedLevels by normalized name (so "Bambang Triyono" and "Bambang Triyono, S.Pd" merge)
    const bioByNormName = new Map<string, { coach: Coach; levels: ProgramLevel[] }>();
    for (const c of coaches) {
      const norm = normalizeCoachName(c.name);
      if (!norm) continue;
      const existing = bioByNormName.get(norm);
      const nextLevels = c.assignedLevels ? [...c.assignedLevels] : [];
      if (existing) {
        const merged = Array.from(new Set([...existing.levels, ...nextLevels]));
        bioByNormName.set(norm, { coach: existing.coach, levels: merged });
      } else {
        bioByNormName.set(norm, { coach: c, levels: Array.from(new Set(nextLevels)) });
      }
    }

    const resolveLevels = (
      name: string,
      accountLevels?: ProgramLevel[]
    ): ProgramLevel[] | undefined => {
      const bio = bioByNormName.get(normalizeCoachName(name));
      const merged = new Set<ProgramLevel>();
      if (bio?.levels && bio.levels.length > 0) {
        for (const lvl of bio.levels) merged.add(lvl);
      }
      if (accountLevels && accountLevels.length > 0) {
        for (const lvl of accountLevels) merged.add(lvl);
      }
      return merged.size > 0 ? Array.from(merged) : undefined;
    };

    const loggedEmail = (coachEmail || '').trim().toLowerCase();
    const loggedName = (coachDisplayName || '').trim();

    if (isCoachOnly) {
      const myName = loggedName || 'Pelatih';
      const myNorm = normalizeCoachName(myName);
      const myBio = bioByNormName.get(myNorm);
      return [
        {
          value: loggedEmail || `name::${myName}`,
          coachId:
            coachId ||
            loggedEmail ||
            myBio?.coach.id ||
            `coach_${(myNorm || 'pelatih').replace(/[^a-z0-9]+/g, '_')}`,
          email: loggedEmail,
          name: myName,
          assignedLevels: resolveLevels(myName, assignedLevels),
        },
      ];
    }

    // 1. Admin: add all coach accounts strictly unique by lowercased account email
    for (const acc of coachAccounts) {
      const cleanEmail = acc.email.trim().toLowerCase();
      if (!cleanEmail) continue;
      const normName = normalizeCoachName(acc.name);
      const mergedLevels = resolveLevels(acc.name, acc.assignedLevels);
      const existing = byKey.get(cleanEmail);
      if (existing) {
        const union = Array.from(
          new Set([...(existing.assignedLevels || []), ...(mergedLevels || [])])
        );
        existing.assignedLevels = union.length > 0 ? union : undefined;
        continue;
      }
      byKey.set(cleanEmail, {
        value: cleanEmail,
        coachId: cleanEmail === loggedEmail && coachId ? coachId : acc.id || cleanEmail,
        email: cleanEmail,
        name: acc.name,
        assignedLevels: mergedLevels,
      });
      seenEmails.add(cleanEmail);
      if (normName) seenNormNames.add(normName);
    }

    // 2. Guarantee logged-in admin appears only if not already represented by email or normalized name
    if (loggedEmail && !seenEmails.has(loggedEmail)) {
      const adminName = loggedName || 'Admin';
      const adminNorm = normalizeCoachName(adminName);
      if (!adminNorm || !seenNormNames.has(adminNorm)) {
        const matchedBio = adminNorm ? bioByNormName.get(adminNorm) : undefined;
        const opt: CoachOption = {
          value: loggedEmail,
          coachId: coachId || matchedBio?.coach.id || loggedEmail,
          email: loggedEmail,
          name: matchedBio ? matchedBio.coach.name : adminName,
          assignedLevels:
            matchedBio?.levels && matchedBio.levels.length > 0 ? matchedBio.levels : undefined,
        };
        byKey.set(loggedEmail, opt);
        seenEmails.add(loggedEmail);
        if (adminNorm) seenNormNames.add(adminNorm);
      }
    }

    // 3. Add directory-only coaches ONLY if neither email nor normalized base name already exists
    for (const [norm, entry] of bioByNormName.entries()) {
      if (seenNormNames.has(norm)) continue;
      const dirKey = `name::${norm}`;
      if (byKey.has(dirKey)) continue;
      byKey.set(dirKey, {
        value: `name::${entry.coach.name}`,
        coachId: entry.coach.id || `coach_${norm.replace(/[^a-z0-9]+/g, '_')}`,
        email: '',
        name: entry.coach.name,
        assignedLevels: entry.levels.length > 0 ? entry.levels : undefined,
      });
      seenNormNames.add(norm);
    }

    const opts = Array.from(byKey.values());
    if (opts.length === 0) {
      const fallbackName = loggedName || 'Pelatih';
      opts.push({
        value: loggedEmail || `name::${fallbackName}`,
        coachId: coachId || loggedEmail || 'pelatih',
        email: loggedEmail,
        name: fallbackName,
      });
    }
    return opts;
  }, [isCoachOnly, coachId, coachEmail, coachDisplayName, coachAccounts, coaches, assignedLevels]);

  const findMatchingCoachOption = (
    rawEmail?: string | null,
    rawName?: string | null
  ): CoachOption | undefined => {
    const cleanEmail = (rawEmail || '').trim().toLowerCase();
    if (cleanEmail) {
      const byEmail = coachOptions.find((o) => o.email === cleanEmail);
      if (byEmail) return byEmail;
    }
    const norm = normalizeCoachName(rawName);
    if (norm) {
      const byNorm = coachOptions.find((o) => normalizeCoachName(o.name) === norm);
      if (byNorm) return byNorm;
    }
    return undefined;
  };

  const defaultCoachOption = useMemo<CoachOption>(() => {
    return (
      findMatchingCoachOption(coachEmail, coachDisplayName) || coachOptions[0]
    );
  }, [coachEmail, coachDisplayName, coachOptions]);

  const getCoachOptionsForLevel = (level: ProgramLevel): CoachOption[] => {
    if (isCoachOnly) {
      return [defaultCoachOption];
    }
    const filtered = coachOptions.filter(
      (o) => o.assignedLevels && o.assignedLevels.length > 0 && o.assignedLevels.includes(level)
    );
    const list = filtered.length > 0 ? filtered : coachOptions;
    // Enforce uniqueness by email (or normalized name when no email)
    const seen = new Set<string>();
    const unique: CoachOption[] = [];
    for (const o of list) {
      const key = o.email ? `email:${o.email}` : `name:${normalizeCoachName(o.name)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(o);
    }
    return unique;
  };

  const getDefaultCoachForLevel = (level: ProgramLevel): CoachOption => {
    if (isCoachOnly) return defaultCoachOption;
    const opts = getCoachOptionsForLevel(level);
    return opts.find((o) => o.value === defaultCoachOption.value) || opts[0];
  };

  const resolveCoachOption = (val: string): CoachOption => {
    if (isCoachOnly) return defaultCoachOption;
    return coachOptions.find((o) => o.value === val) || defaultCoachOption;
  };

  // Daily Batch Attendance state
  const todayIso = new Date().toISOString().slice(0, 10);
  const [batchDate, setBatchDate] = useState(todayIso);
  const [batchLevel, setBatchLevel] = useState<ProgramLevel>(allowedLevels[0] || 'Pemula');
  const [batchSlot, setBatchSlot] = useState<SessionSlot>(() =>
    inferSlotFromSchedule(schedules, todayIso, allowedLevels[0] || 'Pemula')
  );
  const [statusMap, setStatusMap] = useState<Record<string, AttendanceStatus | ''>>({});
  const [coachValMap, setCoachValMap] = useState<Record<string, string>>({});
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});
  const [batchBusy, setBatchBusy] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');

  const [levelFilter, setLevelFilter] = useState<'Semua' | ProgramLevel>('Semua');
  const [onlyLowQuotaLogs, setOnlyLowQuotaLogs] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  // Single-record add modal state
  const [selectedMemberId, setSelectedMemberId] = useState(members[0]?.id || '');
  const [entryClassLevel, setEntryClassLevel] = useState<ProgramLevel>(allowedLevels[0] || 'Reguler');
  const [sessionDate, setSessionDate] = useState(todayIso);
  const [sessionSlot, setSessionSlot] = useState<SessionSlot>(() =>
    inferSlotFromSchedule(schedules, todayIso, allowedLevels[0] || 'Reguler')
  );
  const [status, setStatus] = useState<AttendanceStatus>('Hadir');
  const [singleCoachVal, setSingleCoachVal] = useState(defaultCoachOption.value);
  const [materialCovered, setMaterialCovered] = useState(BEGINNER_MATERIALS[0]);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  // Edit existing attendance modal state
  const [editingAtt, setEditingAtt] = useState<Attendance | null>(null);
  const [editStatus, setEditStatus] = useState<AttendanceStatus>('Hadir');
  const [editSlot, setEditSlot] = useState<SessionSlot>('Sore');
  const [editCoachVal, setEditCoachVal] = useState(defaultCoachOption.value);
  const [editNotes, setEditNotes] = useState('');
  const [editBusy, setEditBusy] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'warning';
    text: string;
  } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [reminderMember, setReminderMember] = useState<Member | null>(null);

  // Perpanjang Paket confirmation modal state
  const [renewMember, setRenewMember] = useState<Member | null>(null);
  const [renewTotal, setRenewTotal] = useState(8);
  const [renewDate, setRenewDate] = useState(new Date().toISOString().slice(0, 10));
  const [renewConfirmedPaid, setRenewConfirmedPaid] = useState(false);
  const [renewBusy, setRenewBusy] = useState(false);
  const [renewError, setRenewError] = useState<string | null>(null);

  // Koreksi Manual modal state
  const [correctMember, setCorrectMember] = useState<Member | null>(null);
  const [corrUsed, setCorrUsed] = useState(0);
  const [corrTotal, setCorrTotal] = useState(8);
  const [corrRenewedDate, setCorrRenewedDate] = useState('');
  const [corrBusy, setCorrBusy] = useState(false);
  const [corrError, setCorrError] = useState<string | null>(null);

  // Cleanup duplicate attendance modal state (admin only)
  const [cleanupModalOpen, setCleanupModalOpen] = useState(false);
  const [cleaningDuplicates, setCleaningDuplicates] = useState(false);

  // Read-only Session Card Modal (Paket Sesi)
  const [sessionCardMember, setSessionCardMember] = useState<Member | null>(null);

  useEffect(() => {
    if (!allowedLevels.includes(batchLevel) && allowedLevels.length > 0) {
      setBatchLevel(allowedLevels[0]);
    }
  }, [allowedLevels, batchLevel]);

  // Rule 4: Automatically align initial session slot with the class schedule for that day
  useEffect(() => {
    setBatchSlot(inferSlotFromSchedule(schedules, batchDate, batchLevel));
  }, [schedules, batchDate, batchLevel]);

  const scopedMembers = useMemo(
    () =>
      members.filter(
        (m) => !hasRestrictedLevels || allowedLevels.includes(m.programLevel)
      ),
    [members, hasRestrictedLevels, allowedLevels]
  );

  const batchMembers = useMemo(() => {
    const seen = new Set<string>();
    const list: Member[] = [];
    for (const m of scopedMembers) {
      if (m.programLevel === batchLevel && m.status === 'Aktif' && !seen.has(m.id)) {
        seen.add(m.id);
        list.push(m);
      }
    }
    return list;
  }, [scopedMembers, batchLevel]);

  const localDuplicateStats = useMemo(() => {
    const groups = new Map<string, number>();
    for (const a of attendance) {
      if (!a.memberId || !a.sessionDate) continue;
      const key = makeAttendanceUniqueKey(
        a.sessionDate,
        a.sessionSlot || 'Sore',
        a.programLevel,
        a.memberId
      );
      groups.set(key, (groups.get(key) || 0) + 1);
    }
    let duplicateGroups = 0;
    let extraRecords = 0;
    for (const count of groups.values()) {
      if (count > 1) {
        duplicateGroups += 1;
        extraRecords += count - 1;
      }
    }
    return { duplicateGroups, extraRecords };
  }, [attendance]);

  const findExistingForSession = (
    memberId: string,
    date: string,
    slot: SessionSlot,
    level: ProgramLevel
  ): Attendance | undefined => {
    const targetKey = makeAttendanceUniqueKey(date, slot, level, memberId);
    const matches = attendance.filter(
      (a) =>
        makeAttendanceUniqueKey(
          a.sessionDate,
          a.sessionSlot || 'Sore',
          a.programLevel,
          a.memberId
        ) === targetKey
    );
    if (matches.length === 0) return undefined;
    return matches.find((a) => a.status === 'Hadir') || matches[0];
  };

  const visibleBatchMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return batchMembers;
    return batchMembers.filter(
      (m) =>
        m.fullName.toLowerCase().includes(q) ||
        m.nickname.toLowerCase().includes(q) ||
        m.memberCode.toLowerCase().includes(q)
    );
  }, [batchMembers, memberSearch]);

  const batchCoachOptions = useMemo(
    () => getCoachOptionsForLevel(batchLevel),
    [batchLevel, isCoachOnly, coachOptions, defaultCoachOption]
  );

  const defaultBatchCoach = useMemo(
    () =>
      isCoachOnly
        ? defaultCoachOption
        : batchCoachOptions.find((o) => o.value === defaultCoachOption.value) || batchCoachOptions[0],
    [isCoachOnly, batchCoachOptions, defaultCoachOption]
  );

  const singleCoachOptions = useMemo(
    () => getCoachOptionsForLevel(entryClassLevel),
    [entryClassLevel, isCoachOnly, coachOptions, defaultCoachOption]
  );

  const editCoachOptions = useMemo(() => {
    if (!editingAtt) return coachOptions;
    const base = getCoachOptionsForLevel(editingAtt.programLevel);
    if (isCoachOnly) return base;
    // Keep existing record's coach selectable so editing doesn't silently switch coach
    const currentOpt = coachOptions.find((o) => o.value === editCoachVal);
    if (currentOpt && !base.some((o) => o.value === currentOpt.value)) {
      return [currentOpt, ...base];
    }
    return base;
  }, [editingAtt, editCoachVal, isCoachOnly, coachOptions, defaultCoachOption]);

  // Pre-fill status, coach, and notes from existing attendance on the selected date, slot & class.
  // Rule 3: Students without an existing record start UNSELECTED (''), never 'Alfa'.
  useEffect(() => {
    const nextStatus: Record<string, AttendanceStatus | ''> = {};
    const nextCoach: Record<string, string> = {};
    const nextNotes: Record<string, string> = {};

    for (const m of batchMembers) {
      const existing = findExistingForSession(m.id, batchDate, batchSlot, batchLevel);
      nextStatus[m.id] = existing ? existing.status : '';
      if (isCoachOnly) {
        nextCoach[m.id] = defaultCoachOption.value;
      } else if (existing) {
        nextCoach[m.id] = (
          findMatchingCoachOption(existing.coachEmail, existing.coachName) || defaultBatchCoach
        ).value;
      } else {
        nextCoach[m.id] = defaultBatchCoach.value;
      }
      nextNotes[m.id] = existing?.notes || '';
    }
    setStatusMap(nextStatus);
    setCoachValMap(nextCoach);
    setNoteMap(nextNotes);
  }, [batchMembers, attendance, batchDate, batchSlot, batchLevel, coachOptions, defaultCoachOption, defaultBatchCoach, isCoachOnly]);

  const selectedMember = useMemo(
    () =>
      scopedMembers.find((m) => m.id === selectedMemberId) ||
      scopedMembers[0] ||
      null,
    [scopedMembers, selectedMemberId]
  );

  const memberById = useMemo(() => {
    const map = new Map<string, Member>();
    for (const m of members) map.set(m.id, m);
    return map;
  }, [members]);

  const packageMembers = useMemo(
    () => scopedMembers.filter((m) => m.sessionQuota > 0 && m.status === 'Aktif'),
    [scopedMembers]
  );

  const memberSessionSummaryMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeMemberSessionSummary>>();
    for (const m of members) {
      map.set(m.id, computeMemberSessionSummary(m, attendance));
    }
    return map;
  }, [members, attendance]);

  const getMemberSummary = (m: Member) =>
    memberSessionSummaryMap.get(m.id) || computeMemberSessionSummary(m, attendance);

  const lowQuotaMembersCount = useMemo(
    () => packageMembers.filter((m) => getMemberSummary(m).remaining <= 2).length,
    [packageMembers, memberSessionSummaryMap]
  );

  // Map memberId -> set of lowercased coach names (from profile + attendance history) for search
  const memberCoachSearchMap = useMemo(() => {
    const map = new Map<string, string>();
    const sets = new Map<string, Set<string>>();
    for (const m of members) {
      const s = new Set<string>();
      if (m.coachName) s.add(m.coachName.toLowerCase());
      sets.set(m.id, s);
    }
    for (const a of attendance) {
      if (!a.memberId || !a.coachName) continue;
      const s = sets.get(a.memberId);
      if (s) s.add(a.coachName.toLowerCase());
    }
    for (const [id, s] of sets.entries()) {
      map.set(id, Array.from(s).join(' '));
    }
    return map;
  }, [members, attendance]);

  const packageFilterCounts = useMemo(() => {
    let habis = 0;
    let sisa1 = 0;
    let melebihi = 0;
    for (const m of packageMembers) {
      const summary = getMemberSummary(m);
      if (summary.remaining === 0) habis += 1;
      if (summary.remaining === 1) sisa1 += 1;
      if (summary.usedCount > summary.totalQuota) melebihi += 1;
    }
    return { habis, sisa1, melebihi };
  }, [packageMembers, memberSessionSummaryMap]);

  const filteredPackageMembers = useMemo(() => {
    const q = packageSearch.trim().toLowerCase();
    return packageMembers.filter((m) => {
      const summary = getMemberSummary(m);
      if (packageQuickFilter === 'habis' && summary.remaining !== 0) return false;
      if (packageQuickFilter === 'sisa1' && summary.remaining !== 1) return false;
      if (packageQuickFilter === 'melebihi' && summary.usedCount <= summary.totalQuota) return false;
      if (!q) return true;
      const coachesText = memberCoachSearchMap.get(m.id) || '';
      return (
        m.fullName.toLowerCase().includes(q) ||
        (m.nickname || '').toLowerCase().includes(q) ||
        m.memberCode.toLowerCase().includes(q) ||
        m.programLevel.toLowerCase().includes(q) ||
        coachesText.includes(q)
      );
    });
  }, [packageMembers, packageSearch, packageQuickFilter, memberSessionSummaryMap, memberCoachSearchMap]);

  const getRemainingForAttendance = (att: Attendance): number | null => {
    const m = memberById.get(att.memberId);
    if (m && m.sessionQuota > 0) {
      return getMemberSummary(m).remaining;
    }
    if (att.totalSessions > 0) {
      return Math.max(0, att.totalSessions - att.sessionNumber);
    }
    return null;
  };

  const filteredLogs = useMemo(
    () =>
      attendance.filter((a) => {
        const id = resolveMemberIdentity(memberById, a);
        if (hasRestrictedLevels && !allowedLevels.includes(id.programLevel)) return false;
        if (levelFilter !== 'Semua' && id.programLevel !== levelFilter) return false;
        if (onlyLowQuotaLogs) {
          const rem = getRemainingForAttendance(a);
          return rem !== null && rem <= 2;
        }
        return true;
      }),
    [attendance, levelFilter, hasRestrictedLevels, allowedLevels, onlyLowQuotaLogs, memberById]
  );

  const presentCount = batchMembers.filter((m) => statusMap[m.id] === 'Hadir').length;
  const selectedBatchCount = batchMembers.filter((m) => Boolean(statusMap[m.id])).length;
  const activeScheme = getHonorSchemeForLevel(batchLevel);
  const activeRate = honorRates?.[batchLevel] ?? DEFAULT_HONOR_RATES[batchLevel] ?? 0;

  const fallbackCoachAccount =
    isCoachOnly && coachEmail
      ? {
          email: coachEmail.trim().toLowerCase(),
          name: coachDisplayName || 'Pelatih',
          honorRates,
        }
      : undefined;

  const handleSaveBatch = async () => {
    if (batchBusy || inFlightRef.current || batchMembers.length === 0) return;
    // Rule 3: Only save students whose status was explicitly selected (or marked Alpa via button)
    const selectedMembers = batchMembers.filter((m) => Boolean(statusMap[m.id]));
    if (selectedMembers.length === 0) {
      setFeedback({
        type: 'warning',
        text: 'Belum ada siswa yang dipilih. Pilih status Hadir/Izin/Sakit/Alpa pada siswa yang akan dicatat terlebih dahulu.',
      });
      return;
    }
    inFlightRef.current = true;
    setBatchBusy(true);
    setFeedback(null);
    try {
      const entries = selectedMembers.map((m) => {
        const chosen = resolveCoachOption(coachValMap[m.id] || defaultBatchCoach.value);
        const existing = findExistingForSession(m.id, batchDate, batchSlot, batchLevel);
        return {
          member: m,
          status: statusMap[m.id] as AttendanceStatus,
          coachId: chosen.coachId || (isCoachOnly ? coachId : undefined),
          coachEmail: chosen.email,
          coachName: chosen.name,
          notes: noteMap[m.id] || '',
          existingDocId: existing?.id,
        };
      });

      const res = await saveBatchAttendanceAtomic({
        sessionDate: batchDate,
        sessionSlot: batchSlot,
        programLevel: batchLevel,
        entries,
        allAttendance: attendance,
        coachAccounts,
        fallbackCoachAccount,
        isAdmin: !isCoachOnly,
        filterCoachEmail: isCoachOnly && coachEmail ? coachEmail.trim().toLowerCase() : undefined,
      });

      const presentProofs = res.proofs.filter((p) => p.status === 'Hadir');
      const proofLines = presentProofs
        .slice(0, 4)
        .map((p) => {
          const countTxt = p.sessionQuota > 0 ? `${p.sessionUsed} dari ${p.sessionQuota}` : 'bulanan';
          const honorTxt = p.honorAmount > 0 ? `, honor ${p.coachName} masuk (${formatRupiah(p.honorAmount)})` : '';
          return `${p.memberName} (${countTxt}${honorTxt})`;
        })
        .join('; ');
      const extraProof = presentProofs.length > 4 ? ` +${presentProofs.length - 4} lainnya` : '';

      let quotaNote = '';
      if (res.newlyDeductedCount > 0) {
        quotaNote += ` Sisa pertemuan berkurang 1 untuk ${res.newlyDeductedCount} peserta paket.`;
      } else if (res.refundedCount > 0) {
        quotaNote += ` Sisa pertemuan dikembalikan +1 untuk ${res.refundedCount} peserta paket.`;
      } else if (res.presentCount > 0) {
        quotaNote += ' Sisa pertemuan tidak dikurangi dua kali.';
      }
      if (res.lockedHonors > 0) {
        quotaNote += ' Sebagian honor sesi sudah dibayar sehingga tidak diubah.';
      }

      if (res.duplicateWarnings.length > 0) {
        setFeedback({
          type: 'warning',
          text: `Tersimpan & terkonfirmasi server (${res.presentCount} hadir dari ${res.savedCount} catatan). Peringatan duplikat: ${res.duplicateWarnings.join(' · ')}.${proofLines ? ` Bukti: ${proofLines}${extraProof}.` : ''}${quotaNote}`,
        });
      } else {
        setFeedback({
          type: 'success',
          text: `Tersimpan & terkonfirmasi server! Kelas ${batchLevel} (${getDayNameID(batchDate)}, ${formatDateID(batchDate)} · Sesi ${batchSlot}): ${res.presentCount} hadir dari ${res.savedCount} catatan.${proofLines ? ` Bukti: ${proofLines}${extraProof}.` : ''}${quotaNote}`,
        });
      }
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: `Gagal menyimpan, coba lagi. (${formatFriendlyError(err, 'Data absensi & honor belum tersimpan di server')})`,
      });
    } finally {
      inFlightRef.current = false;
      setBatchBusy(false);
    }
  };

  const handleToggleAllStatus = (st: AttendanceStatus | '') => {
    const next: Record<string, AttendanceStatus | ''> = {};
    for (const m of batchMembers) {
      next[m.id] = st;
    }
    setStatusMap(next);
  };

  const handleOpenAdd = (memberId?: string) => {
    const target = memberId || scopedMembers[0]?.id || '';
    setSelectedMemberId(target);
    const found = scopedMembers.find((m) => m.id === target);
    const targetLevel =
      found && found.programLevel !== 'Lanjutan' ? found.programLevel : batchLevel;
    setEntryClassLevel(targetLevel);
    const nextIdx = found ? found.sessionUsed % BEGINNER_MATERIALS.length : 0;
    setMaterialCovered(
      found && isPackageLevel(found.programLevel)
        ? BEGINNER_MATERIALS[nextIdx]
        : 'Program Daya Tahan & Teknik Renang'
    );
    setSessionDate(batchDate);
    setSessionSlot(inferSlotFromSchedule(schedules, batchDate, targetLevel));
    setStatus('Hadir');
    setSingleCoachVal(getDefaultCoachForLevel(targetLevel).value);
    setNotes('');
    setModalError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || inFlightRef.current || !selectedMember) return;
    inFlightRef.current = true;
    setBusy(true);
    setModalError(null);
    setFeedback(null);
    try {
      const chosen = resolveCoachOption(singleCoachVal);
      const targetLevel = entryClassLevel || selectedMember.programLevel;
      const existingSameSession = findExistingForSession(
        selectedMember.id,
        sessionDate,
        sessionSlot,
        targetLevel
      );

      const proof = await saveSingleAttendanceAtomic({
        member: selectedMember,
        programLevel: targetLevel,
        sessionDate,
        sessionSlot,
        status,
        coachId: chosen.coachId || (isCoachOnly ? coachId : undefined),
        coachEmail: chosen.email,
        coachName: chosen.name,
        materialCovered,
        notes,
        coachAccounts,
        fallbackCoachAccount,
        isAdmin: !isCoachOnly,
        allowUpdateExistingId: existingSameSession?.id,
      });

      setModalOpen(false);
      const honorTxt =
        proof.status === 'Hadir' && proof.honorAmount > 0
          ? `, honor ${proof.coachName} masuk (${formatRupiah(proof.honorAmount)})`
          : proof.honorLocked
            ? ' (honor sesi sudah dibayar sehingga tidak diubah)'
            : '';
      if (proof.sessionQuota > 0) {
        const remAfter = Math.max(0, proof.sessionQuota - proof.sessionUsed);
        const dupInfo = proof.delta === 0 ? ' (tanpa mengurangi dua kali)' : '';
        setFeedback({
          type: 'success',
          text: `Tersimpan & terkonfirmasi server: ${proof.memberName} tercatat pertemuan ${proof.sessionUsed} dari ${proof.sessionQuota} (sisa ${remAfter})${honorTxt}${dupInfo}.`,
        });
      } else {
        setFeedback({
          type: 'success',
          text: `Tersimpan & terkonfirmasi server: ${proof.memberName} tercatat ${proof.status === 'Alfa' ? 'Alpa' : proof.status} (${formatDateID(proof.sessionDate)} · Sesi ${proof.sessionSlot})${honorTxt}.`,
        });
      }
      await onRefreshData();
    } catch (err) {
      if (err instanceof DuplicateAttendanceError) {
        setModalError(err.message);
      } else {
        const msg = `Gagal menyimpan, coba lagi. (${formatFriendlyError(err, 'Data absensi & honor belum tersimpan di server')})`;
        setModalError(msg);
        setFeedback({ type: 'error', text: msg });
      }
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  };

  const openEdit = (att: Attendance) => {
    setEditingAtt(att);
    setEditStatus(att.status);
    setEditSlot(att.sessionSlot || 'Sore');
    if (isCoachOnly) {
      setEditCoachVal(defaultCoachOption.value);
    } else {
      setEditCoachVal(
        (
          findMatchingCoachOption(att.coachEmail, att.coachName) ||
          getDefaultCoachForLevel(att.programLevel)
        ).value
      );
    }
    setEditNotes(att.notes || '');
    setEditError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAtt || inFlightRef.current) return;
    inFlightRef.current = true;
    setEditBusy(true);
    setEditError(null);
    setFeedback(null);
    try {
      const chosen = resolveCoachOption(editCoachVal);
      const member = members.find((m) => m.id === editingAtt.memberId);
      if (!member) {
        throw new Error('Data siswa tidak ditemukan.');
      }

      const proof = await saveSingleAttendanceAtomic({
        member,
        programLevel: editingAtt.programLevel,
        sessionDate: editingAtt.sessionDate,
        sessionSlot: editSlot,
        status: editStatus,
        coachId: chosen.coachId || editingAtt.coachId || (isCoachOnly ? coachId : undefined),
        coachEmail: chosen.email,
        coachName: chosen.name,
        materialCovered: editingAtt.materialCovered || '',
        notes: editNotes,
        coachAccounts,
        fallbackCoachAccount,
        isAdmin: !isCoachOnly,
        allowUpdateExistingId: editingAtt.id,
      });

      setEditingAtt(null);
      const honorTxt =
        proof.status === 'Hadir' && proof.honorAmount > 0
          ? `, honor ${proof.coachName} (${formatRupiah(proof.honorAmount)})`
          : '';
      const editQuotaMsg =
        proof.sessionQuota > 0
          ? ` Pertemuan menjadi ${proof.sessionUsed} dari ${proof.sessionQuota} (sisa ${Math.max(0, proof.sessionQuota - proof.sessionUsed)}).`
          : '';
      const updatedName = resolveMemberIdentity(memberById, editingAtt).memberName;
      setFeedback({
        type: 'success',
        text: `Tersimpan & terkonfirmasi server (${updatedName} · ${formatDateID(editingAtt.sessionDate)}).${editQuotaMsg}${honorTxt}`,
      });
      await onRefreshData();
    } catch (err) {
      if (err instanceof DuplicateAttendanceError) {
        setEditError(err.message);
      } else {
        const msg = `Gagal menyimpan, coba lagi. (${formatFriendlyError(err, 'Gagal memperbarui absensi')})`;
        setEditError(msg);
        setFeedback({ type: 'error', text: msg });
      }
    } finally {
      inFlightRef.current = false;
      setEditBusy(false);
    }
  };

  const openRenewModal = (m: Member) => {
    setRenewMember(m);
    setRenewTotal(getDefaultPackageQuota(m.programLevel));
    setRenewDate(new Date().toISOString().slice(0, 10));
    setRenewConfirmedPaid(false);
    setRenewError(null);
  };

  const handleConfirmRenew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewMember) return;
    if (!renewConfirmedPaid) {
      setRenewError('Centang konfirmasi bahwa peserta sudah membayar perpanjangan paket.');
      return;
    }
    const cleanTotal = Math.max(1, Math.min(1000, Math.round(Number(renewTotal) || 0)));
    if (cleanTotal < 1) {
      setRenewError('Total pertemuan paket baru minimal 1.');
      return;
    }
    if (!renewDate) {
      setRenewError('Pilih tanggal perpanjangan paket.');
      return;
    }
    setRenewBusy(true);
    setRenewError(null);
    setFeedback(null);
    try {
      await renewMemberPackage(renewMember.id, cleanTotal, renewDate);
      setFeedback({
        type: 'success',
        text: `Paket ${renewMember.fullName} berhasil diperpanjang (${formatDateID(renewDate)}). Dimulai dari awal: terpakai 0 dari ${cleanTotal}, sisa ${cleanTotal}.`,
      });
      setRenewMember(null);
      await onRefreshData();
    } catch (err) {
      setRenewError(formatFriendlyError(err, 'Gagal memperpanjang paket'));
    } finally {
      setRenewBusy(false);
    }
  };

  const openCorrectModal = (m: Member) => {
    setCorrectMember(m);
    const summary = getMemberSummary(m);
    setCorrUsed(summary.usedCount);
    setCorrTotal(Math.max(0, m.sessionQuota));
    setCorrRenewedDate(m.packageRenewedDate || '');
    setCorrError(null);
  };

  const handleSaveCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctMember) return;
    const cleanTotal = Math.max(0, Math.min(1000, Math.round(Number(corrTotal) || 0)));
    const cleanUsed = Math.max(0, Math.min(1000, Math.round(Number(corrUsed) || 0)));
    setCorrBusy(true);
    setCorrError(null);
    setFeedback(null);
    try {
      await correctMemberSessionQuota(correctMember.id, {
        sessionUsed: cleanUsed,
        sessionQuota: cleanTotal,
        packageRenewedDate: corrRenewedDate,
      });
      const remAfter = Math.max(0, cleanTotal - cleanUsed);
      setFeedback({
        type: 'success',
        text: `Koreksi manual ${correctMember.fullName} disimpan: terpakai ${cleanUsed} dari ${cleanTotal}, sisa ${remAfter}.`,
      });
      setCorrectMember(null);
      await onRefreshData();
    } catch (err) {
      setCorrError(formatFriendlyError(err, 'Gagal menyimpan koreksi manual'));
    } finally {
      setCorrBusy(false);
    }
  };

  const handleDelete = async (att: Attendance) => {
    const resolved = resolveMemberIdentity(memberById, att);
    if (!confirm(`Hapus catatan absensi ${resolved.memberName} (${formatDateID(att.sessionDate)})?`)) return;
    try {
      const member = members.find((m) => m.id === att.memberId);
      await deleteAttendanceRecord(att.id, { existing: att, member });
      await syncCoachHonorsForDate({
        sessionDate: att.sessionDate,
        coachAccounts,
        isAdmin: true,
      });
      setFeedback({
        type: 'success',
        text: `Absensi ${resolved.memberName} dihapus & honor otomatis diperbarui.`,
      });
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatFriendlyError(err, 'Gagal menghapus absensi'),
      });
    }
  };

  const handleCleanupDuplicates = async () => {
    setCleaningDuplicates(true);
    setFeedback(null);
    try {
      const res = await cleanupDuplicateAttendanceRecords({ coachAccounts });
      setCleanupModalOpen(false);
      if (res.deletedCount === 0) {
        setFeedback({
          type: 'success',
          text: `Pemeriksaan selesai (${res.scannedCount} catatan absensi). Tidak ditemukan data duplikat.`,
        });
      } else {
        setFeedback({
          type: 'success',
          text: `Pembersihan selesai: ${res.deletedCount} record duplikat dihapus dari ${res.duplicateGroups} sesi (tersisa 1 record per atlet/tanggal/sesi/kelas), ${res.adjustedMembers} kuota disesuaikan, dan ${res.syncedHonors} sesi honor dihitung ulang. Data non-duplikat tetap aman.`,
        });
      }
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatFriendlyError(err, 'Gagal membersihkan data duplikat'),
      });
    } finally {
      setCleaningDuplicates(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {isCoachOnly ? 'Absensi Harian & Sesi' : 'Absensi Peserta'}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {hasRestrictedLevels
              ? `Pelatih: ${defaultCoachOption.name} · Kelas yang Anda pegang: ${allowedLevels.join(', ')}.`
              : isCoachOnly
                ? `Pelatih login: ${defaultCoachOption.name}. Setiap absensi otomatis terhubung ke akun Anda.`
                : 'Pantau kehadiran peserta, coach pengajar (nama & ID), dan sisa pertemuan paket secara otomatis.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!isCoachOnly && (
            <>
              <button
                type="button"
                disabled={cleaningDuplicates}
                onClick={() => setCleanupModalOpen(true)}
                className={
                  localDuplicateStats.extraRecords > 0
                    ? 'inline-flex items-center gap-2 px-3.5 py-2 text-xs font-bold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg cursor-pointer transition-colors'
                    : secondaryBtnClass
                }
              >
                <Trash2 className="w-4 h-4" />
                {localDuplicateStats.extraRecords > 0
                  ? `Bersihkan Duplikat (${localDuplicateStats.extraRecords})`
                  : 'Bersihkan Duplikat'}
              </button>
              <button
                type="button"
                onClick={() => exportAttendanceCsv(filteredLogs, memberById)}
                disabled={filteredLogs.length === 0}
                className={secondaryBtnClass}
              >
                <Download className="w-4 h-4" />
                Export Excel/CSV
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => handleOpenAdd()}
            disabled={scopedMembers.length === 0}
            className={secondaryBtnClass}
          >
            <Plus className="w-4 h-4" />
            Catat Satuan / Materi
          </button>
        </div>
      </div>

      {!isCoachOnly && (
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit">
          <button
            type="button"
            onClick={() => setActiveTab('absensi')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              activeTab === 'absensi'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Absensi &amp; Kuota
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              activeTab === 'audit'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {auditCount > 0 && <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />}
            <span>Audit Bermasalah ({auditCount})</span>
          </button>
        </div>
      )}

      {!isCoachOnly && activeTab === 'audit' ? (
        <AttendanceAuditPanel
          members={members}
          attendance={attendance}
          coachHonors={coachHonors}
          coachAccounts={coachAccounts}
          deletionLogs={deletionLogs}
          resolvedAuditSessions={resolvedAuditSessions}
          actorEmail={coachEmail || ''}
          actorName={coachDisplayName || 'Admin'}
          onOpenSessionCard={(m) => setSessionCardMember(m)}
          onRefreshData={onRefreshData}
        />
      ) : (
        <>
      {feedback && (
        <div
          role="status"
          className={`p-3 border rounded-lg text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : feedback.type === 'warning'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Simple Daily Batch Attendance Card */}
      <section className="bg-white border border-sky-200 rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-sky-700" />
              <h2 className="text-base font-bold text-slate-900">Absensi Harian Cepat</h2>
            </div>
            <p className="text-xs text-slate-500">
              {getDayNameID(batchDate)}, {formatDateID(batchDate)} · Sesi {batchSlot}
              {activeRate > 0 && (
                <span className="ml-1 font-semibold text-sky-700">
                  · Tarif {batchLevel}: {formatRupiah(activeRate)}{' '}
                  {activeScheme === 'per_atlet' ? '/ atlet hadir' : '/ sesi'}
                </span>
              )}
              {FLAT_COMBINED_ATHLETE_LEVELS.includes(batchLevel) && (
                <span className="ml-1 text-slate-500">
                  (Atlet &amp; Pra-Atlet gabungan di sesi sama = dihitung 1x)
                </span>
              )}
            </p>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:items-end gap-3">
            <div>
              <FieldLabel>Tanggal</FieldLabel>
              <input
                type="date"
                value={batchDate}
                onChange={(e) => setBatchDate(e.target.value)}
                className={`${inputClass} py-1.5 text-xs`}
              />
            </div>
            <div>
              <FieldLabel>Sesi</FieldLabel>
              <select
                value={batchSlot}
                onChange={(e) => setBatchSlot(e.target.value as SessionSlot)}
                className={`${inputClass} py-1.5 text-xs`}
              >
                {SESSION_SLOTS.map((sl) => (
                  <option key={sl} value={sl}>
                    {sl}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <FieldLabel>Kelas</FieldLabel>
              <select
                value={batchLevel}
                onChange={(e) => setBatchLevel(e.target.value as ProgramLevel)}
                className={`${inputClass} py-1.5 text-xs`}
              >
                {allowedLevels.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {isCoachOnly && !hasRestrictedLevels && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
            Kelas pegangan Anda belum diatur oleh admin. Hubungi admin Bina Aquatik SC agar tarif dan kelas tampil sesuai penugasan.
          </div>
        )}

        {batchMembers.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
            Belum ada anggota aktif di kelas <strong>{batchLevel}</strong>.
          </div>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Cari nama anak..."
                  aria-label="Cari nama anak di absensi"
                  className="w-full pl-9 pr-8 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-sky-500/30 focus:border-sky-600"
                />
                {memberSearch && (
                  <button
                    type="button"
                    onClick={() => setMemberSearch('')}
                    aria-label="Hapus pencarian"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
                <span className="font-semibold text-slate-700 tabular-nums">
                  Hadir: <span className="text-emerald-700">{presentCount}</span> · Dipilih:{' '}
                  <span className="text-sky-700">{selectedBatchCount}</span> / {batchMembers.length} anak
                  {memberSearch.trim() ? ` (tampil ${visibleBatchMembers.length})` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => handleToggleAllStatus('Hadir')}
                  className="px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md cursor-pointer"
                >
                  Semua Hadir
                </button>
                {!isCoachOnly && (
                  <button
                    type="button"
                    onClick={() => handleToggleAllStatus('Alfa')}
                    className="px-2.5 py-1 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-md cursor-pointer"
                  >
                    Tandai Semua Alpa
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleToggleAllStatus('')}
                  className="px-2.5 py-1 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                >
                  Kosongkan
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {visibleBatchMembers.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 bg-white">
                  Tidak ada nama anak yang cocok dengan &ldquo;{memberSearch.trim()}&rdquo;. Centangan yang sudah dipilih tetap tersimpan.
                </div>
              ) : (
                visibleBatchMembers.map((m) => {
                const st = statusMap[m.id] || '';
                const isPresent = st === 'Hadir';
                const rem = m.sessionQuota > 0 ? getMemberSummary(m).remaining : null;
                const rowCoachVal = isCoachOnly
                  ? defaultCoachOption.value
                  : coachValMap[m.id] || defaultBatchCoach.value;
                const rowCoachOpts =
                  !isCoachOnly && !batchCoachOptions.some((o) => o.value === rowCoachVal)
                    ? [
                        ...(coachOptions.find((o) => o.value === rowCoachVal)
                          ? [coachOptions.find((o) => o.value === rowCoachVal)!]
                          : []),
                        ...batchCoachOptions,
                      ]
                    : batchCoachOptions;
                return (
                  <div
                    key={m.id}
                    className={`p-3 sm:px-4 grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center transition-colors ${
                      isPresent ? 'bg-emerald-50/50' : 'bg-white'
                    }`}
                  >
                    <label className="lg:col-span-4 flex items-center gap-3 cursor-pointer select-none min-w-0">
                      <input
                        type="checkbox"
                        checked={isPresent}
                        onChange={(e) =>
                          setStatusMap((prev) => ({
                            ...prev,
                            [m.id]: e.target.checked ? 'Hadir' : '',
                          }))
                        }
                        className="w-5 h-5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {m.fullName}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-slate-500 tabular-nums">
                          {st ? (
                            <span className={`font-semibold ${statusTextColor(st)}`}>
                              {st === 'Alfa' ? 'Tidak Hadir' : st}
                            </span>
                          ) : (
                            <span className="font-medium text-slate-400">Belum dipilih</span>
                          )}
                          {rem !== null ? (
                            rem <= 2 ? (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300 text-[10px] font-bold">
                                Sisa {rem} sesi{rem === 0 ? ' · Habis' : ' · Perpanjang'}
                              </span>
                            ) : (
                              <span className="text-sky-700 font-medium">
                                · Sisa {rem} sesi
                              </span>
                            )
                          ) : (
                            <span className="text-slate-400">· Bulanan</span>
                          )}
                        </div>
                      </div>
                    </label>

                    <div className="lg:col-span-2">
                      <select
                        value={st}
                        aria-label={`Status ${m.fullName}`}
                        onChange={(e) =>
                          setStatusMap((prev) => ({
                            ...prev,
                            [m.id]: e.target.value as AttendanceStatus | '',
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-600"
                      >
                        <option value="">— Pilih status —</option>
                        {ATTENDANCE_STATUSES.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt === 'Alfa' ? 'Alpa' : opt}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="lg:col-span-3">
                      <select
                        value={rowCoachVal}
                        disabled={isCoachOnly}
                        aria-label={`Coach pengajar ${m.fullName}`}
                        onChange={(e) =>
                          setCoachValMap((prev) => ({
                            ...prev,
                            [m.id]: e.target.value,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-600 disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed"
                      >
                        {rowCoachOpts.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="lg:col-span-3">
                      <input
                        type="text"
                        value={noteMap[m.id] || ''}
                        onChange={(e) =>
                          setNoteMap((prev) => ({ ...prev, [m.id]: e.target.value }))
                        }
                        placeholder="Catatan (opsional)"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-600"
                      />
                    </div>
                  </div>
                );
              })
              )}
            </div>

            {feedback && (
              <div
                role="status"
                className={`p-3 border rounded-lg text-xs font-medium ${
                  feedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : feedback.type === 'warning'
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                {feedback.text}
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <p className="text-[11px] text-slate-500">
                Hanya siswa yang statusnya dipilih yang disimpan (belum dipilih tidak dicatat sebagai Alpa). Hanya <strong>Hadir</strong> yang dihitung honor &amp; memotong paket.
              </p>
              <button
                type="button"
                disabled={batchBusy}
                onClick={handleSaveBatch}
                className={`${primaryBtnClass} shrink-0`}
              >
                <Save className="w-4 h-4" />
                {batchBusy ? 'Menyimpan...' : 'Simpan Absensi Harian'}
              </button>
            </div>
          </>
        )}
      </section>

      {/* Package Session Quota Grid */}
      {packageMembers.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">Pemantauan Kuota Paket Pertemuan</h2>
              <p className="text-xs text-slate-500">Klik kartu siswa untuk membuka kotak catatan pertemuan lengkap.</p>
            </div>
            {lowQuotaMembersCount > 0 && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-rose-100 text-rose-800 border border-rose-300 text-xs font-semibold">
                {lowQuotaMembersCount} peserta perlu perpanjang (sisa ≤ 2)
              </span>
            )}
          </div>
          {/* Search & Quick Filter Bar for Package Session Quota Grid */}
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={packageSearch}
                  onChange={(e) => setPackageSearch(e.target.value)}
                  placeholder="Cari nama siswa, kode (mis. BA-2026-105), kelas, atau nama pelatih..."
                  aria-label="Cari siswa di Pemantauan Kuota Paket Pertemuan"
                  className="w-full pl-9 pr-9 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-sky-500/30 focus:border-sky-600"
                />
                {packageSearch && (
                  <button
                    type="button"
                    onClick={() => setPackageSearch('')}
                    aria-label="Hapus pencarian"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              {(packageSearch.trim() !== '' || packageQuickFilter !== 'semua') && (
                <button
                  type="button"
                  onClick={() => {
                    setPackageSearch('');
                    setPackageQuickFilter('semua');
                  }}
                  className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  Hapus pencarian
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'semua' as const, label: `Semua (${packageMembers.length})` },
                  { id: 'habis' as const, label: `Paket Habis (${packageFilterCounts.habis})` },
                  { id: 'sisa1' as const, label: `Sisa 1 (${packageFilterCounts.sisa1})` },
                  {
                    id: 'melebihi' as const,
                    label: `Terpakai Melebihi Paket (${packageFilterCounts.melebihi})`,
                  },
                ].map((opt) => {
                  const active = packageQuickFilter === opt.id;
                  const isAlertOpt = opt.id === 'melebihi' && packageFilterCounts.melebihi > 0;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPackageQuickFilter(opt.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? opt.id === 'melebihi'
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-sky-600 text-white border-sky-600'
                          : isAlertOpt
                            ? 'bg-rose-50 text-rose-800 border-rose-300 hover:bg-rose-100'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-slate-500 font-medium tabular-nums">
                Menampilkan <strong className="text-slate-800">{filteredPackageMembers.length}</strong> dari{' '}
                <strong className="text-slate-800">{packageMembers.length}</strong> siswa
              </p>
            </div>
          </div>

          {filteredPackageMembers.length === 0 ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-xl p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-700">
                Tidak ada siswa yang cocok dengan pencarian atau saringan ini.
              </p>
              <button
                type="button"
                onClick={() => {
                  setPackageSearch('');
                  setPackageQuickFilter('semua');
                }}
                className="inline-flex items-center px-3 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg cursor-pointer"
              >
                Hapus pencarian
              </button>
            </div>
          ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredPackageMembers.map((m) => {
              const summary = getMemberSummary(m);
              const rem = summary.remaining;
              const isLow = rem <= 2;
              const pct = summary.totalQuota > 0 ? Math.min(100, Math.round((summary.usedCount / summary.totalQuota) * 100)) : 0;
              return (
                <div
                  key={m.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSessionCardMember(m)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSessionCardMember(m);
                    }
                  }}
                  className={`rounded-xl p-4 space-y-3 border transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-sky-500/40 ${
                    isLow
                      ? 'bg-rose-50/40 border-rose-300 hover:border-rose-400 hover:shadow-sm'
                      : 'bg-white border-slate-200 hover:border-sky-300 hover:shadow-sm'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500">
                        <span className="font-mono">{m.memberCode}</span> ·{' '}
                        <span className={`font-semibold ${levelTextColor(m.programLevel)}`}>
                          {m.programLevel}
                        </span>
                      </p>
                      <h3 className="text-sm font-bold text-slate-900 mt-0.5 truncate">{m.fullName}</h3>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-xs font-mono font-bold tabular-nums shrink-0 ${
                        isLow
                          ? 'bg-rose-100 text-rose-800 border border-rose-300'
                          : 'bg-sky-50 text-sky-700 border border-sky-200'
                      }`}
                    >
                      {rem === 0 ? `Habis ${summary.totalQuota}/${summary.totalQuota}` : `Sisa ${rem}`}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${isLow ? 'bg-rose-600' : 'bg-sky-600'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="text-xs text-slate-600 tabular-nums">
                      Terpakai {summary.usedCount} dari {summary.totalQuota} pertemuan
                      {isLow && (
                        <span className="ml-1.5 font-semibold text-rose-700">
                          · {rem === 0 ? 'Paket habis!' : 'Perlu perpanjang'}
                        </span>
                      )}
                    </p>
                    {m.packageRenewedDate && (
                      <p className="text-[11px] text-slate-500">
                        Perpanjangan terakhir: {formatDateID(m.packageRenewedDate)}
                      </p>
                    )}
                    <p className="text-[11px] font-medium text-sky-700">
                      Lihat catatan pertemuan →
                    </p>
                  </div>
                  <div
                    className="flex flex-wrap items-center gap-2 pt-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenAdd(m.id)}
                      className="flex-1 min-w-[100px] px-3 py-1.5 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors cursor-pointer"
                    >
                      Catat Hadir
                    </button>
                    {!isCoachOnly && (
                      <button
                        type="button"
                        onClick={() => openRenewModal(m)}
                        title="Mulai paket baru dari 0 setelah peserta bayar"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-200 hover:bg-sky-100 rounded-lg transition-colors cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Perpanjang Paket
                      </button>
                    )}
                    {!isCoachOnly && (
                      <button
                        type="button"
                        onClick={() => openCorrectModal(m)}
                        title="Koreksi manual terpakai, total, dan sisa pertemuan"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Koreksi Manual
                      </button>
                    )}
                    {!isCoachOnly && isLow && (
                      <button
                        type="button"
                        onClick={() => (rem === 0 ? setSessionCardMember(m) : setReminderMember(m))}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        {rem === 0 ? 'Buka Kartu & Kirim ke WA' : 'Kirim Pengingat WA'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          )}
        </section>
      )}

      {/* Attendance Log Table */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">Riwayat Pertemuan &amp; Kehadiran</h2>
          <div className="flex flex-wrap items-center gap-2">
            {packageMembers.length > 0 && (
              <button
                type="button"
                onClick={() => setOnlyLowQuotaLogs((v) => !v)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  onlyLowQuotaLogs
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
                }`}
              >
                Sisa ≤ 2 Sesi
              </button>
            )}
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              {(['Semua', ...allowedLevels] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setLevelFilter(lvl)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    levelFilter === lvl
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <EmptyState
            icon={<CalendarCheck className="w-5 h-5" />}
            title="Belum Ada Catatan Absensi"
            description="Mulai centang kehadiran harian di atas agar orang tua dan perhitungan honor serta rapot 3 bulan terisi otomatis."
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="text-left font-semibold px-4 py-3">Tanggal &amp; Sesi</th>
                    <th className="text-left font-semibold px-4 py-3">Perenang</th>
                    <th className="text-left font-semibold px-4 py-3">Pelatih</th>
                    <th className="text-left font-semibold px-4 py-3">Pertemuan</th>
                    <th className="text-left font-semibold px-4 py-3">Sisa Pertemuan</th>
                    <th className="text-left font-semibold px-4 py-3">Materi / Catatan</th>
                    <th className="text-left font-semibold px-4 py-3">Status</th>
                    <th className="text-right font-semibold px-4 py-3">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLogs.map((att) => {
                    const id = resolveMemberIdentity(memberById, att);
                    const rem = getRemainingForAttendance(att);
                    const isLow = rem !== null && rem <= 2;
                    return (
                    <tr key={att.id} className={isLow ? 'bg-rose-50/30 hover:bg-rose-50/60' : 'hover:bg-slate-50/70'}>
                      <td className="px-4 py-3 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        <p className="font-medium text-slate-900">{formatDateID(att.sessionDate)}</p>
                        <p className="text-[11px] text-slate-500">Sesi {att.sessionSlot || 'Sore'}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{id.memberName}</p>
                        <p className="text-xs text-slate-500">
                          <span className="font-mono">{id.memberCode}</span> ·{' '}
                          <span className={levelTextColor(id.programLevel)}>{id.programLevel}</span>
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                        <p className="font-medium text-slate-900">{att.coachName || '-'}</p>
                        {(att.coachId || att.coachEmail) && (
                          <p
                            title={att.coachId ? `ID Pelatih: ${att.coachId}${att.coachEmail ? ` (${att.coachEmail})` : ''}` : att.coachEmail}
                            className="text-[10px] font-mono text-slate-400"
                          >
                            {att.coachId
                              ? `ID: ${att.coachId.length > 14 ? `${att.coachId.slice(0, 12)}…` : att.coachId}`
                              : att.coachEmail}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                        {att.totalSessions > 0
                          ? att.status === 'Hadir'
                            ? `Ke-${att.sessionNumber} / ${att.totalSessions}`
                            : '-'
                          : att.sessionNumber > 0
                            ? `Sesi ${att.sessionNumber}`
                            : '-'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                        {rem === null ? (
                          <span className="text-xs text-slate-400">Bulanan</span>
                        ) : isLow ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-300 text-[11px] font-bold">
                            Sisa {rem} {rem === 0 ? '· Habis' : '· Perpanjang'}
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-sky-700">
                            Sisa {rem} sesi
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-slate-900">{att.materialCovered || '-'}</p>
                        {att.notes && <p className="text-xs text-slate-500 mt-0.5">{att.notes}</p>}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold whitespace-nowrap">
                        <span className={statusTextColor(att.status)}>
                          {att.status === 'Alfa' ? 'Alpa' : att.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(att)}
                            title="Edit absensi"
                            className="p-1.5 text-slate-400 hover:text-sky-700 hover:bg-sky-50 rounded-md cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {!isCoachOnly && (
                            <button
                              type="button"
                              onClick={() => handleDelete(att)}
                              title="Hapus absensi"
                              className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
      </>
      )}

      {/* Modal Catat Pertemuan Satuan */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Catat Pertemuan / Absensi Satuan"
        subtitle="Status Hadir akan menambah hitungan pertemuan paket & menyinkronkan honor coach."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <FieldLabel required>Pilih Perenang</FieldLabel>
            <select
              value={selectedMemberId}
              onChange={(e) => {
                setSelectedMemberId(e.target.value);
                const found = scopedMembers.find((m) => m.id === e.target.value);
                if (found) {
                  if (found.programLevel !== 'Lanjutan') {
                    const nextLevel = found.programLevel;
                    setEntryClassLevel(nextLevel);
                    setSessionSlot(inferSlotFromSchedule(schedules, sessionDate, nextLevel));
                    setSingleCoachVal(getDefaultCoachForLevel(nextLevel).value);
                  }
                  if (isPackageLevel(found.programLevel)) {
                    setMaterialCovered(BEGINNER_MATERIALS[found.sessionUsed % BEGINNER_MATERIALS.length]);
                  }
                }
              }}
              className={inputClass}
            >
              {scopedMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.memberCode} — {m.fullName} ({m.programLevel}
                  {m.sessionQuota > 0
                    ? ` · ${getMemberSummary(m).usedCount}/${getMemberSummary(m).totalQuota}, sisa ${getMemberSummary(m).remaining}`
                    : ''}
                  )
                </option>
              ))}
            </select>
          </div>

          <div>
            <FieldLabel required>Kelas Sesi (untuk absensi &amp; tarif honor)</FieldLabel>
            <select
              value={entryClassLevel}
              onChange={(e) => {
                const nextLevel = e.target.value as ProgramLevel;
                setEntryClassLevel(nextLevel);
                setSessionSlot(inferSlotFromSchedule(schedules, sessionDate, nextLevel));
                setSingleCoachVal(getDefaultCoachForLevel(nextLevel).value);
              }}
              className={inputClass}
            >
              {allowedLevels.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                  {(honorRates?.[lvl] ?? DEFAULT_HONOR_RATES[lvl] ?? 0) > 0
                    ? ` (${formatRupiah(honorRates?.[lvl] ?? DEFAULT_HONOR_RATES[lvl] ?? 0)}${getHonorSchemeForLevel(lvl) === 'per_atlet' ? '/anak' : '/sesi'})`
                    : ''}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 mt-1">
              Level siswa (mis. Pemula) boleh berbeda dengan tipe kelas (mis. Reguler).
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <FieldLabel required>Tanggal Latihan</FieldLabel>
              <input
                type="date"
                required
                value={sessionDate}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  setSessionDate(nextDate);
                  setSessionSlot(inferSlotFromSchedule(schedules, nextDate, entryClassLevel));
                }}
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel required>Sesi</FieldLabel>
              <select
                value={sessionSlot}
                onChange={(e) => setSessionSlot(e.target.value as SessionSlot)}
                className={inputClass}
              >
                {SESSION_SLOTS.map((sl) => (
                  <option key={sl} value={sl}>{sl}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel required>Status Kehadiran</FieldLabel>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AttendanceStatus)}
                className={inputClass}
              >
                {ATTENDANCE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st === 'Alfa' ? 'Alpa' : st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <FieldLabel required>Coach Pengajar</FieldLabel>
            <select
              value={isCoachOnly ? defaultCoachOption.value : singleCoachVal}
              disabled={isCoachOnly}
              onChange={(e) => setSingleCoachVal(e.target.value)}
              className={`${inputClass} disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed`}
            >
              {singleCoachOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <FieldLabel>Materi yang Diajarkan</FieldLabel>
            <input
              type="text"
              list="beginner-materials"
              value={materialCovered}
              onChange={(e) => setMaterialCovered(e.target.value)}
              className={inputClass}
              placeholder="Contoh: Luncur & Kaki Gaya Bebas"
            />
            <datalist id="beginner-materials">
              {BEGINNER_MATERIALS.map((mat) => (
                <option key={mat} value={mat} />
              ))}
            </datalist>
          </div>

          <div>
            <FieldLabel>Catatan Pelatih (opsional)</FieldLabel>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={inputClass}
              placeholder="Contoh: Anak semakin percaya diri di air..."
            />
          </div>

          {modalError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-medium text-rose-900">
              {modalError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>
              Batal
            </button>
            <button type="submit" disabled={busy} className={primaryBtnClass}>
              {busy ? 'Menyimpan...' : 'Simpan Absensi'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Edit Absensi */}
      <Modal
        open={Boolean(editingAtt)}
        onClose={() => setEditingAtt(null)}
        title="Edit Catatan Absensi"
        subtitle={
          editingAtt
            ? `${resolveMemberIdentity(memberById, editingAtt).memberName} · ${formatDateID(editingAtt.sessionDate)}`
            : ''
        }
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Status Kehadiran</FieldLabel>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as AttendanceStatus)}
                className={inputClass}
              >
                {ATTENDANCE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st === 'Alfa' ? 'Alpa' : st}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel required>Sesi</FieldLabel>
              <select
                value={editSlot}
                onChange={(e) => setEditSlot(e.target.value as SessionSlot)}
                className={inputClass}
              >
                {SESSION_SLOTS.map((sl) => (
                  <option key={sl} value={sl}>{sl}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <FieldLabel required>Coach Pengajar</FieldLabel>
            <select
              value={isCoachOnly ? defaultCoachOption.value : editCoachVal}
              disabled={isCoachOnly}
              onChange={(e) => setEditCoachVal(e.target.value)}
              className={`${inputClass} disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed`}
            >
              {editCoachOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <FieldLabel>Catatan</FieldLabel>
            <textarea
              rows={2}
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              className={inputClass}
            />
          </div>

          {editError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-medium text-rose-900">
              {editError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditingAtt(null)} className={secondaryBtnClass}>
              Batal
            </button>
            <button type="submit" disabled={editBusy} className={primaryBtnClass}>
              {editBusy ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Konfirmasi Perpanjang Paket */}
      <Modal
        open={Boolean(renewMember)}
        onClose={() => setRenewMember(null)}
        title="Konfirmasi Perpanjang Paket"
        subtitle={
          renewMember
            ? `${renewMember.fullName} · ${renewMember.programLevel}`
            : ''
        }
      >
        {renewMember && (
          <form onSubmit={handleConfirmRenew} className="space-y-4">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 space-y-1">
              <p>
                Paket saat ini:{' '}
                <strong className="tabular-nums">
                  Terpakai {getMemberSummary(renewMember).usedCount} dari {getMemberSummary(renewMember).totalQuota}, sisa{' '}
                  {getMemberSummary(renewMember).remaining}
                </strong>
              </p>
              {renewMember.packageRenewedDate && (
                <p className="text-slate-500">
                  Perpanjangan sebelumnya: {formatDateID(renewMember.packageRenewedDate)}
                </p>
              )}
            </div>

            <div>
              <FieldLabel required>Total Pertemuan Paket Baru</FieldLabel>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={1000}
                  required
                  value={renewTotal}
                  onChange={(e) => setRenewTotal(Number(e.target.value))}
                  className={`${inputClass} font-mono w-28`}
                />
                {[4, 8, 12].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRenewTotal(preset)}
                    className={`px-3 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                      renewTotal === preset
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {preset} Sesi
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Standar: Reguler / Pemula / Privat = 8 sesi · Privat Istimewa = 4 sesi.
              </p>
            </div>

            <div>
              <FieldLabel required>Tanggal Perpanjangan Paket</FieldLabel>
              <input
                type="date"
                required
                value={renewDate}
                onChange={(e) => setRenewDate(e.target.value)}
                className={inputClass}
              />
            </div>

            <div className="p-3 bg-sky-50 border border-sky-200 rounded-lg text-xs text-sky-900 space-y-1">
              <p className="font-semibold">Paket baru akan dimulai dari awal (tidak ditambah ke paket lama):</p>
              <p className="font-mono font-bold tabular-nums">
                Terpakai 0 dari {Math.max(1, renewTotal || 0)}, sisa {Math.max(1, renewTotal || 0)}
              </p>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={renewConfirmedPaid}
                onChange={(e) => setRenewConfirmedPaid(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
              />
              <span>
                Saya konfirmasi <strong>{renewMember.fullName}</strong> sudah membayar perpanjangan paket ini.
              </span>
            </label>

            {renewError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-medium text-rose-900">
                {renewError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setRenewMember(null)} className={secondaryBtnClass}>
                Batal
              </button>
              <button
                type="submit"
                disabled={renewBusy || !renewConfirmedPaid}
                className={`${primaryBtnClass} disabled:opacity-50`}
              >
                {renewBusy ? 'Menyimpan...' : 'Konfirmasi & Mulai Paket Baru'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal Koreksi Manual Kuota Pertemuan */}
      <Modal
        open={Boolean(correctMember)}
        onClose={() => setCorrectMember(null)}
        title="Koreksi Manual Pertemuan"
        subtitle={
          correctMember
            ? `${correctMember.fullName} · ${correctMember.programLevel}`
            : ''
        }
      >
        {correctMember && (
          <form onSubmit={handleSaveCorrection} className="space-y-4">
            <p className="text-xs text-slate-600">
              Gunakan jika ada kesalahan klik. Mengubah <strong>Sisa</strong> akan otomatis menyesuaikan <strong>Terpakai</strong>, dan sebaliknya.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <FieldLabel required>Terpakai</FieldLabel>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  required
                  value={corrUsed}
                  onChange={(e) => setCorrUsed(Math.max(0, Number(e.target.value) || 0))}
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div>
                <FieldLabel required>Total Paket</FieldLabel>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  required
                  value={corrTotal}
                  onChange={(e) => setCorrTotal(Math.max(0, Number(e.target.value) || 0))}
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div>
                <FieldLabel required>Sisa Pertemuan</FieldLabel>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  required
                  value={Math.max(0, corrTotal - corrUsed)}
                  onChange={(e) => {
                    const nextRem = Math.max(0, Number(e.target.value) || 0);
                    if (nextRem > corrTotal) {
                      setCorrTotal(nextRem);
                      setCorrUsed(0);
                    } else {
                      setCorrUsed(Math.max(0, corrTotal - nextRem));
                    }
                  }}
                  className={`${inputClass} font-mono font-bold ${
                    corrTotal - corrUsed <= 2 ? 'text-rose-700 border-rose-300 bg-rose-50/40' : 'text-sky-800'
                  }`}
                />
              </div>
            </div>

            {corrUsed > corrTotal && (
              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900">
                Terpakai melebihi total paket ({corrUsed}/{corrTotal}), sehingga sisa dihitung 0.
              </div>
            )}

            <div>
              <FieldLabel>Tanggal Perpanjangan Paket (opsional)</FieldLabel>
              <input
                type="date"
                value={corrRenewedDate}
                onChange={(e) => setCorrRenewedDate(e.target.value)}
                className={inputClass}
              />
            </div>

            {corrError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-medium text-rose-900">
                {corrError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCorrectMember(null)} className={secondaryBtnClass}>
                Batal
              </button>
              <button type="submit" disabled={corrBusy} className={primaryBtnClass}>
                {corrBusy ? 'Menyimpan...' : 'Simpan Koreksi'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={cleanupModalOpen}
        onClose={() => !cleaningDuplicates && setCleanupModalOpen(false)}
        title="Bersihkan Absensi Duplikat"
        subtitle="Hanya menghapus record ganda dengan tanggal, sesi, kelas, dan atlet yang sama."
      >
        <div className="space-y-4 text-sm text-slate-700">
          <p>
            Sistem akan memindai seluruh data absensi di database menggunakan kunci unik{' '}
            <strong>tanggal + sesi + kelas + atlet</strong>. Untuk setiap kunci yang memiliki lebih
            dari 1 record, sistem hanya menyisakan <strong>1 record terbaik</strong>, menyesuaikan
            kuota pertemuan yang terpotong ganda, lalu menghitung ulang honor pelatih.
          </p>
          <p className="text-xs text-slate-500">
            Data absensi yang tidak duplikat tidak akan dihapus dan tarif honor tidak berubah.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={cleaningDuplicates}
              onClick={() => setCleanupModalOpen(false)}
              className={secondaryBtnClass}
            >
              Batal
            </button>
            <button
              type="button"
              disabled={cleaningDuplicates}
              onClick={handleCleanupDuplicates}
              className={primaryBtnClass}
            >
              {cleaningDuplicates ? 'Membersihkan...' : 'Ya, Bersihkan Duplikat'}
            </button>
          </div>
        </div>
      </Modal>

      <SessionCardModal
        member={sessionCardMember}
        attendance={attendance}
        coaches={coaches}
        memberContacts={memberContacts}
        isCoachOnly={isCoachOnly}
        actorEmail={!isCoachOnly ? coachEmail || '' : ''}
        actorName={!isCoachOnly ? coachDisplayName || 'Admin' : ''}
        actorUid={!isCoachOnly ? coachId || '' : ''}
        onSaved={onRefreshData}
        onClose={() => setSessionCardMember(null)}
      />

      <WhatsAppReminderModal
        member={reminderMember}
        onClose={() => setReminderMember(null)}
      />
    </div>
  );
}
