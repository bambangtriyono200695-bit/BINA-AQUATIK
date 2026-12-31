import type { Timestamp } from 'firebase/firestore';

export type ProgramLevel =
  | 'Pemula'
  | 'Reguler'
  | 'Privat'
  | 'Privat Istimewa'
  | 'Lanjutan'
  | 'Pra-Atlet'
  | 'Atlet';
export type SessionSlot = 'Pagi' | 'Siang' | 'Sore' | 'Malam';
export type HonorScheme = 'per_atlet' | 'flat_sesi';
export type MemberGender = 'Putra' | 'Putri';
export type MemberStatus = 'Aktif' | 'Cuti' | 'Nonaktif';
export type StrokeType = 'Bebas' | 'Punggung' | 'Dada' | 'Kupu-Kupu' | 'Ganti Perorangan';
export type CourseType = 'SCM (25m)' | 'LCM (50m)';
export type AttendanceStatus = 'Hadir' | 'Izin' | 'Sakit' | 'Alfa';
export type RecommendationType =
  | 'Lanjutkan Level Saat Ini'
  | 'Siap Naik Kelas'
  | 'Fokus Persiapan Lomba'
  | 'Perlu Pendampingan Ekstra';
export type InvoiceCategory =
  | 'SPP Bulanan'
  | 'Paket Pertemuan'
  | 'Biaya Lomba'
  | 'Perlengkapan'
  | 'Pendaftaran';
export type InvoiceStatus = 'Belum Bayar' | 'Menunggu Verifikasi' | 'Lunas' | 'Terlambat';
export type EventStatus = 'Buka Pendaftaran' | 'Segera' | 'Selesai';
export type AnnouncementCategory = 'Jadwal' | 'Kejuaraan' | 'Administrasi' | 'Umum';
export type RegistrationType = 'Anggota Baru' | 'Daftar Lomba' | 'Tautan Wali';
export type RegistrationStatus = 'Menunggu' | 'Disetujui' | 'Ditolak';

