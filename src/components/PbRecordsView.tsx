import React, { useMemo, useState } from 'react';
import { Plus, Search, Timer, Trash2, Trophy } from 'lucide-react';
import {
  buildMemberMap,
  COURSES,
  DISTANCES,
  formatDateID,
  formatMsToSwimTime,
  parseSwimTimeToMs,
  resolveMemberIdentity,
  STROKES,
  type CourseType,
  type Member,
  type PbRecord,
  type StrokeType,
} from '../types/club';
import { deletePbRecord, savePbRecord } from '../services/clubService';
import {
  EmptyState,
  FieldLabel,
  inputClass,
  levelTextColor,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from './UI';

interface PbRecordsViewProps {
  members: Member[];
  pbRecords: PbRecord[];
  onRefreshData: () => Promise<void>;
}

export function PbRecordsView({ members, pbRecords, onRefreshData }: PbRecordsViewProps) {
  const [search, setSearch] = useState('');
  const [strokeFilter, setStrokeFilter] = useState<'Semua' | StrokeType>('Semua');
  const [courseFilter, setCourseFilter] = useState<'Semua' | CourseType>('Semua');
  const [viewMode, setViewMode] = useState<'semua' | 'ranking'>('semua');

  const [modalOpen, setModalOpen] = useState(false);
  const [memberId, setMemberId] = useState(members[0]?.id || '');
  const [stroke, setStroke] = useState<StrokeType>('Bebas');
  const [distance, setDistance] = useState<number>(50);
  const [course, setCourse] = useState<CourseType>('LCM (50m)');
  const [timeStr, setTimeStr] = useState('00:32.45');
  const [meetName, setMeetName] = useState('Time Trial Internal Bina Aquatik');
  const [meetDate, setMeetDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const memberMap = useMemo(() => buildMemberMap(members), [members]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pbRecords.filter((p) => {
      if (strokeFilter !== 'Semua' && p.stroke !== strokeFilter) return false;
      if (courseFilter !== 'Semua' && p.course !== courseFilter) return false;
      if (!q) return true;
      const id = resolveMemberIdentity(memberMap, p);
      return (
        id.memberName.toLowerCase().includes(q) ||
        id.memberCode.toLowerCase().includes(q) ||
        p.eventName.toLowerCase().includes(q) ||
        p.meetName.toLowerCase().includes(q)
      );
    });
  }, [pbRecords, memberMap, search, strokeFilter, courseFilter]);

  const rankingRows = useMemo(() => {
    const bestMap = new Map<string, PbRecord>();
    for (const p of filtered) {
      const key = `${p.memberId}__${p.eventName}__${p.course}`;
      const existing = bestMap.get(key);
      if (!existing || p.timeMs < existing.timeMs) {
        bestMap.set(key, p);
      }
    }
    return Array.from(bestMap.values()).sort(
      (a, b) => a.eventName.localeCompare(b.eventName) || a.timeMs - b.timeMs
    );
  }, [filtered]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const member = members.find((m) => m.id === memberId);
    if (!member) return;
    const ms = parseSwimTimeToMs(timeStr);
    if (ms === null || ms <= 0) {
      setFeedback('Format waktu tidak valid. Gunakan MM:SS.cc (contoh 00:28.45 atau 01:05.12).');
      return;
    }

    const eventName = `${distance}m Gaya ${stroke}`;
    const prevBest = pbRecords
      .filter((p) => p.memberId === member.id && p.eventName === eventName && p.course === course)
      .sort((a, b) => a.timeMs - b.timeMs)[0];

    const isNewPB = !prevBest || ms < prevBest.timeMs;

    setBusy(true);
    setFeedback(null);
    try {
      const normalizedStr = formatMsToSwimTime(ms);
      await savePbRecord({
        memberId: member.id,
        memberCode: member.memberCode,
        memberName: member.fullName,
        programLevel: member.programLevel,
        stroke,
        distance,
        eventName,
        course,
        timeStr: normalizedStr,
        timeMs: ms,
        isOfficialPB: isNewPB,
        meetName,
        meetDate,
        notes:
          notes ||
          (isNewPB && prevBest
            ? `Rekor PB baru! Lebih cepat ${((prevBest.timeMs - ms) / 1000).toFixed(2)} detik.`
            : notes),
      });
      setModalOpen(false);
      setNotes('');
      setFeedback(
        isNewPB
          ? `PB BARU tercatat untuk ${member.fullName} — ${eventName} (${normalizedStr})!`
          : `Catatan waktu ${member.fullName} (${normalizedStr}) berhasil disimpan.`
      );
      await onRefreshData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal menyimpan waktu PB.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (p: PbRecord) => {
    const id = resolveMemberIdentity(memberMap, p);
    if (!confirm(`Hapus catatan ${p.eventName} milik ${id.memberName}?`)) return;
    await deletePbRecord(p.id);
    await onRefreshData();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Catatan PB &amp; Prestasi Event</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Input waktu resmi kejuaraan atau time trial. Sistem otomatis mendeteksi pemecahan rekor PB baru per nomor lomba.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setMemberId(members[0]?.id || '');
            setModalOpen(true);
          }}
          disabled={members.length === 0}
          className={primaryBtnClass}
        >
          <Plus className="w-4 h-4" />
          Input Waktu PB
        </button>
      </div>

      {feedback && (
        <div className="p-3 bg-sky-50 border border-sky-200 rounded-lg text-xs font-medium text-sky-900">
          {feedback}
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari atlet, nomor lomba, atau event..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('semua')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'semua' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Semua Riwayat
            </button>
            <button
              type="button"
              onClick={() => setViewMode('ranking')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'ranking' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              PB Terbaik Klub
            </button>
          </div>
          <select
            value={strokeFilter}
            onChange={(e) => setStrokeFilter(e.target.value as 'Semua' | StrokeType)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="Semua">Semua Gaya</option>
            {STROKES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value as 'Semua' | CourseType)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="Semua">Semua Kolam</option>
            {COURSES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      {(viewMode === 'semua' ? filtered : rankingRows).length === 0 ? (
        <EmptyState
          icon={<Timer className="w-5 h-5" />}
          title="Belum Ada Catatan PB"
          description="Tambahkan catatan waktu lomba atau time trial agar orang tua dapat melihat grafik perkembangan PB anaknya."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Atlet</th>
                  <th className="text-left font-semibold px-4 py-3">Nomor Lomba</th>
                  <th className="text-left font-semibold px-4 py-3">Kolam</th>
                  <th className="text-right font-semibold px-4 py-3">Waktu</th>
                  <th className="text-left font-semibold px-4 py-3">Event &amp; Tanggal</th>
                  <th className="text-left font-semibold px-4 py-3">Status</th>
                  <th className="text-right font-semibold px-4 py-3">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(viewMode === 'semua' ? filtered : rankingRows).map((pb) => {
                  const id = resolveMemberIdentity(memberMap, pb);
                  return (
                  <tr key={pb.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{id.memberName}</p>
                      <p className="text-xs text-slate-500">
                        <span className="font-mono">{id.memberCode}</span> ·{' '}
                        <span className={levelTextColor(id.programLevel)}>{id.programLevel}</span>
                      </p>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">
                      {pb.eventName}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">{pb.course}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-sky-700 tabular-nums whitespace-nowrap">
                      {pb.timeStr}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-slate-900">{pb.meetName}</p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {formatDateID(pb.meetDate)}
                        {pb.notes ? ` · ${pb.notes}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold whitespace-nowrap">
                      {pb.isOfficialPB ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <Trophy className="w-3.5 h-3.5" /> PB Resmi
                        </span>
                      ) : (
                        <span className="text-slate-500">Riwayat</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(pb)}
                        className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Input PB */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Input Catatan Waktu / PB"
        subtitle="Gunakan format MM:SS.cc (contoh: 00:26.45 atau 01:18.40)."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <FieldLabel required>Pilih Perenang</FieldLabel>
            <select
              value={memberId}
              onChange={(e) => setMemberId(e.target.value)}
              className={inputClass}
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.memberCode} — {m.fullName} ({m.programLevel})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <FieldLabel required>Gaya</FieldLabel>
              <select
                value={stroke}
                onChange={(e) => setStroke(e.target.value as StrokeType)}
                className={inputClass}
              >
                {STROKES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel required>Jarak (meter)</FieldLabel>
              <select
                value={distance}
                onChange={(e) => setDistance(Number(e.target.value))}
                className={inputClass}
              >
                {DISTANCES.map((d) => (
                  <option key={d} value={d}>{d}m</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel required>Jenis Kolam</FieldLabel>
              <select
                value={course}
                onChange={(e) => setCourse(e.target.value as CourseType)}
                className={inputClass}
              >
                {COURSES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Catatan Waktu (MM:SS.cc)</FieldLabel>
              <input
                type="text"
                required
                value={timeStr}
                onChange={(e) => setTimeStr(e.target.value)}
                className={`${inputClass} font-mono`}
                placeholder="00:28.45"
              />
            </div>
            <div>
              <FieldLabel required>Tanggal Lomba / Time Trial</FieldLabel>
              <input
                type="date"
                required
                value={meetDate}
                onChange={(e) => setMeetDate(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <FieldLabel required>Nama Kejuaraan / Event</FieldLabel>
            <input
              type="text"
              required
              value={meetName}
              onChange={(e) => setMeetName(e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <FieldLabel>Catatan Tambahan</FieldLabel>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={inputClass}
              placeholder="Kosongkan agar otomatis menghitung selisih PB..."
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>
              Batal
            </button>
            <button type="submit" disabled={busy} className={primaryBtnClass}>
              {busy ? 'Menyimpan...' : 'Simpan Catatan Waktu'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
