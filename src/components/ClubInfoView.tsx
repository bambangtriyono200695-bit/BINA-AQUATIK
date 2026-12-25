import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ExternalLink,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import {
  CLUB_IMAGES,
  COURSES,
  formatDateID,
  formatRupiah,
  isSafeHttpUrl,
  isSafeImageSrc,
  isTikTokShortUrl,
  parseVideoEmbed,
  PROGRAM_LEVELS,
  type Announcement,
  type AnnouncementCategory,
  type ClubMeta,
  type Coach,
  type CourseType,
  type EventStatus,
  type FeePackage,
  type GalleryVideo,
  type Member,
  type MemberPrivateContact,
  type ProgramLevel,
  type Registration,
  type Schedule,
  type SwimEvent,
} from '../types/club';
import { detectDuplicateRegistrations } from '../utils/duplicateCheck';
import { compressImageFile } from '../utils/imageUpload';
import {
  approveNewMemberRegistration,
  deleteAnnouncement,
  deleteCoach,
  deleteEvent,
  deleteFeePackage,
  deleteGalleryVideo,
  deleteSchedule,
  grantStaffRole,
  saveAnnouncement,
  saveClubMeta,
  saveCoach,
  saveEvent,
  saveFeePackage,
  saveGalleryVideo,
  saveSchedule,
  updateRegistrationStatus,
} from '../services/clubService';
import {
  FieldLabel,
  inputClass,
  levelTextColor,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
  statusTextColor,
} from './UI';

interface ClubInfoViewProps {
  members: Member[];
  memberContacts?: Record<string, MemberPrivateContact>;
  schedules: Schedule[];
  events: SwimEvent[];
  announcements: Announcement[];
  coaches: Coach[];
  feePackages?: FeePackage[];
  galleryVideos?: GalleryVideo[];
  registrations: Registration[];
  clubMeta: ClubMeta | null;
  onRefreshData: () => Promise<void>;
}

type ClubSubTab =
  | 'jadwal'
  | 'biaya'
  | 'event'
  | 'pengumuman'
  | 'pelatih'
  | 'video'
  | 'pendaftaran'
  | 'pengaturan';

