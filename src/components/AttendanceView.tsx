import React, { useEffect, useMemo, useState } from 'react';
import {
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
  getHonorSchemeForLevel,
  isPackageLevel,
  PROGRAM_LEVELS,
  SESSION_SLOTS,
  type Attendance,
  type AttendanceStatus,
  type Coach,
  type CoachAccount,
  type Member,
  type ProgramLevel,
  type SessionSlot,
} from '../types/club';
import {
  deleteAttendanceRecord,
  extendMemberSessionQuota,
  formatFriendlyError,
  logAttendanceWithQuotaUpdate,
  saveDailyBatchAttendanceAndHonor,
  syncCoachHonorsForDate,
  updateAttendanceRecord,
} from '../services/clubService';
import { exportAttendanceCsv } from '../utils/exportCsv';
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

interface AttendanceViewProps {
  members: Member[];
  attendance: Attendance[];
  coachAccounts?: CoachAccount[];
  coaches?: Coach[];
  isCoachOnly?: boolean;
  coachEmail?: string;
  coachDisplayName?: string;
  assignedLevels?: ProgramLevel[];
  honorRates?: Partial<Record<ProgramLevel, number>>;
  onRefreshData: () => Promise<void>;
}

interface CoachOption {
  value: string; // email if account, or `name::CoachName` if directory-only
  email: string;
  name: string;
}

