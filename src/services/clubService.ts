import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  addDaysToDateStr,
  clampStr,
  DEFAULT_HONOR_RATES,
  FLAT_COMBINED_ATHLETE_LEVELS,
  formatDateID,
  formatPeriodID,
  getDayNameID,
  getGraceEndDate,
  getHonorSchemeForLevel,
  getMonthRoutineDate,
  isMonthlySppLevel,
  isPackageLevel,
  isSafeImageSrc,
  makeAdjustmentDocId,
  makeAttendanceCoachDayKey,
  makeAttendanceDocId,
  makeAttendanceUniqueKey,
  makeHonorDocId,
  normalizeCoachName,
  resolveCoachEmailByAccount,
  sanitizeMemberCode,
  SPP_LEAD_DAYS,
  SPP_MONTHLY_AMOUNT,
  type Announcement,
  type Attendance,
  type AttendanceDeletionLog,
  type AuditResolvedSession,
  type ClubMeta,
  type Coach,
  type CoachAccount,
  type CoachHonor,
  type Evaluation,
  type FeePackage,
  type GalleryVideo,
  type HonorScheme,
  type Invoice,
  type Member,
  type MemberPrivateContact,
  type PbRecord,
  type ProgramLevel,
  type Registration,
  type ReportCard,
  type Schedule,
  type SessionSlot,
  type SwimEvent,
} from '../types/club';
import {
  ADJUSTMENT_MARKER,
  computeMemberSessionSummary,
  isAdjustmentRow,
  isDeletableManualRow,
  isManualCardRow,
  isMatchedHonorRow,
  MANUAL_CARD_MARKER,
  MATCHED_HONOR_MARKER,
} from '../utils/sessionCardExport';

export class DuplicateAttendanceError extends Error {
  public readonly existing: Attendance;
  constructor(message: string, existing: Attendance) {
    super(message);
    this.name = 'DuplicateAttendanceError';
    this.existing = existing;
  }
}

const PUBLIC_LIMIT = 200;

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function formatFriendlyError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  let message = raw;
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed && typeof parsed.error === 'string') {
      message = parsed.error;
    }
  } catch {
    // plain message
  }
  const lower = message.toLowerCase();
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return `${fallback} (Izin akses ditolak server. Pastikan email akun Anda terdaftar aktif sebagai pelatih/admin lalu coba muat ulang halaman.)`;
  }
  if (lower.includes('offline') || lower.includes('network') || lower.includes('unavailable') || lower.includes('client is offline')) {
    return `${fallback} (Koneksi internet terputus. Isian Anda masih tersimpan di layar, periksa jaringan lalu coba lagi.)`;
  }
  if (lower.includes('index') || lower.includes('failed-precondition')) {
    return `${fallback} (Data server sedang disiapkan. Silakan coba simpan ulang beberapa saat lagi.)`;
  }
  return message ? `${fallback}: ${message}` : fallback;
}

export async function checkIsAdminUser(uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function checkIsCoachAccount(email: string): Promise<CoachAccount | null> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return null;
  try {
    const snap = await getDoc(doc(db, 'coach_accounts', cleanEmail));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<CoachAccount, 'id'>) };
  } catch {
    return null;
  }
}

export async function fetchCoachAccounts(): Promise<CoachAccount[]> {
  try {
    const q = query(collection(db, 'coach_accounts'), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CoachAccount, 'id'>) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'coach_accounts');
  }
}

export async function addCoachAccount(input: {
  email: string;
  name: string;
  assignedLevels?: ProgramLevel[];
  honorRates?: Partial<Record<ProgramLevel, number>>;
  addedBy: string;
}): Promise<string> {
  const cleanEmail = clampStr(input.email.toLowerCase(), 160);
  const cleanName = clampStr(input.name, 100);
  const cleanAddedBy = clampStr(input.addedBy, 160);
  const assignedLevels = input.assignedLevels ? input.assignedLevels.slice(0, 7) : undefined;
  const honorRates = input.honorRates
    ? Object.fromEntries(
        Object.entries(input.honorRates)
          .slice(0, 7)
          .map(([k, v]) => [k, Math.max(0, Math.min(10000000, Number(v) || 0))])
      )
    : undefined;
  try {
    await setDoc(doc(db, 'coach_accounts', cleanEmail), {
      email: cleanEmail,
      name: cleanName,
      ...(assignedLevels ? { assignedLevels } : {}),
      ...(honorRates ? { honorRates } : {}),
      addedBy: cleanAddedBy,
      createdAt: serverTimestamp(),
    });
    return cleanEmail;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `coach_accounts/${cleanEmail}`);
  }
}

export async function updateCoachAccount(
  email: string,
  input: {
    name: string;
    assignedLevels: ProgramLevel[];
    honorRates: Partial<Record<ProgramLevel, number>>;
    addedBy: string;
  }
): Promise<void> {
  const cleanEmail = clampStr(email.toLowerCase(), 160);
  const cleanRates = Object.fromEntries(
    Object.entries(input.honorRates)
      .slice(0, 7)
      .map(([k, v]) => [k, Math.max(0, Math.min(10000000, Number(v) || 0))])
  );
  try {
    await updateDoc(doc(db, 'coach_accounts', cleanEmail), {
      name: clampStr(input.name, 100),
      assignedLevels: input.assignedLevels.slice(0, 7),
      honorRates: cleanRates,
      addedBy: clampStr(input.addedBy, 160),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `coach_accounts/${cleanEmail}`);
  }
}

export async function deleteCoachAccount(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  try {
    await deleteDoc(doc(db, 'coach_accounts', cleanEmail));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `coach_accounts/${cleanEmail}`);
  }
}

export async function upsertUserProfile(user: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<void> {
  const ref = doc(db, 'users', user.uid);
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email: clampStr(user.email, 160),
        displayName: clampStr(user.displayName || 'Orang Tua', 100),
        role: 'parent',
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: clampStr(user.displayName || existing.data().displayName || 'Orang Tua', 100),
        email: clampStr(user.email, 160),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }
}

// --- Public Non-PII Data Loaders (Online Parent Portal & Club Views) ---
export async function fetchPublicMembers(): Promise<Member[]> {
  try {
    const q = query(
      collection(db, 'members'),
      where('visibility', '==', 'public'),
      limit(PUBLIC_LIMIT)
    );
    const snap = await getDocsFromServer(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Member, 'id'>) }))
      .sort((a, b) => a.memberCode.localeCompare(b.memberCode));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'members');
  }
}

export async function fetchPublicPbRecords(): Promise<PbRecord[]> {
  try {
    const q = query(
      collection(db, 'pb_records'),
      where('visibility', '==', 'public'),
      limit(300)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PbRecord, 'id'>) }))
      .sort((a, b) => b.meetDate.localeCompare(a.meetDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'pb_records');
  }
}

async function paginateDocs<T>(
  buildQuery: (cursor: QueryDocumentSnapshot<DocumentData> | null) => Query<DocumentData>,
  pageSize = 500,
  maxPages = 20
): Promise<{ id: string; data: T }[]> {
  const results: { id: string; data: T }[] = [];
  let cursor: QueryDocumentSnapshot<DocumentData> | null = null;
  for (let page = 0; page < maxPages; page++) {
    const snap: QuerySnapshot<DocumentData> = await getDocs(buildQuery(cursor));
    if (snap.empty) break;
    for (const d of snap.docs) {
      results.push({ id: d.id, data: d.data() as T });
    }
    if (snap.docs.length < pageSize) break;
    cursor = snap.docs[snap.docs.length - 1];
  }
  return results;
}

function isIndexError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message.toLowerCase() : String(err || '').toLowerCase();
  return raw.includes('index') || raw.includes('failed-precondition');
}

async function paginateDocsFromServer<T>(
  buildQuery: (cursor: QueryDocumentSnapshot<DocumentData> | null) => Query<DocumentData>,
  pageSize = 500,
  maxPages = 20
): Promise<{ id: string; data: T }[]> {
  const results: { id: string; data: T }[] = [];
  let cursor: QueryDocumentSnapshot<DocumentData> | null = null;
  for (let page = 0; page < maxPages; page++) {
    const snap: QuerySnapshot<DocumentData> = await getDocsFromServer(buildQuery(cursor));
    if (snap.empty) break;
    for (const d of snap.docs) {
      results.push({ id: d.id, data: d.data() as T });
    }
    if (snap.docs.length < pageSize) break;
    cursor = snap.docs[snap.docs.length - 1];
  }
  return results;
}

/**
 * Strictly load all attendance documents for a specific date directly from the Firestore SERVER.
 * Throws on offline/permission/network errors so writes never run against stale local cache.
 */
async function fetchAllAttendanceDocsForDateStrict(
  cleanDate: string,
  isAdmin: boolean
): Promise<{ id: string; data: Omit<Attendance, 'id'> }[]> {
  if (isAdmin) {
    try {
      return await paginateDocsFromServer<Omit<Attendance, 'id'>>((cursor) =>
        cursor
          ? query(
              collection(db, 'attendance'),
              where('sessionDate', '==', cleanDate),
              startAfter(cursor),
              limit(500)
            )
          : query(
              collection(db, 'attendance'),
              where('sessionDate', '==', cleanDate),
              limit(500)
            )
      );
    } catch (err) {
      if (!isIndexError(err)) throw err;
      const all = await paginateDocsFromServer<Omit<Attendance, 'id'>>((cursor) =>
        cursor
          ? query(collection(db, 'attendance'), startAfter(cursor), limit(500))
          : query(collection(db, 'attendance'), limit(500))
      );
      return all.filter((row) => row.data.sessionDate === cleanDate);
    }
  }

  try {
    return await paginateDocsFromServer<Omit<Attendance, 'id'>>((cursor) =>
      cursor
        ? query(
            collection(db, 'attendance'),
            where('visibility', '==', 'public'),
            where('sessionDate', '==', cleanDate),
            startAfter(cursor),
            limit(500)
          )
        : query(
            collection(db, 'attendance'),
            where('visibility', '==', 'public'),
            where('sessionDate', '==', cleanDate),
            limit(500)
          )
    );
  } catch (err) {
    if (!isIndexError(err)) throw err;
    const allPublic = await paginateDocsFromServer<Omit<Attendance, 'id'>>((cursor) =>
      cursor
        ? query(
            collection(db, 'attendance'),
            where('visibility', '==', 'public'),
            startAfter(cursor),
            limit(500)
          )
        : query(
            collection(db, 'attendance'),
            where('visibility', '==', 'public'),
            limit(500)
          )
    );
    return allPublic.filter((row) => row.data.sessionDate === cleanDate);
  }
}

async function fetchAllAttendanceDocsForDate(
  cleanDate: string,
  isAdmin: boolean
): Promise<{ id: string; data: Omit<Attendance, 'id'> }[]> {
  return fetchAllAttendanceDocsForDateStrict(cleanDate, isAdmin);
}

/**
 * Load all attendance docs for a single member from the Firestore server so quota calculation
 * always uses real rows rather than a potentially drifted integer.
 */
async function fetchMemberAttendanceDocsFromServer(
  memberId: string,
  isAdmin: boolean
): Promise<Attendance[]> {
  try {
    const docs = await paginateDocsFromServer<Omit<Attendance, 'id'>>((cursor) => {
      if (isAdmin) {
        return cursor
          ? query(collection(db, 'attendance'), where('memberId', '==', memberId), startAfter(cursor), limit(500))
          : query(collection(db, 'attendance'), where('memberId', '==', memberId), limit(500));
      }
      return cursor
        ? query(
            collection(db, 'attendance'),
            where('visibility', '==', 'public'),
            where('memberId', '==', memberId),
            startAfter(cursor),
            limit(500)
          )
        : query(
            collection(db, 'attendance'),
            where('visibility', '==', 'public'),
            where('memberId', '==', memberId),
            limit(500)
          );
    });
    return docs.map((d) => ({ id: d.id, ...d.data }));
  } catch (err) {
    if (!isIndexError(err)) throw err;
    const all = await paginateDocsFromServer<Omit<Attendance, 'id'>>((cursor) =>
      isAdmin
        ? cursor
          ? query(collection(db, 'attendance'), startAfter(cursor), limit(500))
          : query(collection(db, 'attendance'), limit(500))
        : cursor
          ? query(collection(db, 'attendance'), where('visibility', '==', 'public'), startAfter(cursor), limit(500))
          : query(collection(db, 'attendance'), where('visibility', '==', 'public'), limit(500))
    );
    return all.filter((row) => row.data.memberId === memberId).map((d) => ({ id: d.id, ...d.data }));
  }
}

/**
 * Load all attendance documents for a month (YYYY-MM) directly from Firestore.
 */
async function fetchAllAttendanceDocsForMonth(
  monthKey: string,
  isAdmin: boolean
): Promise<{ id: string; data: Omit<Attendance, 'id'> }[]> {
  const startDate = `${monthKey}-01`;
  const endDate = `${monthKey}-31`;
  if (isAdmin) {
    try {
      return await paginateDocs<Omit<Attendance, 'id'>>((cursor) =>
        cursor
          ? query(
              collection(db, 'attendance'),
              where('sessionDate', '>=', startDate),
              where('sessionDate', '<=', endDate),
              startAfter(cursor),
              limit(500)
            )
          : query(
              collection(db, 'attendance'),
              where('sessionDate', '>=', startDate),
              where('sessionDate', '<=', endDate),
              limit(500)
            )
      );
    } catch {
      const all = await paginateDocs<Omit<Attendance, 'id'>>((cursor) =>
        cursor
          ? query(collection(db, 'attendance'), startAfter(cursor), limit(500))
          : query(collection(db, 'attendance'), limit(500))
      );
      return all.filter((row) => (row.data.sessionDate || '').startsWith(monthKey));
    }
  }

  const allPublic = await paginateDocs<Omit<Attendance, 'id'>>((cursor) =>
    cursor
      ? query(
          collection(db, 'attendance'),
          where('visibility', '==', 'public'),
          startAfter(cursor),
          limit(500)
        )
      : query(
          collection(db, 'attendance'),
          where('visibility', '==', 'public'),
          limit(500)
        )
  );
  return allPublic.filter((row) => (row.data.sessionDate || '').startsWith(monthKey));
}

export async function fetchPublicAttendance(): Promise<Attendance[]> {
  try {
    const docs = await paginateDocsFromServer<Omit<Attendance, 'id'>>((cursor) =>
      cursor
        ? query(
            collection(db, 'attendance'),
            where('visibility', '==', 'public'),
            startAfter(cursor),
            limit(500)
          )
        : query(
            collection(db, 'attendance'),
            where('visibility', '==', 'public'),
            limit(500)
          )
    );
    return docs
      .map((d) => ({ id: d.id, ...d.data }))
      .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate) || b.sessionNumber - a.sessionNumber);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'attendance');
  }
}

export async function fetchPublicEvaluations(): Promise<Evaluation[]> {
  try {
    const q = query(
      collection(db, 'evaluations'),
      where('visibility', '==', 'public'),
      limit(PUBLIC_LIMIT)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Evaluation, 'id'>) }))
      .sort((a, b) => b.evaluatedDate.localeCompare(a.evaluatedDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'evaluations');
  }
}

export async function fetchPublicSchedules(): Promise<Schedule[]> {
  try {
    const q = query(
      collection(db, 'schedules'),
      where('visibility', '==', 'public'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Schedule, 'id'>) }))
      .sort((a, b) => a.programLevel.localeCompare(b.programLevel) || a.startTime.localeCompare(b.startTime));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'schedules');
  }
}

export async function fetchPublicEvents(): Promise<SwimEvent[]> {
  try {
    const q = query(
      collection(db, 'events'),
      where('visibility', '==', 'public'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SwimEvent, 'id'>) }))
      .sort((a, b) => b.eventDate.localeCompare(a.eventDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'events');
  }
}

export async function fetchPublicAnnouncements(): Promise<Announcement[]> {
  try {
    const q = query(
      collection(db, 'announcements'),
      where('visibility', '==', 'public'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Announcement, 'id'>) }))
      .sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return b.publishedDate.localeCompare(a.publishedDate);
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'announcements');
  }
}

export async function fetchPublicCoaches(): Promise<Coach[]> {
  try {
    const q = query(
      collection(db, 'coaches'),
      where('visibility', '==', 'public'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Coach, 'id'>) }))
      .sort((a, b) => b.experienceYears - a.experienceYears);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'coaches');
  }
}

export async function fetchPublicFeePackages(): Promise<FeePackage[]> {
  try {
    const q = query(
      collection(db, 'fee_packages'),
      where('visibility', '==', 'public'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<FeePackage, 'id'>) }))
      .sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99) || a.price - b.price);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'fee_packages');
  }
}

export async function fetchPublicGalleryVideos(): Promise<GalleryVideo[]> {
  try {
    const q = query(
      collection(db, 'gallery_videos'),
      where('visibility', '==', 'public'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<GalleryVideo, 'id'>) }))
      .sort((a, b) => {
        const aMs = a.createdAt?.toMillis?.() || 0;
        const bMs = b.createdAt?.toMillis?.() || 0;
        return bMs - aMs;
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'gallery_videos');
  }
}

export async function fetchClubMeta(): Promise<ClubMeta | null> {
  try {
    const snap = await getDoc(doc(db, 'club_meta', 'main'));
    if (!snap.exists()) return null;
    return snap.data() as ClubMeta;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'club_meta/main');
  }
}

// --- Protected Private / Admin / Parent Scoped Loaders ---
export async function fetchMemberPrivateContact(
  memberId: string
): Promise<MemberPrivateContact | null> {
  try {
    const snap = await getDoc(doc(db, 'members', memberId, 'private', 'contact'));
    if (!snap.exists()) return null;
    return snap.data() as MemberPrivateContact;
  } catch {
    return null;
  }
}

export async function fetchAllMemberPrivateContacts(
  memberIds: string[]
): Promise<Record<string, MemberPrivateContact>> {
  const map: Record<string, MemberPrivateContact> = {};
  const chunkSize = 10;
  for (let i = 0; i < memberIds.length; i += chunkSize) {
    const slice = memberIds.slice(i, i + chunkSize);
    const settled = await Promise.allSettled(
      slice.map(async (id) => ({ id, contact: await fetchMemberPrivateContact(id) }))
    );
    for (const res of settled) {
      if (res.status === 'fulfilled' && res.value.contact) {
        map[res.value.id] = res.value.contact;
      }
    }
  }
  return map;
}

export async function fetchInvoices(options: {
  isAdmin: boolean;
  userEmail?: string | null;
  userId?: string | null;
}): Promise<Invoice[]> {
  try {
    let q;
    if (options.isAdmin) {
      q = query(collection(db, 'invoices'), limit(PUBLIC_LIMIT));
    } else if (options.userEmail) {
      q = query(
        collection(db, 'invoices'),
        where('parentEmail', '==', options.userEmail),
        limit(100)
      );
    } else if (options.userId) {
      q = query(
        collection(db, 'invoices'),
        where('parentUserId', '==', options.userId),
        limit(100)
      );
    } else {
      return [];
    }
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Invoice, 'id'>) }))
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'invoices');
  }
}

export async function fetchRegistrations(options: {
  isAdmin: boolean;
  userId?: string | null;
}): Promise<Registration[]> {
  try {
    let q;
    if (options.isAdmin) {
      q = query(collection(db, 'registrations'), limit(150));
    } else if (options.userId) {
      q = query(
        collection(db, 'registrations'),
        where('ownerId', '==', options.userId),
        limit(50)
      );
    } else {
      return [];
    }
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Registration, 'id'>) }))
      .sort((a, b) => a.status.localeCompare(b.status));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'registrations');
  }
}

