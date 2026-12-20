import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase.ts';
import { OperationType, handleFirestoreError } from '../lib/firebaseErrors.ts';
import type { SocialPostItem } from '../lib/types.ts';
import { sanitizeUrl, summarizeSocial, tsToIso } from './firestoreHelpers.ts';

const COL = 'socialMediaPosts';

function mapPost(id: string, d: Record<string, unknown>): SocialPostItem {
  return {
    id,
    platform: (d.platform as SocialPostItem['platform']) || 'Instagram',
    customPlatform: d.customPlatform ? String(d.customPlatform) : undefined,
    title: String(d.title || ''),
    caption: String(d.caption || ''),
    contentType: String(d.contentType || 'Post'),
    scheduledDate: String(d.scheduledDate || ''),
    scheduledTime: String(d.scheduledTime || '12:00'),
    status: (d.status as SocialPostItem['status']) || 'idea',
    publishedUrl: d.publishedUrl ? String(d.publishedUrl) : undefined,
    notes: d.notes ? String(d.notes) : undefined,
    publishedAt: d.publishedAt ? tsToIso(d.publishedAt) : undefined,
  };
}

export async function listSocialPosts(uid: string): Promise<{
  items: SocialPostItem[];
  summary: ReturnType<typeof summarizeSocial>;
}> {
  try {
    const snap = await getDocs(query(collection(db, COL), where('userId', '==', uid), limit(300)));
    const items = snap.docs
      .map((d) => mapPost(d.id, d.data()))
      .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate) || a.scheduledTime.localeCompare(b.scheduledTime));
    return { items, summary: summarizeSocial(items) };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, COL, auth.currentUser);
  }
}

export async function createSocialPost(input: Omit<SocialPostItem, 'id' | 'publishedAt'>): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  try {
    const safeUrl = sanitizeUrl(input.publishedUrl);
    const ref = await addDoc(collection(db, COL), {
      userId: user.uid,
      platform: input.platform,
      customPlatform: (input.customPlatform || '').trim().slice(0, 40),
      title: input.title.trim().slice(0, 140),
      caption: input.caption.trim().slice(0, 2000),
      contentType: input.contentType.trim().slice(0, 50),
      scheduledDate: input.scheduledDate,
      scheduledTime: input.scheduledTime,
      status: input.status,
      publishedUrl: safeUrl || '',
      notes: (input.notes || '').trim().slice(0, 500),
      publishedAt: input.status === 'published' ? serverTimestamp() : null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, COL, user);
  }
}

export async function updateSocialPost(id: string, patch: Partial<Omit<SocialPostItem, 'id'>>) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  try {
    const payload: Record<string, unknown> = { ...patch, updatedAt: serverTimestamp() };
    if (patch.publishedUrl !== undefined) {
      payload.publishedUrl = sanitizeUrl(patch.publishedUrl) || '';
    }
    if (patch.status === 'published') {
      payload.publishedAt = serverTimestamp();
    }
    await updateDoc(doc(db, COL, id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${COL}/${id}`, user);
  }
}

export async function deleteSocialPost(id: string) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  try {
    await deleteDoc(doc(db, COL, id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${COL}/${id}`, user);
  }
}