export function AttendanceView({
  members,
  attendance,
  coachAccounts = [],
  coaches = [],
  isCoachOnly = false,
  coachEmail,
  coachDisplayName,
  assignedLevels,
  honorRates,
  onRefreshData,
}: AttendanceViewProps) {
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

  // Build coach selector options
  const coachOptions = useMemo<CoachOption[]>(() => {
    const opts: CoachOption[] = [];
    const seenNames = new Set<string>();
    const seenEmails = new Set<string>();

    if (isCoachOnly && coachEmail) {
      const cleanEmail = coachEmail.trim().toLowerCase();
      const myName = coachDisplayName || 'Pelatih';
      opts.push({ value: cleanEmail, email: cleanEmail, name: myName });
      seenEmails.add(cleanEmail);
      seenNames.add(myName.toLowerCase());
    }

    if (!isCoachOnly) {
      for (const acc of coachAccounts) {
        const cleanEmail = acc.email.trim().toLowerCase();
        if (!cleanEmail || seenEmails.has(cleanEmail)) continue;
        opts.push({ value: cleanEmail, email: cleanEmail, name: acc.name });
        seenEmails.add(cleanEmail);
        seenNames.add(acc.name.toLowerCase());
      }
    }

    for (const c of coaches) {
      if (seenNames.has(c.name.toLowerCase())) continue;
      opts.push({ value: `name::${c.name}`, email: '', name: c.name });
      seenNames.add(c.name.toLowerCase());
    }

    if (opts.length === 0) {
      opts.push({
        value: coachEmail ? coachEmail.trim().toLowerCase() : 'name::Pelatih',
        email: coachEmail ? coachEmail.trim().toLowerCase() : '',
        name: coachDisplayName || 'Pelatih',
      });
    }
    return opts;
  }, [isCoachOnly, coachEmail, coachDisplayName, coachAccounts, coaches]);

  const defaultCoachOption = useMemo<CoachOption>(() => {
    if (isCoachOnly && coachEmail) {
      const clean = coachEmail.trim().toLowerCase();
      return coachOptions.find((o) => o.email === clean) || coachOptions[0];
    }
    return coachOptions[0];
  }, [isCoachOnly, coachEmail, coachOptions]);

  const resolveCoachOption = (val: string): CoachOption => {
    return coachOptions.find((o) => o.value === val) || defaultCoachOption;
  };

  // Daily Batch Attendance state
  const [batchDate, setBatchDate] = useState(new Date().toISOString().slice(0, 10));
  const [batchSlot, setBatchSlot] = useState<SessionSlot>('Sore');
  const [batchLevel, setBatchLevel] = useState<ProgramLevel>(allowedLevels[0] || 'Pemula');
  const [statusMap, setStatusMap] = useState<Record<string, AttendanceStatus>>({});
  const [coachValMap, setCoachValMap] = useState<Record<string, string>>({});
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});
  const [batchBusy, setBatchBusy] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');

  const [levelFilter, setLevelFilter] = useState<'Semua' | ProgramLevel>('Semua');
  const [modalOpen, setModalOpen] = useState(false);

  // Single-record add modal state
  const [selectedMemberId, setSelectedMemberId] = useState(members[0]?.id || '');
  const [sessionDate, setSessionDate] = useState(new Date().toISOString().slice(0, 10));
  const [sessionSlot, setSessionSlot] = useState<SessionSlot>('Sore');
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

  useEffect(() => {
    if (!allowedLevels.includes(batchLevel) && allowedLevels.length > 0) {
      setBatchLevel(allowedLevels[0]);
    }
  }, [allowedLevels, batchLevel]);

  const scopedMembers = useMemo(
    () =>
      members.filter(
        (m) => !hasRestrictedLevels || allowedLevels.includes(m.programLevel)
      ),
    [members, hasRestrictedLevels, allowedLevels]
  );

  const batchMembers = useMemo(
    () =>
      scopedMembers.filter(
        (m) => m.programLevel === batchLevel && m.status === 'Aktif'
      ),
    [scopedMembers, batchLevel]
  );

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

  // Pre-fill status, coach, and notes from existing attendance on the selected date & slot
  useEffect(() => {
    const nextStatus: Record<string, AttendanceStatus> = {};
    const nextCoach: Record<string, string> = {};
    const nextNotes: Record<string, string> = {};

    for (const m of batchMembers) {
      const existing = attendance.find(
        (a) =>
          a.memberId === m.id &&
          a.sessionDate === batchDate &&
          (a.sessionSlot || 'Sore') === batchSlot
      );
      nextStatus[m.id] = existing ? existing.status : 'Alfa';
      if (existing) {
        const existingEmail = (existing.coachEmail || '').trim().toLowerCase();
        const matchByEmail = existingEmail
          ? coachOptions.find((o) => o.email === existingEmail)
          : undefined;
        const matchByName = coachOptions.find(
          (o) => o.name.toLowerCase() === existing.coachName.toLowerCase()
        );
        nextCoach[m.id] = (matchByEmail || matchByName || defaultCoachOption).value;
      } else {
        nextCoach[m.id] = defaultCoachOption.value;
      }
      nextNotes[m.id] = existing?.notes || '';
    }
    setStatusMap(nextStatus);
    setCoachValMap(nextCoach);
    setNoteMap(nextNotes);
  }, [batchMembers, attendance, batchDate, batchSlot, batchLevel, coachOptions, defaultCoachOption]);

  const selectedMember = useMemo(
    () =>
      scopedMembers.find((m) => m.id === selectedMemberId) ||
      scopedMembers[0] ||
      null,
    [scopedMembers, selectedMemberId]
  );

  const packageMembers = useMemo(
    () => scopedMembers.filter((m) => m.sessionQuota > 0 && m.status === 'Aktif'),
    [scopedMembers]
  );

  const filteredLogs = useMemo(
    () =>
      attendance.filter((a) => {
        if (hasRestrictedLevels && !allowedLevels.includes(a.programLevel)) return false;
        return levelFilter === 'Semua' || a.programLevel === levelFilter;
      }),
    [attendance, levelFilter, hasRestrictedLevels, allowedLevels]
  );

  const presentCount = batchMembers.filter((m) => statusMap[m.id] === 'Hadir').length;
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
    if (batchMembers.length === 0) return;
    setBatchBusy(true);
    setFeedback(null);
    try {
      const entries = batchMembers.map((m) => {
        const chosen = resolveCoachOption(coachValMap[m.id] || defaultCoachOption.value);
        return {
          member: m,
          status: statusMap[m.id] || 'Alfa',
          coachEmail: chosen.email,
          coachName: chosen.name,
          notes: noteMap[m.id] || '',
        };
      });

      const res = await saveDailyBatchAttendanceAndHonor({
        sessionDate: batchDate,
        sessionSlot: batchSlot,
        programLevel: batchLevel,
        entries,
        coachAccounts,
        fallbackCoachAccount,
        isAdmin: !isCoachOnly,
        filterCoachEmail: isCoachOnly && coachEmail ? coachEmail.trim().toLowerCase() : undefined,
      });

      let honorNote = '';
      if (res.honorError) {
        setFeedback({
          type: 'warning',
          text: `Absensi berhasil disimpan (${res.presentCount}/${res.savedCount} hadir), namun ${res.honorError}`,
        });
      } else {
        if (res.syncedHonors > 0) {
          honorNote = ' Honor pelatih otomatis tercatat sesuai tarif.';
        }
        if (res.lockedHonors > 0) {
          honorNote += ' Sebagian honor sesi sudah dibayar sehingga tidak diubah.';
        }
        setFeedback({
          type: 'success',
          text: `Absensi berhasil disimpan! Kelas ${batchLevel} (${getDayNameID(batchDate)}, ${formatDateID(batchDate)} · Sesi ${batchSlot}): ${res.presentCount}/${res.savedCount} hadir.${honorNote}`,
        });
      }
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatFriendlyError(err, 'Gagal menyimpan absensi'),
      });
    } finally {
      setBatchBusy(false);
    }
  };

  const handleToggleAllStatus = (st: AttendanceStatus) => {
    const next: Record<string, AttendanceStatus> = {};
    for (const m of batchMembers) {
      next[m.id] = st;
    }
    setStatusMap(next);
  };

  const handleOpenAdd = (memberId?: string) => {
    const target = memberId || scopedMembers[0]?.id || '';
    setSelectedMemberId(target);
    const found = scopedMembers.find((m) => m.id === target);
    const nextIdx = found ? found.sessionUsed % BEGINNER_MATERIALS.length : 0;
    setMaterialCovered(
      found && isPackageLevel(found.programLevel)
        ? BEGINNER_MATERIALS[nextIdx]
        : 'Program Daya Tahan & Teknik Renang'
    );
    setSessionDate(batchDate);
    setSessionSlot(batchSlot);
    setStatus('Hadir');
    setSingleCoachVal(defaultCoachOption.value);
    setNotes('');
    setModalError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMember) return;
    setBusy(true);
    setModalError(null);
    setFeedback(null);
    try {
      const chosen = resolveCoachOption(singleCoachVal);
      const shouldConsume = status === 'Hadir' && selectedMember.sessionQuota > 0;
      const newUsed = shouldConsume
        ? selectedMember.sessionUsed + 1
        : selectedMember.sessionUsed;
      const sessionNum =
        selectedMember.sessionQuota > 0
          ? newUsed
          : attendance.filter((a) => a.memberId === selectedMember.id).length + 1;

      await logAttendanceWithQuotaUpdate(
        {
          memberId: selectedMember.id,
          memberCode: selectedMember.memberCode,
          memberName: selectedMember.fullName,
          programLevel: selectedMember.programLevel,
          sessionNumber: sessionNum,
          totalSessions: selectedMember.sessionQuota,
          sessionDate,
          sessionSlot,
          status,
          materialCovered,
          coachName: chosen.name,
          coachEmail: chosen.email,
          notes,
        },
        shouldConsume,
        newUsed
      );

      let honorWarning = '';
      if (chosen.email) {
        try {
          await syncCoachHonorsForDate({
            sessionDate,
            coachAccounts,
            fallbackCoachAccount,
            filterCoachEmail: isCoachOnly && coachEmail ? coachEmail.trim().toLowerCase() : undefined,
            isAdmin: !isCoachOnly,
          });
        } catch (honorErr) {
          honorWarning = formatFriendlyError(honorErr, 'Honor otomatis belum tersinkron');
        }
      }

      setModalOpen(false);
      if (honorWarning) {
        setFeedback({
          type: 'warning',
          text: `Absensi berhasil disimpan (${selectedMember.fullName}), namun ${honorWarning}`,
        });
      } else {
        setFeedback({
          type: 'success',
          text: shouldConsume
            ? `Absensi berhasil disimpan. Pertemuan ${selectedMember.fullName} menjadi ${newUsed}/${selectedMember.sessionQuota}. Honor otomatis tercatat.`
            : `Absensi berhasil disimpan untuk ${selectedMember.fullName}.`,
        });
      }
      await onRefreshData();
    } catch (err) {
      const msg = formatFriendlyError(err, 'Gagal menyimpan absensi');
      setModalError(msg);
      setFeedback({ type: 'error', text: msg });
    } finally {
      setBusy(false);
    }
  };

  const openEdit = (att: Attendance) => {
    setEditingAtt(att);
    setEditStatus(att.status);
    setEditSlot(att.sessionSlot || 'Sore');
    const existingEmail = (att.coachEmail || '').trim().toLowerCase();
    const matchByEmail = existingEmail
      ? coachOptions.find((o) => o.email === existingEmail)
      : undefined;
    const matchByName = coachOptions.find(
      (o) => o.name.toLowerCase() === att.coachName.toLowerCase()
    );
    setEditCoachVal((matchByEmail || matchByName || defaultCoachOption).value);
    setEditNotes(att.notes || '');
    setEditError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAtt) return;
    setEditBusy(true);
    setEditError(null);
    setFeedback(null);
    try {
      const chosen = resolveCoachOption(editCoachVal);
      const member = members.find((m) => m.id === editingAtt.memberId);
      await updateAttendanceRecord(
        editingAtt,
        {
          status: editStatus,
          sessionSlot: editSlot,
          coachName: chosen.name,
          coachEmail: chosen.email,
          notes: editNotes,
        },
        member
      );

      await syncCoachHonorsForDate({
        sessionDate: editingAtt.sessionDate,
        coachAccounts,
        fallbackCoachAccount,
        filterCoachEmail: isCoachOnly && coachEmail ? coachEmail.trim().toLowerCase() : undefined,
        isAdmin: !isCoachOnly,
        knownSlotsToCheck:
          isCoachOnly && coachEmail
            ? [
                {
                  coachEmail: coachEmail.trim().toLowerCase(),
                  sessionSlot: editingAtt.sessionSlot || 'Sore',
                  programLevel: editingAtt.programLevel,
                },
              ]
            : undefined,
      });

      setEditingAtt(null);
      setFeedback({
        type: 'success',
        text: `Absensi berhasil diperbarui (${editingAtt.memberName} · ${formatDateID(editingAtt.sessionDate)}) & honor otomatis disesuaikan.`,
      });
      await onRefreshData();
    } catch (err) {
      const msg = formatFriendlyError(err, 'Gagal memperbarui absensi');
      setEditError(msg);
      setFeedback({ type: 'error', text: msg });
    } finally {
      setEditBusy(false);
    }
  };

  const handleExtend = async (m: Member, addSessions: number) => {
    try {
      await extendMemberSessionQuota(m.id, m.sessionQuota, addSessions);
      setFeedback({
        type: 'success',
        text: `Kuota pertemuan ${m.fullName} ditambah +${addSessions} sesi.`,
      });
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatFriendlyError(err, 'Gagal menambah kuota pertemuan'),
      });
    }
  };

  const handleDelete = async (att: Attendance) => {
    if (!confirm(`Hapus catatan absensi ${att.memberName} (${formatDateID(att.sessionDate)})?`)) return;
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
        text: `Absensi ${att.memberName} dihapus & honor otomatis diperbarui.`,
      });
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatFriendlyError(err, 'Gagal menghapus absensi'),
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Absensi Harian &amp; Sesi</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {hasRestrictedLevels
              ? `Anda dapat mengisi absensi untuk kelas yang Anda pegang: ${allowedLevels.join(', ')}.`
              : 'Pilih status kehadiran dan coach pengajar per atlet. Honor otomatis terhitung hanya untuk atlet Hadir.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!isCoachOnly && (
            <button
              type="button"
              onClick={() => exportAttendanceCsv(filteredLogs)}
              disabled={filteredLogs.length === 0}
              className={secondaryBtnClass}
            >
              <Download className="w-4 h-4" />
              Export Excel/CSV
            </button>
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
                  Hadir: <span className="text-emerald-700">{presentCount}</span> / {batchMembers.length} anak
                  {memberSearch.trim() ? ` (tampil ${visibleBatchMembers.length})` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => handleToggleAllStatus('Hadir')}
                  className="px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md cursor-pointer"
                >
                  Semua Hadir
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleAllStatus('Alfa')}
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
                const st = statusMap[m.id] || 'Alfa';
                const isPresent = st === 'Hadir';
                const rem = m.sessionQuota > 0 ? Math.max(0, m.sessionQuota - m.sessionUsed) : null;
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
                            [m.id]: e.target.checked ? 'Hadir' : 'Alfa',
                          }))
                        }
                        className="w-5 h-5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {m.fullName}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          <span className={`font-semibold ${statusTextColor(st)}`}>
                            {st === 'Alfa' ? 'Tidak Hadir' : st}
                          </span>
                          {rem !== null ? ` · Sisa ${rem} sesi` : ''}
                        </p>
                      </div>
                    </label>

                    <div className="lg:col-span-2">
                      <select
                        value={st}
                        aria-label={`Status ${m.fullName}`}
                        onChange={(e) =>
                          setStatusMap((prev) => ({
                            ...prev,
                            [m.id]: e.target.value as AttendanceStatus,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-600"
                      >
                        {ATTENDANCE_STATUSES.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt === 'Alfa' ? 'Alpa' : opt}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="lg:col-span-3">
                      <select
                        value={coachValMap[m.id] || defaultCoachOption.value}
                        aria-label={`Coach pengajar ${m.fullName}`}
                        onChange={(e) =>
                          setCoachValMap((prev) => ({
                            ...prev,
                            [m.id]: e.target.value,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-600"
                      >
                        {coachOptions.map((opt) => (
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
                Hanya status <strong>Hadir</strong> yang dihitung honor &amp; memotong paket. Izin, Sakit, dan Alpa tidak dihitung.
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
          <h2 className="text-base font-bold text-slate-900">Pemantauan Kuota Paket Pertemuan</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {packageMembers.map((m) => {
              const rem = Math.max(0, m.sessionQuota - m.sessionUsed);
              const pct = Math.min(100, Math.round((m.sessionUsed / m.sessionQuota) * 100));
              return (
                <div key={m.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500">
                        <span className="font-mono">{m.memberCode}</span> ·{' '}
                        <span className={`font-semibold ${levelTextColor(m.programLevel)}`}>
                          {m.programLevel}
                        </span>
                      </p>
                      <h3 className="text-sm font-bold text-slate-900 mt-0.5">{m.fullName}</h3>
                    </div>
                    <span className={`text-sm font-mono font-bold tabular-nums ${rem <= 2 ? 'text-rose-700' : 'text-sky-700'}`}>
                      Sisa {rem}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${rem <= 2 ? 'bg-amber-500' : 'bg-sky-600'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="text-xs text-slate-500 tabular-nums">
                      Terpakai {m.sessionUsed} dari {m.sessionQuota} pertemuan
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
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
                        onClick={() => handleExtend(m, 8)}
                        title="Tambah paket 8 pertemuan"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        +8 Sesi
                      </button>
                    )}
                    {!isCoachOnly && rem <= 1 && (
                      <button
                        type="button"
                        onClick={() => setReminderMember(m)}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Kirim Pengingat WA
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Attendance Log Table */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">Riwayat Pertemuan &amp; Kehadiran</h2>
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
                    <th className="text-left font-semibold px-4 py-3">Coach</th>
                    <th className="text-left font-semibold px-4 py-3">Pertemuan</th>
                    <th className="text-left font-semibold px-4 py-3">Materi / Catatan</th>
                    <th className="text-left font-semibold px-4 py-3">Status</th>
                    <th className="text-right font-semibold px-4 py-3">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLogs.map((att) => (
                    <tr key={att.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        <p className="font-medium text-slate-900">{formatDateID(att.sessionDate)}</p>
                        <p className="text-[11px] text-slate-500">Sesi {att.sessionSlot || 'Sore'}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{att.memberName}</p>
                        <p className="text-xs text-slate-500">
                          <span className="font-mono">{att.memberCode}</span> ·{' '}
                          <span className={levelTextColor(att.programLevel)}>{att.programLevel}</span>
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                        {att.coachName || '-'}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                        {att.totalSessions > 0 ? `Ke-${att.sessionNumber} / ${att.totalSessions}` : `Sesi ${att.sessionNumber || '-'}`}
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
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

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
                if (found && isPackageLevel(found.programLevel)) {
                  setMaterialCovered(BEGINNER_MATERIALS[found.sessionUsed % BEGINNER_MATERIALS.length]);
                }
              }}
              className={inputClass}
            >
              {scopedMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.memberCode} — {m.fullName} ({m.programLevel}
                  {m.sessionQuota > 0 ? ` · ${m.sessionUsed}/${m.sessionQuota}` : ''})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <FieldLabel required>Tanggal Latihan</FieldLabel>
              <input
                type="date"
                required
                value={sessionDate}
                onChange={(e) => setSessionDate(e.target.value)}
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
              value={singleCoachVal}
              onChange={(e) => setSingleCoachVal(e.target.value)}
              className={inputClass}
            >
              {coachOptions.map((opt) => (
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
            ? `${editingAtt.memberName} · ${formatDateID(editingAtt.sessionDate)}`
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
              value={editCoachVal}
              onChange={(e) => setEditCoachVal(e.target.value)}
              className={inputClass}
            >
              {coachOptions.map((opt) => (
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

      <WhatsAppReminderModal
        member={reminderMember}
        onClose={() => setReminderMember(null)}
      />
    </div>
  );
}
