import React, { useMemo, useState } from 'react';
import { CalendarCheck, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  ATTENDANCE_STATUSES,
  BEGINNER_MATERIALS,
  formatDateID,
  PROGRAM_LEVELS,
  type Attendance,
  type AttendanceStatus,
  type Member,
  type ProgramLevel,
} from '../types/club';
import {
  deleteAttendanceRecord,
  extendMemberSessionQuota,
  logAttendanceWithQuotaUpdate,
} from '../services/clubService';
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

interface AttendanceViewProps {
  members: Member[];
  attendance: Attendance[];
  isCoachOnly?: boolean;
  coachDisplayName?: string;
  onRefreshData: () => Promise<void>;
}

export function AttendanceView({
  members,
  attendance,
  isCoachOnly = false,
  coachDisplayName,
  onRefreshData,
}: AttendanceViewProps) {
  const [levelFilter, setLevelFilter] = useState<'Semua' | ProgramLevel>('Semua');
  const [modalOpen, setModalOpen] = useState(false);

  const [selectedMemberId, setSelectedMemberId] = useState(members[0]?.id || '');
  const [sessionDate, setSessionDate] = useState(new Date().toISOString().slice(0, 10));
  const [status, setStatus] = useState<AttendanceStatus>('Hadir');
  const [materialCovered, setMaterialCovered] = useState(BEGINNER_MATERIALS[0]);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const selectedMember = useMemo(
    () => members.find((m) => m.id === selectedMemberId) || members[0] || null,
    [members, selectedMemberId]
  );

  const packageMembers = useMemo(
    () => members.filter((m) => m.sessionQuota > 0 && m.status === 'Aktif'),
    [members]
  );

  const filteredLogs = useMemo(
    () =>
      attendance.filter((a) => levelFilter === 'Semua' || a.programLevel === levelFilter),
    [attendance, levelFilter]
  );

  const handleOpenAdd = (memberId?: string) => {
    const target = memberId || members[0]?.id || '';
    setSelectedMemberId(target);
    const found = members.find((m) => m.id === target);
    const nextIdx = found ? found.sessionUsed % BEGINNER_MATERIALS.length : 0;
    setMaterialCovered(
      found?.programLevel === 'Pemula'
        ? BEGINNER_MATERIALS[nextIdx]
        : 'Program Daya Tahan & Teknik Renang'
    );
    setSessionDate(new Date().toISOString().slice(0, 10));
    setStatus('Hadir');
    setNotes('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMember) return;
    setBusy(true);
    setFeedback(null);
    try {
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
          status,
          materialCovered,
          coachName: coachDisplayName || selectedMember.coachName,
          notes,
        },
        shouldConsume,
        newUsed
      );
      setModalOpen(false);
      setFeedback(
        shouldConsume
          ? `Absensi tersimpan. Pertemuan ${selectedMember.fullName} menjadi ${newUsed}/${selectedMember.sessionQuota}.`
          : `Absensi ${selectedMember.fullName} berhasil dicatat.`
      );
      await onRefreshData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal menyimpan absensi.');
    } finally {
      setBusy(false);
    }
  };

  const handleExtend = async (m: Member, addSessions: number) => {
    await extendMemberSessionQuota(m.id, m.sessionQuota, addSessions);
    setFeedback(`Kuota pertemuan ${m.fullName} ditambah +${addSessions} sesi.`);
    await onRefreshData();
  };

  const handleDelete = async (att: Attendance) => {
    if (!confirm(`Hapus catatan absensi ${att.memberName} (${formatDateID(att.sessionDate)})?`)) return;
    await deleteAttendanceRecord(att.id);
    await onRefreshData();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Absensi &amp; Pertemuan Kelas</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Catat kehadiran setiap sesi. Untuk kelas Pemula &amp; paket sesi, sisa kuota otomatis diperbarui dan langsung terlihat oleh orang tua.
          </p>
        </div>
        <button
          type="button"
          onClick={() => handleOpenAdd()}
          disabled={members.length === 0}
          className={primaryBtnClass}
        >
          <Plus className="w-4 h-4" />
          Catat Pertemuan / Absensi
        </button>
      </div>

      {feedback && (
        <div className="p-3 bg-sky-50 border border-sky-200 rounded-lg text-xs font-medium text-sky-900">
          {feedback}
        </div>
      )}

      {/* Package Session Quota Grid (Kelas Pemula & Lanjutan) */}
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
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleOpenAdd(m.id)}
                      className="flex-1 px-3 py-1.5 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors cursor-pointer"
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
        </div>

        {filteredLogs.length === 0 ? (
          <EmptyState
            icon={<CalendarCheck className="w-5 h-5" />}
            title="Belum Ada Catatan Absensi"
            description="Mulai catat kehadiran dan materi latihan agar orang tua dapat memantau progres anaknya secara online."
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="text-left font-semibold px-4 py-3">Tanggal</th>
                    <th className="text-left font-semibold px-4 py-3">Perenang</th>
                    <th className="text-left font-semibold px-4 py-3">Pertemuan</th>
                    <th className="text-left font-semibold px-4 py-3">Materi Latihan</th>
                    <th className="text-left font-semibold px-4 py-3">Status</th>
                    {!isCoachOnly && (
                      <th className="text-right font-semibold px-4 py-3">Aksi</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLogs.map((att) => (
                    <tr key={att.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDateID(att.sessionDate)}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{att.memberName}</p>
                        <p className="text-xs text-slate-500">
                          <span className="font-mono">{att.memberCode}</span> ·{' '}
                          <span className={levelTextColor(att.programLevel)}>{att.programLevel}</span>
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                        {att.totalSessions > 0 ? `Ke-${att.sessionNumber} / ${att.totalSessions}` : `Sesi ${att.sessionNumber}`}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-slate-900">{att.materialCovered || '-'}</p>
                        {att.notes && <p className="text-xs text-slate-500 mt-0.5">{att.notes}</p>}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold whitespace-nowrap">
                        <span className={statusTextColor(att.status)}>{att.status}</span>
                      </td>
                      {!isCoachOnly && (
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleDelete(att)}
                            className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Modal Catat Pertemuan */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Catat Pertemuan / Absensi"
        subtitle="Status Hadir akan otomatis menambah hitungan pertemuan terpakai pada paket kelas Pemula."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <FieldLabel required>Pilih Perenang</FieldLabel>
            <select
              value={selectedMemberId}
              onChange={(e) => {
                setSelectedMemberId(e.target.value);
                const found = members.find((m) => m.id === e.target.value);
                if (found?.programLevel === 'Pemula') {
                  setMaterialCovered(BEGINNER_MATERIALS[found.sessionUsed % BEGINNER_MATERIALS.length]);
                }
              }}
              className={inputClass}
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.memberCode} — {m.fullName} ({m.programLevel}
                  {m.sessionQuota > 0 ? ` · ${m.sessionUsed}/${m.sessionQuota}` : ''})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
              <FieldLabel required>Status Kehadiran</FieldLabel>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AttendanceStatus)}
                className={inputClass}
              >
                {ATTENDANCE_STATUSES.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </div>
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
            <FieldLabel>Catatan Pelatih untuk Orang Tua</FieldLabel>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={inputClass}
              placeholder="Contoh: Anak semakin percaya diri di air..."
            />
          </div>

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
    </div>
  );
}