export interface Member {
  id: string;
  memberCode: string;
  fullName: string;
  nickname: string;
  birthYear: number;
  birthDate?: string;
  firstPaymentDate?: string;
  packageRenewedDate?: string;
  gender: MemberGender;
  programLevel: ProgramLevel;
  groupName: string;
  coachName: string;
  joinDate: string;
  status: MemberStatus;
  sessionQuota: number;
  sessionUsed: number;
  visibility: 'public';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface MemberPrivateContact {
  memberId: string;
  parentName: string;
  parentPhone: string;
  parentEmail: string;
  parentUserId: string;
  address: string;
  emergencyContact: string;
  medicalNotes: string;
  updatedAt?: Timestamp | null;
}

export interface PbRecord {
  id: string;
  memberId: string;
  memberCode: string;
  memberName: string;
  programLevel: ProgramLevel;
  stroke: StrokeType;
  distance: number;
  eventName: string;
  course: CourseType;
  timeStr: string;
  timeMs: number;
  isOfficialPB: boolean;
  meetName: string;
  meetDate: string;
  notes: string;
  visibility: 'public';
  createdAt?: Timestamp | null;
}

export interface Attendance {
  id: string;
  memberId: string;
  memberCode: string;
  memberName: string;
  programLevel: ProgramLevel;
  sessionNumber: number;
  totalSessions: number;
  sessionDate: string;
  status: AttendanceStatus;
  materialCovered: string;
  coachId?: string;
  coachName: string;
  coachEmail?: string;
  sessionSlot?: SessionSlot;
  submissionId?: string;
  notes: string;
  visibility: 'public';
  createdAt?: Timestamp | null;
}

export interface Evaluation {
  id: string;
  memberId: string;
  memberCode: string;
  memberName: string;
  programLevel: ProgramLevel;
  period: string;
  techniqueScore: number;
  enduranceScore: number;
  breathingScore: number;
  disciplineScore: number;
  startTurnScore: number;
  recommendation: RecommendationType;
  coachNotes: string;
  coachName: string;
  evaluatedDate: string;
  visibility: 'public';
  createdAt?: Timestamp | null;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  memberId: string;
  memberCode: string;
  memberName: string;
  programLevel: ProgramLevel;
  parentUserId: string;
  parentEmail: string;
  title: string;
  category: InvoiceCategory;
  period: string;
  amount: number;
  dueDate: string;
  status: InvoiceStatus;
  paymentMethod: string;
  paidDate: string;
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Schedule {
  id: string;
  title: string;
  programLevel: ProgramLevel | 'Semua Level';
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  poolLocation: string;
  laneInfo: string;
  coachName: string;
  visibility: 'public';
  updatedAt?: Timestamp | null;
}

export interface SwimEvent {
  id: string;
  title: string;
  organizer: string;
  location: string;
  eventDate: string;
  registrationDeadline: string;
  course: CourseType;
  status: EventStatus;
  entryFee: number;
  categories: string[];
  notes: string;
  visibility: 'public';
  updatedAt?: Timestamp | null;
}

export interface Announcement {
  id: string;
  title: string;
  category: AnnouncementCategory;
  content: string;
  authorName: string;
  isPinned: boolean;
  targetLevel: ProgramLevel | 'Semua Level';
  publishedDate: string;
  visibility: 'public';
  createdAt?: Timestamp | null;
}

export interface Coach {
  id: string;
  name: string;
  role: string;
  license: string;
  specialization: string;
  experienceYears: number;
  bio: string;
  photoUrl?: string;
  assignedLevels?: ProgramLevel[];
  visibility: 'public';
  updatedAt?: Timestamp | null;
}

export interface FeePackage {
  id: string;
  name: string;
  sessionInfo: string;
  price: number;
  programLevel?: ProgramLevel | 'Semua Level';
  description?: string;
  sortOrder?: number;
  visibility: 'public';
  updatedAt?: Timestamp | null;
}

export interface GalleryVideo {
  id: string;
  title: string;
  url: string;
  platform: 'youtube' | 'instagram' | 'tiktok';
  embedUrl: string;
  visibility: 'public';
  createdAt?: Timestamp | null;
}

export interface Registration {
  id: string;
  ownerId: string;
  requestType: RegistrationType;
  applicantName: string;
  swimmerName: string;
  memberCode: string;
  programLevel: ProgramLevel;
  eventTitle: string;
  birthDate?: string;
  address?: string;
  phone: string;
  email: string;
  notes: string;
  status: RegistrationStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AttendanceDeletionLog {
  id: string;
  action: 'delete_manual_row';
  memberId: string;
  memberCode: string;
  memberName: string;
  programLevel: ProgramLevel;
  deletedDocId: string;
  rowKind: 'manual' | 'adjustment' | 'virtual_adjustment';
  sessionDate: string;
  sessionSlot: string;
  coachName: string;
  notes: string;
  deletedByEmail: string;
  deletedByName: string;
  deletedByUid: string;
  prevUsed: number;
  nextUsed: number;
  sessionQuota: number;
  deletedAt?: Timestamp | null;
}

export interface AuditResolvedSession {
  id: string;
  sessionKey: string;
  sessionDate: string;
  sessionSlot: SessionSlot;
  programLevel: ProgramLevel;
  coachKey: string;
  coachName: string;
  memberCount: number;
  memberNames: string;
  resolvedByEmail: string;
  resolvedByName: string;
  resolvedAt?: Timestamp | null;
}

export interface ClubMeta {
  clubName: string;
  poolAddress: string;
  googleMapsUrl?: string;
  whatsappNumber?: string;
  heroTitle?: string;
  heroDescription?: string;
  heroImageUrl?: string;
  bankInfo: string;
  adminContact: string;
  seeded: boolean;
  updatedAt?: Timestamp | null;
}

export interface CoachAccount {
  id: string;
  email: string;
  name: string;
  assignedLevels?: ProgramLevel[];
  honorRates?: Partial<Record<ProgramLevel, number>>;
  addedBy: string;
  createdAt?: Timestamp | null;
}

export interface ReportCardRatings {
  freestyle: number;
  breaststroke: number;
  backstroke: number;
  butterfly: number;
  startTurn: number;
  discipline: number;
  spirit: number;
  courage: number;
}

export interface ReportCardPb50m {
  freestylePrev: string;
  freestyleCurr: string;
  breaststrokePrev: string;
  breaststrokeCurr: string;
  backstrokePrev: string;
  backstrokeCurr: string;
  butterflyPrev: string;
  butterflyCurr: string;
}

export interface ReportCard {
  id: string;
  memberId: string;
  memberCode: string;
  memberName: string;
  programLevel: ProgramLevel;
  period: string;
  periodStart: string;
  periodEnd: string;
  attendancePresent: number;
  attendanceTotal: number;
  ratings: ReportCardRatings;
  pb50m: ReportCardPb50m;
  coachNotes: string;
  nextTargets: string;
  coachName: string;
  evaluatedDate: string;
  visibility: 'public';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type HonorStatus = 'Belum Dibayar' | 'Sudah Dibayar';

export interface CoachHonor {
  id: string;
  coachEmail: string;
  coachName: string;
  sessionDate: string;
  sessionSlot?: SessionSlot;
  dayName: string;
  monthKey: string;
  programLevel: ProgramLevel;
  classLabel?: string;
  scheme?: HonorScheme;
  presentCount: number;
  rate: number;
  totalHonor: number;
  status: HonorStatus;
  paidDate: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export const CLUB_IMAGES = {
  hero: '/src/assets/images/hero_bina_aquatik_1797838095519.jpg',
  pemula: '/src/assets/images/club_pemula_class_1797838096425.jpg',
  atlet: '/src/assets/images/club_atlet_race_1797838095945.jpg',
  logo: '/basc-logo.png',
};

export const PRESTASI_IMAGES = {
  utama: '/assets/aistudio/WhatsApp_Image_2026-12-22_at_23.18.43_168d4a0b.jpeg',
  dua: '/assets/aistudio/WhatsApp_Image_2026-12-22_at_23.18.44_8b030500.jpeg',
  tiga: '/assets/aistudio/WhatsApp_Image_2026-12-22_at_23.18.44__1__2aa4b4f1.jpeg',
};

export const PROGRAM_LEVELS: ProgramLevel[] = [
  'Pemula',
  'Reguler',
  'Privat',
  'Privat Istimewa',
  'Pra-Atlet',
  'Atlet',
];
export const SESSION_SLOTS: SessionSlot[] = ['Pagi', 'Siang', 'Sore', 'Malam'];
export const SPP_MONTHLY_LEVELS: ProgramLevel[] = ['Lanjutan', 'Pra-Atlet', 'Atlet'];
export const PACKAGE_LEVELS: ProgramLevel[] = ['Pemula', 'Reguler', 'Privat', 'Privat Istimewa'];
export const SPP_MONTHLY_AMOUNT = 250000;
export const SPP_GRACE_DAYS = 5;
export const SPP_LEAD_DAYS = 3;

export const DEFAULT_HONOR_RATES: Record<ProgramLevel, number> = {
  Pemula: 0,
  Reguler: 35000,
  Privat: 70000,
  'Privat Istimewa': 100000,
  Lanjutan: 0,
  'Pra-Atlet': 50000,
  Atlet: 50000,
};

export const PER_ATHLETE_HONOR_LEVELS: ProgramLevel[] = [
  'Pemula',
  'Reguler',
  'Privat',
  'Privat Istimewa',
];
export const FLAT_COMBINED_ATHLETE_LEVELS: ProgramLevel[] = ['Pra-Atlet', 'Atlet'];

export function getHonorSchemeForLevel(level: ProgramLevel): HonorScheme {
  return PER_ATHLETE_HONOR_LEVELS.includes(level) ? 'per_atlet' : 'flat_sesi';
}

export function isMonthlySppLevel(level: ProgramLevel): boolean {
  return SPP_MONTHLY_LEVELS.includes(level);
}

export function isPackageLevel(level: ProgramLevel): boolean {
  return PACKAGE_LEVELS.includes(level);
}

export function getDefaultPackageQuota(level: ProgramLevel): number {
  if (level === 'Privat Istimewa') return 4;
  return 8;
}

export function buildMemberMap(members: Member[]): Map<string, Member> {
  const map = new Map<string, Member>();
  for (const m of members) {
    map.set(m.id, m);
  }
  return map;
}

export function resolveMemberIdentity(
  memberMap: Map<string, Member>,
  rec: {
    memberId: string;
    memberCode: string;
    memberName: string;
    programLevel: ProgramLevel;
  }
): {
  memberCode: string;
  memberName: string;
  programLevel: ProgramLevel;
  member: Member | undefined;
} {
  const m = memberMap.get(rec.memberId);
  if (!m) {
    return {
      memberCode: rec.memberCode,
      memberName: rec.memberName,
      programLevel: rec.programLevel,
      member: undefined,
    };
  }
  return {
    memberCode: m.memberCode,
    memberName: m.fullName,
    programLevel: m.programLevel,
    member: m,
  };
}

/**
 * Normalize a coach name for loose matching across legacy records and accounts:
 * - Drops academic/honorific titles after the first comma (e.g. "Bambang Triyono, S.Pd" -> "bambang triyono")
 * - Strips punctuation (periods, commas, quotes, hyphens, etc.)
 * - Lowercases and collapses extra whitespace
 */
export function normalizeCoachName(raw?: string | null): string {
  if (!raw) return '';
  const withoutTitle = raw.split(',')[0] || '';
  return withoutTitle
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Resolve the canonical coach account email from either an explicit email or a
 * normalized coach name (title-, punctuation-, case-, and whitespace-insensitive).
 * Never mutates stored records; used strictly for matching, auditing, and honor calculation.
 */
export function resolveCoachEmailByAccount<T extends { email: string; name: string }>(
  accounts: T[],
  rawEmail?: string | null,
  rawName?: string | null
): string {
  const email = (rawEmail || '').trim().toLowerCase();
  if (email && accounts.some((a) => a.email.trim().toLowerCase() === email)) {
    return email;
  }
  const norm = normalizeCoachName(rawName);
  if (norm) {
    const match = accounts.find((a) => normalizeCoachName(a.name) === norm);
    if (match) return match.email.trim().toLowerCase();
  }
  return email;
}

/**
 * Build a deterministic, collision-free Firestore-safe ID for an audit session group
 * keyed by (tanggal + sesi + kelas + pelatih).
 */
export function makeAuditSessionKey(
  sessionDate: string,
  sessionSlot: SessionSlot,
  programLevel: ProgramLevel,
  coachKey: string
): string {
  const cleanDate = (sessionDate || '').trim().replace(/[^0-9-]/g, '');
  const cleanSlot = (sessionSlot || 'Sore').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  const cleanLevel = (programLevel || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const cleanCoach = (coachKey || 'tanpa_coach').trim().toLowerCase();
  // Short FNV-1a hash prevents truncation collisions for long emails/names
  let hash = 2166136261;
  const full = `${cleanDate}|${cleanSlot}|${cleanLevel}|${cleanCoach}`;
  for (let i = 0; i < full.length; i += 1) {
    hash ^= full.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0');
  const coachSlug = cleanCoach.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48) || 'coach';
  return `ars_${cleanDate}_${cleanSlot}_${cleanLevel}_${coachSlug}_${hex}`.slice(0, 128);
}
export const STROKES: StrokeType[] = [
  'Bebas',
  'Punggung',
  'Dada',
  'Kupu-Kupu',
  'Ganti Perorangan',
];
export const DISTANCES = [25, 50, 100, 200, 400, 800, 1500];
export const COURSES: CourseType[] = ['SCM (25m)', 'LCM (50m)'];
export const ATTENDANCE_STATUSES: AttendanceStatus[] = ['Hadir', 'Izin', 'Sakit', 'Alfa'];
export const RECOMMENDATIONS: RecommendationType[] = [
  'Lanjutkan Level Saat Ini',
  'Siap Naik Kelas',
  'Fokus Persiapan Lomba',
  'Perlu Pendampingan Ekstra',
];
export const INVOICE_CATEGORIES: InvoiceCategory[] = [
  'SPP Bulanan',
  'Paket Pertemuan',
  'Biaya Lomba',
  'Perlengkapan',
  'Pendaftaran',
];

export const BEGINNER_MATERIALS = [
  'Pengenalan Air & Pernapasan (Bubble)',
  'Luncur & Keseimbangan Tubuh (Streamline)',
  'Kaki Gaya Bebas dengan Papan',
  'Koordinasi Tangan & Napas Gaya Bebas',
  'Pengenalan Gaya Punggung & Luncur Terlentang',
  'Dasar Kaki Gaya Dada (Breaststroke Kick)',
  'Koordinasi Renang 25m Tanpa Berhenti',
  'Evaluasi Akhir Paket & Simulasi Lomba Mini',
];

export function clampStr(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

export function sanitizeMemberCode(val: string): string {
  return val
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 32);
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDateID(dateStr: string): string {
  if (!dateStr) return '-';
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateLongID(dateStr: string): string {
  if (!dateStr) return '-';
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * Parse swim time string like "00:28.45", "1:05.12", or "34.80" into milliseconds.
 * Returns null when format is invalid.
 */
export function parseSwimTimeToMs(input: string): number | null {
  const clean = input.trim().replace(',', '.');
  if (!clean) return null;

  const fullMatch = clean.match(/^(\d{1,2}):(\d{2})\.(\d{1,2})$/);
  if (fullMatch) {
    const mins = parseInt(fullMatch[1], 10);
    const secs = parseInt(fullMatch[2], 10);
    const centis = parseInt(fullMatch[3].padEnd(2, '0'), 10);
    if (secs >= 60) return null;
    return (mins * 60 + secs) * 1000 + centis * 10;
  }

  const secMatch = clean.match(/^(\d{1,3})\.(\d{1,2})$/);
  if (secMatch) {
    const secs = parseInt(secMatch[1], 10);
    const centis = parseInt(secMatch[2].padEnd(2, '0'), 10);
    return secs * 1000 + centis * 10;
  }

  return null;
}

export function formatMsToSwimTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '-';
  const totalCentis = Math.round(ms / 10);
  const mins = Math.floor(totalCentis / 6000);
  const secs = Math.floor((totalCentis % 6000) / 100);
  const centis = totalCentis % 100;
  if (mins > 0) {
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
  }
  return `00:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

export function getNextLevel(current: ProgramLevel): ProgramLevel | null {
  if (current === 'Lanjutan') return 'Pra-Atlet';
  const idx = PROGRAM_LEVELS.indexOf(current);
  if (idx < 0 || idx >= PROGRAM_LEVELS.length - 1) return null;
  return PROGRAM_LEVELS[idx + 1];
}

export function getAgeGroup(birthYear: number): string {
  const year = new Date().getFullYear();
  const age = year - birthYear;
  if (age <= 9) return 'KU V (≤9 th)';
  if (age <= 11) return 'KU IV (10–11 th)';
  if (age <= 13) return 'KU III (12–13 th)';
  if (age <= 15) return 'KU II (14–15 th)';
  if (age <= 18) return 'KU I (16–18 th)';
  return 'Senior';
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  if (!dateStr) return '';
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getMonthRoutineDate(year: number, monthIndex: number, anchorDay: number): string {
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  const day = Math.min(Math.max(1, anchorDay), lastDay);
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatPeriodID(year: number, monthIndex: number): string {
  const d = new Date(year, monthIndex, 1);
  return d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
}

/**
 * Compute final payment deadline date (routine date + 5-day grace period).
 */
export function getGraceEndDate(routineDateStr: string): string {
  return addDaysToDateStr(routineDateStr, SPP_GRACE_DAYS);
}

/**
 * Effective invoice status: automatically marks unpaid invoices as 'Terlambat'
 * once today is past routineDate + 5-day grace period.
 */
export function getEffectiveInvoiceStatus(inv: Pick<Invoice, 'status' | 'dueDate'>): InvoiceStatus {
  if (inv.status === 'Lunas' || inv.status === 'Menunggu Verifikasi') return inv.status;
  if (!inv.dueDate) return inv.status;
  const today = new Date().toISOString().slice(0, 10);
  const graceEnd = getGraceEndDate(inv.dueDate);
  if (graceEnd && today > graceEnd) return 'Terlambat';
  return inv.status === 'Terlambat' ? 'Terlambat' : 'Belum Bayar';
}

export function normalizeWhatsAppNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function buildSessionReminderWaUrl(phone: string, member: Pick<Member, 'fullName' | 'programLevel' | 'sessionQuota' | 'sessionUsed'>): { url: string; message: string } {
  const rem = Math.max(0, member.sessionQuota - member.sessionUsed);
  const statusText =
    rem === 0
      ? `sudah habis (${member.sessionUsed}/${member.sessionQuota} sesi terpakai)`
      : `tinggal ${rem} sesi lagi (${member.sessionUsed}/${member.sessionQuota} sesi terpakai)`;
  const message =
    `Halo Ayah/Bunda wali dari *${member.fullName}* (Kelas ${member.programLevel}).\n\n` +
    `Kami dari *Bina Aquatik SC* menginformasikan bahwa kuota paket pertemuan renang ananda saat ini *${statusText}*.\n\n` +
    `Agar jadwal latihan tetap berjalan lancar, mohon konfirmasi untuk perpanjangan paket pertemuan berikutnya. Terima kasih atas kepercayaan Ayah/Bunda.`;
  const waNum = normalizeWhatsAppNumber(phone);
  const url = waNum
    ? `https://wa.me/${waNum}?text=${encodeURIComponent(message)}`
    : `https://wa.me/?text=${encodeURIComponent(message)}`;
  return { url, message };
}

export const REPORT_RATING_FIELDS: { key: keyof ReportCardRatings; label: string }[] = [
  { key: 'freestyle', label: 'Gaya Bebas' },
  { key: 'breaststroke', label: 'Gaya Dada' },
  { key: 'backstroke', label: 'Gaya Punggung' },
  { key: 'butterfly', label: 'Gaya Kupu-Kupu' },
  { key: 'startTurn', label: 'Start & Putar Balik' },
  { key: 'discipline', label: 'Disiplin' },
  { key: 'spirit', label: 'Semangat' },
  { key: 'courage', label: 'Keberanian' },
];

export function getDayNameID(dateStr: string): string {
  if (!dateStr) return '-';
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', { weekday: 'long' });
}

export function getQuarterRange(year: number, quarter: 1 | 2 | 3 | 4): {
  label: string;
  start: string;
  end: string;
} {
  const ranges: Record<1 | 2 | 3 | 4, { label: string; start: string; end: string }> = {
    1: { label: `Jan–Mar ${year}`, start: `${year}-01-01`, end: `${year}-03-31` },
    2: { label: `Apr–Jun ${year}`, start: `${year}-04-01`, end: `${year}-06-30` },
    3: { label: `Jul–Sep ${year}`, start: `${year}-07-01`, end: `${year}-09-30` },
    4: { label: `Okt–Des ${year}`, start: `${year}-10-01`, end: `${year}-12-31` },
  };
  return ranges[quarter];
}

export function getPbDiffInfo(prevStr: string, currStr: string): {
  text: string;
  faster: boolean;
  slower: boolean;
} | null {
  const prevMs = parseSwimTimeToMs(prevStr);
  const currMs = parseSwimTimeToMs(currStr);
  if (prevMs === null || currMs === null) return null;
  const diffSec = (currMs - prevMs) / 1000;
  if (Math.abs(diffSec) < 0.005) {
    return { text: '0.00 dtk', faster: false, slower: false };
  }
  if (diffSec < 0) {
    return { text: `${diffSec.toFixed(2)} dtk (Lebih cepat)`, faster: true, slower: false };
  }
  return { text: `+${diffSec.toFixed(2)} dtk`, faster: false, slower: true };
}

export function makeHonorDocId(
  coachEmail: string,
  sessionDate: string,
  level: ProgramLevel,
  sessionSlot: SessionSlot = 'Sore'
): string {
  const cleanEmail = coachEmail.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
  const cleanDate = sessionDate.replace(/[^0-9]/g, '');
  const cleanSlot = sessionSlot.toLowerCase();
  if (FLAT_COMBINED_ATHLETE_LEVELS.includes(level)) {
    return `hon_fl_${cleanEmail}_${cleanDate}_${cleanSlot}_atlet_grp`.slice(0, 120);
  }
  const cleanLevel = level.toLowerCase().replace(/[^a-z0-9]/g, '_');
  const prefix = getHonorSchemeForLevel(level) === 'per_atlet' ? 'hon_pa' : 'hon_fl';
  return `${prefix}_${cleanEmail}_${cleanDate}_${cleanSlot}_${cleanLevel}`.slice(0, 120);
}

export function normalizeAttendanceLevelKey(level?: string): string {
  return (level || 'reguler')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'reguler';
}

export function makeAttendanceUniqueKey(
  sessionDate: string,
  sessionSlot: SessionSlot = 'Sore',
  programLevel: string = 'Reguler',
  memberId: string = ''
): string {
  const cleanDate = sessionDate.trim();
  const cleanSlot = (sessionSlot || 'Sore').trim().toLowerCase();
  const cleanLevel = normalizeAttendanceLevelKey(programLevel);
  const cleanMember = memberId.trim();
  return `${cleanDate}__${cleanSlot}__${cleanLevel}__${cleanMember}`;
}

export function makeAttendanceCoachDayKey(
  sessionDate: string,
  programLevel: string = 'Reguler',
  coachEmailOrName: string = '',
  memberId: string = ''
): string {
  const cleanDate = sessionDate.trim();
  const cleanLevel = normalizeAttendanceLevelKey(programLevel);
  const cleanCoach = coachEmailOrName.trim().toLowerCase().replace(/[^a-z0-9@._-]+/g, '_');
  const cleanMember = memberId.trim();
  return `${cleanDate}__${cleanLevel}__${cleanCoach}__${cleanMember}`;
}

export function makeAdjustmentDocId(memberId: string, index: number): string {
  const cleanMember = memberId.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  return `att_adj_${cleanMember}_${String(index).padStart(3, '0')}`.slice(0, 120);
}

export function makeAttendanceDocId(
  memberId: string,
  sessionDate: string,
  sessionSlot: SessionSlot = 'Sore',
  programLevel?: ProgramLevel
): string {
  const cleanMember = memberId.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  const cleanDate = sessionDate.replace(/[^0-9]/g, '');
  const cleanSlot = (sessionSlot || 'Sore').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (programLevel) {
    const cleanLevel = normalizeAttendanceLevelKey(programLevel);
    return `att_${cleanMember}_${cleanDate}_${cleanSlot}_${cleanLevel}`.slice(0, 120);
  }
  return `att_${cleanMember}_${cleanDate}_${cleanSlot}`.slice(0, 120);
}

export function formatMonthKeyID(monthKey: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [y, m] = monthKey.split('-').map(Number);
  return formatPeriodID(y, m - 1);
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeImageSrc(src: string): boolean {
  const trimmed = (src || '').trim();
  if (!trimmed) return false;
  if (isSafeHttpUrl(trimmed)) return true;
  return /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed);
}

function normalizeVideoInputUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^(?:www\.|m\.|vt\.|vm\.)?(?:tiktok\.com|youtube\.com|youtu\.be|instagram\.com)\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export function buildTikTokEmbedUrl(videoId: string): string {
  return `https://www.tiktok.com/player/v1/${videoId}?autoplay=0&controls=1&description=1&music_info=1&rel=0`;
}

export function isTikTokShortUrl(rawUrl: string): boolean {
  const normalized = normalizeVideoInputUrl(rawUrl);
  if (!isSafeHttpUrl(normalized)) return false;
  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const parts = parsed.pathname.split('/').filter(Boolean);
    if ((host === 'vt.tiktok.com' || host === 'vm.tiktok.com') && parts.length >= 1) {
      return /^[a-zA-Z0-9_-]{4,40}$/.test(parts[0]);
    }
    if ((host === 'tiktok.com' || host === 'm.tiktok.com') && parts.length >= 2 && parts[0].toLowerCase() === 't') {
      return /^[a-zA-Z0-9_-]{4,40}$/.test(parts[1]);
    }
    return false;
  } catch {
    return false;
  }
}

export function parseVideoEmbed(rawUrl: string): {
  platform: 'youtube' | 'instagram' | 'tiktok';
  embedUrl: string;
  cleanUrl: string;
} | null {
  const trimmed = normalizeVideoInputUrl(rawUrl);
  if (!isSafeHttpUrl(trimmed)) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

  // YouTube (watch, youtu.be, shorts, embed)
  if (host === 'youtu.be') {
    const id = parsed.pathname.split('/').filter(Boolean)[0] || '';
    if (/^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
      return {
        platform: 'youtube',
        embedUrl: `https://www.youtube.com/embed/${id}`,
        cleanUrl: `https://youtu.be/${id}`,
      };
    }
  }
  if (host === 'youtube.com' || host === 'm.youtube.com') {
    let id = '';
    if (parsed.pathname === '/watch') {
      id = parsed.searchParams.get('v') || '';
    } else if (parsed.pathname.startsWith('/shorts/')) {
      id = parsed.pathname.split('/')[2] || '';
    } else if (parsed.pathname.startsWith('/embed/')) {
      id = parsed.pathname.split('/')[2] || '';
    }
    if (/^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
      return {
        platform: 'youtube',
        embedUrl: `https://www.youtube.com/embed/${id}`,
        cleanUrl: `https://www.youtube.com/watch?v=${id}`,
      };
    }
  }

  // Instagram (reel, p, tv)
  if (host === 'instagram.com' || host === 'm.instagram.com') {
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length >= 2 && ['reel', 'reels', 'p', 'tv'].includes(parts[0].toLowerCase())) {
      const kind = parts[0].toLowerCase() === 'reels' ? 'reel' : parts[0].toLowerCase();
      const code = parts[1];
      if (/^[a-zA-Z0-9_-]{5,40}$/.test(code)) {
        return {
          platform: 'instagram',
          embedUrl: `https://www.instagram.com/${kind}/${code}/embed`,
          cleanUrl: `https://www.instagram.com/${kind}/${code}/`,
        };
      }
    }
  }

  // TikTok (long video URL, mobile /v/, /player/v1/, /embed/v2/)
  if (host === 'tiktok.com' || host === 'm.tiktok.com') {
    const parts = parsed.pathname.split('/').filter(Boolean);
    // tiktok.com/@username/video/1234567890
    if (
      parts.length >= 3 &&
      parts[0].startsWith('@') &&
      parts[1].toLowerCase() === 'video' &&
      /^\d{10,25}$/.test(parts[2])
    ) {
      const user = parts[0];
      const id = parts[2];
      return {
        platform: 'tiktok',
        embedUrl: buildTikTokEmbedUrl(id),
        cleanUrl: `https://www.tiktok.com/${user}/video/${id}`,
      };
    }
    // m.tiktok.com/v/1234567890.html
    if (parts.length >= 2 && parts[0].toLowerCase() === 'v') {
      const id = parts[1].replace(/\.html$/i, '');
      if (/^\d{10,25}$/.test(id)) {
        return {
          platform: 'tiktok',
          embedUrl: buildTikTokEmbedUrl(id),
          cleanUrl: `https://www.tiktok.com/video/${id}`,
        };
      }
    }
    // tiktok.com/player/v1/1234567890 or tiktok.com/embed/v2/1234567890
    if (
      parts.length >= 3 &&
      ((parts[0].toLowerCase() === 'player' && parts[1].toLowerCase() === 'v1') ||
        (parts[0].toLowerCase() === 'embed' && parts[1].toLowerCase() === 'v2')) &&
      /^\d{10,25}$/.test(parts[2])
    ) {
      const id = parts[2];
      return {
        platform: 'tiktok',
        embedUrl: buildTikTokEmbedUrl(id),
        cleanUrl: `https://www.tiktok.com/video/${id}`,
      };
    }
  }

  return null;
}