// --- CRUD Mutations (Admin) ---
export async function saveMember(
  input: Omit<Member, 'id' | 'visibility' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeId('mbr');
  const firstPaymentDate = clampStr(input.firstPaymentDate || '', 20);
  const payload = {
    memberCode: sanitizeMemberCode(input.memberCode),
    fullName: clampStr(input.fullName, 100),
    nickname: clampStr(input.nickname, 40),
    birthYear: Number(input.birthYear),
    ...(firstPaymentDate ? { firstPaymentDate } : {}),
    gender: input.gender,
    programLevel: input.programLevel,
    groupName: clampStr(input.groupName, 60),
    coachName: clampStr(input.coachName, 80),
    joinDate: clampStr(input.joinDate, 20),
    status: input.status,
    sessionQuota: Math.max(0, Math.min(1000, Number(input.sessionQuota) || 0)),
    sessionUsed: Math.max(0, Math.min(1000, Number(input.sessionUsed) || 0)),
    visibility: 'public' as const,
    updatedAt: serverTimestamp(),
  };

  try {
    if (existingId) {
      await updateDoc(doc(db, 'members', id), payload);
    } else {
      await setDoc(doc(db, 'members', id), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(
      error,
      existingId ? OperationType.UPDATE : OperationType.CREATE,
      `members/${id}`
    );
  }
}

export async function promoteMemberLevel(memberId: string, nextLevel: ProgramLevel): Promise<void> {
  try {
    await updateDoc(doc(db, 'members', memberId), {
      programLevel: nextLevel,
      groupName:
        nextLevel === 'Pemula'
          ? 'Pemula Dasar'
          : nextLevel === 'Reguler'
            ? 'Kelas Reguler'
            : nextLevel === 'Privat'
              ? 'Kelas Privat'
              : nextLevel === 'Privat Istimewa'
                ? 'Kelas Privat Istimewa'
                : nextLevel === 'Lanjutan'
                  ? 'Lanjutan Reguler'
                  : nextLevel === 'Pra-Atlet'
                    ? 'Pra-Atlet KU'
                    : 'Skuad Atlet Utama',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `members/${memberId}`);
  }
}

export async function extendMemberSessionQuota(
  memberId: string,
  currentQuota: number,
  addSessions: number
): Promise<void> {
  try {
    await updateDoc(doc(db, 'members', memberId), {
      sessionQuota: Math.min(1000, currentQuota + addSessions),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `members/${memberId}`);
  }
}

export async function renewMemberPackage(
  memberId: string,
  newPackageTotal: number,
  renewedDate: string
): Promise<void> {
  const total = Math.max(1, Math.min(1000, Math.round(Number(newPackageTotal) || 1)));
  const cleanDate = clampStr(renewedDate || new Date().toISOString().slice(0, 10), 20);
  try {
    await updateDoc(doc(db, 'members', memberId), {
      sessionQuota: total,
      sessionUsed: 0,
      packageRenewedDate: cleanDate,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `members/${memberId}`);
  }
}

export async function correctMemberSessionQuota(
  memberId: string,
  input: {
    sessionUsed: number;
    sessionQuota: number;
    packageRenewedDate?: string;
  }
): Promise<void> {
  const quota = Math.max(0, Math.min(1000, Math.round(Number(input.sessionQuota) || 0)));
  const used = Math.max(0, Math.min(1000, Math.round(Number(input.sessionUsed) || 0)));
  const payload: Record<string, unknown> = {
    sessionQuota: quota,
    sessionUsed: used,
    updatedAt: serverTimestamp(),
  };
  if (input.packageRenewedDate !== undefined) {
    payload.packageRenewedDate = clampStr(input.packageRenewedDate, 20);
  }
  try {
    await updateDoc(doc(db, 'members', memberId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `members/${memberId}`);
  }
}

export async function deleteMemberRecord(memberId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'members', memberId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `members/${memberId}`);
  }
}

export async function saveMemberPrivateContact(
  memberId: string,
  contact: Omit<MemberPrivateContact, 'memberId' | 'updatedAt'>
): Promise<void> {
  const ref = doc(db, 'members', memberId, 'private', 'contact');
  try {
    await setDoc(ref, {
      memberId,
      parentName: clampStr(contact.parentName, 100),
      parentPhone: clampStr(contact.parentPhone, 30),
      parentEmail: clampStr(contact.parentEmail.toLowerCase(), 160),
      parentUserId: clampStr(contact.parentUserId, 128),
      address: clampStr(contact.address, 250),
      emergencyContact: clampStr(contact.emergencyContact, 120),
      medicalNotes: clampStr(contact.medicalNotes, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `members/${memberId}/private/contact`);
  }
}

export async function savePbRecord(
  input: Omit<PbRecord, 'id' | 'visibility' | 'createdAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeId('pb');
  const payload = {
    memberId: input.memberId,
    memberCode: sanitizeMemberCode(input.memberCode),
    memberName: clampStr(input.memberName, 100),
    programLevel: input.programLevel,
    stroke: input.stroke,
    distance: Number(input.distance),
    eventName: clampStr(input.eventName, 80),
    course: input.course,
    timeStr: clampStr(input.timeStr, 16),
    timeMs: Math.round(Number(input.timeMs)),
    isOfficialPB: Boolean(input.isOfficialPB),
    meetName: clampStr(input.meetName, 120),
    meetDate: clampStr(input.meetDate, 20),
    notes: clampStr(input.notes, 250),
    visibility: 'public' as const,
  };
  try {
    if (existingId) {
      const { memberId: _omit, ...updatePayload } = payload;
      await updateDoc(doc(db, 'pb_records', id), updatePayload);
    } else {
      await setDoc(doc(db, 'pb_records', id), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(
      error,
      existingId ? OperationType.UPDATE : OperationType.CREATE,
      `pb_records/${id}`
    );
  }
}

export async function deletePbRecord(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'pb_records', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `pb_records/${id}`);
  }
}

function pickCanonicalAttendanceDoc(
  docs: { id: string; data: Omit<Attendance, 'id'> }[]
): { id: string; data: Omit<Attendance, 'id'> } {
  return [...docs].sort((a, b) => {
    // 1. Prefer 'Hadir' so valid attendance is never replaced by 'Alfa'
    const aHadir = a.data.status === 'Hadir' ? 1 : 0;
    const bHadir = b.data.status === 'Hadir' ? 1 : 0;
    if (aHadir !== bHadir) return bHadir - aHadir;

    // 2. Prefer non-empty coachEmail so coach honor linkage stays intact
    const aHasCoach = (a.data.coachEmail || '').trim() ? 1 : 0;
    const bHasCoach = (b.data.coachEmail || '').trim() ? 1 : 0;
    if (aHasCoach !== bHasCoach) return bHasCoach - aHasCoach;

    // 3. Prefer deterministic doc IDs (new class-qualified or legacy date+slot)
    const canonicalNew = makeAttendanceDocId(
      a.data.memberId,
      a.data.sessionDate,
      a.data.sessionSlot || 'Sore',
      a.data.programLevel
    );
    const canonicalLegacy = makeAttendanceDocId(
      a.data.memberId,
      a.data.sessionDate,
      a.data.sessionSlot || 'Sore'
    );
    const aCanon = a.id === canonicalNew ? 2 : a.id === canonicalLegacy ? 1 : 0;
    const bCanonNew = makeAttendanceDocId(
      b.data.memberId,
      b.data.sessionDate,
      b.data.sessionSlot || 'Sore',
      b.data.programLevel
    );
    const bCanonLegacy = makeAttendanceDocId(
      b.data.memberId,
      b.data.sessionDate,
      b.data.sessionSlot || 'Sore'
    );
    const bCanon = b.id === bCanonNew ? 2 : b.id === bCanonLegacy ? 1 : 0;
    if (aCanon !== bCanon) return bCanon - aCanon;

    // 4. Prefer richer notes / higher sessionNumber
    const aNotes = (a.data.notes || '').trim() ? 1 : 0;
    const bNotes = (b.data.notes || '').trim() ? 1 : 0;
    if (aNotes !== bNotes) return bNotes - aNotes;
    const aNum = Number(a.data.sessionNumber) || 0;
    const bNum = Number(b.data.sessionNumber) || 0;
    if (aNum !== bNum) return bNum - aNum;

    // 5. Deterministic tie-break by document ID
    return a.id.localeCompare(b.id);
  })[0];
}

export async function logAttendanceWithQuotaUpdate(
  input: Omit<Attendance, 'id' | 'visibility' | 'createdAt'>,
  options?: { existingDocId?: string; isAdmin?: boolean }
): Promise<{
  id: string;
  existed: boolean;
  wasPresent: boolean;
  delta: number;
  sessionUsed: number;
  sessionQuota: number;
}> {
  const cleanDate = clampStr(input.sessionDate, 20);
  const slot: SessionSlot = input.sessionSlot || 'Sore';
  const targetLevel: ProgramLevel = input.programLevel;
  const uniqueKey = makeAttendanceUniqueKey(cleanDate, slot, targetLevel, input.memberId);

  // Upsert lookup: check real Firestore docs on this date for the same unique key
  // (tanggal + sesi + kelas + athleteId) so we always update an existing record instead of duplicating.
  let matchedDocId = options?.existingDocId;
  if (!matchedDocId) {
    try {
      const sameDayDocs = await fetchAllAttendanceDocsForDate(cleanDate, Boolean(options?.isAdmin));
      const matches = sameDayDocs.filter(
        (d) =>
          makeAttendanceUniqueKey(
            d.data.sessionDate,
            d.data.sessionSlot || 'Sore',
            d.data.programLevel,
            d.data.memberId
          ) === uniqueKey
      );
      if (matches.length > 0) {
        matchedDocId = pickCanonicalAttendanceDoc(matches).id;
      }
    } catch {
      // Non-fatal fallback to deterministic ID
    }
  }

  const id = matchedDocId || makeAttendanceDocId(input.memberId, cleanDate, slot, targetLevel);
  const cleanCoachId = clampStr(input.coachId || '', 128);
  const cleanCoachEmail = clampStr((input.coachEmail || '').toLowerCase(), 160);
  const cleanCoachName = clampStr(input.coachName || 'Pelatih', 80);
  const attRef = doc(db, 'attendance', id);
  const memberRef = doc(db, 'members', input.memberId);

  try {
    return await runTransaction(db, async (tx) => {
      const [attSnap, memberSnap] = await Promise.all([
        tx.get(attRef),
        tx.get(memberRef),
      ]);
      if (!memberSnap.exists()) {
        throw new Error('Data peserta tidak ditemukan di database.');
      }

      const memberData = memberSnap.data() as Omit<Member, 'id'>;
      const quota = Math.max(0, Number(memberData.sessionQuota) || 0);
      const currentUsed = Math.max(0, Number(memberData.sessionUsed) || 0);
      const existed = attSnap.exists();
      const existingData = existed ? (attSnap.data() as Omit<Attendance, 'id'>) : null;
      const wasPresent = existingData?.status === 'Hadir';
      const isNowPresent = input.status === 'Hadir';
      const delta = quota > 0 ? (isNowPresent ? 1 : 0) - (wasPresent ? 1 : 0) : 0;
      const nextUsed = Math.max(0, Math.min(1000, currentUsed + delta));
      const sessionNum =
        quota > 0
          ? isNowPresent
            ? delta === 0 && existingData?.sessionNumber
              ? existingData.sessionNumber
              : nextUsed
            : 0
          : Math.max(0, Number(input.sessionNumber) || existingData?.sessionNumber || 0);

      const basePayload = {
        memberCode: sanitizeMemberCode(memberData.memberCode || input.memberCode),
        memberName: clampStr(memberData.fullName || input.memberName, 100),
        programLevel: input.programLevel || existingData?.programLevel || memberData.programLevel,
        sessionNumber: sessionNum,
        totalSessions: quota,
        sessionDate: cleanDate,
        status: input.status,
        materialCovered: clampStr(input.materialCovered || '', 160),
        coachId: cleanCoachId || clampStr(existingData?.coachId || '', 128),
        coachName: cleanCoachName,
        coachEmail: cleanCoachEmail,
        sessionSlot: slot,
        notes: clampStr(input.notes || '', 250),
        visibility: 'public' as const,
      };

      if (existed) {
        tx.update(attRef, basePayload);
      } else {
        tx.set(attRef, {
          memberId: input.memberId,
          ...basePayload,
          createdAt: serverTimestamp(),
        });
      }

      if (delta !== 0) {
        tx.update(memberRef, {
          sessionUsed: nextUsed,
          updatedAt: serverTimestamp(),
        });
      }

      return {
        id,
        existed,
        wasPresent,
        delta,
        sessionUsed: nextUsed,
        sessionQuota: quota,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `attendance/${id}`);
  }
}

export async function updateAttendanceRecord(
  existing: Attendance,
  patch: {
    status: Attendance['status'];
    sessionSlot: SessionSlot;
    coachId?: string;
    coachName: string;
    coachEmail: string;
    materialCovered?: string;
    notes: string;
  },
  _member?: Member
): Promise<{ delta: number; sessionUsed: number; sessionQuota: number }> {
  const attRef = doc(db, 'attendance', existing.id);
  const memberRef = doc(db, 'members', existing.memberId);

  try {
    return await runTransaction(db, async (tx) => {
      const [attSnap, memberSnap] = await Promise.all([
        tx.get(attRef),
        tx.get(memberRef),
      ]);
      if (!attSnap.exists()) {
        throw new Error('Catatan absensi tidak ditemukan atau sudah dihapus.');
      }

      const existingData = attSnap.data() as Omit<Attendance, 'id'>;
      const memberData = memberSnap.exists()
        ? (memberSnap.data() as Omit<Member, 'id'>)
        : null;
      const quota = memberData
        ? Math.max(0, Number(memberData.sessionQuota) || 0)
        : Math.max(0, Number(existingData.totalSessions) || 0);
      const currentUsed = memberData
        ? Math.max(0, Number(memberData.sessionUsed) || 0)
        : Math.max(0, Number(existingData.sessionNumber) || 0);

      const wasPresent = existingData.status === 'Hadir';
      const isNowPresent = patch.status === 'Hadir';
      const delta = quota > 0 ? (isNowPresent ? 1 : 0) - (wasPresent ? 1 : 0) : 0;
      const nextUsed = Math.max(0, Math.min(1000, currentUsed + delta));
      const nextSessionNumber =
        quota > 0
          ? isNowPresent
            ? delta === 0 && existingData.sessionNumber
              ? existingData.sessionNumber
              : nextUsed
            : 0
          : existingData.sessionNumber;

      tx.update(attRef, {
        status: patch.status,
        sessionSlot: patch.sessionSlot,
        coachId: clampStr(patch.coachId ?? existingData.coachId ?? '', 128),
        coachName: clampStr(patch.coachName || existingData.coachName || 'Pelatih', 80),
        coachEmail: clampStr((patch.coachEmail || '').toLowerCase(), 160),
        materialCovered: clampStr(patch.materialCovered ?? existingData.materialCovered ?? '', 160),
        notes: clampStr(patch.notes || '', 250),
        sessionNumber: nextSessionNumber,
        totalSessions: quota,
      });

      if (memberData && delta !== 0) {
        tx.update(memberRef, {
          sessionUsed: nextUsed,
          updatedAt: serverTimestamp(),
        });
      }

      return { delta, sessionUsed: nextUsed, sessionQuota: quota };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `attendance/${existing.id}`);
  }
}

export async function deleteAttendanceRecord(
  id: string,
  _options?: { existing?: Attendance; member?: Member }
): Promise<void> {
  const attRef = doc(db, 'attendance', id);
  try {
    await runTransaction(db, async (tx) => {
      const attSnap = await tx.get(attRef);
      if (!attSnap.exists()) return;

      const attData = attSnap.data() as Omit<Attendance, 'id'>;
      if (attData.status === 'Hadir' && attData.memberId) {
        const memberRef = doc(db, 'members', attData.memberId);
        const memberSnap = await tx.get(memberRef);
        if (memberSnap.exists()) {
          const memberData = memberSnap.data() as Omit<Member, 'id'>;
          if ((Number(memberData.sessionQuota) || 0) > 0) {
            tx.update(memberRef, {
              sessionUsed: Math.max(0, (Number(memberData.sessionUsed) || 0) - 1),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }

      tx.delete(attRef);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `attendance/${id}`);
  }
}

export async function saveEvaluation(
  input: Omit<Evaluation, 'id' | 'visibility' | 'createdAt'>
): Promise<string> {
  const id = makeId('evl');
  try {
    await setDoc(doc(db, 'evaluations', id), {
      memberId: input.memberId,
      memberCode: sanitizeMemberCode(input.memberCode),
      memberName: clampStr(input.memberName, 100),
      programLevel: input.programLevel,
      period: clampStr(input.period, 60),
      techniqueScore: Math.max(0, Math.min(100, Number(input.techniqueScore))),
      enduranceScore: Math.max(0, Math.min(100, Number(input.enduranceScore))),
      breathingScore: Math.max(0, Math.min(100, Number(input.breathingScore))),
      disciplineScore: Math.max(0, Math.min(100, Number(input.disciplineScore))),
      startTurnScore: Math.max(0, Math.min(100, Number(input.startTurnScore))),
      recommendation: input.recommendation,
      coachNotes: clampStr(input.coachNotes, 500),
      coachName: clampStr(input.coachName, 80),
      evaluatedDate: clampStr(input.evaluatedDate, 20),
      visibility: 'public',
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `evaluations/${id}`);
  }
}

export async function deleteEvaluation(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'evaluations', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `evaluations/${id}`);
  }
}

export async function saveInvoice(
  input: Omit<Invoice, 'id' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeId('inv');
  const payload = {
    invoiceNumber: clampStr(input.invoiceNumber, 40),
    memberId: input.memberId,
    memberCode: sanitizeMemberCode(input.memberCode),
    memberName: clampStr(input.memberName, 100),
    programLevel: input.programLevel,
    parentUserId: clampStr(input.parentUserId, 128),
    parentEmail: clampStr(input.parentEmail.toLowerCase(), 160),
    title: clampStr(input.title, 120),
    category: input.category,
    period: clampStr(input.period, 40),
    amount: Math.max(0, Math.min(100000000, Number(input.amount))),
    dueDate: clampStr(input.dueDate, 20),
    status: input.status,
    paymentMethod: clampStr(input.paymentMethod, 60),
    paidDate: clampStr(input.paidDate, 20),
    notes: clampStr(input.notes, 300),
    updatedAt: serverTimestamp(),
  };
  try {
    if (existingId) {
      const { memberId: _omit, ...updatePayload } = payload;
      await updateDoc(doc(db, 'invoices', id), updatePayload);
    } else {
      await setDoc(doc(db, 'invoices', id), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(
      error,
      existingId ? OperationType.UPDATE : OperationType.CREATE,
      `invoices/${id}`
    );
  }
}

export async function parentConfirmInvoicePayment(
  invoiceId: string,
  paymentMethod: string,
  notes: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'invoices', invoiceId), {
      status: 'Menunggu Verifikasi',
      paymentMethod: clampStr(paymentMethod, 60),
      notes: clampStr(notes, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `invoices/${invoiceId}`);
  }
}

export async function deleteInvoice(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'invoices', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `invoices/${id}`);
  }
}

export async function saveSchedule(
  input: Omit<Schedule, 'id' | 'visibility' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeId('sch');
  const payload = {
    title: clampStr(input.title, 100),
    programLevel: input.programLevel,
    dayOfWeek: clampStr(input.dayOfWeek, 40),
    startTime: clampStr(input.startTime, 10),
    endTime: clampStr(input.endTime, 10),
    poolLocation: clampStr(input.poolLocation, 100),
    laneInfo: clampStr(input.laneInfo, 60),
    coachName: clampStr(input.coachName, 80),
    visibility: 'public' as const,
    updatedAt: serverTimestamp(),
  };
  try {
    if (existingId) {
      await updateDoc(doc(db, 'schedules', id), payload);
    } else {
      await setDoc(doc(db, 'schedules', id), payload);
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `schedules/${id}`);
  }
}

export async function deleteSchedule(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'schedules', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `schedules/${id}`);
  }
}

export async function saveEvent(
  input: Omit<SwimEvent, 'id' | 'visibility' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeId('evt');
  const payload = {
    title: clampStr(input.title, 120),
    organizer: clampStr(input.organizer, 100),
    location: clampStr(input.location, 120),
    eventDate: clampStr(input.eventDate, 20),
    registrationDeadline: clampStr(input.registrationDeadline, 20),
    course: input.course,
    status: input.status,
    entryFee: Math.max(0, Math.min(50000000, Number(input.entryFee) || 0)),
    categories: input.categories.map((c) => clampStr(c, 50)).filter(Boolean).slice(0, 15),
    notes: clampStr(input.notes, 400),
    visibility: 'public' as const,
    updatedAt: serverTimestamp(),
  };
  try {
    if (existingId) {
      await updateDoc(doc(db, 'events', id), payload);
    } else {
      await setDoc(doc(db, 'events', id), payload);
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `events/${id}`);
  }
}

export async function deleteEvent(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'events', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `events/${id}`);
  }
}

export async function saveAnnouncement(
  input: Omit<Announcement, 'id' | 'visibility' | 'createdAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeId('ann');
  const payload = {
    title: clampStr(input.title, 120),
    category: input.category,
    content: clampStr(input.content, 1500),
    authorName: clampStr(input.authorName, 80),
    isPinned: Boolean(input.isPinned),
    targetLevel: input.targetLevel,
    publishedDate: clampStr(input.publishedDate, 20),
    visibility: 'public' as const,
  };
  try {
    if (existingId) {
      await updateDoc(doc(db, 'announcements', id), payload);
    } else {
      await setDoc(doc(db, 'announcements', id), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `announcements/${id}`);
  }
}

export async function deleteAnnouncement(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'announcements', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `announcements/${id}`);
  }
}

export async function saveCoach(
  input: Omit<Coach, 'id' | 'visibility' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeId('cch');
  const rawPhoto = (input.photoUrl || '').trim();
  const photoUrl = rawPhoto && isSafeImageSrc(rawPhoto) ? rawPhoto.slice(0, 200000) : '';
  const assignedLevels = input.assignedLevels ? input.assignedLevels.slice(0, 7) : [];
  const payload = {
    name: clampStr(input.name, 80),
    role: clampStr(input.role, 80),
    license: clampStr(input.license, 100),
    specialization: clampStr(input.specialization, 120),
    experienceYears: Math.max(0, Math.min(60, Number(input.experienceYears) || 0)),
    bio: clampStr(input.bio, 300),
    photoUrl,
    assignedLevels,
    visibility: 'public' as const,
    updatedAt: serverTimestamp(),
  };
  try {
    if (existingId) {
      await updateDoc(doc(db, 'coaches', id), payload);
    } else {
      await setDoc(doc(db, 'coaches', id), payload);
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `coaches/${id}`);
  }
}

export async function updateCoachPhoto(
  coachId: string,
  photoUrl: string
): Promise<void> {
  const trimmed = (photoUrl || '').trim();
  const safePhoto = trimmed && isSafeImageSrc(trimmed) ? trimmed.slice(0, 200000) : '';
  try {
    await updateDoc(doc(db, 'coaches', coachId), {
      photoUrl: safePhoto,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `coaches/${coachId}`);
  }
}

export async function deleteCoach(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'coaches', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `coaches/${id}`);
  }
}

export async function saveFeePackage(
  input: Omit<FeePackage, 'id' | 'visibility' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeId('pkg');
  const payload = {
    name: clampStr(input.name, 100),
    sessionInfo: clampStr(input.sessionInfo, 60),
    price: Math.max(0, Math.min(50000000, Number(input.price) || 0)),
    programLevel: input.programLevel || 'Semua Level',
    description: clampStr(input.description || '', 300),
    sortOrder: Math.max(0, Math.min(1000, Number(input.sortOrder) || 0)),
    visibility: 'public' as const,
    updatedAt: serverTimestamp(),
  };
  try {
    if (existingId) {
      await updateDoc(doc(db, 'fee_packages', id), payload);
    } else {
      await setDoc(doc(db, 'fee_packages', id), payload);
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `fee_packages/${id}`);
  }
}

export async function deleteFeePackage(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'fee_packages', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `fee_packages/${id}`);
  }
}

export async function saveGalleryVideo(
  input: Omit<GalleryVideo, 'id' | 'visibility' | 'createdAt'>
): Promise<string> {
  const id = makeId('vid');
  try {
    await setDoc(doc(db, 'gallery_videos', id), {
      title: clampStr(input.title, 120),
      url: clampStr(input.url, 500),
      platform: input.platform,
      embedUrl: clampStr(input.embedUrl, 500),
      visibility: 'public' as const,
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `gallery_videos/${id}`);
  }
}

export async function deleteGalleryVideo(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'gallery_videos', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `gallery_videos/${id}`);
  }
}

export async function submitRegistration(
  input: Omit<Registration, 'id' | 'status' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('reg');
  const birthDate = clampStr(input.birthDate || '', 20);
  const address = clampStr(input.address || '', 250);
  try {
    await setDoc(doc(db, 'registrations', id), {
      ownerId: input.ownerId,
      requestType: input.requestType,
      applicantName: clampStr(input.applicantName, 100),
      swimmerName: clampStr(input.swimmerName, 100),
      memberCode: sanitizeMemberCode(input.memberCode),
      programLevel: input.programLevel,
      eventTitle: clampStr(input.eventTitle, 120),
      ...(birthDate ? { birthDate } : {}),
      ...(address ? { address } : {}),
      phone: clampStr(input.phone, 30),
      email: clampStr(input.email.toLowerCase(), 160),
      notes: clampStr(input.notes, 500),
      status: 'Menunggu',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `registrations/${id}`);
  }
}

export async function updateRegistrationStatus(
  id: string,
  status: Registration['status']
): Promise<void> {
  try {
    await updateDoc(doc(db, 'registrations', id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `registrations/${id}`);
  }
}

function generateNextMemberCode(existingMembers: Member[]): string {
  const year = new Date().getFullYear();
  const prefix = `BA-${year}-`;
  let maxNum = 0;
  for (const m of existingMembers) {
    const match = m.memberCode.match(/(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
}

/**
 * Approve an "Anggota Baru" registration idempotently:
 * uses deterministic member ID `mbr_${reg.id}` so approving again never creates a duplicate member.
 */
export async function approveNewMemberRegistration(
  reg: Registration,
  existingMembers: Member[],
  coaches: Coach[]
): Promise<{ created: boolean; memberCode: string }> {
  const memberId = `mbr_${reg.id}`;
  const memberRef = doc(db, 'members', memberId);

  try {
    const existingSnap = await getDoc(memberRef);
    if (existingSnap.exists()) {
      const existingCode = String(existingSnap.data()?.memberCode || reg.memberCode || '');
      if (reg.status !== 'Disetujui') {
        await updateDoc(doc(db, 'registrations', reg.id), {
          status: 'Disetujui',
          memberCode: existingCode,
          updatedAt: serverTimestamp(),
        });
      }
      return { created: false, memberCode: existingCode };
    }

    const memberCode = sanitizeMemberCode(generateNextMemberCode(existingMembers));
    const birthDate = clampStr(reg.birthDate || '', 20);
    const parsedYear = birthDate ? parseInt(birthDate.slice(0, 4), 10) : NaN;
    const birthYear =
      Number.isFinite(parsedYear) && parsedYear >= 1990 && parsedYear <= 2026
        ? parsedYear
        : 2016;
    const fullName = clampStr(reg.swimmerName, 100);
    const nickname = clampStr(fullName.split(/\s+/)[0] || fullName, 40);
    const level = reg.programLevel;
    const groupName =
      level === 'Pemula'
        ? 'Pemula Dasar'
        : level === 'Reguler'
          ? 'Kelas Reguler'
          : level === 'Privat'
            ? 'Kelas Privat'
            : level === 'Privat Istimewa'
              ? 'Kelas Privat Istimewa'
              : level === 'Lanjutan'
                ? 'Lanjutan Reguler'
                : level === 'Pra-Atlet'
                  ? 'Pra-Atlet KU'
                  : 'Skuad Atlet Utama';
    const coachName = clampStr(coaches[0]?.name || 'Coach Rina Sari', 80);
    const joinDate = new Date().toISOString().slice(0, 10);
    const sessionQuota = isPackageLevel(level) ? 8 : 0;

    await setDoc(memberRef, {
      memberCode,
      fullName,
      nickname,
      birthYear,
      ...(birthDate ? { birthDate } : {}),
      gender: 'Putra',
      programLevel: level,
      groupName,
      coachName,
      joinDate,
      status: 'Aktif',
      sessionQuota,
      sessionUsed: 0,
      visibility: 'public',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'members', memberId, 'private', 'contact'), {
      memberId,
      parentName: clampStr(reg.applicantName, 100),
      parentPhone: clampStr(reg.phone, 30),
      parentEmail: clampStr(reg.email.toLowerCase(), 160),
      parentUserId: clampStr(reg.ownerId, 128),
      address: clampStr(reg.address || '', 250),
      emergencyContact: clampStr(reg.phone, 120),
      medicalNotes: '',
      updatedAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'registrations', reg.id), {
      status: 'Disetujui',
      memberCode,
      updatedAt: serverTimestamp(),
    });

    return { created: true, memberCode };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `registrations/${reg.id}`);
  }
}

/**
 * Idempotently generate monthly Rp250.000 SPP invoices (H-3 before routine date)
 * for active Lanjutan, Pra-Atlet, and Atlet members with firstPaymentDate set.
 * Also marks overdue 'Belum Bayar' invoices past routine date + 5 days as 'Terlambat'.
 * Runs strictly for Admin.
 */
export async function ensureMonthlySppInvoices(
  members: Member[],
  existingInvoices: Invoice[]
): Promise<{ createdCount: number; markedLateCount: number }> {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const existingIds = new Set(existingInvoices.map((i) => i.id));
  const existingMemberPeriods = new Set(
    existingInvoices
      .filter((i) => i.category === 'SPP Bulanan')
      .map((i) => `${i.memberId}__${i.period.toLowerCase()}`)
  );

  let createdCount = 0;
  let markedLateCount = 0;

  // 1. Mark unpaid invoices past 5-day grace period as Terlambat
  for (const inv of existingInvoices) {
    if (inv.status === 'Belum Bayar' && inv.dueDate) {
      const graceEnd = getGraceEndDate(inv.dueDate);
      if (graceEnd && today > graceEnd) {
        try {
          await updateDoc(doc(db, 'invoices', inv.id), {
            status: 'Terlambat',
            updatedAt: serverTimestamp(),
          });
          markedLateCount += 1;
        } catch {
          // Non-fatal per invoice
        }
      }
    }
  }

  // 2. Check current month and next month for H-3 trigger
  const candidateMonths = [
    { year: now.getFullYear(), monthIndex: now.getMonth() },
    {
      year: now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear(),
      monthIndex: (now.getMonth() + 1) % 12,
    },
  ];

  for (const member of members) {
    if (member.status !== 'Aktif') continue;
    if (!isMonthlySppLevel(member.programLevel)) continue;
    if (!member.firstPaymentDate || !/^\d{4}-\d{2}-\d{2}$/.test(member.firstPaymentDate)) {
      continue;
    }

    const firstYm = member.firstPaymentDate.slice(0, 7);
    const anchorDay = parseInt(member.firstPaymentDate.slice(8, 10), 10);
    if (!Number.isFinite(anchorDay) || anchorDay < 1 || anchorDay > 31) continue;

    let cachedContact: MemberPrivateContact | null | undefined = undefined;

    for (const { year, monthIndex } of candidateMonths) {
      const ym = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
      if (ym < firstYm) continue;

      const routineDate = getMonthRoutineDate(year, monthIndex, anchorDay);
      const triggerDate = addDaysToDateStr(routineDate, -SPP_LEAD_DAYS);
      if (today < triggerDate) continue;

      const ymCompact = ym.replace('-', '');
      const docId = `inv_spp_${member.id}_${ymCompact}`;
      const period = formatPeriodID(year, monthIndex);
      if (
        existingIds.has(docId) ||
        existingMemberPeriods.has(`${member.id}__${period.toLowerCase()}`)
      ) {
        continue;
      }

      if (cachedContact === undefined) {
        cachedContact = await fetchMemberPrivateContact(member.id);
      }

      const graceEnd = getGraceEndDate(routineDate);
      const initialStatus = graceEnd && today > graceEnd ? 'Terlambat' : 'Belum Bayar';

      try {
        const ref = doc(db, 'invoices', docId);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          existingIds.add(docId);
          continue;
        }
        await setDoc(ref, {
          invoiceNumber: `SPP-${ymCompact}-${member.memberCode.slice(-3)}`,
          memberId: member.id,
          memberCode: sanitizeMemberCode(member.memberCode),
          memberName: clampStr(member.fullName, 100),
          programLevel: member.programLevel,
          parentUserId: clampStr(cachedContact?.parentUserId || '', 128),
          parentEmail: clampStr((cachedContact?.parentEmail || '').toLowerCase(), 160),
          title: clampStr(`SPP Bulanan ${member.programLevel}`, 120),
          category: 'SPP Bulanan',
          period: clampStr(period, 40),
          amount: SPP_MONTHLY_AMOUNT,
          dueDate: routineDate,
          status: initialStatus,
          paymentMethod: '',
          paidDate: '',
          notes: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        existingIds.add(docId);
        existingMemberPeriods.add(`${member.id}__${period.toLowerCase()}`);
        createdCount += 1;
      } catch {
        // Non-fatal per member/month
      }
    }
  }

  return { createdCount, markedLateCount };
}

export async function saveClubMeta(
  meta: Omit<ClubMeta, 'updatedAt'>
): Promise<void> {
  const rawHero = (meta.heroImageUrl || '').trim();
  const safeHeroImageUrl =
    rawHero && isSafeImageSrc(rawHero) ? rawHero.slice(0, 350000) : '';
  try {
    await setDoc(doc(db, 'club_meta', 'main'), {
      clubName: clampStr(meta.clubName, 100),
      poolAddress: clampStr(meta.poolAddress, 200),
      googleMapsUrl: clampStr(meta.googleMapsUrl || '', 500),
      whatsappNumber: clampStr(meta.whatsappNumber || '', 30),
      heroTitle: clampStr(meta.heroTitle || '', 160),
      heroDescription: clampStr(meta.heroDescription || '', 500),
      heroImageUrl: safeHeroImageUrl,
      bankInfo: clampStr(meta.bankInfo, 160),
      adminContact: clampStr(meta.adminContact, 100),
      seeded: Boolean(meta.seeded),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'club_meta/main');
  }
}

export async function grantStaffRole(input: {
  uid: string;
  email: string;
  displayName: string;
  role: 'admin' | 'pelatih';
}): Promise<void> {
  const cleanUid = clampStr(input.uid, 128);
  try {
    await setDoc(doc(db, 'admins', cleanUid), {
      uid: cleanUid,
      email: clampStr(input.email.toLowerCase(), 160),
      displayName: clampStr(input.displayName, 100),
      role: input.role,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `admins/${cleanUid}`);
  }
}

/**
 * Explicit one-click starter data loader (Admin only, guarded by club_meta/main sentinel).
 */
export async function seedSampleClubData(): Promise<boolean> {
  const metaSnap = await getDoc(doc(db, 'club_meta', 'main'));
  if (metaSnap.exists() && metaSnap.data()?.seeded === true) {
    return false;
  }

  // Batch 1: Core club meta, members, coaches
  const batch1 = writeBatch(db);
  batch1.set(doc(db, 'club_meta', 'main'), {
    clubName: 'Bina Aquatik SC',
    poolAddress: 'Kolam Renang Tirta Kencana, Jl. Sport Center No. 12',
    bankInfo: 'BCA 7420-8819-20 a/n Club Bina Aquatik SC',
    adminContact: '0812-3456-7890 (Admin Bina Aquatik)',
    seeded: true,
    updatedAt: serverTimestamp(),
  });

  const sampleMembers = [
    {
      id: 'mbr_seed_1',
      memberCode: 'BA-2026-001',
      fullName: 'Raka Pratama Wijaya',
      nickname: 'Raka',
      birthYear: 2018,
      gender: 'Putra',
      programLevel: 'Pemula',
      groupName: 'Pemula Dasar Pagi',
      coachName: 'Coach Rina Sari',
      joinDate: '2026-10-05',
      status: 'Aktif',
      sessionQuota: 8,
      sessionUsed: 6,
    },
    {
      id: 'mbr_seed_2',
      memberCode: 'BA-2026-002',
      fullName: 'Nadia Azzahra Putri',
      nickname: 'Nadia',
      birthYear: 2017,
      gender: 'Putri',
      programLevel: 'Pemula',
      groupName: 'Pemula Dasar Sore',
      coachName: 'Coach Rina Sari',
      joinDate: '2026-09-12',
      status: 'Aktif',
      sessionQuota: 8,
      sessionUsed: 7,
    },
    {
      id: 'mbr_seed_3',
      memberCode: 'BA-2026-003',
      fullName: 'Daffa Alfarizi Rahman',
      nickname: 'Daffa',
      birthYear: 2015,
      gender: 'Putra',
      programLevel: 'Lanjutan',
      groupName: 'Lanjutan Teknik',
      coachName: 'Coach Hendra Gunawan',
      joinDate: '2025-11-18',
      status: 'Aktif',
      sessionQuota: 12,
      sessionUsed: 8,
    },
    {
      id: 'mbr_seed_4',
      memberCode: 'BA-2026-004',
      fullName: 'Kirana Dewi Larasati',
      nickname: 'Kirana',
      birthYear: 2013,
      gender: 'Putri',
      programLevel: 'Pra-Atlet',
      groupName: 'Pra-Atlet KU III',
      coachName: 'Coach Bambang Triyono',
      joinDate: '2024-06-03',
      status: 'Aktif',
      sessionQuota: 0,
      sessionUsed: 0,
    },
    {
      id: 'mbr_seed_5',
      memberCode: 'BA-2026-005',
      fullName: 'Alvino Mahendra Kusuma',
      nickname: 'Vino',
      birthYear: 2011,
      gender: 'Putra',
      programLevel: 'Atlet',
      groupName: 'Skuad Atlet Utama',
      coachName: 'Coach Bambang Triyono',
      joinDate: '2023-01-14',
      status: 'Aktif',
      sessionQuota: 0,
      sessionUsed: 0,
    },
    {
      id: 'mbr_seed_6',
      memberCode: 'BA-2026-006',
      fullName: 'Alya Salsabila Hakim',
      nickname: 'Alya',
      birthYear: 2010,
      gender: 'Putri',
      programLevel: 'Atlet',
      groupName: 'Skuad Atlet Utama',
      coachName: 'Coach Bambang Triyono',
      joinDate: '2022-08-20',
      status: 'Aktif',
      sessionQuota: 0,
      sessionUsed: 0,
    },
  ];

  for (const m of sampleMembers) {
    batch1.set(doc(db, 'members', m.id), {
      ...m,
      visibility: 'public',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const sampleCoaches = [
    {
      id: 'cch_seed_1',
      name: 'Coach Bambang Triyono',
      role: 'Pelatih Kepala (Head Coach)',
      license: 'Lisensi Pelatih Renang Nasional (PB PRSI)',
      specialization: 'Program Atlet, Gaya Bebas & Sprint',
      experienceYears: 9,
      bio: 'Memimpin pembinaan jangka panjang atlet Bina Aquatik SC menuju kejuaraan provinsi dan nasional.',
    },
    {
      id: 'cch_seed_2',
      name: 'Coach Hendra Gunawan',
      role: 'Pelatih Teknik & Pra-Atlet',
      license: 'Lisensi Pelatih Level Daerah (PRSI)',
      specialization: 'Gaya Dada, Kupu-Kupu & Turn',
      experienceYears: 6,
      bio: 'Fokus pada transisi teknik kelas Lanjutan menuju kesiapan kompetisi kelompok umur.',
    },
    {
      id: 'cch_seed_3',
      name: 'Coach Rina Sari',
      role: 'Pelatih Kelas Pemula & Anak',
      license: 'Sertifikasi Water Safety & Learn-to-Swim',
      specialization: 'Pengenalan Air, Keseimbangan & Gaya Dasar',
      experienceYears: 5,
      bio: 'Mendampingi anak-anak belajar berenang secara aman, menyenangkan, dan terukur per pertemuan.',
    },
  ];

  for (const c of sampleCoaches) {
    batch1.set(doc(db, 'coaches', c.id), {
      ...c,
      visibility: 'public',
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch1.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch_seed_1');
  }

  // Batch 2: PB Records, Attendance, Evaluations
  const batch2 = writeBatch(db);
  const samplePbs = [
    {
      id: 'pb_seed_1',
      memberId: 'mbr_seed_5',
      memberCode: 'BA-2026-005',
      memberName: 'Alvino Mahendra Kusuma',
      programLevel: 'Atlet',
      stroke: 'Bebas',
      distance: 50,
      eventName: '50m Gaya Bebas',
      course: 'LCM (50m)',
      timeStr: '00:26.45',
      timeMs: 26450,
      isOfficialPB: true,
      meetName: 'Kejurda Renang 2026',
      meetDate: '2026-11-14',
      notes: 'Rekor PB baru, turun 0.65 detik dari bulan Agustus.',
    },
    {
      id: 'pb_seed_2',
      memberId: 'mbr_seed_5',
      memberCode: 'BA-2026-005',
      memberName: 'Alvino Mahendra Kusuma',
      programLevel: 'Atlet',
      stroke: 'Bebas',
      distance: 50,
      eventName: '50m Gaya Bebas',
      course: 'LCM (50m)',
      timeStr: '00:27.10',
      timeMs: 27100,
      isOfficialPB: false,
      meetName: 'Invitasi Walikota Cup 2026',
      meetDate: '2026-08-22',
      notes: 'Start sangat baik, finish sedikit lambat.',
    },
    {
      id: 'pb_seed_3',
      memberId: 'mbr_seed_5',
      memberCode: 'BA-2026-005',
      memberName: 'Alvino Mahendra Kusuma',
      programLevel: 'Atlet',
      stroke: 'Bebas',
      distance: 100,
      eventName: '100m Gaya Bebas',
      course: 'LCM (50m)',
      timeStr: '00:57.82',
      timeMs: 57820,
      isOfficialPB: true,
      meetName: 'Kejurda Renang 2026',
      meetDate: '2026-11-15',
      notes: 'Split 50m pertama 27.60.',
    },
    {
      id: 'pb_seed_4',
      memberId: 'mbr_seed_6',
      memberCode: 'BA-2026-006',
      memberName: 'Alya Salsabila Hakim',
      programLevel: 'Atlet',
      stroke: 'Dada',
      distance: 100,
      eventName: '100m Gaya Dada',
      course: 'LCM (50m)',
      timeStr: '01:18.40',
      timeMs: 78400,
      isOfficialPB: true,
      meetName: 'Kejurda Renang 2026',
      meetDate: '2026-11-14',
      notes: 'Medali Perak KU I Putri.',
    },
    {
      id: 'pb_seed_5',
      memberId: 'mbr_seed_4',
      memberCode: 'BA-2026-004',
      memberName: 'Kirana Dewi Larasati',
      programLevel: 'Pra-Atlet',
      stroke: 'Punggung',
      distance: 50,
      eventName: '50m Gaya Punggung',
      course: 'SCM (25m)',
      timeStr: '00:35.90',
      timeMs: 35900,
      isOfficialPB: true,
      meetName: 'Time Trial Internal Bina Aquatik',
      meetDate: '2026-12-06',
      notes: 'Flip turn sudah jauh lebih rapat.',
    },
    {
      id: 'pb_seed_6',
      memberId: 'mbr_seed_3',
      memberCode: 'BA-2026-003',
      memberName: 'Daffa Alfarizi Rahman',
      programLevel: 'Lanjutan',
      stroke: 'Bebas',
      distance: 50,
      eventName: '50m Gaya Bebas',
      course: 'SCM (25m)',
      timeStr: '00:41.20',
      timeMs: 41200,
      isOfficialPB: true,
      meetName: 'Time Trial Internal Bina Aquatik',
      meetDate: '2026-12-06',
      notes: 'Napas samping kanan sudah konsisten.',
    },
  ];

  for (const p of samplePbs) {
    batch2.set(doc(db, 'pb_records', p.id), {
      ...p,
      visibility: 'public',
      createdAt: serverTimestamp(),
    });
  }

  const sampleAtt = [
    {
      id: 'att_seed_1',
      memberId: 'mbr_seed_1',
      memberCode: 'BA-2026-001',
      memberName: 'Raka Pratama Wijaya',
      programLevel: 'Pemula',
      sessionNumber: 4,
      totalSessions: 8,
      sessionDate: '2026-12-06',
      status: 'Hadir',
      materialCovered: 'Koordinasi Tangan & Napas Gaya Bebas',
      coachName: 'Coach Rina Sari',
      notes: 'Sudah berani mengambil napas miring dengan bantuan papan.',
    },
    {
      id: 'att_seed_2',
      memberId: 'mbr_seed_1',
      memberCode: 'BA-2026-001',
      memberName: 'Raka Pratama Wijaya',
      programLevel: 'Pemula',
      sessionNumber: 5,
      totalSessions: 8,
      sessionDate: '2026-12-13',
      status: 'Hadir',
      materialCovered: 'Pengenalan Gaya Punggung & Luncur Terlentang',
      coachName: 'Coach Rina Sari',
      notes: 'Posisi badan mulai stabil, tidak tegang di air.',
    },
    {
      id: 'att_seed_3',
      memberId: 'mbr_seed_1',
      memberCode: 'BA-2026-001',
      memberName: 'Raka Pratama Wijaya',
      programLevel: 'Pemula',
      sessionNumber: 6,
      totalSessions: 8,
      sessionDate: '2026-12-19',
      status: 'Hadir',
      materialCovered: 'Dasar Kaki Gaya Dada (Breaststroke Kick)',
      coachName: 'Coach Rina Sari',
      notes: 'Sisa 2 pertemuan sebelum evaluasi akhir paket.',
    },
    {
      id: 'att_seed_4',
      memberId: 'mbr_seed_2',
      memberCode: 'BA-2026-002',
      memberName: 'Nadia Azzahra Putri',
      programLevel: 'Pemula',
      sessionNumber: 7,
      totalSessions: 8,
      sessionDate: '2026-12-19',
      status: 'Hadir',
      materialCovered: 'Koordinasi Renang 25m Tanpa Berhenti',
      coachName: 'Coach Rina Sari',
      notes: 'Berhasil menyelesaikan 25m pertama! Sisa 1 pertemuan paket.',
    },
  ];

  for (const a of sampleAtt) {
    batch2.set(doc(db, 'attendance', a.id), {
      ...a,
      visibility: 'public',
      createdAt: serverTimestamp(),
    });
  }

  batch2.set(doc(db, 'evaluations', 'evl_seed_1'), {
    memberId: 'mbr_seed_1',
    memberCode: 'BA-2026-001',
    memberName: 'Raka Pratama Wijaya',
    programLevel: 'Pemula',
    period: 'Evaluasi Paket Q4 2026',
    techniqueScore: 76,
    enduranceScore: 72,
    breathingScore: 80,
    disciplineScore: 92,
    startTurnScore: 68,
    recommendation: 'Lanjutkan Level Saat Ini',
    coachNotes: 'Raka sangat antusias dan cepat beradaptasi. Target 2 pertemuan berikutnya menyelesaikan 25m gaya bebas stabil.',
    coachName: 'Coach Rina Sari',
    evaluatedDate: '2026-12-19',
    visibility: 'public',
    createdAt: serverTimestamp(),
  });

  batch2.set(doc(db, 'evaluations', 'evl_seed_2'), {
    memberId: 'mbr_seed_2',
    memberCode: 'BA-2026-002',
    memberName: 'Nadia Azzahra Putri',
    programLevel: 'Pemula',
    period: 'Evaluasi Paket Q4 2026',
    techniqueScore: 86,
    enduranceScore: 82,
    breathingScore: 88,
    disciplineScore: 95,
    startTurnScore: 78,
    recommendation: 'Siap Naik Kelas',
    coachNotes: 'Luar biasa! Sudah mampu berenang 25m gaya bebas dengan ritme napas stabil. Direkomendasikan naik ke kelas Lanjutan.',
    coachName: 'Coach Rina Sari',
    evaluatedDate: '2026-12-19',
    visibility: 'public',
    createdAt: serverTimestamp(),
  });

  try {
    await batch2.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch_seed_2');
  }

  // Batch 3: Schedules, Events, Announcements, Invoices
  const batch3 = writeBatch(db);
  const sampleSchedules = [
    {
      id: 'sch_seed_1',
      title: 'Kelas Pemula Dasar (Pagi)',
      programLevel: 'Pemula',
      dayOfWeek: 'Sabtu & Minggu',
      startTime: '08:00',
      endTime: '09:30',
      poolLocation: 'Kolam Tirta Kencana (Dangkal)',
      laneInfo: 'Lintasan 1–2',
      coachName: 'Coach Rina Sari',
    },
    {
      id: 'sch_seed_2',
      title: 'Kelas Lanjutan Teknik',
      programLevel: 'Lanjutan',
      dayOfWeek: 'Selasa, Kamis & Sabtu',
      startTime: '15:30',
      endTime: '17:00',
      poolLocation: 'Kolam Tirta Kencana (25m)',
      laneInfo: 'Lintasan 3–4',
      coachName: 'Coach Hendra Gunawan',
    },
    {
      id: 'sch_seed_3',
      title: 'Latihan Pra-Atlet Kelompok Umur',
      programLevel: 'Pra-Atlet',
      dayOfWeek: 'Senin, Rabu & Jumat',
      startTime: '15:30',
      endTime: '17:30',
      poolLocation: 'Kolam Tirta Kencana (50m)',
      laneInfo: 'Lintasan 5–6',
      coachName: 'Coach Bambang Triyono',
    },
    {
      id: 'sch_seed_4',
      title: 'Program Skuad Atlet Utama',
      programLevel: 'Atlet',
      dayOfWeek: 'Senin – Sabtu',
      startTime: '05:30',
      endTime: '07:30',
      poolLocation: 'Kolam Tirta Kencana (50m)',
      laneInfo: 'Lintasan 6–8',
      coachName: 'Coach Bambang Triyono',
    },
  ];
  for (const s of sampleSchedules) {
    batch3.set(doc(db, 'schedules', s.id), {
      ...s,
      visibility: 'public',
      updatedAt: serverTimestamp(),
    });
  }

  const sampleEvents = [
    {
      id: 'evt_seed_1',
      title: 'Time Trial Awal Tahun Bina Aquatik SC',
      organizer: 'Internal Bina Aquatik SC',
      location: 'Kolam Renang Tirta Kencana',
      eventDate: '2027-01-17',
      registrationDeadline: '2027-01-10',
      course: 'SCM (25m)',
      status: 'Buka Pendaftaran',
      entryFee: 75000,
      categories: ['25m Bebas Pemula', '50m Bebas', '50m Dada', '50m Punggung', '100m Bebas'],
      notes: 'Wajib diikuti seluruh perenang kelas Lanjutan, Pra-Atlet, dan Atlet untuk pembaruan catatan PB resmi klub.',
    },
    {
      id: 'evt_seed_2',
      title: 'Invitasi Renang Antar Klub Nusantara 2027',
      organizer: 'Pengprov PRSI',
      location: 'Gelanggang Renang Aquatic Arena',
      eventDate: '2027-02-21',
      registrationDeadline: '2027-02-05',
      course: 'LCM (50m)',
      status: 'Segera',
      entryFee: 150000,
      categories: ['50m Bebas', '100m Bebas', '200m Bebas', '100m Dada', '50m Kupu-Kupu', '200m IM'],
      notes: 'Seleksi kontingen Bina Aquatik SC berdasarkan limit PB Time Trial Januari.',
    },
  ];
  for (const e of sampleEvents) {
    batch3.set(doc(db, 'events', e.id), {
      ...e,
      visibility: 'public',
      updatedAt: serverTimestamp(),
    });
  }

  const sampleAnnouncements = [
    {
      id: 'ann_seed_1',
      title: 'Jadwal Time Trial & Pembaruan PB Januari 2027',
      category: 'Kejuaraan',
      content:
        'Kepada seluruh orang tua dan atlet Bina Aquatik SC, Time Trial internal akan dilaksanakan pada 17 Januari 2027 pukul 07.00 WIB. Pendaftaran dibuka online melalui menu Portal Orang Tua paling lambat 10 Januari 2027.',
      authorName: 'Coach Bambang Triyono',
      isPinned: true,
      targetLevel: 'Semua Level',
      publishedDate: '2026-12-20',
    },
    {
      id: 'ann_seed_2',
      title: 'Pengingat Kuota Pertemuan Kelas Pemula',
      category: 'Administrasi',
      content:
        'Mohon orang tua kelas Pemula memantau sisa pertemuan anak di Portal Orang Tua. Bagi yang tersisa 1–2 pertemuan, perpanjangan paket 8x sesi dapat dilakukan agar jadwal latihan tidak terputus.',
      authorName: 'Admin Bina Aquatik',
      isPinned: false,
      targetLevel: 'Pemula',
      publishedDate: '2026-12-18',
    },
  ];
  for (const ann of sampleAnnouncements) {
    batch3.set(doc(db, 'announcements', ann.id), {
      ...ann,
      visibility: 'public',
      createdAt: serverTimestamp(),
    });
  }

  batch3.set(doc(db, 'invoices', 'inv_seed_1'), {
    invoiceNumber: 'INV-BA-202612-001',
    memberId: 'mbr_seed_1',
    memberCode: 'BA-2026-001',
    memberName: 'Raka Pratama Wijaya',
    programLevel: 'Pemula',
    parentUserId: '',
    parentEmail: '',
    title: 'Paket 8x Pertemuan Kelas Pemula',
    category: 'Paket Pertemuan',
    period: 'Desember 2026',
    amount: 450000,
    dueDate: '2026-12-28',
    status: 'Belum Bayar',
    paymentMethod: '',
    paidDate: '',
    notes: 'Perpanjangan paket berikutnya setelah pertemuan ke-8.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch3.set(doc(db, 'invoices', 'inv_seed_2'), {
    invoiceNumber: 'INV-BA-202612-002',
    memberId: 'mbr_seed_5',
    memberCode: 'BA-2026-005',
    memberName: 'Alvino Mahendra Kusuma',
    programLevel: 'Atlet',
    parentUserId: '',
    parentEmail: '',
    title: 'SPP Bulanan Skuad Atlet Utama',
    category: 'SPP Bulanan',
    period: 'Desember 2026',
    amount: 550000,
    dueDate: '2026-12-10',
    status: 'Lunas',
    paymentMethod: 'Transfer BCA',
    paidDate: '2026-12-08',
    notes: 'Terima kasih, pembayaran terverifikasi.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch3.commit();
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch_seed_3');
  }
}

// --- 3-Month Report Cards (Rapot Perkembangan) ---
export async function fetchPublicReportCards(): Promise<ReportCard[]> {
  try {
    const q = query(
      collection(db, 'report_cards'),
      where('visibility', '==', 'public'),
      limit(300)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ReportCard, 'id'>) }))
      .sort((a, b) => b.evaluatedDate.localeCompare(a.evaluatedDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'report_cards');
  }
}

export async function saveReportCard(
  input: Omit<ReportCard, 'id' | 'visibility' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeId('rpt');
  const clampStar = (n: number) => Math.max(1, Math.min(5, Math.round(Number(n) || 1)));
  const payload = {
    memberId: input.memberId,
    memberCode: sanitizeMemberCode(input.memberCode),
    memberName: clampStr(input.memberName, 100),
    programLevel: input.programLevel,
    period: clampStr(input.period, 60),
    periodStart: clampStr(input.periodStart, 20),
    periodEnd: clampStr(input.periodEnd, 20),
    attendancePresent: Math.max(0, Math.min(500, Math.round(Number(input.attendancePresent) || 0))),
    attendanceTotal: Math.max(0, Math.min(500, Math.round(Number(input.attendanceTotal) || 0))),
    ratings: {
      freestyle: clampStar(input.ratings.freestyle),
      breaststroke: clampStar(input.ratings.breaststroke),
      backstroke: clampStar(input.ratings.backstroke),
      butterfly: clampStar(input.ratings.butterfly),
      startTurn: clampStar(input.ratings.startTurn),
      discipline: clampStar(input.ratings.discipline),
      spirit: clampStar(input.ratings.spirit),
      courage: clampStar(input.ratings.courage),
    },
    pb50m: {
      freestylePrev: clampStr(input.pb50m.freestylePrev || '', 16),
      freestyleCurr: clampStr(input.pb50m.freestyleCurr || '', 16),
      breaststrokePrev: clampStr(input.pb50m.breaststrokePrev || '', 16),
      breaststrokeCurr: clampStr(input.pb50m.breaststrokeCurr || '', 16),
      backstrokePrev: clampStr(input.pb50m.backstrokePrev || '', 16),
      backstrokeCurr: clampStr(input.pb50m.backstrokeCurr || '', 16),
      butterflyPrev: clampStr(input.pb50m.butterflyPrev || '', 16),
      butterflyCurr: clampStr(input.pb50m.butterflyCurr || '', 16),
    },
    coachNotes: clampStr(input.coachNotes || '', 600),
    nextTargets: clampStr(input.nextTargets || '', 600),
    coachName: clampStr(input.coachName, 80),
    evaluatedDate: clampStr(input.evaluatedDate, 20),
    visibility: 'public' as const,
    updatedAt: serverTimestamp(),
  };

  try {
    if (existingId) {
      const { memberId: _omit, ...updatePayload } = payload;
      await updateDoc(doc(db, 'report_cards', id), updatePayload);
    } else {
      await setDoc(doc(db, 'report_cards', id), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(
      error,
      existingId ? OperationType.UPDATE : OperationType.CREATE,
      `report_cards/${id}`
    );
  }
}

export async function deleteReportCard(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'report_cards', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `report_cards/${id}`);
  }
}

// --- Coach Honor Automation & Admin Recap ---
export async function fetchCoachHonors(): Promise<CoachHonor[]> {
  try {
    const docs = await paginateDocsFromServer<Omit<CoachHonor, 'id'>>((cursor) =>
      cursor
        ? query(collection(db, 'coach_honors'), startAfter(cursor), limit(500))
        : query(collection(db, 'coach_honors'), limit(500))
    );
    return docs
      .map((d) => ({ id: d.id, ...d.data }))
      .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'coach_honors');
  }
}

/**
 * Recompute coach honors safely & idempotently from REAL attendance docs stored in Firestore.
 * - NEVER deletes any attendance or coach_honors document.
 * - NEVER overwrites an existing honor document with 0 present / Rp0.
 * - Student level (e.g. Pemula) and class type (Reguler, Privat, Privat Istimewa) are distinct;
 *   a Pemula-level student attending a Reguler class is valid and uses the attendance class type.
 * - Per-athlete classes (Reguler Rp35.000, Privat Rp70.000, Privat Istimewa Rp100.000): counted for 'Hadir'.
 * - Flat combined classes (Pra-Atlet + Atlet Rp50.000): counted ONCE per (coachEmail, sessionDate, sessionSlot).
 * - Already-paid ('Sudah Dibayar') honor docs are never modified.
 * - Skips Firestore writes when all honor fields already match (idempotent).
 */
export async function syncCoachHonorsForDate(options: {
  sessionDate: string;
  coachAccounts: CoachAccount[];
  fallbackCoachAccount?: { email: string; name: string; honorRates?: Partial<Record<ProgramLevel, number>> };
  filterCoachEmail?: string;
  isAdmin: boolean;
  prefetchedAttendance?: { id: string; data: Omit<Attendance, 'id'> }[];
  knownSlotsToCheck?: { coachEmail: string; sessionSlot: SessionSlot; programLevel: ProgramLevel }[];
}): Promise<{ synced: number; unchanged: number; removed: number; locked: number }> {
  const cleanDate = clampStr(options.sessionDate, 20);
  const dayName = clampStr(getDayNameID(cleanDate), 30);
  const monthKey = cleanDate.slice(0, 7);
  const filterEmail = options.filterCoachEmail ? options.filterCoachEmail.trim().toLowerCase() : '';

  const accountMap = new Map<string, { name: string; honorRates?: Partial<Record<ProgramLevel, number>> }>();
  for (const acc of options.coachAccounts) {
    accountMap.set(acc.email.trim().toLowerCase(), {
      name: acc.name,
      honorRates: acc.honorRates,
    });
  }
  if (options.fallbackCoachAccount?.email) {
    const k = options.fallbackCoachAccount.email.trim().toLowerCase();
    if (!accountMap.has(k)) {
      accountMap.set(k, {
        name: options.fallbackCoachAccount.name,
        honorRates: options.fallbackCoachAccount.honorRates,
      });
    }
  }

  // Always refresh the coach's own latest honorRates from Firestore so rule check matches
  if (!options.isAdmin && filterEmail) {
    const freshCoach = await checkIsCoachAccount(filterEmail);
    if (freshCoach) {
      accountMap.set(filterEmail, {
        name: freshCoach.name,
        honorRates: freshCoach.honorRates,
      });
    }
  }

  // Build account lookup list for title/punctuation-insensitive legacy coach name matching
  const accountLookupList = Array.from(accountMap.entries()).map(([email, info]) => ({
    email,
    name: info.name,
  }));

  // Primary source of truth: real Firestore attendance documents (never truncated local state)
  const attDocs =
    options.prefetchedAttendance ?? (await fetchAllAttendanceDocsForDate(cleanDate, options.isAdmin));

  const rows = attDocs
    .map((d) => ({ id: d.id, ...d.data }))
    .filter((a) => {
      if (a.sessionDate !== cleanDate) return false;
      const email = resolveCoachEmailByAccount(accountLookupList, a.coachEmail, a.coachName);
      if (!email) return false;
      if (filterEmail && email !== filterEmail) return false;
      return true;
    });

  interface GroupBucket {
    docId: string;
    coachEmail: string;
    coachName: string;
    sessionSlot: SessionSlot;
    levels: Set<ProgramLevel>;
    scheme: HonorScheme;
    primaryLevel: ProgramLevel;
    presentMemberKeys: Set<string>;
    presentCount: number;
  }

  const groups = new Map<string, GroupBucket>();
  for (const row of rows) {
    const email = resolveCoachEmailByAccount(accountLookupList, row.coachEmail, row.coachName);
    const slot: SessionSlot = row.sessionSlot || 'Sore';
    const docId = makeHonorDocId(email, cleanDate, row.programLevel, slot);
    const scheme = getHonorSchemeForLevel(row.programLevel);
    const acc = accountMap.get(email);
    const bucket = groups.get(docId) || {
      docId,
      coachEmail: email,
      coachName: clampStr(acc?.name || row.coachName || 'Pelatih', 100),
      sessionSlot: slot,
      levels: new Set<ProgramLevel>(),
      scheme,
      primaryLevel: row.programLevel,
      presentMemberKeys: new Set<string>(),
      presentCount: 0,
    };
    if (row.status === 'Hadir') {
      // Deduplicate by athleteId per (tanggal + sesi + kelas + coach) before multiplying rate
      const athleteKey = (row.memberId || row.memberCode || row.memberName || row.id).trim();
      bucket.presentMemberKeys.add(athleteKey);
      bucket.presentCount = bucket.presentMemberKeys.size;
      bucket.levels.add(row.programLevel);
    }
    if (
      FLAT_COMBINED_ATHLETE_LEVELS.includes(row.programLevel) &&
      bucket.levels.has('Atlet')
    ) {
      bucket.primaryLevel = 'Atlet';
    }
    groups.set(docId, bucket);
  }

  let synced = 0;
  let unchanged = 0;
  let locked = 0;

  for (const bucket of groups.values()) {
    const ref = doc(db, 'coach_honors', bucket.docId);
    const existingSnap = await getDocFromServer(ref);

    const exists = Boolean(existingSnap?.exists());
    const existingData = exists ? (existingSnap!.data() as Omit<CoachHonor, 'id'>) : null;
    if (existingData?.status === 'Sudah Dibayar') {
      locked += 1;
      continue;
    }

    // Never delete or zero out existing honor docs during sync
    if (bucket.presentCount === 0) {
      if (exists) {
        unchanged += 1;
      }
      continue;
    }

    // Keep existing programLevel on unpaid update so coach rule matches existing().programLevel
    const effectiveLevel: ProgramLevel =
      exists && existingData ? existingData.programLevel : bucket.primaryLevel;
    const acc = accountMap.get(bucket.coachEmail);
    const hasCustomRate =
      acc?.honorRates != null &&
      Object.prototype.hasOwnProperty.call(acc.honorRates, effectiveLevel) &&
      acc.honorRates[effectiveLevel] !== undefined;
    const rawRate = hasCustomRate
      ? Number(acc!.honorRates![effectiveLevel])
      : Number(DEFAULT_HONOR_RATES[effectiveLevel] ?? 0);
    const rate = Math.max(0, Math.min(10000000, Number.isFinite(rawRate) ? rawRate : 0));

    const hasCombinedBoth =
      bucket.levels.has('Atlet') && bucket.levels.has('Pra-Atlet');
    const classLabel =
      bucket.scheme === 'flat_sesi' && FLAT_COMBINED_ATHLETE_LEVELS.includes(effectiveLevel)
        ? hasCombinedBoth
          ? 'Atlet & Pra-Atlet'
          : bucket.levels.has('Atlet')
            ? 'Atlet'
            : bucket.levels.has('Pra-Atlet')
              ? 'Pra-Atlet'
              : effectiveLevel
        : effectiveLevel;

    const totalHonor =
      bucket.scheme === 'per_atlet' ? bucket.presentCount * rate : rate;

    // Never create a Rp0 honor record or overwrite an existing positive honor with Rp0
    if (totalHonor === 0) {
      if (exists) {
        unchanged += 1;
      }
      continue;
    }

    if (!exists) {
      await setDoc(ref, {
        coachEmail: bucket.coachEmail,
        coachName: bucket.coachName,
        sessionDate: cleanDate,
        sessionSlot: bucket.sessionSlot,
        dayName,
        monthKey,
        programLevel: effectiveLevel,
        classLabel,
        scheme: bucket.scheme,
        presentCount: bucket.presentCount,
        rate,
        totalHonor,
        status: 'Belum Dibayar',
        paidDate: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      synced += 1;
    } else if (
      existingData &&
      existingData.coachName === bucket.coachName &&
      existingData.sessionSlot === bucket.sessionSlot &&
      existingData.classLabel === classLabel &&
      existingData.scheme === bucket.scheme &&
      existingData.presentCount === bucket.presentCount &&
      existingData.rate === rate &&
      existingData.totalHonor === totalHonor
    ) {
      // Idempotent: already identical in Firestore, skip write
      unchanged += 1;
    } else {
      await updateDoc(ref, {
        coachName: bucket.coachName,
        sessionSlot: bucket.sessionSlot,
        classLabel,
        scheme: bucket.scheme,
        presentCount: bucket.presentCount,
        rate,
        totalHonor,
        updatedAt: serverTimestamp(),
      });
      synced += 1;
    }
  }

  return { synced, unchanged, removed: 0, locked };
}

export async function syncCoachHonorsForMonth(options: {
  monthKey: string;
  coachAccounts: CoachAccount[];
  attendance?: Attendance[];
}): Promise<{ datesProcessed: number; synced: number; unchanged: number; removed: number; locked: number }> {
  // Always read directly from Firestore (never rely on potentially stale/empty local cache)
  const monthDocs = await fetchAllAttendanceDocsForMonth(options.monthKey, true);
  const byDate = new Map<string, { id: string; data: Omit<Attendance, 'id'> }[]>();
  for (const row of monthDocs) {
    const email = (row.data.coachEmail || '').trim();
    const date = (row.data.sessionDate || '').trim();
    if (!email || !date || !date.startsWith(options.monthKey)) continue;
    const list = byDate.get(date) || [];
    list.push(row);
    byDate.set(date, list);
  }

  const uniqueDates = Array.from(byDate.keys()).sort();

  let synced = 0;
  let unchanged = 0;
  let locked = 0;
  for (const d of uniqueDates) {
    const res = await syncCoachHonorsForDate({
      sessionDate: d,
      coachAccounts: options.coachAccounts,
      isAdmin: true,
      prefetchedAttendance: byDate.get(d) || [],
    });
    synced += res.synced;
    unchanged += res.unchanged;
    locked += res.locked;
  }
  return { datesProcessed: uniqueDates.length, synced, unchanged, removed: 0, locked };
}

export async function saveDailyBatchAttendanceAndHonor(input: {
  sessionDate: string;
  sessionSlot: SessionSlot;
  programLevel: ProgramLevel;
  entries: {
    member: Member;
    status: Attendance['status'];
    coachId?: string;
    coachEmail: string;
    coachName: string;
    notes: string;
    existingDocId?: string;
  }[];
  coachAccounts: CoachAccount[];
  fallbackCoachAccount?: { email: string; name: string; honorRates?: Partial<Record<ProgramLevel, number>> };
  isAdmin: boolean;
  filterCoachEmail?: string;
}): Promise<{
  savedCount: number;
  presentCount: number;
  newlyDeductedCount: number;
  refundedCount: number;
  syncedHonors: number;
  lockedHonors: number;
  honorError?: string;
}> {
  const cleanDate = clampStr(input.sessionDate, 20);
  const slot: SessionSlot = input.sessionSlot || 'Sore';
  const targetLevel: ProgramLevel = input.programLevel;

  // Prevent duplicate athleteId inside the same session save (unique key: tanggal + sesi + kelas + athleteId)
  const dedupedEntryMap = new Map<string, (typeof input.entries)[number]>();
  for (const entry of input.entries) {
    if (!entry.member?.id) continue;
    const key = makeAttendanceUniqueKey(cleanDate, slot, targetLevel, entry.member.id);
    dedupedEntryMap.set(key, entry);
  }
  const uniqueEntries = Array.from(dedupedEntryMap.values());

  const presentCount = uniqueEntries.filter((e) => e.status === 'Hadir').length;
  let newlyDeductedCount = 0;
  let refundedCount = 0;

  // Read existing Firestore docs for this date and group by unique key (tanggal + sesi + kelas + athleteId)
  // so legacy/random-ID docs are updated in place instead of creating duplicates.
  const existingGroupsByKey = new Map<string, { id: string; data: Omit<Attendance, 'id'> }[]>();
  try {
    const existingDocs = await fetchAllAttendanceDocsForDate(cleanDate, input.isAdmin);
    for (const row of existingDocs) {
      if (!row.data.memberId) continue;
      const key = makeAttendanceUniqueKey(
        row.data.sessionDate,
        row.data.sessionSlot || 'Sore',
        row.data.programLevel,
        row.data.memberId
      );
      const list = existingGroupsByKey.get(key) || [];
      list.push(row);
      existingGroupsByKey.set(key, list);
    }
  } catch {
    // Non-fatal fallback to deterministic IDs
  }

  // Chunk into small transactions of 5 members so Firestore security rules never exceed
  // per-batch exists()/get() document lookup limits while keeping quota updates atomic.
  const CHUNK_SIZE = 5;
  for (let i = 0; i < uniqueEntries.length; i += CHUNK_SIZE) {
    const chunk = uniqueEntries.slice(i, i + CHUNK_SIZE);

    try {
      const chunkDelta = await runTransaction(db, async (tx) => {
        let localDeducted = 0;
        let localRefunded = 0;

        // Phase 1: Read all attendance + member docs before any writes
        const snaps = await Promise.all(
          chunk.map(async (entry) => {
            const key = makeAttendanceUniqueKey(cleanDate, slot, targetLevel, entry.member.id);
            const matchedGroup = existingGroupsByKey.get(key);
            const canonicalId = matchedGroup?.length
              ? pickCanonicalAttendanceDoc(matchedGroup).id
              : undefined;
            const attId =
              canonicalId ||
              entry.existingDocId ||
              makeAttendanceDocId(entry.member.id, cleanDate, slot, targetLevel);
            const attRef = doc(db, 'attendance', attId);
            const memberRef = doc(db, 'members', entry.member.id);
            const [attSnap, memberSnap] = await Promise.all([
              tx.get(attRef),
              tx.get(memberRef),
            ]);
            return { entry, attRef, memberRef, attSnap, memberSnap };
          })
        );

        // Phase 2: Compute idempotent deltas and apply writes
        for (const { entry, attRef, memberRef, attSnap, memberSnap } of snaps) {
          const existed = attSnap.exists();
          const existingData = existed ? (attSnap.data() as Omit<Attendance, 'id'>) : null;
          const memberData = memberSnap.exists()
            ? (memberSnap.data() as Omit<Member, 'id'>)
            : entry.member;

          const quota = Math.max(0, Number(memberData.sessionQuota) || 0);
          const currentUsed = Math.max(0, Number(memberData.sessionUsed) || 0);
          const wasPresent = existingData?.status === 'Hadir';
          const isPresent = entry.status === 'Hadir';
          const delta = quota > 0 ? (isPresent ? 1 : 0) - (wasPresent ? 1 : 0) : 0;
          const nextUsed = Math.max(0, Math.min(1000, currentUsed + delta));

          if (delta > 0) localDeducted += 1;
          if (delta < 0) localRefunded += 1;

          const sessionNum =
            quota > 0
              ? isPresent
                ? delta === 0 && existingData?.sessionNumber
                  ? existingData.sessionNumber
                  : nextUsed
                : 0
              : 0;
          const cleanCoachId = clampStr(entry.coachId || existingData?.coachId || '', 128);
          const cleanCoachEmail = clampStr((entry.coachEmail || '').toLowerCase(), 160);
          const cleanCoachName = clampStr(entry.coachName || 'Pelatih', 80);

          const payload = {
            memberCode: sanitizeMemberCode(memberData.memberCode || entry.member.memberCode),
            memberName: clampStr(memberData.fullName || entry.member.fullName, 100),
            // Preserve the session class type (e.g. Reguler) rather than overwriting with student level (e.g. Pemula)
            programLevel: targetLevel || existingData?.programLevel || memberData.programLevel,
            sessionNumber: sessionNum,
            totalSessions: quota,
            sessionDate: cleanDate,
            sessionSlot: slot,
            status: entry.status,
            materialCovered: existingData?.materialCovered || 'Absensi Harian',
            coachId: cleanCoachId,
            coachName: cleanCoachName,
            coachEmail: cleanCoachEmail,
            notes: clampStr(entry.notes || '', 250),
            visibility: 'public' as const,
          };

          if (existed) {
            tx.update(attRef, payload);
          } else {
            tx.set(attRef, {
              memberId: entry.member.id,
              ...payload,
              createdAt: serverTimestamp(),
            });
          }

          if (memberSnap.exists() && delta !== 0) {
            tx.update(memberRef, {
              sessionUsed: nextUsed,
              updatedAt: serverTimestamp(),
            });
          }
        }

        return { localDeducted, localRefunded };
      });

      newlyDeductedCount += chunkDelta.localDeducted;
      refundedCount += chunkDelta.localRefunded;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `daily_attendance_${cleanDate}_${slot}`);
    }
  }

  try {
    const syncRes = await syncCoachHonorsForDate({
      sessionDate: cleanDate,
      coachAccounts: input.coachAccounts,
      fallbackCoachAccount: input.fallbackCoachAccount,
      filterCoachEmail: input.filterCoachEmail,
      isAdmin: input.isAdmin,
    });

    return {
      savedCount: uniqueEntries.length,
      presentCount,
      newlyDeductedCount,
      refundedCount,
      syncedHonors: syncRes.synced,
      lockedHonors: syncRes.locked,
    };
  } catch (error) {
    return {
      savedCount: uniqueEntries.length,
      presentCount,
      newlyDeductedCount,
      refundedCount,
      syncedHonors: 0,
      lockedHonors: 0,
      honorError: formatFriendlyError(error, 'Honor otomatis belum tersinkron'),
    };
  }
}

/**
 * Safely deduplicate existing attendance records in Firestore.
 * - Unique key: tanggal + sesi + kelas + athleteId.
 * - Non-duplicate records (group size === 1) are NEVER touched or deleted.
 * - For each duplicate group, keeps exactly 1 canonical record, deletes extra copies,
 *   refunds over-deducted sessionUsed if both keeper and duplicate were 'Hadir',
 *   and recalculates coach_honors for affected dates only.
 */
export async function cleanupDuplicateAttendanceRecords(options: {
  coachAccounts: CoachAccount[];
  monthKey?: string;
  sessionDate?: string;
}): Promise<{
  scannedCount: number;
  duplicateGroups: number;
  deletedCount: number;
  adjustedMembers: number;
  syncedHonors: number;
  affectedDates: string[];
}> {
  let docs: { id: string; data: Omit<Attendance, 'id'> }[];
  if (options.sessionDate) {
    docs = await fetchAllAttendanceDocsForDate(options.sessionDate, true);
  } else if (options.monthKey) {
    docs = await fetchAllAttendanceDocsForMonth(options.monthKey, true);
  } else {
    docs = await paginateDocs<Omit<Attendance, 'id'>>((cursor) =>
      cursor
        ? query(collection(db, 'attendance'), startAfter(cursor), limit(500))
        : query(collection(db, 'attendance'), limit(500))
    );
  }

  const groups = new Map<string, { id: string; data: Omit<Attendance, 'id'> }[]>();
  for (const row of docs) {
    const memberId = (row.data.memberId || '').trim();
    const sessionDate = (row.data.sessionDate || '').trim();
    if (!memberId || !sessionDate) continue;
    const key = makeAttendanceUniqueKey(
      sessionDate,
      row.data.sessionSlot || 'Sore',
      row.data.programLevel,
      memberId
    );
    const list = groups.get(key) || [];
    list.push(row);
    groups.set(key, list);
  }

  let duplicateGroups = 0;
  let deletedCount = 0;
  const adjustedMemberSet = new Set<string>();
  const affectedDateSet = new Set<string>();

  for (const group of groups.values()) {
    if (group.length <= 1) continue;
    duplicateGroups += 1;

    const keeper = pickCanonicalAttendanceDoc(group);
    const duplicates = group.filter((d) => d.id !== keeper.id);

    for (const dup of duplicates) {
      try {
        const res = await runTransaction(db, async (tx) => {
          const attRef = doc(db, 'attendance', dup.id);
          const attSnap = await tx.get(attRef);
          if (!attSnap.exists()) return { deleted: false, adjustedMember: false };

          const dupData = attSnap.data() as Omit<Attendance, 'id'>;
          let adjustedMember = false;

          // Only refund 1 sessionUsed when BOTH the keeper and the deleted duplicate are 'Hadir'
          if (
            keeper.data.status === 'Hadir' &&
            dupData.status === 'Hadir' &&
            dupData.memberId
          ) {
            const memberRef = doc(db, 'members', dupData.memberId);
            const memberSnap = await tx.get(memberRef);
            if (memberSnap.exists()) {
              const memberData = memberSnap.data() as Omit<Member, 'id'>;
              if ((Number(memberData.sessionQuota) || 0) > 0) {
                const currentUsed = Math.max(0, Number(memberData.sessionUsed) || 0);
                if (currentUsed > 0) {
                  tx.update(memberRef, {
                    sessionUsed: currentUsed - 1,
                    updatedAt: serverTimestamp(),
                  });
                  adjustedMember = true;
                }
              }
            }
          }

          tx.delete(attRef);
          return { deleted: true, adjustedMember };
        });

        if (res.deleted) {
          deletedCount += 1;
          affectedDateSet.add(dup.data.sessionDate);
          if (res.adjustedMember && dup.data.memberId) {
            adjustedMemberSet.add(dup.data.memberId);
          }
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `attendance/${dup.id}`);
      }
    }
  }

  const affectedDates = Array.from(affectedDateSet).sort();
  let syncedHonors = 0;
  for (const d of affectedDates) {
    const syncRes = await syncCoachHonorsForDate({
      sessionDate: d,
      coachAccounts: options.coachAccounts,
      isAdmin: true,
    });
    syncedHonors += syncRes.synced;
  }

  return {
    scannedCount: docs.length,
    duplicateGroups,
    deletedCount,
    adjustedMembers: adjustedMemberSet.size,
    syncedHonors,
    affectedDates,
  };
}

export async function markCoachHonorPaid(honorId: string): Promise<void> {
  const paidDate = new Date().toISOString().slice(0, 10);
  try {
    await updateDoc(doc(db, 'coach_honors', honorId), {
      status: 'Sudah Dibayar',
      paidDate,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `coach_honors/${honorId}`);
  }
}

export async function markCoachHonorsBatchPaid(honorIds: string[]): Promise<void> {
  if (honorIds.length === 0) return;
  const paidDate = new Date().toISOString().slice(0, 10);
  const batch = writeBatch(db);
  for (const id of honorIds) {
    batch.update(doc(db, 'coach_honors', id), {
      status: 'Sudah Dibayar',
      paidDate,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'coach_honors_batch_paid');
  }
}

export async function markCoachHonorUnpaid(honorId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'coach_honors', honorId), {
      status: 'Belum Dibayar',
      paidDate: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `coach_honors/${honorId}`);
  }
}

export async function deleteCoachHonor(honorId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'coach_honors', honorId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `coach_honors/${honorId}`);
  }
}

/**
 * Propagate canonical member identity (memberCode, memberName, programLevel)
 * to all records linked via the same memberId without deleting any data or
 * modifying memberId / createdAt.
 */
export async function syncMemberIdentityAcrossRecords(
  memberId: string,
  identity: {
    memberCode: string;
    fullName: string;
    programLevel: ProgramLevel;
  }
): Promise<{ updatedCount: number; failedCollections: string[] }> {
  const cleanCode = sanitizeMemberCode(identity.memberCode);
  const cleanName = clampStr(identity.fullName, 100);
  const cleanLevel = identity.programLevel;

  const targets: { name: string; needsUpdatedAt: boolean; preserveLevel?: boolean }[] = [
    { name: 'attendance', needsUpdatedAt: false, preserveLevel: true },
    { name: 'invoices', needsUpdatedAt: true },
    { name: 'report_cards', needsUpdatedAt: true },
    { name: 'evaluations', needsUpdatedAt: false },
    { name: 'pb_records', needsUpdatedAt: false },
  ];

  let updatedCount = 0;
  const failedCollections: string[] = [];

  for (const target of targets) {
    try {
      const snap = await getDocs(
        query(collection(db, target.name), where('memberId', '==', memberId))
      );
      const toUpdate = snap.docs.filter((d) => {
        const data = d.data() as {
          memberCode?: string;
          memberName?: string;
          programLevel?: ProgramLevel;
        };
        if (target.preserveLevel) {
          return data.memberCode !== cleanCode || data.memberName !== cleanName;
        }
        return (
          data.memberCode !== cleanCode ||
          data.memberName !== cleanName ||
          data.programLevel !== cleanLevel
        );
      });

      const CHUNK_SIZE = 400;
      for (let i = 0; i < toUpdate.length; i += CHUNK_SIZE) {
        const slice = toUpdate.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const docSnap of slice) {
          const patch: Record<string, unknown> = {
            memberCode: cleanCode,
            memberName: cleanName,
          };
          if (!target.preserveLevel) {
            patch.programLevel = cleanLevel;
          }
          if (target.needsUpdatedAt) {
            patch.updatedAt = serverTimestamp();
          }
          batch.update(docSnap.ref, patch);
        }
        await batch.commit();
        updatedCount += slice.length;
      }
    } catch {
      failedCollections.push(target.name);
    }
  }

  return { updatedCount, failedCollections };
}

/**
 * Admin-only manual entry/edit for Kartu Catatan Pertemuan.
 * - NEVER modifies members.sessionUsed or members.sessionQuota.
 * - NEVER modifies coach_honors (new manual rows set coachEmail: '' so honor sync ignores them).
 * - NEVER runs any sync or recalculation.
 * - Marks notes as 'manual' if left empty when creating or editing a manual card row.
 */
export async function saveManualSessionCardEntry(input: {
  member: Member;
  existing?: Attendance | null;
  rowNumber: number;
  sessionDate: string;
  sessionSlot: SessionSlot;
  coachName: string;
  status: Attendance['status'];
  notes: string;
}): Promise<string> {
  const cleanDate = clampStr(input.sessionDate, 20);
  const slot: SessionSlot = input.sessionSlot || 'Sore';
  const cleanCoachName = clampStr((input.coachName || '').trim() || input.member.coachName || 'Pelatih', 80);
  const rawNotes = (input.notes || '').trim();
  const isEditingAdjustment = Boolean(input.existing && isAdjustmentRow(input.existing));
  const isManualDoc = !input.existing || isManualCardRow(input.existing);
  const finalNotes = clampStr(
    rawNotes && rawNotes !== ADJUSTMENT_MARKER ? rawNotes : isManualDoc ? 'manual' : '',
    250
  );

  if (input.existing) {
    const attRef = doc(db, 'attendance', input.existing.id);
    try {
      const patch: Record<string, unknown> = {
        sessionDate: cleanDate,
        sessionSlot: slot,
        coachName: cleanCoachName,
        status: input.status,
        notes: finalNotes,
      };
      // Converting an adjustment placeholder row to a completed manual row removes it from the incomplete list
      if (isEditingAdjustment) {
        patch.materialCovered = MANUAL_CARD_MARKER;
      }
      await updateDoc(attRef, patch);
      const checkSnap = await getDocFromServer(attRef);
      if (!checkSnap.exists()) {
        throw new Error('Server belum mengonfirmasi penyimpanan catatan manual.');
      }
      return input.existing.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `attendance/${input.existing.id}`);
    }
  }

  // Creating a manual card row: never collide with or overwrite a real coach attendance doc.
  // Use a dedicated `att_man_` prefix and verify directly from server.
  const targetLevel = input.member.programLevel;
  const cleanMember = input.member.id.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  const cleanDateCompact = cleanDate.replace(/[^0-9]/g, '');
  const cleanSlot = slot.toLowerCase();
  const attId = `att_man_${cleanMember}_${cleanDateCompact}_${cleanSlot}_${String(Math.max(1, input.rowNumber || 1)).padStart(2, '0')}`.slice(0, 120);
  const attRef = doc(db, 'attendance', attId);
  try {
    const existingSnap = await getDocFromServer(attRef);
    if (existingSnap.exists()) {
      await updateDoc(attRef, {
        sessionDate: cleanDate,
        sessionSlot: slot,
        coachName: cleanCoachName,
        status: input.status,
        materialCovered: MANUAL_CARD_MARKER,
        notes: finalNotes,
      });
    } else {
      await setDoc(attRef, {
        memberId: input.member.id,
        memberCode: sanitizeMemberCode(input.member.memberCode),
        memberName: clampStr(input.member.fullName, 100),
        programLevel: targetLevel,
        sessionNumber: Math.max(0, Math.min(1000, Math.round(input.rowNumber || 0))),
        totalSessions: Math.max(0, Math.min(1000, Number(input.member.sessionQuota) || 0)),
        sessionDate: cleanDate,
        sessionSlot: slot,
        status: input.status,
        materialCovered: MANUAL_CARD_MARKER,
        coachId: '',
        coachName: cleanCoachName,
        coachEmail: '',
        submissionId: attId,
        notes: finalNotes,
        visibility: 'public' as const,
        createdAt: serverTimestamp(),
      });
    }

    const checkSnap = await getDocFromServer(attRef);
    if (!checkSnap.exists()) {
      throw new Error('Server belum mengonfirmasi penyimpanan catatan manual.');
    }
    return attId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `attendance/${attId}`);
  }
}

// ============================================================================
// ATOMIC ATTENDANCE + HONOR + SERVER-VERIFIED WRITES (Kasus 1 & Kasus 2 Fix)
// ============================================================================

function resolveCoachRate(
  coachEmail: string,
  level: ProgramLevel,
  coachAccounts: CoachAccount[],
  fallback?: { email: string; name: string; honorRates?: Partial<Record<ProgramLevel, number>> }
): { coachName: string; rate: number } {
  const cleanEmail = coachEmail.trim().toLowerCase();
  const acc = coachAccounts.find((a) => a.email.trim().toLowerCase() === cleanEmail);
  const effectiveRates =
    acc?.honorRates ??
    (fallback && fallback.email.trim().toLowerCase() === cleanEmail ? fallback.honorRates : undefined);
  const effectiveName =
    acc?.name ||
    (fallback && fallback.email.trim().toLowerCase() === cleanEmail ? fallback.name : '') ||
    'Pelatih';

  const hasCustom =
    effectiveRates != null &&
    Object.prototype.hasOwnProperty.call(effectiveRates, level) &&
    effectiveRates[level] !== undefined;
  const rawRate = hasCustom ? Number(effectiveRates![level]) : Number(DEFAULT_HONOR_RATES[level] ?? 0);
  const rate = Math.max(0, Math.min(10000000, Number.isFinite(rawRate) ? rawRate : 0));
  return { coachName: clampStr(effectiveName, 100), rate };
}

function buildHonorPayloadFromPresentSet(params: {
  coachEmail: string;
  coachName: string;
  sessionDate: string;
  sessionSlot: SessionSlot;
  level: ProgramLevel;
  presentMemberIds: Set<string>;
  presentLevels: Set<ProgramLevel>;
  rate: number;
  existingHonor: Omit<CoachHonor, 'id'> | null;
}) {
  const {
    coachEmail,
    coachName,
    sessionDate,
    sessionSlot,
    level,
    presentMemberIds,
    presentLevels,
    rate,
    existingHonor,
  } = params;
  const effectiveLevel: ProgramLevel = existingHonor ? existingHonor.programLevel : level;
  const scheme = getHonorSchemeForLevel(effectiveLevel);
  const presentCount = presentMemberIds.size;
  const hasCombinedBoth = presentLevels.has('Atlet') && presentLevels.has('Pra-Atlet');
  const classLabel =
    scheme === 'flat_sesi' && FLAT_COMBINED_ATHLETE_LEVELS.includes(effectiveLevel)
      ? hasCombinedBoth
        ? 'Atlet & Pra-Atlet'
        : presentLevels.has('Atlet')
          ? 'Atlet'
          : presentLevels.has('Pra-Atlet')
            ? 'Pra-Atlet'
            : effectiveLevel
      : effectiveLevel;
  const totalHonor = presentCount === 0 ? 0 : scheme === 'per_atlet' ? presentCount * rate : rate;

  return {
    effectiveLevel,
    scheme,
    classLabel,
    presentCount,
    rate,
    totalHonor,
    dayName: clampStr(getDayNameID(sessionDate), 30),
    monthKey: sessionDate.slice(0, 7),
    coachEmail,
    coachName,
    sessionDate,
    sessionSlot,
  };
}

export interface AtomicAttendanceProof {
  attendanceId: string;
  submissionId: string;
  memberId: string;
  memberName: string;
  programLevel: ProgramLevel;
  sessionDate: string;
  sessionSlot: SessionSlot;
  status: Attendance['status'];
  sessionUsed: number;
  sessionQuota: number;
  delta: number;
  coachName: string;
  honorAmount: number;
  honorDocId: string;
  honorLocked: boolean;
  verifiedFromServer: true;
}

/**
 * Atomically saves ONE student's attendance + member quota + coach honor in a single Firestore transaction.
 * - Checks duplicate `(memberId, sessionDate, coach, programLevel)` against live server data.
 * - Preserves legacy manual count gaps (never drops Rasi from 8 to lower).
 * - Never writes honor without attendance or attendance without honor.
 * - Re-reads from Firestore SERVER before returning proof.
 */
export async function saveSingleAttendanceAtomic(input: {
  member: Member;
  programLevel: ProgramLevel;
  sessionDate: string;
  sessionSlot: SessionSlot;
  status: Attendance['status'];
  coachId?: string;
  coachEmail: string;
  coachName: string;
  materialCovered: string;
  notes: string;
  submissionId?: string;
  coachAccounts: CoachAccount[];
  fallbackCoachAccount?: { email: string; name: string; honorRates?: Partial<Record<ProgramLevel, number>> };
  isAdmin: boolean;
  allowUpdateExistingId?: string;
}): Promise<AtomicAttendanceProof> {
  const cleanDate = clampStr(input.sessionDate, 20);
  const slot: SessionSlot = input.sessionSlot || 'Sore';
  const targetLevel: ProgramLevel = input.programLevel || input.member.programLevel;
  const cleanCoachEmail = clampStr((input.coachEmail || '').trim().toLowerCase(), 160);
  const cleanCoachName = clampStr((input.coachName || '').trim() || 'Pelatih', 80);
  const cleanCoachId = clampStr(input.coachId || '', 128);
  const submissionId =
    clampStr(
      input.submissionId ||
        `sub_${input.member.id}_${cleanDate.replace(/[^0-9]/g, '')}_${slot.toLowerCase()}_${targetLevel.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      128
    );

  // Refresh coach rates from server if non-admin coach
  let effectiveFallback = input.fallbackCoachAccount;
  if (!input.isAdmin && cleanCoachEmail) {
    const freshCoach = await checkIsCoachAccount(cleanCoachEmail);
    if (freshCoach) {
      effectiveFallback = {
        email: freshCoach.email,
        name: freshCoach.name,
        honorRates: freshCoach.honorRates,
      };
    }
  }

  // Strictly read all same-day docs from SERVER (throws if offline/error!)
  const sameDayDocs = await fetchAllAttendanceDocsForDateStrict(cleanDate, input.isAdmin);
  const singleAccountsLookup = [
    ...input.coachAccounts,
    ...(input.fallbackCoachAccount ? [input.fallbackCoachAccount] : []),
  ];
  const exactKey = makeAttendanceUniqueKey(cleanDate, slot, targetLevel, input.member.id);
  const coachKey =
    resolveCoachEmailByAccount(singleAccountsLookup, cleanCoachEmail, cleanCoachName) ||
    normalizeCoachName(cleanCoachName);
  const coachDayKey = makeAttendanceCoachDayKey(cleanDate, targetLevel, coachKey, input.member.id);

  // Rule 8: Check duplicate (same student, date, coach, class) on real non-manual records
  const exactMatches = sameDayDocs.filter(
    (d) =>
      !isAdjustmentRow({ id: d.id, ...d.data }) &&
      makeAttendanceUniqueKey(d.data.sessionDate, d.data.sessionSlot || 'Sore', d.data.programLevel, d.data.memberId) === exactKey
  );
  const coachDayMatches = sameDayDocs.filter((d) => {
    if (isAdjustmentRow({ id: d.id, ...d.data }) || isManualCardRow(d.data)) return false;
    const dCoach =
      resolveCoachEmailByAccount(singleAccountsLookup, d.data.coachEmail, d.data.coachName) ||
      normalizeCoachName(d.data.coachName);
    return makeAttendanceCoachDayKey(d.data.sessionDate, d.data.programLevel, dCoach, d.data.memberId) === coachDayKey;
  });

  if (!input.allowUpdateExistingId) {
    const dupDoc = coachDayMatches.find(
      (d) => d.data.submissionId !== submissionId && d.data.status === 'Hadir'
    ) || exactMatches.find(
      (d) => d.data.submissionId !== submissionId && !isManualCardRow(d.data) && d.data.status === 'Hadir'
    );
    if (dupDoc) {
      const existingAtt: Attendance = { id: dupDoc.id, ...dupDoc.data };
      throw new DuplicateAttendanceError(
        `Peringatan: ${input.member.fullName} sudah tercatat ${existingAtt.status} pada ${getDayNameID(cleanDate)}, ${formatDateID(cleanDate)} (Sesi ${existingAtt.sessionSlot || 'Sore'}, Kelas ${existingAtt.programLevel}, Pelatih ${existingAtt.coachName}). Data tidak boleh dobel — silakan edit catatan yang sudah ada jika ingin mengubahnya.`,
        existingAtt
      );
    }
  }

  // Pick canonical existing doc ONLY when explicitly updating or retrying the same submissionId
  const retryDoc = sameDayDocs.find((d) => d.data.submissionId === submissionId);
  const canonicalId =
    input.allowUpdateExistingId ||
    retryDoc?.id ||
    (exactMatches.length > 0 && !isManualCardRow(exactMatches[0].data)
      ? pickCanonicalAttendanceDoc(exactMatches).id
      : undefined) ||
    makeAttendanceDocId(input.member.id, cleanDate, slot, targetLevel);

  const attRef = doc(db, 'attendance', canonicalId);
  const memberRef = doc(db, 'members', input.member.id);

  // Build baseline present set from SERVER docs for the target honor doc
  const honorDocId = cleanCoachEmail
    ? makeHonorDocId(cleanCoachEmail, cleanDate, targetLevel, slot)
    : '';
  const honorRef = honorDocId ? doc(db, 'coach_honors', honorDocId) : null;

  const basePresentIds = new Set<string>();
  const basePresentLevels = new Set<ProgramLevel>();
  if (honorDocId) {
    for (const d of sameDayDocs) {
      if (d.id === canonicalId) continue; // Current doc handled inside tx
      if (d.data.status !== 'Hadir' || isAdjustmentRow({ id: d.id, ...d.data })) continue;
      const dEmail = resolveCoachEmailByAccount(singleAccountsLookup, d.data.coachEmail, d.data.coachName);
      if (!dEmail) continue;
      const dSlot: SessionSlot = d.data.sessionSlot || 'Sore';
      if (makeHonorDocId(dEmail, cleanDate, d.data.programLevel, dSlot) === honorDocId) {
        const aKey = (d.data.memberId || d.data.memberCode || d.data.memberName || d.id).trim();
        basePresentIds.add(aKey);
        basePresentLevels.add(d.data.programLevel);
      }
    }
  }

  // Also detect old honor doc if editing an existing record whose coach/slot changed
  const prevDoc = sameDayDocs.find((d) => d.id === canonicalId);
  const oldCoachEmail = (prevDoc?.data.coachEmail || '').trim().toLowerCase();
  const oldSlot: SessionSlot = prevDoc?.data.sessionSlot || 'Sore';
  const oldLevel: ProgramLevel = prevDoc?.data.programLevel || targetLevel;
  const oldHonorDocId =
    prevDoc && prevDoc.data.status === 'Hadir' && oldCoachEmail
      ? makeHonorDocId(oldCoachEmail, cleanDate, oldLevel, oldSlot)
      : '';
  const shouldUpdateOldHonor = Boolean(oldHonorDocId && oldHonorDocId !== honorDocId);
  const oldHonorRef = shouldUpdateOldHonor ? doc(db, 'coach_honors', oldHonorDocId) : null;
  const oldBasePresentIds = new Set<string>();
  const oldBasePresentLevels = new Set<ProgramLevel>();
  if (shouldUpdateOldHonor) {
    for (const d of sameDayDocs) {
      if (d.id === canonicalId) continue;
      if (d.data.status !== 'Hadir' || isAdjustmentRow({ id: d.id, ...d.data })) continue;
      const dEmail = resolveCoachEmailByAccount(singleAccountsLookup, d.data.coachEmail, d.data.coachName);
      if (!dEmail) continue;
      const dSlot: SessionSlot = d.data.sessionSlot || 'Sore';
      if (makeHonorDocId(dEmail, cleanDate, d.data.programLevel, dSlot) === oldHonorDocId) {
        const aKey = (d.data.memberId || d.data.memberCode || d.data.memberName || d.id).trim();
        oldBasePresentIds.add(aKey);
        oldBasePresentLevels.add(d.data.programLevel);
      }
    }
  }

  // Read student's existing attendance docs from server for legacy-gap-safe count calculation
  const memberAttDocs = await fetchMemberAttendanceDocsFromServer(input.member.id, input.isAdmin);

  const txResult = await runTransaction(db, async (tx) => {
    const [attSnap, memberSnap, honorSnap, oldHonorSnap] = await Promise.all([
      tx.get(attRef),
      tx.get(memberRef),
      honorRef ? tx.get(honorRef) : Promise.resolve(null),
      oldHonorRef ? tx.get(oldHonorRef) : Promise.resolve(null),
    ]);

    if (!memberSnap.exists()) {
      throw new Error('Data peserta tidak ditemukan di server.');
    }

    const memberData = { id: memberSnap.id, ...(memberSnap.data() as Omit<Member, 'id'>) };
    const existed = attSnap.exists();
    const existingData = existed ? (attSnap.data() as Omit<Attendance, 'id'>) : null;
    const wasPresent = existingData?.status === 'Hadir';
    const isNowPresent = input.status === 'Hadir';

    const quota = Math.max(0, Number(memberData.sessionQuota) || 0);
    const prevSummary = computeMemberSessionSummary(memberData, memberAttDocs);
    const delta = quota > 0 ? (isNowPresent ? 1 : 0) - (wasPresent ? 1 : 0) : 0;
    const nextUsed = quota > 0
      ? Math.max(0, Math.min(1000, prevSummary.usedCount + delta))
      : prevSummary.usedCount;

    const sessionNum =
      quota > 0
        ? isNowPresent
          ? delta === 0 && existingData?.sessionNumber
            ? existingData.sessionNumber
            : nextUsed
          : 0
        : Math.max(0, prevSummary.realCount + (isNowPresent && !wasPresent ? 1 : 0));

    const attPayload = {
      memberCode: sanitizeMemberCode(memberData.memberCode || input.member.memberCode),
      memberName: clampStr(memberData.fullName || input.member.fullName, 100),
      programLevel: targetLevel,
      sessionNumber: sessionNum,
      totalSessions: quota,
      sessionDate: cleanDate,
      sessionSlot: slot,
      status: input.status,
      materialCovered: clampStr(input.materialCovered || existingData?.materialCovered || 'Absensi Harian', 160),
      coachId: cleanCoachId || clampStr(existingData?.coachId || '', 128),
      coachName: cleanCoachName,
      coachEmail: cleanCoachEmail,
      submissionId,
      notes: clampStr(input.notes || '', 250),
      visibility: 'public' as const,
    };

    if (existed) {
      tx.update(attRef, attPayload);
    } else {
      tx.set(attRef, {
        memberId: input.member.id,
        ...attPayload,
        createdAt: serverTimestamp(),
      });
    }

    if (quota > 0 && (delta !== 0 || memberData.sessionUsed !== nextUsed)) {
      tx.update(memberRef, {
        sessionUsed: nextUsed,
        updatedAt: serverTimestamp(),
      });
    }

    // Atomic old honor decrement if coach or slot changed during edit
    if (oldHonorRef && oldHonorSnap && oldHonorSnap.exists()) {
      const oldHonorData = oldHonorSnap.data() as Omit<CoachHonor, 'id'>;
      if (oldHonorData.status !== 'Sudah Dibayar') {
        const { coachName: oldCanonicalName, rate: oldRate } = resolveCoachRate(
          oldCoachEmail,
          oldHonorData.programLevel || oldLevel,
          input.coachAccounts,
          effectiveFallback
        );
        const oldSpec = buildHonorPayloadFromPresentSet({
          coachEmail: oldCoachEmail,
          coachName: oldCanonicalName || oldHonorData.coachName,
          sessionDate: cleanDate,
          sessionSlot: oldSlot,
          level: oldHonorData.programLevel || oldLevel,
          presentMemberIds: oldBasePresentIds,
          presentLevels: oldBasePresentLevels,
          rate: oldRate,
          existingHonor: oldHonorData,
        });
        if (oldSpec.totalHonor > 0) {
          tx.update(oldHonorRef, {
            coachName: oldSpec.coachName,
            classLabel: oldSpec.classLabel,
            scheme: oldSpec.scheme,
            presentCount: oldSpec.presentCount,
            rate: oldSpec.rate,
            totalHonor: oldSpec.totalHonor,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.delete(oldHonorRef);
        }
      }
    }

    // Atomic Honor write in the EXACT same transaction!
    let honorAmount = 0;
    let honorLocked = false;
    if (honorRef && cleanCoachEmail) {
      const existingHonor = honorSnap && honorSnap.exists()
        ? (honorSnap.data() as Omit<CoachHonor, 'id'>)
        : null;

      if (existingHonor?.status === 'Sudah Dibayar') {
        honorLocked = true;
        honorAmount = existingHonor.totalHonor || 0;
      } else {
        const finalPresentIds = new Set(basePresentIds);
        const finalPresentLevels = new Set(basePresentLevels);
        if (isNowPresent) {
          finalPresentIds.add(input.member.id.trim());
          finalPresentLevels.add(targetLevel);
        }
        const levelForRate: ProgramLevel = existingHonor ? existingHonor.programLevel : targetLevel;
        const { coachName: canonicalCoachName, rate } = resolveCoachRate(
          cleanCoachEmail,
          levelForRate,
          input.coachAccounts,
          effectiveFallback
        );
        const spec = buildHonorPayloadFromPresentSet({
          coachEmail: cleanCoachEmail,
          coachName: canonicalCoachName || cleanCoachName,
          sessionDate: cleanDate,
          sessionSlot: slot,
          level: targetLevel,
          presentMemberIds: finalPresentIds,
          presentLevels: finalPresentLevels,
          rate,
          existingHonor,
        });
        honorAmount = spec.totalHonor;

        if (spec.totalHonor > 0) {
          if (!existingHonor) {
            tx.set(honorRef, {
              coachEmail: spec.coachEmail,
              coachName: spec.coachName,
              sessionDate: spec.sessionDate,
              sessionSlot: spec.sessionSlot,
              dayName: spec.dayName,
              monthKey: spec.monthKey,
              programLevel: spec.effectiveLevel,
              classLabel: spec.classLabel,
              scheme: spec.scheme,
              presentCount: spec.presentCount,
              rate: spec.rate,
              totalHonor: spec.totalHonor,
              status: 'Belum Dibayar',
              paidDate: '',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            tx.update(honorRef, {
              coachName: spec.coachName,
              sessionSlot: spec.sessionSlot,
              classLabel: spec.classLabel,
              scheme: spec.scheme,
              presentCount: spec.presentCount,
              rate: spec.rate,
              totalHonor: spec.totalHonor,
              updatedAt: serverTimestamp(),
            });
          }
        } else if (existingHonor && wasPresent && !isNowPresent) {
          // Last present student switched away from Hadir -> remove unpaid empty honor doc atomically
          tx.delete(honorRef);
        }
      }
    }

    return {
      sessionUsed: nextUsed,
      sessionQuota: quota,
      delta,
      honorAmount,
      honorLocked,
    };
  });

  // Rule 3 & 9: ALWAYS confirm directly from Firestore SERVER before showing success!
  const [verifyAtt, verifyMember, verifyHonor] = await Promise.all([
    getDocFromServer(attRef),
    getDocFromServer(memberRef),
    honorRef && txResult.honorAmount > 0 ? getDocFromServer(honorRef) : Promise.resolve(null),
  ]);

  if (!verifyAtt.exists() || !verifyMember.exists()) {
    throw new Error('Gagal menyimpan, coba lagi (data belum terkonfirmasi di server).');
  }
  if (honorRef && txResult.honorAmount > 0 && (!verifyHonor || !verifyHonor.exists())) {
    throw new Error('Gagal menyimpan, coba lagi (honor pelatih belum terkonfirmasi di server).');
  }

  const verifiedMember = verifyMember.data() as Omit<Member, 'id'>;
  const verifiedHonor = verifyHonor && verifyHonor.exists()
    ? (verifyHonor.data() as Omit<CoachHonor, 'id'>)
    : null;

  return {
    attendanceId: canonicalId,
    submissionId,
    memberId: input.member.id,
    memberName: verifiedMember.fullName || input.member.fullName,
    programLevel: targetLevel,
    sessionDate: cleanDate,
    sessionSlot: slot,
    status: input.status,
    sessionUsed: Math.max(0, Number(verifiedMember.sessionUsed) || txResult.sessionUsed),
    sessionQuota: Math.max(0, Number(verifiedMember.sessionQuota) || txResult.sessionQuota),
    delta: txResult.delta,
    coachName: verifiedHonor?.coachName || cleanCoachName,
    honorAmount: verifiedHonor?.totalHonor ?? txResult.honorAmount,
    honorDocId,
    honorLocked: txResult.honorLocked,
    verifiedFromServer: true,
  };
}

/**
 * Atomically saves daily batch attendance + member quotas + coach honors together in transactions.
 * - Never writes honor separately after attendance; every chunk transaction updates both.
 * - Checks Rule 8 duplicates (same student, date, coach, class on another slot) and warns explicitly.
 * - Verifies all written records directly from the Firestore SERVER before returning success.
 */
export async function saveBatchAttendanceAtomic(input: {
  sessionDate: string;
  sessionSlot: SessionSlot;
  programLevel: ProgramLevel;
  entries: {
    member: Member;
    status: Attendance['status'];
    coachId?: string;
    coachEmail: string;
    coachName: string;
    notes: string;
    existingDocId?: string;
  }[];
  allAttendance: Attendance[];
  coachAccounts: CoachAccount[];
  fallbackCoachAccount?: { email: string; name: string; honorRates?: Partial<Record<ProgramLevel, number>> };
  isAdmin: boolean;
  filterCoachEmail?: string;
}): Promise<{
  savedCount: number;
  presentCount: number;
  newlyDeductedCount: number;
  refundedCount: number;
  syncedHonors: number;
  lockedHonors: number;
  duplicateWarnings: string[];
  proofs: AtomicAttendanceProof[];
  verifiedFromServer: true;
}> {
  const cleanDate = clampStr(input.sessionDate, 20);
  const slot: SessionSlot = input.sessionSlot || 'Sore';
  const targetLevel: ProgramLevel = input.programLevel;

  // Deduplicate input entries strictly by unique key (date + slot + class + memberId)
  const dedupedEntryMap = new Map<string, (typeof input.entries)[number]>();
  for (const entry of input.entries) {
    if (!entry.member?.id) continue;
    dedupedEntryMap.set(makeAttendanceUniqueKey(cleanDate, slot, targetLevel, entry.member.id), entry);
  }
  const uniqueEntries = Array.from(dedupedEntryMap.values());

  // Refresh coach rates from server if non-admin coach
  let effectiveFallback = input.fallbackCoachAccount;
  if (!input.isAdmin && input.filterCoachEmail) {
    const freshCoach = await checkIsCoachAccount(input.filterCoachEmail);
    if (freshCoach) {
      effectiveFallback = {
        email: freshCoach.email,
        name: freshCoach.name,
        honorRates: freshCoach.honorRates,
      };
    }
  }

  // Strictly fetch live same-day docs from SERVER (throws if offline!)
  const serverSameDayDocs = await fetchAllAttendanceDocsForDateStrict(cleanDate, input.isAdmin);
  const duplicateWarnings: string[] = [];

  const batchAccountsLookup = [
    ...input.coachAccounts,
    ...(input.fallbackCoachAccount ? [input.fallbackCoachAccount] : []),
  ];

  // Running present sets by honorDocId seeded from real server docs
  const runningPresentByHonor = new Map<
    string,
    { coachEmail: string; coachName: string; memberIds: Set<string>; levels: Set<ProgramLevel> }
  >();
  for (const d of serverSameDayDocs) {
    if (d.data.status !== 'Hadir' || isAdjustmentRow({ id: d.id, ...d.data })) continue;
    const dEmail = resolveCoachEmailByAccount(batchAccountsLookup, d.data.coachEmail, d.data.coachName);
    if (!dEmail) continue;
    const dSlot: SessionSlot = d.data.sessionSlot || 'Sore';
    const hId = makeHonorDocId(dEmail, cleanDate, d.data.programLevel, dSlot);
    const bucket = runningPresentByHonor.get(hId) || {
      coachEmail: dEmail,
      coachName: d.data.coachName || 'Pelatih',
      memberIds: new Set<string>(),
      levels: new Set<ProgramLevel>(),
    };
    bucket.memberIds.add((d.data.memberId || d.data.memberCode || d.data.memberName || d.id).trim());
    bucket.levels.add(d.data.programLevel);
    runningPresentByHonor.set(hId, bucket);
  }

  // Filter out entries that conflict with another slot on the SAME (student, date, coach, class)
  const existingExactByMember = new Map<string, { id: string; data: Omit<Attendance, 'id'> }>();
  const toProcess: typeof uniqueEntries = [];
  for (const entry of uniqueEntries) {
    const exactKey = makeAttendanceUniqueKey(cleanDate, slot, targetLevel, entry.member.id);
    const exactMatches = serverSameDayDocs.filter(
      (d) =>
        !isAdjustmentRow({ id: d.id, ...d.data }) &&
        makeAttendanceUniqueKey(d.data.sessionDate, d.data.sessionSlot || 'Sore', d.data.programLevel, d.data.memberId) === exactKey
    );
    const existingExact = exactMatches.length > 0 ? pickCanonicalAttendanceDoc(exactMatches) : undefined;
    if (existingExact && !isManualCardRow(existingExact.data)) {
      existingExactByMember.set(entry.member.id, existingExact);
    }

    // Rule 8 check when marking Hadir for a NEW slot when already Hadir on another slot with same coach+class+date
    if (entry.status === 'Hadir' && !existingExact) {
      const coachKey =
        resolveCoachEmailByAccount(batchAccountsLookup, entry.coachEmail, entry.coachName) ||
        normalizeCoachName(entry.coachName);
      const cdKey = makeAttendanceCoachDayKey(cleanDate, targetLevel, coachKey, entry.member.id);
      const conflictOtherSlot = serverSameDayDocs.find((d) => {
        if (isAdjustmentRow({ id: d.id, ...d.data }) || isManualCardRow(d.data)) return false;
        if (d.data.status !== 'Hadir') return false;
        const dSlot: SessionSlot = d.data.sessionSlot || 'Sore';
        if (dSlot === slot) return false;
        const dCoach =
          resolveCoachEmailByAccount(batchAccountsLookup, d.data.coachEmail, d.data.coachName) ||
          normalizeCoachName(d.data.coachName);
        return makeAttendanceCoachDayKey(d.data.sessionDate, d.data.programLevel, dCoach, d.data.memberId) === cdKey;
      });
      if (conflictOtherSlot) {
        duplicateWarnings.push(
          `${entry.member.fullName} dilewati karena sudah tercatat Hadir oleh ${conflictOtherSlot.data.coachName} pada Sesi ${conflictOtherSlot.data.sessionSlot || 'Sore'} (${formatDateID(cleanDate)}, ${targetLevel}).`
        );
        continue;
      }
    }

    // Skip untouched non-existent Alfa entries so we don't spam empty Alfa rows for every absent child
    if (!existingExact && entry.status === 'Alfa' && !entry.notes.trim()) {
      continue;
    }

    toProcess.push(entry);
  }

  let newlyDeductedCount = 0;
  let refundedCount = 0;
  let syncedHonors = 0;
  let lockedHonors = 0;
  const affectedHonorIds = new Set<string>();
  const proofs: AtomicAttendanceProof[] = [];

  // Run one atomic transaction per entry (or tiny chunk of same honorDocId) — safest across all Firestore rules limits
  // while guaranteeing ZERO partial write between attendance, member quota, and coach honor!
  for (const entry of toProcess) {
    const existingExact = existingExactByMember.get(entry.member.id);
    const attId =
      existingExact?.id ||
      entry.existingDocId ||
      makeAttendanceDocId(entry.member.id, cleanDate, slot, targetLevel);
    const submissionId = `sub_${entry.member.id}_${cleanDate.replace(/[^0-9]/g, '')}_${slot.toLowerCase()}_${targetLevel.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`.slice(0, 128);
    const cleanCoachEmail = clampStr((entry.coachEmail || '').trim().toLowerCase(), 160);
    const cleanCoachName = clampStr((entry.coachName || '').trim() || 'Pelatih', 80);
    const cleanCoachId = clampStr(entry.coachId || existingExact?.data.coachId || '', 128);

    const newHonorId = cleanCoachEmail
      ? makeHonorDocId(cleanCoachEmail, cleanDate, targetLevel, slot)
      : '';
    const oldCoachEmail = (existingExact?.data.coachEmail || '').trim().toLowerCase();
    const oldHonorId = oldCoachEmail
      ? makeHonorDocId(oldCoachEmail, cleanDate, existingExact!.data.programLevel, existingExact!.data.sessionSlot || 'Sore')
      : '';

    const attRef = doc(db, 'attendance', attId);
    const memberRef = doc(db, 'members', entry.member.id);
    const newHonorRef = newHonorId ? doc(db, 'coach_honors', newHonorId) : null;
    const oldHonorRef = oldHonorId && oldHonorId !== newHonorId ? doc(db, 'coach_honors', oldHonorId) : null;

    const memberAllAtt = input.allAttendance.filter((a) => a.memberId === entry.member.id);

    // Update running sets optimistically only inside tx copy; commit after tx succeeds
    const txRes = await runTransaction(db, async (tx) => {
      const [attSnap, memberSnap, newHonorSnap, oldHonorSnap] = await Promise.all([
        tx.get(attRef),
        tx.get(memberRef),
        newHonorRef ? tx.get(newHonorRef) : Promise.resolve(null),
        oldHonorRef ? tx.get(oldHonorRef) : Promise.resolve(null),
      ]);

      if (!memberSnap.exists()) {
        throw new Error(`Data siswa ${entry.member.fullName} tidak ditemukan di server.`);
      }

      const memberData = { id: memberSnap.id, ...(memberSnap.data() as Omit<Member, 'id'>) };
      const existed = attSnap.exists();
      const existingData = existed ? (attSnap.data() as Omit<Attendance, 'id'>) : null;
      const wasPresent = existingData?.status === 'Hadir';
      const isNowPresent = entry.status === 'Hadir';
      const quota = Math.max(0, Number(memberData.sessionQuota) || 0);
      const prevSummary = computeMemberSessionSummary(memberData, memberAllAtt);
      const delta = quota > 0 ? (isNowPresent ? 1 : 0) - (wasPresent ? 1 : 0) : 0;
      const nextUsed = quota > 0
        ? Math.max(0, Math.min(1000, prevSummary.usedCount + delta))
        : prevSummary.usedCount;

      const sessionNum =
        quota > 0
          ? isNowPresent
            ? delta === 0 && existingData?.sessionNumber
              ? existingData.sessionNumber
              : nextUsed
            : 0
          : 0;

      const payload = {
        memberCode: sanitizeMemberCode(memberData.memberCode || entry.member.memberCode),
        memberName: clampStr(memberData.fullName || entry.member.fullName, 100),
        programLevel: targetLevel,
        sessionNumber: sessionNum,
        totalSessions: quota,
        sessionDate: cleanDate,
        sessionSlot: slot,
        status: entry.status,
        materialCovered: existingData?.materialCovered || 'Absensi Harian',
        coachId: cleanCoachId,
        coachName: cleanCoachName,
        coachEmail: cleanCoachEmail,
        submissionId,
        notes: clampStr(entry.notes || '', 250),
        visibility: 'public' as const,
      };

      if (existed) {
        tx.update(attRef, payload);
      } else {
        tx.set(attRef, {
          memberId: entry.member.id,
          ...payload,
          createdAt: serverTimestamp(),
        });
      }

      if (quota > 0 && (delta !== 0 || memberData.sessionUsed !== nextUsed)) {
        tx.update(memberRef, {
          sessionUsed: nextUsed,
          updatedAt: serverTimestamp(),
        });
      }

      // Atomic honor update for target coach
      let honorAmount = 0;
      let honorLocked = false;
      let honorUpdated = false;
      if (newHonorRef && cleanCoachEmail) {
        const existingHonor = newHonorSnap && newHonorSnap.exists()
          ? (newHonorSnap.data() as Omit<CoachHonor, 'id'>)
          : null;
        if (existingHonor?.status === 'Sudah Dibayar') {
          honorLocked = true;
          honorAmount = existingHonor.totalHonor || 0;
        } else {
          const prevBucket = runningPresentByHonor.get(newHonorId);
          const nextIds = new Set(prevBucket ? prevBucket.memberIds : []);
          const nextLevels = new Set(prevBucket ? prevBucket.levels : []);
          if (isNowPresent) {
            nextIds.add(entry.member.id.trim());
            nextLevels.add(targetLevel);
          } else {
            nextIds.delete(entry.member.id.trim());
          }
          const levelForRate = existingHonor ? existingHonor.programLevel : targetLevel;
          const { coachName: canonicalCoachName, rate } = resolveCoachRate(
            cleanCoachEmail,
            levelForRate,
            input.coachAccounts,
            effectiveFallback
          );
          const spec = buildHonorPayloadFromPresentSet({
            coachEmail: cleanCoachEmail,
            coachName: canonicalCoachName || cleanCoachName,
            sessionDate: cleanDate,
            sessionSlot: slot,
            level: targetLevel,
            presentMemberIds: nextIds,
            presentLevels: nextLevels,
            rate,
            existingHonor,
          });
          honorAmount = spec.totalHonor;

          if (spec.totalHonor > 0) {
            if (!existingHonor) {
              tx.set(newHonorRef, {
                coachEmail: spec.coachEmail,
                coachName: spec.coachName,
                sessionDate: spec.sessionDate,
                sessionSlot: spec.sessionSlot,
                dayName: spec.dayName,
                monthKey: spec.monthKey,
                programLevel: spec.effectiveLevel,
                classLabel: spec.classLabel,
                scheme: spec.scheme,
                presentCount: spec.presentCount,
                rate: spec.rate,
                totalHonor: spec.totalHonor,
                status: 'Belum Dibayar',
                paidDate: '',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              honorUpdated = true;
            } else if (
              existingHonor.presentCount !== spec.presentCount ||
              existingHonor.totalHonor !== spec.totalHonor ||
              existingHonor.coachName !== spec.coachName ||
              existingHonor.classLabel !== spec.classLabel
            ) {
              tx.update(newHonorRef, {
                coachName: spec.coachName,
                sessionSlot: spec.sessionSlot,
                classLabel: spec.classLabel,
                scheme: spec.scheme,
                presentCount: spec.presentCount,
                rate: spec.rate,
                totalHonor: spec.totalHonor,
                updatedAt: serverTimestamp(),
              });
              honorUpdated = true;
            }
          }
        }
      }

      // If coach changed on existing unpaid record, decrement old honor doc atomically too
      if (oldHonorRef && oldHonorSnap && oldHonorSnap.exists()) {
        const oldHonor = oldHonorSnap.data() as Omit<CoachHonor, 'id'>;
        if (oldHonor.status === 'Belum Dibayar') {
          const oldBucket = runningPresentByHonor.get(oldHonorId);
          const remainingIds = new Set(oldBucket ? oldBucket.memberIds : []);
          remainingIds.delete(entry.member.id.trim());
          const remainingLevels = new Set(oldBucket ? oldBucket.levels : []);
          const { coachName: oldCName, rate: oldRate } = resolveCoachRate(
            oldCoachEmail,
            oldHonor.programLevel,
            input.coachAccounts,
            effectiveFallback
          );
          const oldSpec = buildHonorPayloadFromPresentSet({
            coachEmail: oldCoachEmail,
            coachName: oldCName,
            sessionDate: cleanDate,
            sessionSlot: existingExact!.data.sessionSlot || 'Sore',
            level: oldHonor.programLevel,
            presentMemberIds: remainingIds,
            presentLevels: remainingLevels,
            rate: oldRate,
            existingHonor: oldHonor,
          });
          if (oldSpec.totalHonor > 0) {
            tx.update(oldHonorRef, {
              presentCount: oldSpec.presentCount,
              totalHonor: oldSpec.totalHonor,
              updatedAt: serverTimestamp(),
            });
          }
        }
      }

      return {
        sessionUsed: nextUsed,
        sessionQuota: quota,
        delta,
        honorAmount,
        honorLocked,
        honorUpdated,
      };
    });

    // Update running map after commit succeeds
    if (newHonorId) {
      const bucket = runningPresentByHonor.get(newHonorId) || {
        coachEmail: cleanCoachEmail,
        coachName: cleanCoachName,
        memberIds: new Set<string>(),
        levels: new Set<ProgramLevel>(),
      };
      if (entry.status === 'Hadir') {
        bucket.memberIds.add(entry.member.id.trim());
        bucket.levels.add(targetLevel);
      } else {
        bucket.memberIds.delete(entry.member.id.trim());
      }
      runningPresentByHonor.set(newHonorId, bucket);
      affectedHonorIds.add(newHonorId);
    }
    if (oldHonorId && oldHonorId !== newHonorId) {
      const oldBucket = runningPresentByHonor.get(oldHonorId);
      if (oldBucket) {
        oldBucket.memberIds.delete(entry.member.id.trim());
      }
    }

    if (txRes.delta > 0) newlyDeductedCount += 1;
    if (txRes.delta < 0) refundedCount += 1;
    if (txRes.honorUpdated) syncedHonors += 1;
    if (txRes.honorLocked) lockedHonors += 1;

    proofs.push({
      attendanceId: attId,
      submissionId,
      memberId: entry.member.id,
      memberName: entry.member.fullName,
      programLevel: targetLevel,
      sessionDate: cleanDate,
      sessionSlot: slot,
      status: entry.status,
      sessionUsed: txRes.sessionUsed,
      sessionQuota: txRes.sessionQuota,
      delta: txRes.delta,
      coachName: cleanCoachName,
      honorAmount: txRes.honorAmount,
      honorDocId: newHonorId,
      honorLocked: txRes.honorLocked,
      verifiedFromServer: true,
    });
  }

  // Rule 3 & 9: Server read-back confirmation for every saved doc & affected honor doc
  for (const p of proofs) {
    const [attCheck, memberCheck] = await Promise.all([
      getDocFromServer(doc(db, 'attendance', p.attendanceId)),
      getDocFromServer(doc(db, 'members', p.memberId)),
    ]);
    if (!attCheck.exists() || !memberCheck.exists()) {
      throw new Error(`Gagal menyimpan, coba lagi (data ${p.memberName} belum terkonfirmasi di server).`);
    }
    const vm = memberCheck.data() as Omit<Member, 'id'>;
    p.sessionUsed = Math.max(0, Number(vm.sessionUsed) || p.sessionUsed);
    p.sessionQuota = Math.max(0, Number(vm.sessionQuota) || p.sessionQuota);
  }
  for (const hId of affectedHonorIds) {
    const bucket = runningPresentByHonor.get(hId);
    if (bucket && bucket.memberIds.size > 0) {
      const hCheck = await getDocFromServer(doc(db, 'coach_honors', hId));
      if (!hCheck.exists()) {
        throw new Error('Gagal menyimpan, coba lagi (honor pelatih belum terkonfirmasi di server).');
      }
      const hData = hCheck.data() as Omit<CoachHonor, 'id'>;
      for (const p of proofs) {
        if (p.honorDocId === hId) {
          p.honorAmount = hData.totalHonor;
          p.coachName = hData.coachName;
        }
      }
    }
  }

  return {
    savedCount: proofs.length,
    presentCount: proofs.filter((p) => p.status === 'Hadir').length,
    newlyDeductedCount,
    refundedCount,
    syncedHonors,
    lockedHonors,
    duplicateWarnings,
    proofs,
    verifiedFromServer: true,
  };
}

/**
 * Admin-only explicit action: materialize missing adjustment rows as permanent editable Firestore docs
 * labeled "Input manual, detail belum dilengkapi".
 * - NEVER changes members.sessionUsed or members.sessionQuota.
 * - NEVER adds or changes coach_honors (coachEmail is '').
 */
export async function materializeAdjustmentRowsForMember(params: {
  member: Member;
  existingAttendance: Attendance[];
  missingCount: number;
}): Promise<number> {
  const { member, existingAttendance, missingCount } = params;
  const count = Math.max(0, Math.min(200, Math.round(missingCount)));
  if (count === 0) return 0;

  const existingIds = new Set(existingAttendance.map((a) => a.id));
  const placeholderDate = clampStr(
    member.packageRenewedDate || member.joinDate || new Date().toISOString().slice(0, 10),
    20
  );

  let nextIdx = 1;
  let created = 0;
  const batch = writeBatch(db);
  while (created < count && nextIdx <= 500) {
    const docId = makeAdjustmentDocId(member.id, nextIdx);
    nextIdx += 1;
    if (existingIds.has(docId)) continue;
    const ref = doc(db, 'attendance', docId);
    batch.set(ref, {
      memberId: member.id,
      memberCode: sanitizeMemberCode(member.memberCode),
      memberName: clampStr(member.fullName, 100),
      programLevel: member.programLevel,
      sessionNumber: 0,
      totalSessions: Math.max(0, Number(member.sessionQuota) || 0),
      sessionDate: placeholderDate,
      sessionSlot: 'Sore',
      status: 'Hadir',
      materialCovered: ADJUSTMENT_MARKER,
      coachId: '',
      coachName: 'Belum dilengkapi',
      coachEmail: '',
      submissionId: docId,
      notes: ADJUSTMENT_MARKER,
      visibility: 'public' as const,
      createdAt: serverTimestamp(),
    });
    created += 1;
  }

  if (created > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `adjustment_rows_${member.id}`);
    }
  }
  return created;
}

/**
 * Admin-only action: link an orphan legacy coach_honors doc to an existing student's adjustment row
 * (WITHOUT incrementing student meeting count and WITHOUT adding/changing coach honor).
 */
export async function linkOrphanHonorToAdjustmentRow(input: {
  honor: CoachHonor;
  member: Member;
  existingAdjustmentRow?: Attendance | null;
  notes?: string;
}): Promise<string> {
  const { honor, member, existingAdjustmentRow } = input;
  const slot: SessionSlot = honor.sessionSlot || 'Sore';
  const noteText = clampStr(
    (input.notes || '').trim() || `Dicocokkan dari honor lama ${honor.coachName} (${formatDateID(honor.sessionDate)})`,
    250
  );

  if (existingAdjustmentRow) {
    const attRef = doc(db, 'attendance', existingAdjustmentRow.id);
    try {
      await updateDoc(attRef, {
        programLevel: honor.programLevel,
        sessionDate: honor.sessionDate,
        sessionSlot: slot,
        status: 'Hadir',
        materialCovered: MATCHED_HONOR_MARKER,
        coachName: clampStr(honor.coachName, 80),
        coachEmail: clampStr((honor.coachEmail || '').toLowerCase(), 160),
        notes: noteText,
      });
      const check = await getDocFromServer(attRef);
      if (!check.exists()) throw new Error('Gagal memverifikasi pencocokan di server.');
      return existingAdjustmentRow.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `attendance/${existingAdjustmentRow.id}`);
    }
  }

  const attId = makeAttendanceDocId(member.id, honor.sessionDate, slot, honor.programLevel);
  const attRef = doc(db, 'attendance', attId);
  try {
    const snap = await getDocFromServer(attRef);
    if (snap.exists()) {
      await updateDoc(attRef, {
        programLevel: honor.programLevel,
        sessionDate: honor.sessionDate,
        sessionSlot: slot,
        status: 'Hadir',
        materialCovered: MATCHED_HONOR_MARKER,
        coachName: clampStr(honor.coachName, 80),
        coachEmail: clampStr((honor.coachEmail || '').toLowerCase(), 160),
        notes: noteText,
      });
    } else {
      await setDoc(attRef, {
        memberId: member.id,
        memberCode: sanitizeMemberCode(member.memberCode),
        memberName: clampStr(member.fullName, 100),
        programLevel: honor.programLevel,
        sessionNumber: 0,
        totalSessions: Math.max(0, Number(member.sessionQuota) || 0),
        sessionDate: honor.sessionDate,
        sessionSlot: slot,
        status: 'Hadir',
        materialCovered: MATCHED_HONOR_MARKER,
        coachId: '',
        coachName: clampStr(honor.coachName, 80),
        coachEmail: clampStr((honor.coachEmail || '').toLowerCase(), 160),
        submissionId: attId,
        notes: noteText,
        visibility: 'public' as const,
        createdAt: serverTimestamp(),
      });
    }
    const check = await getDocFromServer(attRef);
    if (!check.exists()) throw new Error('Gagal memverifikasi pencocokan di server.');
    return attId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `attendance/${attId}`);
  }
}

// ============================================================================
// BACKUP & RESTORE (Admin-Only JSON Snapshot)
// ============================================================================

export interface AttendanceBackupPayload {
  version: 1;
  exportedAt: string;
  counts: {
    members: number;
    attendance: number;
    coach_honors: number;
    coach_accounts: number;
  };
  data: {
    members: { id: string; data: Record<string, unknown> }[];
    attendance: { id: string; data: Record<string, unknown> }[];
    coach_honors: { id: string; data: Record<string, unknown> }[];
    coach_accounts: { id: string; data: Record<string, unknown> }[];
  };
}

function stripTimestampsForJson(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v && typeof v === 'object' && 'toDate' in v && typeof (v as { toDate?: () => Date }).toDate === 'function') {
      out[k] = { __ts: (v as { toDate: () => Date }).toDate().toISOString() };
    } else {
      out[k] = v;
    }
  }
  return out;
}

export async function exportAttendanceBackupJson(): Promise<AttendanceBackupPayload> {
  const [membersSnap, attendanceDocs, honorDocs, coachAccDocs] = await Promise.all([
    paginateDocsFromServer<Record<string, unknown>>((cursor) =>
      cursor
        ? query(collection(db, 'members'), startAfter(cursor), limit(500))
        : query(collection(db, 'members'), limit(500))
    ),
    paginateDocsFromServer<Record<string, unknown>>((cursor) =>
      cursor
        ? query(collection(db, 'attendance'), startAfter(cursor), limit(500))
        : query(collection(db, 'attendance'), limit(500))
    ),
    paginateDocsFromServer<Record<string, unknown>>((cursor) =>
      cursor
        ? query(collection(db, 'coach_honors'), startAfter(cursor), limit(500))
        : query(collection(db, 'coach_honors'), limit(500))
    ),
    paginateDocsFromServer<Record<string, unknown>>((cursor) =>
      cursor
        ? query(collection(db, 'coach_accounts'), startAfter(cursor), limit(500))
        : query(collection(db, 'coach_accounts'), limit(500))
    ),
  ]);

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    counts: {
      members: membersSnap.length,
      attendance: attendanceDocs.length,
      coach_honors: honorDocs.length,
      coach_accounts: coachAccDocs.length,
    },
    data: {
      members: membersSnap.map((d) => ({ id: d.id, data: stripTimestampsForJson(d.data) })),
      attendance: attendanceDocs.map((d) => ({ id: d.id, data: stripTimestampsForJson(d.data) })),
      coach_honors: honorDocs.map((d) => ({ id: d.id, data: stripTimestampsForJson(d.data) })),
      coach_accounts: coachAccDocs.map((d) => ({ id: d.id, data: stripTimestampsForJson(d.data) })),
    },
  };
}

export async function restoreAttendanceBackupJson(
  payload: AttendanceBackupPayload
): Promise<{ members: number; attendance: number; coach_honors: number }> {
  if (!payload || payload.version !== 1 || !payload.data) {
    throw new Error('Format file cadangan tidak valid.');
  }

  const restoreCollection = async (
    colName: 'members' | 'attendance' | 'coach_honors',
    rows: { id: string; data: Record<string, unknown> }[]
  ): Promise<number> => {
    let restored = 0;
    const CHUNK = 200;
    for (let i = 0; i < rows.length; i += CHUNK) {
      const slice = rows.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      for (const row of slice) {
        if (!row.id || !row.data) continue;
        const clean: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(row.data)) {
          if (v && typeof v === 'object' && '__ts' in v) {
            // Firestore rules validate `createdAt == request.time` / `updatedAt == request.time` on set/update
            clean[k] = serverTimestamp();
          } else {
            clean[k] = v;
          }
        }
        if (colName === 'members' || colName === 'coach_honors') {
          clean.updatedAt = serverTimestamp();
        }
        batch.set(doc(db, colName, row.id), clean, { merge: false });
        restored += 1;
      }
      await batch.commit();
    }
    return restored;
  };

  const m = await restoreCollection('members', payload.data.members || []);
  const a = await restoreCollection('attendance', payload.data.attendance || []);
  const h = await restoreCollection('coach_honors', payload.data.coach_honors || []);
  return { members: m, attendance: a, coach_honors: h };
}

// ============================================================================
// ADMIN-ONLY DELETE MANUAL / ADJUSTMENT ROW + IMMUTABLE AUDIT LOG
// ============================================================================

/**
 * Fetches immutable deletion audit logs strictly from Firestore server (newest first).
 * Admin-only per firestore.rules.
 */
export async function fetchAttendanceDeletionLogs(): Promise<AttendanceDeletionLog[]> {
  try {
    const docs = await paginateDocsFromServer<Omit<AttendanceDeletionLog, 'id'>>((cursor) =>
      cursor
        ? query(collection(db, 'attendance_audit_logs'), startAfter(cursor), limit(500))
        : query(collection(db, 'attendance_audit_logs'), limit(500))
    );
    const list: AttendanceDeletionLog[] = docs.map((d) => ({ id: d.id, ...d.data }));
    return list.sort((a, b) => {
      const ta = a.deletedAt?.toMillis?.() ?? 0;
      const tb = b.deletedAt?.toMillis?.() ?? 0;
      return tb - ta;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'attendance_audit_logs');
  }
}

/**
 * Admin-only atomic deletion of a manual card row or adjustment row ("Input manual, detail belum dilengkapi").
 * - STRICTLY REFUSES to delete real coach attendance rows (with coachEmail) or matched-honor rows.
 * - NEVER touches coach_honors.
 * - Recalculates members.sessionUsed from remaining rows in the same transaction.
 * - Writes an immutable audit log record to attendance_audit_logs (who, when, what row).
 * - Verifies deletion & log directly from Firestore server before returning.
 */
export async function deleteManualSessionCardEntry(input: {
  member: Member;
  existing: Attendance | null;
  isVirtualAdjustment: boolean;
  deletedByEmail: string;
  deletedByName: string;
  deletedByUid: string;
}): Promise<{ prevUsed: number; nextUsed: number; logId: string }> {
  const { member, existing, isVirtualAdjustment } = input;

  if (!isVirtualAdjustment && !existing) {
    throw new Error('Baris yang dipilih tidak bisa dihapus.');
  }

  if (!isVirtualAdjustment && existing) {
    if (isMatchedHonorRow(existing) || (existing.coachEmail || '').trim().length > 0 || !isDeletableManualRow(existing)) {
      throw new Error(
        'Baris absensi pelatih atau hasil pencocokan honor tidak boleh dihapus dari kartu siswa karena terhubung ke honor pelatih.'
      );
    }
  }

  const memberRef = doc(db, 'members', member.id);
  const memberAttDocs = await fetchMemberAttendanceDocsFromServer(member.id, true);
  const logId = `del_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  const logRef = doc(db, 'attendance_audit_logs', logId);
  const attRef = !isVirtualAdjustment && existing ? doc(db, 'attendance', existing.id) : null;

  const txResult = await runTransaction(db, async (tx) => {
    const [memberSnap, attSnap] = await Promise.all([
      tx.get(memberRef),
      attRef ? tx.get(attRef) : Promise.resolve(null),
    ]);

    if (!memberSnap.exists()) {
      throw new Error('Data siswa tidak ditemukan di server.');
    }

    const memberData = { id: memberSnap.id, ...(memberSnap.data() as Omit<Member, 'id'>) };
    const quota = Math.max(0, Number(memberData.sessionQuota) || 0);
    const prevSummary = computeMemberSessionSummary(memberData, memberAttDocs);
    const prevUsed = prevSummary.usedCount;

    let nextUsed = prevUsed;
    let rowKind: AttendanceDeletionLog['rowKind'] = 'manual';
    let deletedDocId = 'virtual_adjustment';
    let sessionDate = '';
    let sessionSlot = '';
    let coachName = 'Belum dilengkapi';
    let notes = ADJUSTMENT_MARKER;
    let programLevel: ProgramLevel = memberData.programLevel;

    if (isVirtualAdjustment) {
      if (prevSummary.virtualAdjustmentCount <= 0) {
        throw new Error('Baris penyesuaian sudah tidak tersedia. Muat ulang halaman lalu coba lagi.');
      }
      rowKind = 'virtual_adjustment';
      const actualTotal = prevSummary.realCount + prevSummary.adjustmentDocsCount;
      nextUsed = Math.max(actualTotal, prevUsed - 1);
      if (quota > 0) {
        tx.update(memberRef, {
          sessionUsed: nextUsed,
          updatedAt: serverTimestamp(),
        });
      }
    } else if (attRef && existing) {
      if (!attSnap || !attSnap.exists()) {
        throw new Error('Catatan baris ini sudah tidak ada di server. Muat ulang halaman.');
      }
      const liveAtt: Attendance = { id: attSnap.id, ...(attSnap.data() as Omit<Attendance, 'id'>) };
      if (isMatchedHonorRow(liveAtt) || (liveAtt.coachEmail || '').trim().length > 0 || !isDeletableManualRow(liveAtt)) {
        throw new Error(
          'Baris ini terhubung ke absensi atau honor pelatih sehingga tidak boleh dihapus dari kartu siswa.'
        );
      }

      rowKind = isAdjustmentRow(liveAtt) ? 'adjustment' : 'manual';
      deletedDocId = liveAtt.id;
      sessionDate = clampStr(liveAtt.sessionDate || '', 20);
      sessionSlot = clampStr(liveAtt.sessionSlot || '', 20);
      coachName = clampStr(liveAtt.coachName || 'Pelatih', 80);
      notes = clampStr(liveAtt.notes || (rowKind === 'adjustment' ? ADJUSTMENT_MARKER : 'manual'), 250);
      programLevel = liveAtt.programLevel || memberData.programLevel;

      const remainingDocs = memberAttDocs.filter((d) => d.id !== liveAtt.id);
      const nextSummaryNoLegacy = computeMemberSessionSummary(
        { ...memberData, sessionUsed: 0 },
        remainingDocs
      );
      const nextActualTotal = nextSummaryNoLegacy.realCount + nextSummaryNoLegacy.adjustmentDocsCount;

      if (rowKind === 'adjustment') {
        nextUsed = Math.max(nextActualTotal, prevSummary.storedUsed - 1);
      } else {
        // Preserve any unrelated legacy virtual gap while dropping this deleted manual row
        nextUsed = nextActualTotal + prevSummary.virtualAdjustmentCount;
      }

      tx.delete(attRef);
      if (quota > 0) {
        tx.update(memberRef, {
          sessionUsed: nextUsed,
          updatedAt: serverTimestamp(),
        });
      }
    }

    tx.set(logRef, {
      action: 'delete_manual_row' as const,
      memberId: memberData.id,
      memberCode: clampStr(sanitizeMemberCode(memberData.memberCode || member.memberCode), 32),
      memberName: clampStr(memberData.fullName || member.fullName, 100),
      programLevel,
      deletedDocId: clampStr(deletedDocId, 160),
      rowKind,
      sessionDate,
      sessionSlot,
      coachName,
      notes,
      deletedByEmail: clampStr((input.deletedByEmail || '').trim().toLowerCase(), 160),
      deletedByName: clampStr((input.deletedByName || '').trim() || 'Admin', 100),
      deletedByUid: clampStr((input.deletedByUid || '').trim(), 128),
      prevUsed: Math.max(0, Math.min(1000, prevUsed)),
      nextUsed: Math.max(0, Math.min(1000, nextUsed)),
      sessionQuota: Math.max(0, Math.min(1000, quota)),
      deletedAt: serverTimestamp(),
    });

    return { prevUsed, nextUsed };
  });

  // Always confirm directly from Firestore SERVER before returning success!
  const [verifyAtt, verifyMember, verifyLog] = await Promise.all([
    attRef ? getDocFromServer(attRef) : Promise.resolve(null),
    getDocFromServer(memberRef),
    getDocFromServer(logRef),
  ]);

  if (attRef && verifyAtt && verifyAtt.exists()) {
    throw new Error('Gagal menghapus, baris masih tercatat di server. Coba lagi.');
  }
  if (!verifyMember.exists() || !verifyLog.exists()) {
    throw new Error('Gagal mengonfirmasi penghapusan di server. Muat ulang halaman untuk memeriksa.');
  }

  return {
    prevUsed: txResult.prevUsed,
    nextUsed: txResult.nextUsed,
    logId,
  };
}

export async function fetchAuditResolvedSessions(): Promise<AuditResolvedSession[]> {
  try {
    const q = query(collection(db, 'audit_resolved_sessions'), limit(500));
    const snap = await getDocs(q);
    const items: AuditResolvedSession[] = [];
    for (const d of snap.docs) {
      items.push({ id: d.id, ...(d.data() as Omit<AuditResolvedSession, 'id'>) });
    }
    return items.sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'audit_resolved_sessions');
    return [];
  }
}

/**
 * Admin-only: mark an audit session group as resolved without creating any honor record.
 */
export async function markAuditSessionResolved(input: {
  sessionKey: string;
  sessionDate: string;
  sessionSlot: SessionSlot;
  programLevel: ProgramLevel;
  coachKey: string;
  coachName: string;
  memberCount: number;
  memberNames: string[];
  resolvedByEmail: string;
  resolvedByName: string;
}): Promise<AuditResolvedSession> {
  const safeKey = input.sessionKey.slice(0, 128);
  const ref = doc(db, 'audit_resolved_sessions', safeKey);
  const payload = {
    sessionKey: safeKey,
    sessionDate: clampStr(input.sessionDate, 20),
    sessionSlot: input.sessionSlot,
    programLevel: input.programLevel,
    coachKey: clampStr(input.coachKey || 'tanpa_coach', 160),
    coachName: clampStr(input.coachName || 'Tanpa Coach', 100),
    memberCount: Math.max(0, Math.min(500, Math.round(input.memberCount || 0))),
    memberNames: clampStr(input.memberNames.join(', '), 400),
    resolvedByEmail: clampStr((input.resolvedByEmail || '').trim().toLowerCase(), 160),
    resolvedByName: clampStr((input.resolvedByName || '').trim() || 'Admin', 100),
    resolvedAt: serverTimestamp(),
  };
  try {
    await setDoc(ref, payload);
    return {
      id: safeKey,
      ...payload,
      resolvedAt: null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `audit_resolved_sessions/${safeKey}`);
    throw error;
  }
}

export async function unmarkAuditSessionResolved(sessionKey: string): Promise<void> {
  const safeKey = sessionKey.slice(0, 128);
  try {
    await deleteDoc(doc(db, 'audit_resolved_sessions', safeKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `audit_resolved_sessions/${safeKey}`);
    throw error;
  }
}
