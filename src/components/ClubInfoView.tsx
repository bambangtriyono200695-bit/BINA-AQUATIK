import React, { useState } from 'react';
import {
  Check,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  COURSES,
  formatDateID,
  formatRupiah,
  PROGRAM_LEVELS,
  type Announcement,
  type AnnouncementCategory,
  type ClubMeta,
  type Coach,
  type CourseType,
  type EventStatus,
  type Member,
  type ProgramLevel,
  type Registration,
  type Schedule,
  type SwimEvent,
} from '../types/club';
import {
  approveNewMemberRegistration,
  deleteAnnouncement,
  deleteCoach,
  deleteEvent,
  deleteSchedule,
  grantStaffRole,
  saveAnnouncement,
  saveClubMeta,
  saveCoach,
  saveEvent,
  saveSchedule,
  updateRegistrationStatus,
} from '../services/clubService';
import {
  FieldLabel,
  inputClass,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
  statusTextColor,
} from './UI';

interface ClubInfoViewProps {
  members: Member[];
  schedules: Schedule[];
  events: SwimEvent[];
  announcements: Announcement[];
  coaches: Coach[];
  registrations: Registration[];
  clubMeta: ClubMeta | null;
  onRefreshData: () => Promise<void>;
}

type ClubSubTab = 'jadwal' | 'event' | 'pengumuman' | 'pelatih' | 'pendaftaran' | 'pengaturan';

