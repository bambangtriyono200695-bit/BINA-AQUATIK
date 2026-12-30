import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  ChevronUp,
  MapPin,
  Plus,
  Search,
  Timer,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import {
  clampStr,
  formatDateID,
  formatMsToSwimTime,
  parseSwimTimeToMs,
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
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from './UI';

interface PbRecordsViewProps {
  members: Member[];
  pbRecords: PbRecord[];
  onRefreshData: () => Promise<void>;
}

interface RaceEventDef {
  key: string;
  distance: number;
  stroke: StrokeType;
  label: string;
  fullLabel: string;
}

// 13 Race Events strictly ordered by distance first (50m -> 100m -> 200m -> 200m IM)
const RACE_EVENTS: RaceEventDef[] = [
  { key: '50_Bebas', distance: 50, stroke: 'Bebas', label: '50m Bebas', fullLabel: '50m Gaya Bebas' },
  { key: '50_Dada', distance: 50, stroke: 'Dada', label: '50m Dada', fullLabel: '50m Gaya Dada' },
  { key: '50_Punggung', distance: 50, stroke: 'Punggung', label: '50m Punggung', fullLabel: '50m Gaya Punggung' },
  { key: '50_Kupu-Kupu', distance: 50, stroke: 'Kupu-Kupu', label: '50m Kupu-Kupu', fullLabel: '50m Gaya Kupu-Kupu' },

  { key: '100_Bebas', distance: 100, stroke: 'Bebas', label: '100m Bebas', fullLabel: '100m Gaya Bebas' },
  { key: '100_Dada', distance: 100, stroke: 'Dada', label: '100m Dada', fullLabel: '100m Gaya Dada' },
  { key: '100_Punggung', distance: 100, stroke: 'Punggung', label: '100m Punggung', fullLabel: '100m Gaya Punggung' },
  { key: '100_Kupu-Kupu', distance: 100, stroke: 'Kupu-Kupu', label: '100m Kupu-Kupu', fullLabel: '100m Gaya Kupu-Kupu' },

  { key: '200_Bebas', distance: 200, stroke: 'Bebas', label: '200m Bebas', fullLabel: '200m Gaya Bebas' },
  { key: '200_Dada', distance: 200, stroke: 'Dada', label: '200m Dada', fullLabel: '200m Gaya Dada' },
  { key: '200_Punggung', distance: 200, stroke: 'Punggung', label: '200m Punggung', fullLabel: '200m Gaya Punggung' },
  { key: '200_Kupu-Kupu', distance: 200, stroke: 'Kupu-Kupu', label: '200m Kupu-Kupu', fullLabel: '200m Gaya Kupu-Kupu' },

  {
    key: '200_Ganti Perorangan',
    distance: 200,
    stroke: 'Ganti Perorangan',
    label: '200m Ganti Perorangan',
    fullLabel: '200m Ganti Perorangan',
  },
];

function matchEventKey(pb: PbRecord): string | null {
  const dist = Number(pb.distance) || 0;
  const rawStroke = (pb.stroke || '').trim().toLowerCase();
  const rawEvent = (pb.eventName || '').trim().toLowerCase();

  let stroke: StrokeType | null = null;
  if (rawStroke === 'bebas' || rawStroke.includes('free')) stroke = 'Bebas';
  else if (rawStroke === 'dada' || rawStroke.includes('breast')) stroke = 'Dada';
  else if (rawStroke === 'punggung' || rawStroke.includes('back')) stroke = 'Punggung';
  else if (rawStroke.includes('kupu') || rawStroke.includes('fly')) stroke = 'Kupu-Kupu';
  else if (rawStroke.includes('ganti') || rawStroke.includes('im') || rawStroke.includes('medley')) {
    stroke = 'Ganti Perorangan';
  }

  let distance = dist;
  if (!distance) {
    const m = rawEvent.match(/\b(50|100|200)\s*m?\b/);
    if (m) distance = Number(m[1]);
  }
  if (!stroke) {
    if (rawEvent.includes('bebas') || rawEvent.includes('free')) stroke = 'Bebas';
    else if (rawEvent.includes('dada') || rawEvent.includes('breast')) stroke = 'Dada';
    else if (rawEvent.includes('punggung') || rawEvent.includes('back')) stroke = 'Punggung';
    else if (rawEvent.includes('kupu') || rawEvent.includes('fly')) stroke = 'Kupu-Kupu';
    else if (rawEvent.includes('ganti') || rawEvent.includes('im') || rawEvent.includes('medley')) {
      stroke = 'Ganti Perorangan';
    }
  }

  if (!stroke || !distance) return null;
  const candidate = `${distance}_${stroke}`;
  return RACE_EVENTS.some((ev) => ev.key === candidate) ? candidate : null;
}

/**
 * Backwards-compatible parser so new entries store `place` inside `notes`
 * (keeping Firestore schema/rules untouched) and all legacy notes remain fully visible.
 */
function parsePbMeta(rawNotes: string): { place: string; coachNotes: string } {
  const clean = (rawNotes || '').trim();
  if (!clean) return { place: '', coachNotes: '' };
  if (clean.startsWith('Tempat:')) {
    const body = clean.slice('Tempat:'.length).trim();
    const sepIdx = body.indexOf('|');
    if (sepIdx >= 0) {
      return {
        place: body.slice(0, sepIdx).trim(),
        coachNotes: body.slice(sepIdx + 1).trim(),
      };
    }
    return { place: body, coachNotes: '' };
  }
  return { place: '', coachNotes: clean };
}

function formatPbNotesForSave(place: string, coachNotes: string): string {
  const cleanPlace = place.trim();
  const cleanNote = coachNotes.trim();
  if (cleanPlace && cleanNote) return clampStr(`Tempat: ${cleanPlace} | ${cleanNote}`, 250);
  if (cleanPlace) return clampStr(`Tempat: ${cleanPlace}`, 250);
  return clampStr(cleanNote, 250);
}

export function PbRecordsView({ members, pbRecords, onRefreshData }: PbRecordsViewProps) {
  const [search, setSearch] = useState('');
  const [expandedMemberId, setExpandedMemberId] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<{
    memberId: string;
    eventKey: string;
  } | null>(null);

  // Add Record modal inside Detail view
  const [addOpen, setAddOpen] = useState(false);
  const [timeStr, setTimeStr] = useState('');
  const [meetName, setMeetName] = useState('');
  const [meetDate, setMeetDate] = useState(new Date().toISOString().slice(0, 10));
  const [place, setPlace] = useState('');
  const [coachNotes, setCoachNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Pre-index all existing PB records by memberId -> eventKey -> PbRecord[]
  // Read-only in memory: zero existing data is ever modified or deleted.
  const pbIndex = useMemo(() => {
    const byMember = new Map<string, Map<string, PbRecord[]>>();
    for (const pb of pbRecords) {
      const eventKey = matchEventKey(pb);
      if (!eventKey || !pb.memberId) continue;
      let memberMap = byMember.get(pb.memberId);
      if (!memberMap) {
        memberMap = new Map<string, PbRecord[]>();
        byMember.set(pb.memberId, memberMap);
      }
      const list = memberMap.get(eventKey) || [];
      list.push(pb);
      memberMap.set(eventKey, list);
    }
    return byMember;
  }, [pbRecords]);

  // Build athlete card summaries (athletes with PB > 0 first, then alphabetical)
  const athleteCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members
      .filter((m) => {
        if (!q) return true;
        return (
          m.fullName.toLowerCase().includes(q) ||
          (m.nickname || '').toLowerCase().includes(q) ||
          (m.memberCode || '').toLowerCase().includes(q)
        );
      })
      .map((m) => {
        const eventMap = pbIndex.get(m.id);
        const pbCount = eventMap ? eventMap.size : 0;
        return { member: m, eventMap, pbCount };
      })
      .sort((a, b) => {
        if ((a.pbCount > 0) !== (b.pbCount > 0)) return b.pbCount - a.pbCount;
        return a.member.fullName.localeCompare(b.member.fullName, 'id-ID');
      });
  }, [members, pbIndex, search]);

  const activeDetail = useMemo(() => {
    if (!selectedDetail) return null;
    const member = members.find((m) => m.id === selectedDetail.memberId);
    const eventDef = RACE_EVENTS.find((ev) => ev.key === selectedDetail.eventKey);
    if (!member || !eventDef) return null;

    const rawList = pbIndex.get(member.id)?.get(eventDef.key) || [];
    // History ordered newest first by date (tie-break fastest time first)
    const history = [...rawList].sort(
      (a, b) =>
        (b.meetDate || '').localeCompare(a.meetDate || '') ||
        (a.timeMs || 0) - (b.timeMs || 0)
    );
    // Fastest record overall is the PB
    const best =
      rawList.length > 0
        ? [...rawList].sort((a, b) => (a.timeMs || Infinity) - (b.timeMs || Infinity))[0]
        : null;

    return { member, eventDef, history, best };
  }, [selectedDetail, members, pbIndex]);

  const toggleCard = (memberId: string) => {
    setExpandedMemberId((prev) => (prev === memberId ? null : memberId));
  };

  const openAddModal = () => {
    setTimeStr('');
    setMeetName('');
    setMeetDate(new Date().toISOString().slice(0, 10));
    setPlace('');
    setCoachNotes('');
    setFormError(null);
    setAddOpen(true);
  };

  const handleSaveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDetail) return;
    const { member, eventDef, best } = activeDetail;

    const ms = parseSwimTimeToMs(timeStr);
    if (ms === null || ms <= 0) {
      setFormError('Format waktu belum valid. Contoh: 00:28.45, 01:05.12, atau 28.45.');
      return;
    }
    const cleanMeet = meetName.trim();
    if (cleanMeet.length < 2) {
      setFormError('Nama event minimal 2 karakter.');
      return;
    }

    const isNewPB = !best || ms < best.timeMs;
    const defaultCourse: CourseType = best?.course || 'LCM (50m)';
    const normalizedTime = formatMsToSwimTime(ms);

    setBusy(true);
    setFormError(null);
    setFeedback(null);
    try {
      await savePbRecord({
        memberId: member.id,
        memberCode: member.memberCode,
        memberName: member.fullName,
        programLevel: member.programLevel,
        stroke: eventDef.stroke,
        distance: eventDef.distance,
        eventName: eventDef.fullLabel,
        course: defaultCourse,
        timeStr: normalizedTime,
        timeMs: ms,
        isOfficialPB: isNewPB,
        meetName: cleanMeet,
        meetDate,
        notes: formatPbNotesForSave(place, coachNotes),
      });
      setAddOpen(false);
      setFeedback(
        isNewPB
          ? `PB baru tersimpan untuk ${member.fullName} — ${eventDef.label} (${normalizedTime}).`
          : `Catatan waktu ${normalizedTime} berhasil ditambahkan ke riwayat ${eventDef.label}.`
      );
      await onRefreshData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan catatan PB.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRecord = async (pb: PbRecord, memberName: string, eventLabel: string) => {
    if (!confirm(`Hapus catatan ${pb.timeStr} (${eventLabel}) milik ${memberName}?`)) return;
    try {
      await deletePbRecord(pb.id);
      setFeedback(`Catatan ${pb.timeStr} dihapus.`);
      await onRefreshData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal menghapus catatan PB.');
    }
  };

  // --- DETAIL VIEW FOR A SINGLE RACE EVENT ---
  if (activeDetail) {
    const { member, eventDef, history, best } = activeDetail;
    return (
      <div className="space-y-4 max-w-3xl mx-auto">
        <button
          type="button"
          onClick={() => {
            setSelectedDetail(null);
            setFeedback(null);
          }}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-700 hover:text-sky-900 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Catatan PB
        </button>

        {/* Detail Header Card */}
        <div className="bg-white border border-sky-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-3.5">
            <img
              src="/basc-logo.png"
              alt="Logo Bina Aquatik SC"
              className="w-12 h-12 sm:w-14 sm:h-14 object-contain shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold tracking-wider text-sky-700 uppercase">
                Bina Aquatik SC
              </p>
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#0B2A59] leading-tight">
                {eventDef.label}
              </h1>
              <p className="text-sm text-slate-600 font-medium truncate mt-0.5">
                {member.fullName}
              </p>
            </div>
          </div>

          {/* Best PB Highlight */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-sky-50 border border-sky-200 rounded-xl p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-white border border-sky-200 flex items-center justify-center shrink-0">
                <Trophy className={`w-5 h-5 ${best ? 'text-amber-500' : 'text-slate-300'}`} />
              </div>
              <div>
                <p className="text-xs font-semibold text-sky-800">PB Terbaik</p>
                {best ? (
                  <p className="text-2xl sm:text-3xl font-extrabold font-mono text-[#0B2A59] tabular-nums leading-tight">
                    {best.timeStr}
                  </p>
                ) : (
                  <p className="text-lg font-bold text-slate-400">
                    — Belum ada PB
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={openAddModal}
              className={`${primaryBtnClass} justify-center sm:w-auto`}
            >
              <Plus className="w-4 h-4" />
              Tambah Catatan
            </button>
          </div>
        </div>

        {feedback && (
          <div className="p-3 bg-sky-50 border border-sky-200 rounded-xl text-xs font-medium text-sky-900">
            {feedback}
          </div>
        )}

        {/* History List (newest first) */}
        <section className="space-y-2.5">
          <h2 className="text-sm font-bold text-[#0B2A59] px-1">
            Riwayat Catatan ({history.length})
          </h2>

          {history.length === 0 ? (
            <EmptyState
              icon={<Timer className="w-5 h-5" />}
              title="Belum Ada Catatan Waktu"
              description={`Klik tombol "+ Tambah Catatan" untuk menyimpan waktu pertama ${member.fullName} di nomor ${eventDef.label}.`}
            />
          ) : (
            <div className="space-y-2.5">
              {history.map((pb) => {
                const isFastest = best !== null && pb.id === best.id;
                const { place, coachNotes: noteText } = parsePbMeta(pb.notes);
                return (
                  <div
                    key={pb.id}
                    className={`bg-white rounded-xl p-4 border transition-colors ${
                      isFastest
                        ? 'border-sky-300 ring-1 ring-sky-200/70 shadow-sm'
                        : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xl font-extrabold text-[#0B2A59] tabular-nums">
                            {pb.timeStr}
                          </span>
                          {isFastest && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-300 text-amber-800 text-[11px] font-bold">
                              <Trophy className="w-3.5 h-3.5 text-amber-500" />
                              Tercepat (PB)
                            </span>
                          )}
                        </div>

                        <p className="text-sm font-semibold text-slate-900">
                          {pb.meetName || 'Time Trial / Lomba'}
                        </p>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Calendar className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                            {formatDateID(pb.meetDate)}
                          </span>
                          {place && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                              {place}
                            </span>
                          )}
                        </div>

                        {noteText && (
                          <p className="text-xs text-slate-600 bg-slate-50 border border-slate-100 rounded-lg px-2.5 py-1.5 mt-1">
                            {noteText}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteRecord(pb, member.fullName, eventDef.label)}
                        title="Hapus catatan ini"
                        aria-label={`Hapus catatan ${pb.timeStr}`}
                        className="p-1.5 text-slate-300 hover:text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer shrink-0 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Modal Tambah Catatan */}
        <Modal
          open={addOpen}
          onClose={() => !busy && setAddOpen(false)}
          title={`Tambah Catatan · ${eventDef.label}`}
          subtitle={`${member.fullName} · PB otomatis memakai waktu tercepat.`}
        >
          <form onSubmit={handleSaveRecord} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <FieldLabel required>Waktu (MM:SS.cc)</FieldLabel>
                <input
                  type="text"
                  required
                  value={timeStr}
                  onChange={(e) => setTimeStr(e.target.value)}
                  placeholder="Contoh: 00:32.45"
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div>
                <FieldLabel required>Tanggal</FieldLabel>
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
              <FieldLabel required>Nama Event</FieldLabel>
              <input
                type="text"
                required
                value={meetName}
                onChange={(e) => setMeetName(e.target.value)}
                placeholder="Contoh: Time Trial Internal / Kejurprov"
                className={inputClass}
              />
            </div>

            <div>
              <FieldLabel>Tempat</FieldLabel>
              <input
                type="text"
                value={place}
                onChange={(e) => setPlace(e.target.value)}
                placeholder="Contoh: Kolam Renang GOR (opsional)"
                className={inputClass}
              />
            </div>

            <div>
              <FieldLabel>Catatan Pelatih (boleh kosong)</FieldLabel>
              <textarea
                rows={2}
                value={coachNotes}
                onChange={(e) => setCoachNotes(e.target.value)}
                placeholder="Catatan singkat untuk atlet (opsional)"
                className={inputClass}
              />
            </div>

            {formError && (
              <p className="text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {formError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setAddOpen(false)}
                className={secondaryBtnClass}
              >
                Batal
              </button>
              <button type="submit" disabled={busy} className={primaryBtnClass}>
                {busy ? 'Menyimpan...' : 'Simpan Catatan'}
              </button>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  // --- MAIN VIEW: ACCORDION CARDS PER ATHLETE ---
  return (
    <div className="space-y-4 max-w-4xl mx-auto">
      {/* Header Menu */}
      <div className="bg-white border border-sky-200 rounded-2xl p-4 sm:p-5 shadow-sm flex items-center gap-4">
        <img
          src="/basc-logo.png"
          alt="Logo Bina Aquatik SC"
          className="w-14 h-14 sm:w-16 sm:h-16 object-contain shrink-0"
        />
        <div className="min-w-0">
          <p className="text-xs font-extrabold tracking-widest text-sky-700 uppercase">
            BINA AQUATIK SC
          </p>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#0B2A59] tracking-tight leading-tight">
            Catatan PB Atlet
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 font-medium mt-0.5">
            Head Coach: Bambang Triyono
          </p>
        </div>
      </div>

      {/* Search Box */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama atlet..."
          aria-label="Cari nama atlet"
          className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 shadow-sm"
        />
      </div>

      {/* Athlete Accordion Cards (max 1 open at a time, all collapsed initially) */}
      {athleteCards.length === 0 ? (
        <EmptyState
          icon={<Users className="w-5 h-5" />}
          title="Atlet Tidak Ditemukan"
          description="Coba ketik nama atlet lain pada kotak pencarian."
        />
      ) : (
        <div className="space-y-2.5">
          {athleteCards.map(({ member, eventMap, pbCount }) => {
            const isExpanded = expandedMemberId === member.id;
            return (
              <div
                key={member.id}
                className={`bg-white rounded-2xl border overflow-hidden transition-all ${
                  isExpanded
                    ? 'border-sky-400 ring-1 ring-sky-200 shadow-md'
                    : 'border-slate-200 shadow-sm hover:border-sky-300'
                }`}
              >
                {/* Collapsed / Toggle Header */}
                <button
                  type="button"
                  onClick={() => toggleCard(member.id)}
                  aria-expanded={isExpanded}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src="/basc-logo.png"
                      alt="BASC"
                      className="w-8 h-8 object-contain shrink-0"
                    />
                    <span className="text-sm sm:text-base font-bold text-[#0B2A59] truncate">
                      {member.fullName}
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums ${
                        pbCount > 0
                          ? 'bg-sky-50 text-sky-800 border border-sky-200'
                          : 'bg-slate-100 text-slate-500 border border-slate-200'
                      }`}
                    >
                      {pbCount} PB
                    </span>
                    <span className="text-sky-700">
                      {isExpanded ? (
                        <ChevronUp className="w-5 h-5" />
                      ) : (
                        <ChevronDown className="w-5 h-5" />
                      )}
                    </span>
                  </div>
                </button>

                {/* Expanded 4-Column Grid of 13 Race Events */}
                {isExpanded && (
                  <div className="px-3 pb-3.5 sm:px-4 sm:pb-4 pt-1 border-t border-slate-100 bg-white">
                    <div className="grid grid-cols-4 gap-1.5 sm:gap-2.5 pt-2.5">
                      {RACE_EVENTS.map((ev) => {
                        const list = eventMap?.get(ev.key) || [];
                        const best =
                          list.length > 0
                            ? [...list].sort(
                                (a, b) => (a.timeMs || Infinity) - (b.timeMs || Infinity)
                              )[0]
                            : null;
                        const hasPB = best !== null;

                        return (
                          <button
                            key={ev.key}
                            type="button"
                            onClick={() =>
                              setSelectedDetail({
                                memberId: member.id,
                                eventKey: ev.key,
                              })
                            }
                            className={`rounded-xl p-2 sm:p-3 border text-left transition-all cursor-pointer flex flex-col justify-between min-h-[76px] sm:min-h-[86px] ${
                              hasPB
                                ? 'bg-sky-50 border-sky-300 hover:bg-sky-100 hover:border-sky-400'
                                : 'bg-slate-50 border-slate-200 hover:bg-slate-100 hover:border-slate-300'
                            }`}
                          >
                            <span
                              className={`text-[10px] sm:text-xs font-bold leading-tight break-words ${
                                hasPB ? 'text-sky-900' : 'text-slate-600'
                              }`}
                            >
                              {ev.label}
                            </span>

                            {hasPB ? (
                              <span className="font-mono text-[11px] sm:text-base font-extrabold text-[#0B2A59] tabular-nums mt-1.5 leading-none">
                                {best.timeStr}
                              </span>
                            ) : (
                              <div className="mt-1.5 leading-tight">
                                <span className="block text-sm sm:text-base font-bold text-slate-400 leading-none">
                                  —
                                </span>
                                <span className="block text-[9px] sm:text-[11px] text-slate-400 mt-0.5">
                                  Belum ada PB
                                </span>
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
