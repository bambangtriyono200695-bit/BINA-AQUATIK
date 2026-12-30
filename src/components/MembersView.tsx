import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  ClipboardList,
  Download,
  Lock,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import {
  formatDateID,
  getAgeGroup,
  getNextLevel,
  isMonthlySppLevel,
  isPackageLevel,
  PROGRAM_LEVELS,
  type Attendance,
  type Coach,
  type Member,
  type MemberGender,
  type MemberPrivateContact,
  type MemberStatus,
  type ProgramLevel,
} from '../types/club';
import {
  deleteMemberRecord,
  fetchMemberPrivateContact,
  promoteMemberLevel,
  saveMember,
  saveMemberPrivateContact,
  syncMemberIdentityAcrossRecords,
} from '../services/clubService';
import { exportMembersCsv } from '../utils/exportCsv';
import { detectDuplicateMembers } from '../utils/duplicateCheck';
import { computeMemberSessionSummary } from '../utils/sessionCardExport';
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

interface MembersViewProps {
  members: Member[];
  attendance?: Attendance[];
  coaches: Coach[];
  memberContacts?: Record<string, MemberPrivateContact>;
  readOnly?: boolean;
  actorEmail?: string;
  actorName?: string;
  actorUid?: string;
  onRefreshData: () => Promise<void>;
}