export function ClubInfoView({
  members,
  schedules,
  events,
  announcements,
  coaches,
  registrations,
  clubMeta,
  onRefreshData,
}: ClubInfoViewProps) {
  const [subTab, setSubTab] = useState<ClubSubTab>('jadwal');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [approvingId, setApprovingId] = useState<string | null>(null);

  // Schedule Modal
  const [schOpen, setSchOpen] = useState(false);
  const [schTitle, setSchTitle] = useState('');
  const [schLevel, setSchLevel] = useState<ProgramLevel | 'Semua Level'>('Pemula');
  const [schDay, setSchDay] = useState('Sabtu & Minggu');
  const [schStart, setSchStart] = useState('08:00');
  const [schEnd, setSchEnd] = useState('09:30');
  const [schPool, setSchPool] = useState('Kolam Renang Tirta Kencana');
  const [schLane, setSchLane] = useState('Lintasan 1–2');
  const [schCoach, setSchCoach] = useState(coaches[0]?.name || 'Coach Rina Sari');

  // Event Modal
  const [evtOpen, setEvtOpen] = useState(false);
  const [evtTitle, setEvtTitle] = useState('');
  const [evtOrg, setEvtOrg] = useState('Internal Bina Aquatik SC');
  const [evtLoc, setEvtLoc] = useState('Kolam Renang Tirta Kencana');
  const [evtDate, setEvtDate] = useState('2027-01-24');
  const [evtDeadline, setEvtDeadline] = useState('2027-01-15');
  const [evtCourse, setEvtCourse] = useState<CourseType>('SCM (25m)');
  const [evtStatus, setEvtStatus] = useState<EventStatus>('Buka Pendaftaran');
  const [evtFee, setEvtFee] = useState(100000);
  const [evtCats, setEvtCats] = useState('50m Bebas, 50m Dada, 50m Punggung');
  const [evtNotes, setEvtNotes] = useState('');

  // Announcement Modal
  const [annOpen, setAnnOpen] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annCat, setAnnCat] = useState<AnnouncementCategory>('Umum');
  const [annTarget, setAnnTarget] = useState<ProgramLevel | 'Semua Level'>('Semua Level');
  const [annContent, setAnnContent] = useState('');
  const [annPinned, setAnnPinned] = useState(false);

  // Coach Modal
  const [cchOpen, setCchOpen] = useState(false);
  const [cchName, setCchName] = useState('');
  const [cchRole, setCchRole] = useState('Pelatih Kelas Pemula');
  const [cchLicense, setCchLicense] = useState('');
  const [cchSpec, setCchSpec] = useState('');
  const [cchYears, setCchYears] = useState(3);
  const [cchBio, setCchBio] = useState('');

  // Club Meta Form
  const [clubName, setClubName] = useState(clubMeta?.clubName || 'Bina Aquatik SC');
  const [poolAddress, setPoolAddress] = useState(clubMeta?.poolAddress || '');
  const [bankInfo, setBankInfo] = useState(clubMeta?.bankInfo || '');
  const [adminContact, setAdminContact] = useState(clubMeta?.adminContact || '');

  // Grant Staff Role
  const [staffUid, setStaffUid] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState<'admin' | 'pelatih'>('pelatih');

  const pendingCount = registrations.filter((r) => r.status === 'Menunggu').length;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Operasional &amp; Informasi Klub</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Kelola jadwal kolam, kalender kejuaraan, pengumuman, tim pelatih, pendaftaran online, dan pengaturan klub.
        </p>
      </div>

      {feedback && (
        <div className="p-3 bg-sky-50 border border-sky-200 rounded-lg text-xs font-medium text-sky-900">
          {feedback}
        </div>
      )}

      {/* Sub-navigation tabs */}
      <div className="flex items-center gap-6 border-b border-slate-200 overflow-x-auto">
        {([
          ['jadwal', 'Jadwal Latihan'],
          ['event', 'Event & Lomba'],
          ['pengumuman', 'Pengumuman'],
          ['pelatih', 'Tim Pelatih'],
          ['pendaftaran', `Pendaftaran (${pendingCount})`],
          ['pengaturan', 'Pengaturan Klub'],
        ] as [ClubSubTab, string][]).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubTab(key)}
            className={`pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === key
                ? 'border-sky-600 text-sky-700'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* JADWAL */}
      {subTab === 'jadwal' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={() => setSchOpen(true)} className={primaryBtnClass}>
              <Plus className="w-4 h-4" /> Tambah Jadwal
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {schedules.map((s) => (
              <div key={s.id} className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-sky-700">{s.programLevel}</p>
                  <h3 className="text-base font-bold text-slate-900">{s.title}</h3>
                  <p className="text-sm text-slate-700 tabular-nums">
                    {s.dayOfWeek} · {s.startTime}–{s.endTime}
                  </p>
                  <p className="text-xs text-slate-500">
                    {s.poolLocation} ({s.laneInfo}) · {s.coachName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteSchedule(s.id);
                    await onRefreshData();
                  }}
                  className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* EVENT & LOMBA */}
      {subTab === 'event' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={() => setEvtOpen(true)} className={primaryBtnClass}>
              <Plus className="w-4 h-4" /> Tambah Event Lomba
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {events.map((ev) => (
              <div key={ev.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-slate-500">
                      {formatDateID(ev.eventDate)} · {ev.course} ·{' '}
                      <span className={`font-semibold ${statusTextColor(ev.status)}`}>{ev.status}</span>
                    </p>
                    <h3 className="text-base font-bold text-slate-900 mt-0.5">{ev.title}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteEvent(ev.id);
                      await onRefreshData();
                    }}
                    className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-xs text-slate-600">
                  {ev.organizer} · {ev.location} · Biaya {formatRupiah(ev.entryFee)}
                </p>
                <p className="text-xs text-slate-500">
                  Batas daftar: {formatDateID(ev.registrationDeadline)}
                </p>
                {ev.categories.length > 0 && (
                  <p className="text-xs text-slate-700">
                    <span className="font-semibold">Nomor: </span>
                    {ev.categories.join(', ')}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PENGUMUMAN */}
      {subTab === 'pengumuman' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={() => setAnnOpen(true)} className={primaryBtnClass}>
              <Plus className="w-4 h-4" /> Buat Pengumuman
            </button>
          </div>
          <div className="space-y-3">
            {announcements.map((ann) => (
              <div key={ann.id} className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs text-slate-500">
                    {ann.category} · Target {ann.targetLevel} · {formatDateID(ann.publishedDate)}
                    {ann.isPinned ? ' · Disematkan' : ''}
                  </p>
                  <h3 className="text-base font-bold text-slate-900">{ann.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{ann.content}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteAnnouncement(ann.id);
                    await onRefreshData();
                  }}
                  className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TIM PELATIH */}
      {subTab === 'pelatih' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={() => setCchOpen(true)} className={primaryBtnClass}>
              <Plus className="w-4 h-4" /> Tambah Pelatih
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {coaches.map((c) => (
              <div key={c.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-sky-700">{c.role}</p>
                    <h3 className="text-base font-bold text-slate-900">{c.name}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteCoach(c.id);
                      await onRefreshData();
                    }}
                    className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-xs text-slate-500">{c.license} · {c.experienceYears} th</p>
                <p className="text-xs text-slate-600 leading-relaxed pt-1">{c.bio}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PENDAFTARAN ONLINE */}
      {subTab === 'pendaftaran' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {registrations.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-10">
              Belum ada pengajuan pendaftaran online dari orang tua.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="text-left font-semibold px-4 py-3">Jenis</th>
                    <th className="text-left font-semibold px-4 py-3">Perenang &amp; Level</th>
                    <th className="text-left font-semibold px-4 py-3">Orang Tua &amp; Kontak</th>
                    <th className="text-left font-semibold px-4 py-3">Catatan</th>
                    <th className="text-left font-semibold px-4 py-3">Status</th>
                    <th className="text-right font-semibold px-4 py-3">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {registrations.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 text-xs font-semibold text-slate-800 whitespace-nowrap">
                        {r.requestType}
                        {r.eventTitle && <p className="font-normal text-slate-500">{r.eventTitle}</p>}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{r.swimmerName}</p>
                        <p className="text-xs text-slate-500">
                          {r.programLevel}
                          {r.memberCode ? ` · ${r.memberCode}` : ''}
                          {r.birthDate ? ` · Lahir ${formatDateID(r.birthDate)}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        <p className="font-medium text-slate-900">{r.applicantName}</p>
                        <p>{r.phone || '-'} · {r.email}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 max-w-xs">{r.notes || '-'}</td>
                      <td className="px-4 py-3 text-xs font-semibold whitespace-nowrap">
                        <span className={statusTextColor(r.status)}>{r.status}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          {r.status === 'Menunggu' && (
                            <>
                              <button
                                type="button"
                                disabled={approvingId === r.id}
                                onClick={async () => {
                                  if (approvingId) return;
                                  setApprovingId(r.id);
                                  setFeedback(null);
                                  try {
                                    if (r.requestType === 'Anggota Baru') {
                                      const result = await approveNewMemberRegistration(
                                        r,
                                        members,
                                        coaches
                                      );
                                      setFeedback(
                                        result.created
                                          ? `Pendaftaran disetujui. Anggota baru ${r.swimmerName} (${result.memberCode}) otomatis ditambahkan ke menu Anggota & Atlet.`
                                          : `Pendaftaran ${r.swimmerName} sudah pernah disetujui sebelumnya (${result.memberCode}). Tidak ada data dobel dibuat.`
                                      );
                                    } else {
                                      await updateRegistrationStatus(r.id, 'Disetujui');
                                      setFeedback(`Pengajuan ${r.swimmerName} disetujui.`);
                                    }
                                    await onRefreshData();
                                  } catch (err) {
                                    setFeedback(
                                      err instanceof Error
                                        ? err.message
                                        : 'Gagal menyetujui pendaftaran.'
                                    );
                                  } finally {
                                    setApprovingId(null);
                                  }
                                }}
                                title="Setujui"
                                className="p-1.5 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 rounded-md cursor-pointer"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={approvingId === r.id}
                                onClick={async () => {
                                  await updateRegistrationStatus(r.id, 'Ditolak');
                                  await onRefreshData();
                                }}
                                title="Tolak"
                                className="p-1.5 text-rose-700 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 rounded-md cursor-pointer"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* PENGATURAN KLUB & ADMIN */}
      {subTab === 'pengaturan' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await saveClubMeta({
                clubName,
                poolAddress,
                bankInfo,
                adminContact,
                seeded: Boolean(clubMeta?.seeded),
              });
              setFeedback('Profil & info rekening klub berhasil diperbarui.');
              await onRefreshData();
            }}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900">Profil Klub &amp; Info Pembayaran</h3>
            <div>
              <FieldLabel required>Nama Klub</FieldLabel>
              <input value={clubName} onChange={(e) => setClubName(e.target.value)} className={inputClass} required />
            </div>
            <div>
              <FieldLabel>Alamat Kolam Utama</FieldLabel>
              <input value={poolAddress} onChange={(e) => setPoolAddress(e.target.value)} className={inputClass} />
            </div>
            <div>
              <FieldLabel>Info Rekening Pembayaran SPP</FieldLabel>
              <input value={bankInfo} onChange={(e) => setBankInfo(e.target.value)} className={inputClass} placeholder="BCA 1234567890 a/n Bina Aquatik SC" />
            </div>
            <div>
              <FieldLabel>Kontak Admin / Sekretariat</FieldLabel>
              <input value={adminContact} onChange={(e) => setAdminContact(e.target.value)} className={inputClass} />
            </div>
            <button type="submit" className={primaryBtnClass}>Simpan Pengaturan Klub</button>
          </form>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await grantStaffRole({
                uid: staffUid,
                email: staffEmail,
                displayName: staffName,
                role: staffRole,
              });
              setStaffUid('');
              setStaffEmail('');
              setStaffName('');
              setFeedback('Hak akses admin/pelatih berhasil ditambahkan.');
            }}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900">Tambah Akses Pelatih / Admin</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Masukkan Firebase UID pelatih/pengurus agar mereka dapat ikut mengelola absensi, PB, dan anggota.
              </p>
            </div>
            <div>
              <FieldLabel required>Firebase UID</FieldLabel>
              <input value={staffUid} onChange={(e) => setStaffUid(e.target.value)} className={`${inputClass} font-mono`} required />
            </div>
            <div>
              <FieldLabel required>Email Google</FieldLabel>
              <input type="email" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} className={inputClass} required />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <FieldLabel required>Nama Lengkap</FieldLabel>
                <input value={staffName} onChange={(e) => setStaffName(e.target.value)} className={inputClass} required />
              </div>
              <div>
                <FieldLabel required>Peran</FieldLabel>
                <select value={staffRole} onChange={(e) => setStaffRole(e.target.value as 'admin' | 'pelatih')} className={inputClass}>
                  <option value="pelatih">Pelatih</option>
                  <option value="admin">Admin Klub</option>
                </select>
              </div>
            </div>
            <button type="submit" className={primaryBtnClass}>Berikan Akses Staf</button>
          </form>
        </div>
      )}

      {/* Modal Tambah Jadwal */}
      <Modal open={schOpen} onClose={() => setSchOpen(false)} title="Tambah Jadwal Latihan">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await saveSchedule({
              title: schTitle,
              programLevel: schLevel,
              dayOfWeek: schDay,
              startTime: schStart,
              endTime: schEnd,
              poolLocation: schPool,
              laneInfo: schLane,
              coachName: schCoach,
            });
            setSchOpen(false);
            setSchTitle('');
            await onRefreshData();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Nama Kelas / Sesi</FieldLabel>
              <input required value={schTitle} onChange={(e) => setSchTitle(e.target.value)} className={inputClass} />
            </div>
            <div>
              <FieldLabel required>Level Program</FieldLabel>
              <select value={schLevel} onChange={(e) => setSchLevel(e.target.value as ProgramLevel | 'Semua Level')} className={inputClass}>
                <option value="Semua Level">Semua Level</option>
                {PROGRAM_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <FieldLabel required>Hari</FieldLabel>
              <input required value={schDay} onChange={(e) => setSchDay(e.target.value)} className={inputClass} />
            </div>
            <div>
              <FieldLabel required>Mulai</FieldLabel>
              <input required value={schStart} onChange={(e) => setSchStart(e.target.value)} className={`${inputClass} font-mono`} />
            </div>
            <div>
              <FieldLabel required>Selesai</FieldLabel>
              <input required value={schEnd} onChange={(e) => setSchEnd(e.target.value)} className={`${inputClass} font-mono`} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Kolam</FieldLabel>
              <input required value={schPool} onChange={(e) => setSchPool(e.target.value)} className={inputClass} />
            </div>
            <div>
              <FieldLabel required>Lintasan</FieldLabel>
              <input required value={schLane} onChange={(e) => setSchLane(e.target.value)} className={inputClass} />
            </div>
          </div>
          <div>
            <FieldLabel required>Pelatih</FieldLabel>
            <input required value={schCoach} onChange={(e) => setSchCoach(e.target.value)} className={inputClass} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSchOpen(false)} className={secondaryBtnClass}>Batal</button>
            <button type="submit" className={primaryBtnClass}>Simpan Jadwal</button>
          </div>
        </form>
      </Modal>

      {/* Modal Tambah Event */}
      <Modal open={evtOpen} onClose={() => setEvtOpen(false)} title="Tambah Event Kejuaraan / Time Trial">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await saveEvent({
              title: evtTitle,
              organizer: evtOrg,
              location: evtLoc,
              eventDate: evtDate,
              registrationDeadline: evtDeadline,
              course: evtCourse,
              status: evtStatus,
              entryFee: evtFee,
              categories: evtCats.split(',').map((s) => s.trim()).filter(Boolean),
              notes: evtNotes,
            });
            setEvtOpen(false);
            setEvtTitle('');
            await onRefreshData();
          }}
          className="space-y-4"
        >
          <div>
            <FieldLabel required>Nama Kejuaraan / Event</FieldLabel>
            <input required value={evtTitle} onChange={(e) => setEvtTitle(e.target.value)} className={inputClass} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Penyelenggara</FieldLabel>
              <input required value={evtOrg} onChange={(e) => setEvtOrg(e.target.value)} className={inputClass} />
            </div>
            <div>
              <FieldLabel required>Lokasi Kolam</FieldLabel>
              <input required value={evtLoc} onChange={(e) => setEvtLoc(e.target.value)} className={inputClass} />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <FieldLabel required>Tanggal Event</FieldLabel>
              <input type="date" required value={evtDate} onChange={(e) => setEvtDate(e.target.value)} className={inputClass} />
            </div>
            <div>
              <FieldLabel required>Batas Daftar</FieldLabel>
              <input type="date" required value={evtDeadline} onChange={(e) => setEvtDeadline(e.target.value)} className={inputClass} />
            </div>
            <div>
              <FieldLabel required>Kolam</FieldLabel>
              <select value={evtCourse} onChange={(e) => setEvtCourse(e.target.value as CourseType)} className={inputClass}>
                {COURSES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <FieldLabel required>Status</FieldLabel>
              <select value={evtStatus} onChange={(e) => setEvtStatus(e.target.value as EventStatus)} className={inputClass}>
                <option value="Buka Pendaftaran">Buka Pendaftaran</option>
                <option value="Segera">Segera</option>
                <option value="Selesai">Selesai</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel>Biaya Pendaftaran (Rp)</FieldLabel>
              <input type="number" min={0} value={evtFee} onChange={(e) => setEvtFee(Number(e.target.value))} className={`${inputClass} font-mono`} />
            </div>
            <div>
              <FieldLabel>Nomor Lomba (pisahkan koma)</FieldLabel>
              <input value={evtCats} onChange={(e) => setEvtCats(e.target.value)} className={inputClass} />
            </div>
          </div>
          <div>
            <FieldLabel>Catatan</FieldLabel>
            <textarea rows={2} value={evtNotes} onChange={(e) => setEvtNotes(e.target.value)} className={inputClass} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEvtOpen(false)} className={secondaryBtnClass}>Batal</button>
            <button type="submit" className={primaryBtnClass}>Simpan Event</button>
          </div>
        </form>
      </Modal>

      {/* Modal Tambah Pengumuman */}
      <Modal open={annOpen} onClose={() => setAnnOpen(false)} title="Buat Pengumuman Klub">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await saveAnnouncement({
              title: annTitle,
              category: annCat,
              content: annContent,
              authorName: 'Admin Bina Aquatik',
              isPinned: annPinned,
              targetLevel: annTarget,
              publishedDate: new Date().toISOString().slice(0, 10),
            });
            setAnnOpen(false);
            setAnnTitle('');
            setAnnContent('');
            await onRefreshData();
          }}
          className="space-y-4"
        >
          <div>
            <FieldLabel required>Judul Pengumuman</FieldLabel>
            <input required value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} className={inputClass} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <FieldLabel>Kategori</FieldLabel>
              <select value={annCat} onChange={(e) => setAnnCat(e.target.value as AnnouncementCategory)} className={inputClass}>
                <option value="Umum">Umum</option>
                <option value="Jadwal">Jadwal</option>
                <option value="Kejuaraan">Kejuaraan</option>
                <option value="Administrasi">Administrasi</option>
              </select>
            </div>
            <div>
              <FieldLabel>Target Level</FieldLabel>
              <select value={annTarget} onChange={(e) => setAnnTarget(e.target.value as ProgramLevel | 'Semua Level')} className={inputClass}>
                <option value="Semua Level">Semua Level</option>
                {PROGRAM_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
          </div>
          <div>
            <FieldLabel required>Isi Pengumuman</FieldLabel>
            <textarea required rows={4} value={annContent} onChange={(e) => setAnnContent(e.target.value)} className={inputClass} />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" checked={annPinned} onChange={(e) => setAnnPinned(e.target.checked)} />
            Sematkan di bagian paling atas Portal Orang Tua
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAnnOpen(false)} className={secondaryBtnClass}>Batal</button>
            <button type="submit" className={primaryBtnClass}>Terbitkan</button>
          </div>
        </form>
      </Modal>

      {/* Modal Tambah Pelatih */}
      <Modal open={cchOpen} onClose={() => setCchOpen(false)} title="Tambah Data Pelatih">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await saveCoach({
              name: cchName,
              role: cchRole,
              license: cchLicense,
              specialization: cchSpec,
              experienceYears: cchYears,
              bio: cchBio,
            });
            setCchOpen(false);
            setCchName('');
            setCchBio('');
            await onRefreshData();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Nama Pelatih</FieldLabel>
              <input required value={cchName} onChange={(e) => setCchName(e.target.value)} className={inputClass} />
            </div>
            <div>
              <FieldLabel required>Jabatan</FieldLabel>
              <input required value={cchRole} onChange={(e) => setCchRole(e.target.value)} className={inputClass} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Lisensi / Sertifikasi</FieldLabel>
              <input required value={cchLicense} onChange={(e) => setCchLicense(e.target.value)} className={inputClass} />
            </div>
            <div>
              <FieldLabel required>Lama Pengalaman (tahun)</FieldLabel>
              <input type="number" min={0} max={60} required value={cchYears} onChange={(e) => setCchYears(Number(e.target.value))} className={`${inputClass} font-mono`} />
            </div>
          </div>
          <div>
            <FieldLabel required>Spesialisasi</FieldLabel>
            <input required value={cchSpec} onChange={(e) => setCchSpec(e.target.value)} className={inputClass} />
          </div>
          <div>
            <FieldLabel>Bio Singkat</FieldLabel>
            <textarea rows={2} value={cchBio} onChange={(e) => setCchBio(e.target.value)} className={inputClass} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCchOpen(false)} className={secondaryBtnClass}>Batal</button>
            <button type="submit" className={primaryBtnClass}>Simpan Pelatih</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