export function ClubInfoView({
  members,
  memberContacts = {},
  schedules,
  events,
  announcements,
  coaches,
  feePackages = [],
  galleryVideos = [],
  registrations,
  clubMeta,
  onRefreshData,
}: ClubInfoViewProps) {
  const [subTab, setSubTab] = useState<ClubSubTab>('jadwal');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const regDuplicateMap = React.useMemo(
    () => detectDuplicateRegistrations(registrations, members, memberContacts),
    [registrations, members, memberContacts]
  );

  // Schedule Modal (Add / Edit)
  const [schOpen, setSchOpen] = useState(false);
  const [editingSchId, setEditingSchId] = useState<string | undefined>(undefined);
  const [schTitle, setSchTitle] = useState('');
  const [schLevel, setSchLevel] = useState<ProgramLevel | 'Semua Level'>('Pemula');
  const [schDay, setSchDay] = useState('Sabtu & Minggu');
  const [schStart, setSchStart] = useState('08:00');
  const [schEnd, setSchEnd] = useState('09:30');
  const [schPool, setSchPool] = useState('Kolam Renang Tirta Kencana');
  const [schLane, setSchLane] = useState('Lintasan 1–2');
  const [schCoach, setSchCoach] = useState(coaches[0]?.name || 'Coach Rina Sari');

  // Fee Package Modal (Add / Edit)
  const [pkgOpen, setPkgOpen] = useState(false);
  const [editingPkgId, setEditingPkgId] = useState<string | undefined>(undefined);
  const [pkgName, setPkgName] = useState('');
  const [pkgSessions, setPkgSessions] = useState('8x Pertemuan');
  const [pkgPrice, setPkgPrice] = useState(250000);
  const [pkgLevel, setPkgLevel] = useState<ProgramLevel | 'Semua Level'>('Reguler');
  const [pkgDesc, setPkgDesc] = useState('');
  const [pkgOrder, setPkgOrder] = useState(1);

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

  // Announcement Modal (Add / Edit)
  const [annOpen, setAnnOpen] = useState(false);
  const [editingAnnId, setEditingAnnId] = useState<string | undefined>(undefined);
  const [annTitle, setAnnTitle] = useState('');
  const [annCat, setAnnCat] = useState<AnnouncementCategory>('Umum');
  const [annTarget, setAnnTarget] = useState<ProgramLevel | 'Semua Level'>('Semua Level');
  const [annContent, setAnnContent] = useState('');
  const [annPinned, setAnnPinned] = useState(false);
  const [annDate, setAnnDate] = useState(new Date().toISOString().slice(0, 10));

  // Coach Modal (Add / Edit)
  const [cchOpen, setCchOpen] = useState(false);
  const [editingCchId, setEditingCchId] = useState<string | undefined>(undefined);
  const [cchName, setCchName] = useState('');
  const [cchRole, setCchRole] = useState('Pelatih Kelas Pemula');
  const [cchLicense, setCchLicense] = useState('');
  const [cchSpec, setCchSpec] = useState('');
  const [cchYears, setCchYears] = useState(3);
  const [cchBio, setCchBio] = useState('');
  const [cchPhotoUrl, setCchPhotoUrl] = useState('');
  const [cchPhotoCompressing, setCchPhotoCompressing] = useState(false);
  const [cchPhotoSizeKb, setCchPhotoSizeKb] = useState<number | null>(null);
  const [cchPhotoError, setCchPhotoError] = useState<string | null>(null);
  const cchFileInputRef = useRef<HTMLInputElement | null>(null);
  const [cchAssignedLevels, setCchAssignedLevels] = useState<ProgramLevel[]>([]);

  // Gallery Video Form
  const [vidTitle, setVidTitle] = useState('');
  const [vidUrl, setVidUrl] = useState('');
  const [vidBusy, setVidBusy] = useState(false);
  const [vidError, setVidError] = useState<string | null>(null);

  // Club Meta Form
  const [clubName, setClubName] = useState(clubMeta?.clubName || 'Bina Aquatik SC');
  const [poolAddress, setPoolAddress] = useState(clubMeta?.poolAddress || '');
  const [googleMapsUrl, setGoogleMapsUrl] = useState(clubMeta?.googleMapsUrl || '');
  const [whatsappNumber, setWhatsappNumber] = useState(clubMeta?.whatsappNumber || '');
  const [bankInfo, setBankInfo] = useState(clubMeta?.bankInfo || '');
  const [adminContact, setAdminContact] = useState(clubMeta?.adminContact || '');

  // Homepage Hero Editor State
  const [heroTitle, setHeroTitle] = useState(clubMeta?.heroTitle || '');
  const [heroDescription, setHeroDescription] = useState(clubMeta?.heroDescription || '');
  const [heroImageUrl, setHeroImageUrl] = useState(clubMeta?.heroImageUrl || '');
  const [heroCompressing, setHeroCompressing] = useState(false);
  const [heroSizeKb, setHeroSizeKb] = useState<number | null>(null);
  const [heroError, setHeroError] = useState<string | null>(null);
  const [heroSaving, setHeroSaving] = useState(false);
  const heroFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!clubMeta) return;
    setClubName(clubMeta.clubName || 'Bina Aquatik SC');
    setPoolAddress(clubMeta.poolAddress || '');
    setGoogleMapsUrl(clubMeta.googleMapsUrl || '');
    setWhatsappNumber(clubMeta.whatsappNumber || '');
    setBankInfo(clubMeta.bankInfo || '');
    setAdminContact(clubMeta.adminContact || '');
    setHeroTitle(clubMeta.heroTitle || '');
    setHeroDescription(clubMeta.heroDescription || '');
    setHeroImageUrl(clubMeta.heroImageUrl || '');
    setHeroSizeKb(null);
    setHeroError(null);
  }, [clubMeta]);

  // Grant Staff Role
  const [staffUid, setStaffUid] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState<'admin' | 'pelatih'>('pelatih');

  const pendingCount = registrations.filter((r) => r.status === 'Menunggu').length;

  const openAddSchedule = () => {
    setEditingSchId(undefined);
    setSchTitle('');
    setSchLevel('Pemula');
    setSchDay('Sabtu & Minggu');
    setSchStart('08:00');
    setSchEnd('09:30');
    setSchPool(clubMeta?.poolAddress || 'Kolam Renang Tirta Kencana');
    setSchLane('Lintasan 1–2');
    setSchCoach(coaches[0]?.name || 'Coach Rina Sari');
    setSchOpen(true);
  };

  const openEditSchedule = (s: Schedule) => {
    setEditingSchId(s.id);
    setSchTitle(s.title);
    setSchLevel(s.programLevel);
    setSchDay(s.dayOfWeek);
    setSchStart(s.startTime);
    setSchEnd(s.endTime);
    setSchPool(s.poolLocation);
    setSchLane(s.laneInfo);
    setSchCoach(s.coachName);
    setSchOpen(true);
  };

  const openAddFeePackage = () => {
    setEditingPkgId(undefined);
    setPkgName('');
    setPkgSessions('8x Pertemuan');
    setPkgPrice(250000);
    setPkgLevel('Reguler');
    setPkgDesc('');
    setPkgOrder(feePackages.length + 1);
    setPkgOpen(true);
  };

  const openEditFeePackage = (p: FeePackage) => {
    setEditingPkgId(p.id);
    setPkgName(p.name);
    setPkgSessions(p.sessionInfo);
    setPkgPrice(p.price);
    setPkgLevel(p.programLevel || 'Semua Level');
    setPkgDesc(p.description || '');
    setPkgOrder(p.sortOrder ?? 1);
    setPkgOpen(true);
  };

  const openAddAnnouncement = () => {
    setEditingAnnId(undefined);
    setAnnTitle('');
    setAnnCat('Umum');
    setAnnTarget('Semua Level');
    setAnnContent('');
    setAnnPinned(false);
    setAnnDate(new Date().toISOString().slice(0, 10));
    setAnnOpen(true);
  };

  const openEditAnnouncement = (ann: Announcement) => {
    setEditingAnnId(ann.id);
    setAnnTitle(ann.title);
    setAnnCat(ann.category);
    setAnnTarget(ann.targetLevel);
    setAnnContent(ann.content);
    setAnnPinned(ann.isPinned);
    setAnnDate(ann.publishedDate);
    setAnnOpen(true);
  };

  const openAddCoach = () => {
    setEditingCchId(undefined);
    setCchName('');
    setCchRole('Pelatih Kelas Pemula');
    setCchLicense('');
    setCchSpec('');
    setCchYears(3);
    setCchBio('');
    setCchPhotoUrl('');
    setCchPhotoSizeKb(null);
    setCchPhotoError(null);
    setCchAssignedLevels([]);
    setCchOpen(true);
  };

  const openEditCoach = (c: Coach) => {
    setEditingCchId(c.id);
    setCchName(c.name);
    setCchRole(c.role);
    setCchLicense(c.license);
    setCchSpec(c.specialization);
    setCchYears(c.experienceYears);
    setCchBio(c.bio);
    setCchPhotoUrl(c.photoUrl || '');
    setCchPhotoSizeKb(null);
    setCchPhotoError(null);
    setCchAssignedLevels(c.assignedLevels ? [...c.assignedLevels] : []);
    setCchOpen(true);
  };

  const handleAddVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    setVidError(null);
    let parsed = parseVideoEmbed(vidUrl);

    if (!parsed && isTikTokShortUrl(vidUrl)) {
      setVidBusy(true);
      try {
        const res = await fetch(
          `/api/resolve-tiktok?url=${encodeURIComponent(vidUrl.trim())}`
        );
        const data = (await res.json().catch(() => null)) as {
          videoId?: string;
          embedUrl?: string;
          cleanUrl?: string;
          error?: string;
        } | null;
        if (!res.ok || !data?.embedUrl || !data?.cleanUrl) {
          setVidError(
            data?.error ||
              'Tidak dapat membuka link pendek TikTok tersebut. Coba salin link panjang (tiktok.com/@username/video/...).'
          );
          setVidBusy(false);
          return;
        }
        const verified = parseVideoEmbed(data.cleanUrl);
        parsed = verified || (isSafeHttpUrl(data.embedUrl) && isSafeHttpUrl(data.cleanUrl)
          ? {
              platform: 'tiktok',
              embedUrl: data.embedUrl,
              cleanUrl: data.cleanUrl,
            }
          : null);
      } catch {
        setVidError(
          'Gagal menghubungi layanan pembaca link pendek TikTok. Coba gunakan link panjang (tiktok.com/@username/video/...).'
        );
        setVidBusy(false);
        return;
      }
    }

    if (!parsed) {
      setVidError(
        'Link tidak valid. Tempel link YouTube, Instagram Reels, atau TikTok (tiktok.com/@username/video/... atau vt.tiktok.com/...).'
      );
      setVidBusy(false);
      return;
    }

    setVidBusy(true);
    try {
      await saveGalleryVideo({
        title: vidTitle.trim() || 'Video Bina Aquatik SC',
        url: parsed.cleanUrl,
        platform: parsed.platform,
        embedUrl: parsed.embedUrl,
      });
      setVidTitle('');
      setVidUrl('');
      const platformLabel =
        parsed.platform === 'youtube'
          ? 'YouTube'
          : parsed.platform === 'instagram'
          ? 'Instagram'
          : 'TikTok';
      setFeedback(`Video ${platformLabel} berhasil ditambahkan ke Galeri.`);
      await onRefreshData();
    } catch (err) {
      setVidError(err instanceof Error ? err.message : 'Gagal menambahkan video.');
    } finally {
      setVidBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Operasional &amp; Informasi Klub</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Kelola jadwal kolam, info biaya, pengumuman, profil pelatih, galeri video, pendaftaran online, link Maps &amp; WhatsApp klub.
        </p>
      </div>

      {feedback && (
        <div className="p-3 bg-sky-50 border border-sky-200 rounded-lg text-xs font-medium text-sky-900">
          {feedback}
        </div>
      )}

      {/* Sub-navigation tabs */}
      <div className="flex items-center gap-5 border-b border-slate-200 overflow-x-auto">
        {([
          ['jadwal', 'Jadwal Latihan'],
          ['biaya', 'Info Biaya'],
          ['event', 'Event & Lomba'],
          ['pengumuman', 'Pengumuman'],
          ['pelatih', 'Profil Pelatih'],
          ['video', `Galeri Video (${galleryVideos.length})`],
          ['pendaftaran', `Pendaftaran (${pendingCount})`],
          ['pengaturan', 'Lokasi, WA & Klub'],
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
            <button type="button" onClick={openAddSchedule} className={primaryBtnClass}>
              <Plus className="w-4 h-4" /> Tambah Jadwal
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {schedules.map((s) => (
              <div key={s.id} className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className={`text-xs font-semibold ${levelTextColor(s.programLevel)}`}>{s.programLevel}</p>
                  <h3 className="text-base font-bold text-slate-900">{s.title}</h3>
                  <p className="text-sm text-slate-700 tabular-nums">
                    {s.dayOfWeek} · {s.startTime}–{s.endTime}
                  </p>
                  <p className="text-xs text-slate-500">
                    {s.poolLocation} ({s.laneInfo}) · {s.coachName}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditSchedule(s)}
                    title="Edit jadwal"
                    className="p-1.5 text-slate-400 hover:text-sky-700 hover:bg-sky-50 rounded-md cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!confirm(`Hapus jadwal "${s.title}"?`)) return;
                      await deleteSchedule(s.id);
                      await onRefreshData();
                    }}
                    title="Hapus jadwal"
                    className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* INFO BIAYA */}
      {subTab === 'biaya' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Daftar paket biaya yang tampil di beranda website Bina Aquatik SC.
            </p>
            <button type="button" onClick={openAddFeePackage} className={primaryBtnClass}>
              <Plus className="w-4 h-4" /> Tambah Paket Biaya
            </button>
          </div>
          {feePackages.length === 0 ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-xl p-8 text-center text-xs text-slate-500">
              Belum ada paket biaya tersimpan. Klik <strong>Tambah Paket Biaya</strong> untuk menampilkan daftar harga di beranda.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {feePackages.map((p) => (
                <div key={p.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-sky-700">{p.programLevel || 'Semua Level'}</p>
                      <h3 className="text-base font-bold text-slate-900 mt-0.5">{p.name}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">{p.sessionInfo}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditFeePackage(p)}
                        title="Edit paket"
                        className="p-1.5 text-slate-400 hover:text-sky-700 hover:bg-sky-50 rounded-md cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!confirm(`Hapus paket "${p.name}"?`)) return;
                          await deleteFeePackage(p.id);
                          await onRefreshData();
                        }}
                        title="Hapus paket"
                        className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xl font-bold font-mono text-sky-800 tabular-nums">
                    {formatRupiah(p.price)}
                  </p>
                  {p.description && (
                    <p className="text-xs text-slate-600 leading-relaxed">{p.description}</p>
                  )}
                </div>
              ))}
            </div>
          )}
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
            <button type="button" onClick={openAddAnnouncement} className={primaryBtnClass}>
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
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditAnnouncement(ann)}
                    title="Edit pengumuman"
                    className="p-1.5 text-slate-400 hover:text-sky-700 hover:bg-sky-50 rounded-md cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!confirm(`Hapus pengumuman "${ann.title}"?`)) return;
                      await deleteAnnouncement(ann.id);
                      await onRefreshData();
                    }}
                    title="Hapus pengumuman"
                    className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PROFIL PELATIH */}
      {subTab === 'pelatih' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={openAddCoach} className={primaryBtnClass}>
              <Plus className="w-4 h-4" /> Tambah Pelatih
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {coaches.map((c) => {
              const hasPhoto = Boolean(c.photoUrl && isSafeImageSrc(c.photoUrl));
              const initials = c.name
                .replace(/^coach\s+/i, '')
                .split(/\s+/)
                .slice(0, 2)
                .map((w) => w[0]?.toUpperCase() || '')
                .join('');
              return (
                <div key={c.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      {hasPhoto ? (
                        <img
                          src={c.photoUrl}
                          alt={c.name}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-full object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-sky-100 text-sky-800 font-bold text-sm flex items-center justify-center shrink-0">
                          {initials || 'C'}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-sky-700 truncate">{c.role}</p>
                        <h3 className="text-base font-bold text-slate-900 truncate">{c.name}</h3>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditCoach(c)}
                        title="Edit pelatih"
                        className="p-1.5 text-slate-400 hover:text-sky-700 hover:bg-sky-50 rounded-md cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!confirm(`Hapus profil ${c.name}?`)) return;
                          await deleteCoach(c.id);
                          await onRefreshData();
                        }}
                        title="Hapus pelatih"
                        className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500">{c.license} · {c.experienceYears} th</p>
                  {c.assignedLevels && c.assignedLevels.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {c.assignedLevels.map((lvl) => (
                        <span
                          key={lvl}
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-50 border border-slate-200 ${levelTextColor(lvl)}`}
                        >
                          {lvl}
                        </span>
                      ))}
                    </div>
                  )}
                  <p className="text-xs text-slate-600 leading-relaxed">{c.bio}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* GALERI VIDEO */}
      {subTab === 'video' && (
        <div className="space-y-5">
          <form onSubmit={handleAddVideo} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Video className="w-4 h-4 text-sky-700" />
              <h2 className="text-base font-bold text-slate-900">Tambah Video YouTube / Instagram / TikTok</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <FieldLabel required>Judul Video</FieldLabel>
                <input
                  required
                  value={vidTitle}
                  onChange={(e) => setVidTitle(e.target.value)}
                  placeholder="Contoh: Highlight Kejurda 2026"
                  className={inputClass}
                />
              </div>
              <div>
                <FieldLabel required>Link Video</FieldLabel>
                <input
                  required
                  value={vidUrl}
                  onChange={(e) => setVidUrl(e.target.value)}
                  placeholder="Tempel link YouTube, Instagram Reels, atau TikTok."
                  className={inputClass}
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Tempel link YouTube, Instagram Reels, atau TikTok.
                </p>
              </div>
            </div>
            {vidError && (
              <p className="text-xs text-rose-700 font-medium">{vidError}</p>
            )}
            <div className="flex justify-end">
              <button type="submit" disabled={vidBusy} className={primaryBtnClass}>
                <Plus className="w-4 h-4" />
                {vidBusy ? 'Menyimpan...' : 'Tambah ke Galeri'}
              </button>
            </div>
          </form>

          {galleryVideos.length === 0 ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-xl p-8 text-center text-xs text-slate-500">
              Belum ada video di Galeri. Tempel link YouTube, Instagram Reels, atau TikTok di atas agar tampil di section Prestasi/Galeri beranda.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {galleryVideos.map((v) => (
                <div key={v.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                  {v.platform === 'tiktok' ? (
                    <div className="bg-slate-950 flex items-center justify-center py-2">
                      <div className="w-full max-w-[300px] aspect-[9/16] max-h-[520px]">
                        <iframe
                          src={v.embedUrl}
                          title={v.title}
                          className="w-full h-full border-0"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                          allowFullScreen
                          loading="lazy"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="aspect-video bg-slate-900">
                      <iframe
                        src={v.embedUrl}
                        title={v.title}
                        className="w-full h-full border-0"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    </div>
                  )}
                  <div className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-sky-700 uppercase">
                        {v.platform}
                      </p>
                      <h3 className="text-sm font-bold text-slate-900 truncate">{v.title}</h3>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <a
                        href={v.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 text-slate-400 hover:text-sky-700 hover:bg-sky-50 rounded-md"
                        title="Buka link asli"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!confirm(`Hapus video "${v.title}" dari galeri?`)) return;
                          await deleteGalleryVideo(v.id);
                          await onRefreshData();
                        }}
                        title="Hapus video"
                        className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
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
                  {registrations.map((r) => {
                    const dup = regDuplicateMap.get(r.id);
                    return (
                    <tr key={r.id} className={dup ? 'bg-amber-50/40' : undefined}>
                      <td className="px-4 py-3 text-xs font-semibold text-slate-800 whitespace-nowrap">
                        {r.requestType}
                        {r.eventTitle && <p className="font-normal text-slate-500">{r.eventTitle}</p>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-slate-900">{r.swimmerName}</p>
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
                          {r.programLevel}
                          {r.memberCode ? ` · ${r.memberCode}` : ''}
                          {r.birthDate ? ` · Lahir ${formatDateID(r.birthDate)}` : ''}
                          {dup ? ` · ${dup.reasons.join(', ')}` : ''}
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
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* PENGATURAN KLUB & ADMIN */}
      {subTab === 'pengaturan' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Edit Tampilan Beranda */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (heroCompressing) return;
              setHeroSaving(true);
              setHeroError(null);
              try {
                await saveClubMeta({
                  clubName: clubName || clubMeta?.clubName || 'Bina Aquatik SC',
                  poolAddress,
                  googleMapsUrl,
                  whatsappNumber,
                  heroTitle: heroTitle.trim(),
                  heroDescription: heroDescription.trim(),
                  heroImageUrl: heroImageUrl.trim(),
                  bankInfo,
                  adminContact,
                  seeded: Boolean(clubMeta?.seeded),
                });
                setFeedback('Tampilan beranda berhasil diperbarui dan langsung tampil untuk semua pengunjung.');
                await onRefreshData();
              } catch (err) {
                setHeroError(
                  err instanceof Error ? err.message : 'Gagal menyimpan tampilan beranda.'
                );
              } finally {
                setHeroSaving(false);
              }
            }}
            className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">Tampilan Beranda (Judul, Sambutan &amp; Foto)</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Perubahan langsung tampil di halaman utama untuk semua pengunjung setelah disimpan. Kosongkan isian jika ingin memakai tampilan bawaan.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 space-y-4">
                <div>
                  <FieldLabel>Judul Beranda</FieldLabel>
                  <input
                    value={heroTitle}
                    onChange={(e) => setHeroTitle(e.target.value)}
                    maxLength={160}
                    placeholder="Pantau Perkembangan Renang Anak dari Pemula hingga Atlet"
                    className={inputClass}
                  />
                </div>
                <div>
                  <FieldLabel>Tulisan Sambutan / Deskripsi</FieldLabel>
                  <textarea
                    rows={4}
                    value={heroDescription}
                    onChange={(e) => setHeroDescription(e.target.value)}
                    maxLength={500}
                    placeholder="Akses online setiap saat untuk memeriksa catatan Personal Best (PB) tiap event, sisa pertemuan kelas Pemula, rapor evaluasi pelatih, jadwal kolam, dan kalender kejuaraan."
                    className={inputClass}
                  />
                  <p className="text-[11px] text-slate-400 mt-1 text-right">
                    {heroDescription.length}/500 karakter
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={heroSaving || heroCompressing}
                    className={`${primaryBtnClass} disabled:opacity-50`}
                  >
                    {heroSaving ? 'Menyimpan...' : 'Simpan Tampilan Beranda'}
                  </button>
                </div>
                {heroError && (
                  <p className="text-xs text-rose-700 font-medium">{heroError}</p>
                )}
              </div>

              <div className="lg:col-span-5 space-y-3">
                <FieldLabel>Foto / Gambar Beranda</FieldLabel>
                <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100 aspect-[16/10]">
                  <img
                    src={heroImageUrl && isSafeImageSrc(heroImageUrl) ? heroImageUrl : CLUB_IMAGES.hero}
                    alt="Pratinjau foto beranda"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  {!heroImageUrl && (
                    <span className="absolute top-2 left-2 px-2 py-0.5 text-[10px] font-semibold bg-slate-900/70 text-white rounded">
                      Foto bawaan
                    </span>
                  )}
                </div>
                <input
                  ref={heroFileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setHeroError(null);
                    setHeroCompressing(true);
                    try {
                      const compressed = await compressImageFile(file, {
                        maxDim: 960,
                        maxChars: 320000,
                        initialQuality: 0.78,
                      });
                      setHeroImageUrl(compressed.dataUrl);
                      setHeroSizeKb(compressed.sizeKb);
                    } catch (err) {
                      setHeroError(
                        err instanceof Error ? err.message : 'Gagal memproses gambar.'
                      );
                    } finally {
                      setHeroCompressing(false);
                    }
                  }}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={heroCompressing}
                    onClick={() => heroFileInputRef.current?.click()}
                    className={`${secondaryBtnClass} disabled:opacity-50`}
                  >
                    <Upload className="w-4 h-4" />
                    {heroCompressing ? 'Mengompres...' : 'Upload Foto Beranda'}
                  </button>
                  {heroImageUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setHeroImageUrl('');
                        setHeroSizeKb(null);
                        setHeroError(null);
                      }}
                      className={secondaryBtnClass}
                    >
                      <RotateCcw className="w-4 h-4" />
                      Pakai Foto Bawaan
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  Pilih foto JPG, PNG, atau WebP dari HP/laptop. Foto dikompres otomatis supaya ringan dan tetap gratis.
                  {heroSizeKb ? ` (Ukuran hasil kompres: ~${heroSizeKb} KB)` : ''}
                </p>
              </div>
            </div>
          </form>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await saveClubMeta({
                clubName,
                poolAddress,
                googleMapsUrl,
                whatsappNumber,
                heroTitle: heroTitle.trim(),
                heroDescription: heroDescription.trim(),
                heroImageUrl: heroImageUrl.trim(),
                bankInfo,
                adminContact,
                seeded: Boolean(clubMeta?.seeded),
              });
              setFeedback('Profil klub, link Google Maps, dan nomor WhatsApp berhasil diperbarui.');
              await onRefreshData();
            }}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900">Profil Klub, Lokasi Maps &amp; WhatsApp</h3>
            <div>
              <FieldLabel required>Nama Klub</FieldLabel>
              <input value={clubName} onChange={(e) => setClubName(e.target.value)} className={inputClass} required />
            </div>
            <div>
              <FieldLabel>Alamat Kolam Utama</FieldLabel>
              <input value={poolAddress} onChange={(e) => setPoolAddress(e.target.value)} className={inputClass} />
            </div>
            <div>
              <FieldLabel>Link Google Maps Kolam</FieldLabel>
              <input
                type="url"
                value={googleMapsUrl}
                onChange={(e) => setGoogleMapsUrl(e.target.value)}
                className={inputClass}
                placeholder="https://maps.google.com/?q=..."
              />
            </div>
            <div>
              <FieldLabel>Nomor WhatsApp Melayang (Tombol Pojok Kanan Bawah)</FieldLabel>
              <input
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                className={inputClass}
                placeholder="081234567890"
              />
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
              <h3 className="text-base font-bold text-slate-900">Tambah Akses Pelatih / Admin (UID)</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Masukkan Firebase UID pelatih/pengurus jika ingin memberi akses penuh lewat UID. Untuk login pelatih biasa, gunakan menu <strong>Akun Pelatih</strong>.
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

      {/* Modal Tambah/Edit Jadwal */}
      <Modal
        open={schOpen}
        onClose={() => setSchOpen(false)}
        title={editingSchId ? 'Edit Jadwal Latihan' : 'Tambah Jadwal Latihan'}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await saveSchedule(
              {
                title: schTitle,
                programLevel: schLevel,
                dayOfWeek: schDay,
                startTime: schStart,
                endTime: schEnd,
                poolLocation: schPool,
                laneInfo: schLane,
                coachName: schCoach,
              },
              editingSchId
            );
            setSchOpen(false);
            setEditingSchId(undefined);
            setSchTitle('');
            setFeedback('Jadwal latihan berhasil disimpan.');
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
              <FieldLabel required>Lokasi Kolam</FieldLabel>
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

      {/* Modal Tambah/Edit Paket Biaya */}
      <Modal
        open={pkgOpen}
        onClose={() => setPkgOpen(false)}
        title={editingPkgId ? 'Edit Paket Biaya' : 'Tambah Paket Biaya'}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await saveFeePackage(
              {
                name: pkgName,
                sessionInfo: pkgSessions,
                price: pkgPrice,
                programLevel: pkgLevel,
                description: pkgDesc,
                sortOrder: pkgOrder,
              },
              editingPkgId
            );
            setPkgOpen(false);
            setEditingPkgId(undefined);
            setFeedback('Info paket biaya berhasil disimpan.');
            await onRefreshData();
          }}
          className="space-y-4"
        >
          <div>
            <FieldLabel required>Nama Paket</FieldLabel>
            <input required value={pkgName} onChange={(e) => setPkgName(e.target.value)} placeholder="Contoh: Paket Reguler 8x Pertemuan" className={inputClass} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Jumlah Pertemuan</FieldLabel>
              <input required value={pkgSessions} onChange={(e) => setPkgSessions(e.target.value)} placeholder="Contoh: 8x Pertemuan / Bulanan" className={inputClass} />
            </div>
            <div>
              <FieldLabel required>Harga (Rp)</FieldLabel>
              <input type="number" min={0} step={5000} required value={pkgPrice} onChange={(e) => setPkgPrice(Number(e.target.value) || 0)} className={`${inputClass} font-mono`} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel>Kelas</FieldLabel>
              <select value={pkgLevel} onChange={(e) => setPkgLevel(e.target.value as ProgramLevel | 'Semua Level')} className={inputClass}>
                <option value="Semua Level">Semua Level</option>
                {PROGRAM_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
            <div>
              <FieldLabel>Urutan Tampil</FieldLabel>
              <input type="number" min={0} value={pkgOrder} onChange={(e) => setPkgOrder(Number(e.target.value) || 0)} className={`${inputClass} font-mono`} />
            </div>
          </div>
          <div>
            <FieldLabel>Keterangan Singkat (opsional)</FieldLabel>
            <textarea rows={2} value={pkgDesc} onChange={(e) => setPkgDesc(e.target.value)} className={inputClass} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPkgOpen(false)} className={secondaryBtnClass}>Batal</button>
            <button type="submit" className={primaryBtnClass}>Simpan Paket</button>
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

      {/* Modal Tambah/Edit Pengumuman */}
      <Modal
        open={annOpen}
        onClose={() => setAnnOpen(false)}
        title={editingAnnId ? 'Edit Pengumuman Klub' : 'Buat Pengumuman Klub'}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await saveAnnouncement(
              {
                title: annTitle,
                category: annCat,
                content: annContent,
                authorName: 'Admin Bina Aquatik',
                isPinned: annPinned,
                targetLevel: annTarget,
                publishedDate: annDate || new Date().toISOString().slice(0, 10),
              },
              editingAnnId
            );
            setAnnOpen(false);
            setEditingAnnId(undefined);
            setAnnTitle('');
            setAnnContent('');
            setFeedback('Pengumuman berhasil disimpan & tampil di beranda serta portal orang tua.');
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
            Sematkan di bagian paling atas Beranda &amp; Portal Orang Tua
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAnnOpen(false)} className={secondaryBtnClass}>Batal</button>
            <button type="submit" className={primaryBtnClass}>
              {editingAnnId ? 'Simpan Perubahan' : 'Terbitkan'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Tambah/Edit Pelatih */}
      <Modal
        open={cchOpen}
        onClose={() => setCchOpen(false)}
        title={editingCchId ? 'Edit Profil Pelatih' : 'Tambah Profil Pelatih'}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await saveCoach(
              {
                name: cchName,
                role: cchRole,
                license: cchLicense,
                specialization: cchSpec,
                experienceYears: cchYears,
                bio: cchBio,
                photoUrl: cchPhotoUrl,
                assignedLevels: cchAssignedLevels,
              },
              editingCchId
            );
            setCchOpen(false);
            setEditingCchId(undefined);
            setCchName('');
            setCchBio('');
            setCchPhotoUrl('');
            setCchPhotoSizeKb(null);
            setCchPhotoError(null);
            setCchAssignedLevels([]);
            setFeedback('Profil pelatih berhasil disimpan.');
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
            <FieldLabel>Foto Pelatih (opsional)</FieldLabel>
            <div className="flex flex-wrap items-center gap-4">
              {cchPhotoUrl && isSafeImageSrc(cchPhotoUrl) ? (
                <img
                  src={cchPhotoUrl}
                  alt="Preview foto pelatih"
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-full object-cover border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-16 h-16 rounded-full bg-sky-100 text-sky-800 font-bold text-base flex items-center justify-center shrink-0">
                  {(cchName || 'C')
                    .replace(/^coach\s+/i, '')
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((w) => w[0]?.toUpperCase() || '')
                    .join('') || 'C'}
                </div>
              )}
              <div className="flex-1 min-w-[200px] space-y-2">
                <input
                  ref={cchFileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setCchPhotoError(null);
                    setCchPhotoCompressing(true);
                    try {
                      const compressed = await compressImageFile(file, {
                        maxDim: 360,
                        maxChars: 180000,
                        initialQuality: 0.78,
                      });
                      setCchPhotoUrl(compressed.dataUrl);
                      setCchPhotoSizeKb(compressed.sizeKb);
                    } catch (err) {
                      setCchPhotoError(
                        err instanceof Error ? err.message : 'Gagal memproses foto.'
                      );
                    } finally {
                      setCchPhotoCompressing(false);
                    }
                  }}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={cchPhotoCompressing}
                    onClick={() => cchFileInputRef.current?.click()}
                    className={`${secondaryBtnClass} disabled:opacity-50`}
                  >
                    <Upload className="w-4 h-4" />
                    {cchPhotoCompressing ? 'Mengompres...' : 'Upload Foto'}
                  </button>
                  {cchPhotoUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setCchPhotoUrl('');
                        setCchPhotoSizeKb(null);
                        setCchPhotoError(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Hapus Foto
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  Pilih foto JPG, PNG, atau WebP dari HP/laptop. Gambar dikompres otomatis agar ringan.
                  {cchPhotoSizeKb ? ` (~${cchPhotoSizeKb} KB)` : ''}
                </p>
                {cchPhotoError && (
                  <p className="text-[11px] text-rose-700 font-medium">{cchPhotoError}</p>
                )}
              </div>
            </div>
          </div>
          <div>
            <FieldLabel>Kelas yang Dipegang</FieldLabel>
            <div className="flex flex-wrap gap-2">
              {PROGRAM_LEVELS.map((lvl) => {
                const checked = cchAssignedLevels.includes(lvl);
                return (
                  <label
                    key={lvl}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border cursor-pointer select-none ${
                      checked
                        ? 'bg-sky-50 border-sky-300 text-sky-900 font-semibold'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setCchAssignedLevels((prev) =>
                          prev.includes(lvl) ? prev.filter((x) => x !== lvl) : [...prev, lvl]
                        )
                      }
                      className="rounded border-slate-300 text-sky-600"
                    />
                    {lvl}
                  </label>
                );
              })}
            </div>
          </div>
          <div>
            <FieldLabel>Bio Singkat</FieldLabel>
            <textarea rows={2} value={cchBio} onChange={(e) => setCchBio(e.target.value)} className={inputClass} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCchOpen(false)} className={secondaryBtnClass}>Batal</button>
            <button type="submit" disabled={cchPhotoCompressing} className={`${primaryBtnClass} disabled:opacity-50`}>Simpan Pelatih</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