export function MembersView({
  members,
  attendance = [],
  coaches,
  memberContacts = {},
  readOnly = false,
  actorEmail = '',
  actorName = 'Admin',
  actorUid = '',
  onRefreshData,
}: MembersViewProps) {
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<'Semua' | ProgramLevel>('Semua');
  const [statusFilter, setStatusFilter] = useState<'Semua' | MemberStatus>('Semua');

  // Member Form Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [memberCode, setMemberCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [nickname, setNickname] = useState('');
  const [birthYear, setBirthYear] = useState(2016);
  const [gender, setGender] = useState<MemberGender>('Putra');
  const [programLevel, setProgramLevel] = useState<ProgramLevel>('Pemula');
  const [groupName, setGroupName] = useState('Pemula Dasar Pagi');
  const [coachName, setCoachName] = useState(coaches[0]?.name || 'Coach Rina Sari');
  const [joinDate, setJoinDate] = useState(new Date().toISOString().slice(0, 10));
  const [firstPaymentDate, setFirstPaymentDate] = useState('');
  const [status, setStatus] = useState<MemberStatus>('Aktif');
  const [sessionQuota, setSessionQuota] = useState(8);
  const [sessionUsed, setSessionUsed] = useState(0);
  const [saving, setSaving] = useState(false);

  // WhatsApp Reminder Modal
  const [reminderMember, setReminderMember] = useState<Member | null>(null);

  // Read-only Session Card Modal (Paket Sesi)
  const [sessionCardMember, setSessionCardMember] = useState<Member | null>(null);

  // Private Contact Modal (PII Isolated)
  const [contactMember, setContactMember] = useState<Member | null>(null);
  const [parentName, setParentName] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [parentEmail, setParentEmail] = useState('');
  const [parentUserId, setParentUserId] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [medicalNotes, setMedicalNotes] = useState('');
  const [contactBusy, setContactBusy] = useState(false);

  const [feedback, setFeedback] = useState<string | null>(null);

  const duplicateMap = useMemo(
    () => detectDuplicateMembers(members, memberContacts),
    [members, memberContacts]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (levelFilter !== 'Semua' && m.programLevel !== levelFilter) return false;
      if (statusFilter !== 'Semua' && m.status !== statusFilter) return false;
      if (!q) return true;
      return (
        m.fullName.toLowerCase().includes(q) ||
        m.memberCode.toLowerCase().includes(q) ||
        m.groupName.toLowerCase().includes(q) ||
        m.coachName.toLowerCase().includes(q)
      );
    });
  }, [members, search, levelFilter, statusFilter]);

  const openAdd = () => {
    const nextNum = String(members.length + 1).padStart(3, '0');
    setEditing(null);
    setMemberCode(`BA-2026-${nextNum}`);
    setFullName('');
    setNickname('');
    setBirthYear(2016);
    setGender('Putra');
    setProgramLevel('Pemula');
    setGroupName('Pemula Dasar');
    setCoachName(coaches[0]?.name || 'Coach Rina Sari');
    setJoinDate(new Date().toISOString().slice(0, 10));
    setFirstPaymentDate('');
    setStatus('Aktif');
    setSessionQuota(8);
    setSessionUsed(0);
    setModalOpen(true);
  };

  const openEdit = (m: Member) => {
    setEditing(m);
    setMemberCode(m.memberCode);
    setFullName(m.fullName);
    setNickname(m.nickname);
    setBirthYear(m.birthYear);
    setGender(m.gender);
    setProgramLevel(m.programLevel);
    setGroupName(m.groupName);
    setCoachName(m.coachName);
    setJoinDate(m.joinDate);
    setFirstPaymentDate(m.firstPaymentDate || '');
    setStatus(m.status);
    setSessionQuota(m.sessionQuota);
    setSessionUsed(m.sessionUsed);
    setModalOpen(true);
  };

  const openPrivateContact = async (m: Member) => {
    setContactMember(m);
    setParentName('');
    setParentPhone('');
    setParentEmail('');
    setParentUserId('');
    setAddress('');
    setEmergencyContact('');
    setMedicalNotes('');
    const existing = await fetchMemberPrivateContact(m.id);
    if (existing) {
      setParentName(existing.parentName);
      setParentPhone(existing.parentPhone);
      setParentEmail(existing.parentEmail);
      setParentUserId(existing.parentUserId);
      setAddress(existing.address);
      setEmergencyContact(existing.emergencyContact);
      setMedicalNotes(existing.medicalNotes);
    }
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await saveMember(
        {
          memberCode,
          fullName,
          nickname: nickname || fullName.split(' ')[0] || fullName,
          birthYear,
          gender,
          programLevel,
          groupName,
          coachName,
          joinDate,
          firstPaymentDate,
          status,
          sessionQuota,
          sessionUsed,
        },
        editing?.id
      );
      setModalOpen(false);
      if (
        editing &&
        (editing.fullName !== fullName.trim() ||
          editing.memberCode !== memberCode.trim().toUpperCase() ||
          editing.programLevel !== programLevel)
      ) {
        const syncRes = await syncMemberIdentityAcrossRecords(editing.id, {
          memberCode,
          fullName,
          programLevel,
        });
        const extra =
          syncRes.updatedCount > 0
            ? ` ${syncRes.updatedCount} catatan terkait (absensi, SPP, rapor, evaluasi, PB) ikut disinkronkan.`
            : '';
        setFeedback(`Data anggota berhasil diperbarui.${extra}`);
      } else {
        setFeedback(
          editing ? 'Data anggota berhasil diperbarui.' : 'Anggota baru berhasil ditambahkan.'
        );
      }
      await onRefreshData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal menyimpan anggota.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactMember) return;
    setContactBusy(true);
    try {
      await saveMemberPrivateContact(contactMember.id, {
        parentName,
        parentPhone,
        parentEmail,
        parentUserId,
        address,
        emergencyContact,
        medicalNotes,
      });
      setContactMember(null);
      setFeedback(`Kontak wali privat ${contactMember.fullName} berhasil disimpan.`);
    } finally {
      setContactBusy(false);
    }
  };

  const handlePromote = async (m: Member) => {
    const next = getNextLevel(m.programLevel);
    if (!next) return;
    await promoteMemberLevel(m.id, next);
    await syncMemberIdentityAcrossRecords(m.id, {
      memberCode: m.memberCode,
      fullName: m.fullName,
      programLevel: next,
    });
    setFeedback(`${m.fullName} berhasil dinaikkan ke kelas ${next} dan disinkronkan ke menu lain.`);
    await onRefreshData();
  };

  const handleDelete = async (m: Member) => {
    if (!confirm(`Hapus data anggota ${m.fullName}?`)) return;
    await deleteMemberRecord(m.id);
    setFeedback(`Data ${m.fullName} telah dihapus.`);
    await onRefreshData();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Data Anggota &amp; Atlet</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {readOnly
              ? 'Daftar perenang kelas Pemula, Reguler, Privat, Privat Istimewa, Pra-Atlet, hingga Atlet (akses lihat untuk pelatih).'
              : 'Kelola perenang kelas Pemula, Reguler, Privat, Privat Istimewa, Pra-Atlet, hingga Atlet serta kontak wali privat.'}
          </p>
        </div>
        {!readOnly && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => exportMembersCsv(filtered)}
              disabled={filtered.length === 0}
              className={secondaryBtnClass}
            >
              <Download className="w-4 h-4" />
              Export Excel/CSV
            </button>
            <button type="button" onClick={openAdd} className={primaryBtnClass}>
              <Plus className="w-4 h-4" />
              Tambah Anggota
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div className="p-3 bg-sky-50 border border-sky-200 rounded-lg text-xs font-medium text-sky-900">
          {feedback}
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, kode anggota, atau pelatih..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-600"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(['Semua', ...PROGRAM_LEVELS] as const).map((lvl) => (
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
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'Semua' | MemberStatus)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="Semua">Semua Status</option>
            <option value="Aktif">Aktif</option>
            <option value="Cuti">Cuti</option>
            <option value="Nonaktif">Nonaktif</option>
          </select>
        </div>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="w-5 h-5" />}
          title="Belum Ada Data Anggota"
          description={
            readOnly
              ? 'Belum ada data perenang yang sesuai filter pencarian.'
              : 'Tambahkan perenang kelas Pemula hingga Atlet untuk mulai mencatat pertemuan, PB, evaluasi, dan tagihan SPP.'
          }
          action={
            !readOnly ? (
              <button type="button" onClick={openAdd} className={primaryBtnClass}>
                <Plus className="w-4 h-4" />
                Tambah Anggota Pertama
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Kode</th>
                  <th className="text-left font-semibold px-4 py-3">Nama &amp; Kelompok Umur</th>
                  <th className="text-left font-semibold px-4 py-3">Level &amp; Grup</th>
                  <th className="text-left font-semibold px-4 py-3">Pelatih</th>
                  <th className="text-right font-semibold px-4 py-3">Kuota Sesi</th>
                  <th className="text-left font-semibold px-4 py-3">Status</th>
                  {!readOnly && (
                    <th className="text-right font-semibold px-4 py-3">Aksi</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((m) => {
                  const nextLvl = getNextLevel(m.programLevel);
                  const summary = computeMemberSessionSummary(m, attendance);
                  const rem = summary.remaining;
                  const dup = duplicateMap.get(m.id);
                  return (
                    <tr key={m.id} className={`hover:bg-slate-50/70 ${dup ? 'bg-amber-50/40' : ''}`}>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {m.memberCode}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-slate-900">{m.fullName}</p>
                          {dup && (
                            <span
                              title={dup.reasons.join(' · ')}
                              className="inline-flex items-center px-2 py-0.5 text-[10px] font-semibold bg-amber-100 text-amber-900 border border-amber-300 rounded-md whitespace-nowrap"
                            >
                              Kemungkinan Dobel
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          {m.gender} · {getAgeGroup(m.birthYear)} · Gabung {formatDateID(m.joinDate)}
                          {dup ? ` · ${dup.reasons.join(', ')}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className={`text-xs font-semibold ${levelTextColor(m.programLevel)}`}>
                          {m.programLevel}
                        </p>
                        <p className="text-xs text-slate-500">{m.groupName}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                        {m.coachName}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        {m.sessionQuota > 0 ? (
                          <button
                            type="button"
                            onClick={() => setSessionCardMember(m)}
                            title="Klik untuk buka kartu catatan pertemuan"
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                              rem === 0
                                ? 'bg-rose-50 border-rose-300 text-rose-700 font-bold hover:bg-rose-100'
                                : rem <= 2
                                  ? 'bg-amber-50 border-amber-200 text-amber-800 font-semibold hover:bg-amber-100'
                                  : 'bg-sky-50 border-sky-200 text-sky-800 font-semibold hover:bg-sky-100'
                            }`}
                          >
                            <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {summary.usedCount}/{summary.totalQuota} (sisa {rem})
                            </span>
                          </button>
                        ) : isMonthlySppLevel(m.programLevel) ? (
                          <div className="space-y-0.5">
                            <span className="text-sky-700 font-semibold block">SPP Rp250.000</span>
                            {m.firstPaymentDate ? (
                              <span className="text-[11px] text-slate-500 block">
                                Rutin tgl {m.firstPaymentDate.slice(8, 10)}
                              </span>
                            ) : (
                              <span className="text-[11px] text-amber-700 font-sans font-medium block">
                                Tgl bayar SPP belum diisi
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">SPP Bulanan</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold whitespace-nowrap">
                        <span className={statusTextColor(m.status)}>{m.status}</span>
                      </td>
                      {!readOnly && (
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            {m.sessionQuota > 0 && rem <= 1 && (
                              <button
                                type="button"
                                onClick={() => setReminderMember(m)}
                                title="Kirim Pengingat WA"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                WA
                              </button>
                            )}
                            {nextLvl && (
                              <button
                                type="button"
                                onClick={() => handlePromote(m)}
                                title={`Naikkan ke ${nextLvl}`}
                                className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-md transition-colors cursor-pointer"
                              >
                                <ArrowUpRight className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openPrivateContact(m)}
                              title="Kontak Wali Privat (PII)"
                              className="p-1.5 text-slate-500 hover:text-sky-700 hover:bg-sky-50 rounded-md transition-colors cursor-pointer"
                            >
                              <Lock className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(m)}
                              title="Edit Anggota"
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(m)}
                              title="Hapus Anggota"
                              className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit Anggota */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Data Anggota' : 'Tambah Anggota Baru'}
        subtitle="Data atletik ini tampil di Portal Orang Tua (tanpa nomor HP/email/alamat pribadi)."
      >
        <form onSubmit={handleSaveMember} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Kode Anggota</FieldLabel>
              <input
                type="text"
                required
                value={memberCode}
                onChange={(e) => setMemberCode(e.target.value.toUpperCase())}
                className={`${inputClass} font-mono`}
                placeholder="BA-2026-007"
              />
            </div>
            <div>
              <FieldLabel required>Status Keanggotaan</FieldLabel>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as MemberStatus)}
                className={inputClass}
              >
                <option value="Aktif">Aktif</option>
                <option value="Cuti">Cuti</option>
                <option value="Nonaktif">Nonaktif</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Nama Lengkap</FieldLabel>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel required>Nama Panggilan</FieldLabel>
              <input
                type="text"
                required
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <FieldLabel required>Tahun Lahir</FieldLabel>
              <input
                type="number"
                required
                min={1990}
                max={2026}
                value={birthYear}
                onChange={(e) => setBirthYear(Number(e.target.value))}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <FieldLabel required>Jenis Kelamin</FieldLabel>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as MemberGender)}
                className={inputClass}
              >
                <option value="Putra">Putra</option>
                <option value="Putri">Putri</option>
              </select>
            </div>
            <div>
              <FieldLabel required>Tanggal Gabung</FieldLabel>
              <input
                type="date"
                required
                value={joinDate}
                onChange={(e) => setJoinDate(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <FieldLabel required>Jenjang / Kelas</FieldLabel>
              <select
                value={programLevel}
                onChange={(e) => {
                  const lvl = e.target.value as ProgramLevel;
                  setProgramLevel(lvl);
                  if (!editing) {
                    setSessionQuota(isPackageLevel(lvl) ? 8 : 0);
                  }
                }}
                className={inputClass}
              >
                {PROGRAM_LEVELS.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
                {editing?.programLevel === 'Lanjutan' && (
                  <option value="Lanjutan">Lanjutan (Data Lama)</option>
                )}
              </select>
            </div>
            <div>
              <FieldLabel required>Kelompok Latihan</FieldLabel>
              <input
                type="text"
                required
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel required>Pelatih Utama</FieldLabel>
              <input
                type="text"
                required
                list="coaches-list"
                value={coachName}
                onChange={(e) => setCoachName(e.target.value)}
                className={inputClass}
              />
              <datalist id="coaches-list">
                {coaches.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
            <div>
              <FieldLabel>Total Kuota Pertemuan (0 untuk SPP bulanan)</FieldLabel>
              <input
                type="number"
                min={0}
                max={1000}
                value={sessionQuota}
                onChange={(e) => setSessionQuota(Number(e.target.value))}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <FieldLabel>Pertemuan Terpakai Saat Ini</FieldLabel>
              <input
                type="number"
                min={0}
                max={1000}
                value={sessionUsed}
                onChange={(e) => setSessionUsed(Number(e.target.value))}
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>

          {isMonthlySppLevel(programLevel) && (
            <div className="p-3.5 bg-sky-50/70 border border-sky-200 rounded-lg space-y-1.5">
              <FieldLabel>Tanggal Pembayaran Pertama (SPP Bulanan Rp250.000)</FieldLabel>
              <input
                type="date"
                value={firstPaymentDate}
                onChange={(e) => setFirstPaymentDate(e.target.value)}
                className={inputClass}
              />
              <p className="text-[11px] text-sky-800">
                Tagihan SPP Rp250.000 terbit otomatis H-3 sebelum tanggal rutin setiap bulan dengan masa toleransi 5 hari.
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>
              Batal
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              {saving ? 'Menyimpan...' : 'Simpan Anggota'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Kontak Wali Privat (PII Terisolasi) */}
      <Modal
        open={Boolean(contactMember)}
        onClose={() => setContactMember(null)}
        title="Kontak Wali & Catatan Medis (Privat)"
        subtitle={
          contactMember
            ? `${contactMember.fullName} · Tersimpan aman & hanya dapat dilihat admin atau akun Google orang tua tertaut`
            : ''
        }
      >
        <form onSubmit={handleSaveContact} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel>Nama Orang Tua / Wali</FieldLabel>
              <input
                type="text"
                value={parentName}
                onChange={(e) => setParentName(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel>Nomor WhatsApp</FieldLabel>
              <input
                type="tel"
                value={parentPhone}
                onChange={(e) => setParentPhone(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel>Email Google Wali (untuk akses SPP)</FieldLabel>
              <input
                type="email"
                value={parentEmail}
                onChange={(e) => setParentEmail(e.target.value)}
                className={inputClass}
                placeholder="orangtua@gmail.com"
              />
            </div>
            <div>
              <FieldLabel>Kontak Darurat</FieldLabel>
              <input
                type="text"
                value={emergencyContact}
                onChange={(e) => setEmergencyContact(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          <div>
            <FieldLabel>Alamat Domisili</FieldLabel>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <FieldLabel>Catatan Medis / Alergi (bila ada)</FieldLabel>
            <textarea
              rows={2}
              value={medicalNotes}
              onChange={(e) => setMedicalNotes(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setContactMember(null)} className={secondaryBtnClass}>
              Batal
            </button>
            <button type="submit" disabled={contactBusy} className={primaryBtnClass}>
              {contactBusy ? 'Menyimpan...' : 'Simpan Kontak Privat'}
            </button>
          </div>
        </form>
      </Modal>

      <SessionCardModal
        member={sessionCardMember}
        attendance={attendance}
        coaches={coaches}
        memberContacts={memberContacts}
        isCoachOnly={readOnly}
        actorEmail={actorEmail}
        actorName={actorName}
        actorUid={actorUid}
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
