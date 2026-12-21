import type { Timestamp } from 'firebase/firestore';

export type ProgramLevel = 'Pemula' | 'Lanjutan' | 'Pra-Atlet' | 'Atlet';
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
export type InvoiceStatus = 'Belum Bayar' | 'Menunggu Verifikasi' | 'Lunas';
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
  coachName: string;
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
  visibility: 'public';
  updatedAt?: Timestamp | null;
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
  phone: string;
  email: string;
  notes: string;
  status: RegistrationStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ClubMeta {
  clubName: string;
  poolAddress: string;
  bankInfo: string;
  adminContact: string;
  seeded: boolean;
  updatedAt?: Timestamp | null;
}

export interface CoachAccount {
  id: string;
  email: string;
  name: string;
  addedBy: string;
  createdAt?: Timestamp | null;
}

export const CLUB_IMAGES = {
  hero: '/src/assets/images/hero_bina_aquatik_1797838095519.jpg',
  pemula: '/src/assets/images/club_pemula_class_1797838096425.jpg',
  atlet: '/src/assets/images/club_atlet_race_1797838095945.jpg',
};

export const PROGRAM_LEVELS: ProgramLevel[] = ['Pemula', 'Lanjutan', 'Pra-Atlet', 'Atlet'];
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
