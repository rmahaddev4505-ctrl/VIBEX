import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { ChatMessage, ChatSession, ChatStyle, EngineMode, KnowledgeDocument } from '../types';
import { chunkDocumentText } from './localRagEngine';

// Blueprint-synchronized constraints (matches firebase-blueprint.json & firestore.rules verbatim)
const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const MAX_ID_LEN = 128;
const MAX_DISPLAY_NAME_LEN = 100;
const MAX_EMAIL_LEN = 200;
const MAX_PHOTO_URL_LEN = 500;
const MAX_SESSION_TITLE_LEN = 120;
const MAX_MESSAGES_PER_SESSION = 80;
const MAX_MESSAGE_CONTENT_LEN = 12000;
const MAX_RAG_TITLE_LEN = 140;
const MAX_RAG_CATEGORY_LEN = 60;
const MAX_RAG_CONTENT_LEN = 16000;

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, MAX_ID_LEN);
  if (cleaned.length >= 1 && ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}-${Date.now()}`.slice(0, MAX_ID_LEN);
}

function toMillis(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof value === 'object' && 'toMillis' in value) {
    try {
      return (value as Timestamp).toMillis();
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export interface UserCloudPreferences {
  preferredEngine: EngineMode;
  preferredStyle: ChatStyle;
}

export async function ensureAndLoadUserProfile(
  user: User,
  defaults: UserCloudPreferences
): Promise<UserCloudPreferences> {
  const uid = sanitizeId(user.uid, 'user');
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const snap = await getDoc(ref);
    const displayName = (user.displayName || 'Vibex User').slice(0, MAX_DISPLAY_NAME_LEN);
    const email = (user.email || 'user@vibex.local').slice(0, MAX_EMAIL_LEN);
    const photoURL = (user.photoURL || '').slice(0, MAX_PHOTO_URL_LEN);

    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        displayName,
        email,
        photoURL,
        preferredEngine: defaults.preferredEngine,
        preferredStyle: defaults.preferredStyle,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return defaults;
    }

    const data = snap.data() as Partial<UserCloudPreferences>;
    const preferredEngine: EngineMode =
      data.preferredEngine === 'local-offline' || data.preferredEngine === 'gemini-4-hydrogen'
        ? data.preferredEngine
        : defaults.preferredEngine;
    const preferredStyle: ChatStyle =
      data.preferredStyle === 'hyper-focus' || data.preferredStyle === 'casual'
        ? data.preferredStyle
        : defaults.preferredStyle;

    return { preferredEngine, preferredStyle };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserCloudPreferences(
  user: User,
  prefs: UserCloudPreferences
): Promise<void> {
  const uid = sanitizeId(user.uid, 'user');
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    await updateDoc(ref, {
      displayName: (user.displayName || 'Vibex User').slice(0, MAX_DISPLAY_NAME_LEN),
      email: (user.email || 'user@vibex.local').slice(0, MAX_EMAIL_LEN),
      photoURL: (user.photoURL || '').slice(0, MAX_PHOTO_URL_LEN),
      preferredEngine: prefs.preferredEngine,
      preferredStyle: prefs.preferredStyle,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchUserCloudSessions(uid: string): Promise<ChatSession[]> {
  const safeUid = sanitizeId(uid, 'user');
  const path = `users/${safeUid}/sessions`;
  try {
    const q = query(
      collection(db, 'users', safeUid, 'sessions'),
      where('ownerId', '==', safeUid),
      limit(30)
    );
    const snap = await getDocs(q);
    const sessions: ChatSession[] = [];

    snap.forEach((docSnap) => {
      const data = docSnap.data();
      const rawMessages = Array.isArray(data.messages) ? data.messages : [];
      const messages: ChatMessage[] = rawMessages
        .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
        .map((m, idx) => ({
          id: typeof m.id === 'string' ? m.id : `m-${idx}`,
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: typeof m.content === 'string' ? m.content : '',
          timestamp: typeof m.timestamp === 'number' ? m.timestamp : Date.now(),
          ...(m.engineUsed === 'local-offline' || m.engineUsed === 'gemini-4-hydrogen'
            ? { engineUsed: m.engineUsed }
            : {}),
          ...(typeof m.modelLabel === 'string' ? { modelLabel: m.modelLabel } : {}),
        }));

      const now = Date.now();
      sessions.push({
        id: typeof data.id === 'string' ? data.id : docSnap.id,
        title: typeof data.title === 'string' ? data.title : 'Synced Session',
        createdAt: toMillis(data.createdAt, now),
        updatedAt: toMillis(data.updatedAt, now),
        messages,
      });
    });

    return sessions.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertCloudSession(uid: string, session: ChatSession): Promise<void> {
  const safeUid = sanitizeId(uid, 'user');
  const safeSessionId = sanitizeId(session.id, 'sess');
  const path = `users/${safeUid}/sessions/${safeSessionId}`;
  const ref = doc(db, 'users', safeUid, 'sessions', safeSessionId);

  // Defensive blueprint-compliant message compaction (native maps, bounded sizes, no base64 blobs)
  const sanitizedMessages = session.messages
    .filter((m) => !m.isError && m.content.trim().length > 0)
    .slice(-MAX_MESSAGES_PER_SESSION)
    .map((m) => {
      const base: Record<string, unknown> = {
        id: sanitizeId(m.id, 'msg'),
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content.slice(0, MAX_MESSAGE_CONTENT_LEN),
        timestamp: Math.floor(Number.isFinite(m.timestamp) ? m.timestamp : Date.now()),
      };
      if (m.engineUsed === 'local-offline' || m.engineUsed === 'gemini-4-hydrogen') {
        base.engineUsed = m.engineUsed;
      }
      if (typeof m.modelLabel === 'string' && m.modelLabel.trim().length > 0) {
        base.modelLabel = m.modelLabel.slice(0, 80);
      }
      return base;
    });

  const safeTitle = (session.title.trim() || 'Quantum Session').slice(0, MAX_SESSION_TITLE_LEN);
  const safeCount = Math.min(500, Math.max(0, sanitizedMessages.length));

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        id: safeSessionId,
        ownerId: safeUid,
        title: safeTitle,
        messageCount: safeCount,
        messages: sanitizedMessages,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: safeTitle,
        messageCount: safeCount,
        messages: sanitizedMessages,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudSession(uid: string, sessionId: string): Promise<void> {
  const safeUid = sanitizeId(uid, 'user');
  const safeSessionId = sanitizeId(sessionId, 'sess');
  const path = `users/${safeUid}/sessions/${safeSessionId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'sessions', safeSessionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchUserCloudRagDocs(uid: string): Promise<KnowledgeDocument[]> {
  const safeUid = sanitizeId(uid, 'user');
  const path = `users/${safeUid}/ragDocs`;
  try {
    const q = query(
      collection(db, 'users', safeUid, 'ragDocs'),
      where('ownerId', '==', safeUid),
      limit(30)
    );
    const snap = await getDocs(q);
    const docs: KnowledgeDocument[] = [];
    const now = Date.now();

    snap.forEach((docSnap) => {
      const data = docSnap.data();
      const content = typeof data.content === 'string' ? data.content : '';
      docs.push({
        id: typeof data.id === 'string' ? data.id : docSnap.id,
        title: typeof data.title === 'string' ? data.title : 'Synced Note',
        category: typeof data.category === 'string' ? data.category : 'General',
        content,
        chunks: chunkDocumentText(content, 460, 80),
        createdAt: toMillis(data.createdAt, now),
        updatedAt: toMillis(data.updatedAt, now),
        builtIn: false,
      });
    });

    return docs.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertCloudRagDoc(uid: string, ragDoc: KnowledgeDocument): Promise<void> {
  const safeUid = sanitizeId(uid, 'user');
  const safeDocId = sanitizeId(ragDoc.id, 'rag');
  const path = `users/${safeUid}/ragDocs/${safeDocId}`;
  const ref = doc(db, 'users', safeUid, 'ragDocs', safeDocId);

  const safeTitle = (ragDoc.title.trim() || 'Offline Note').slice(0, MAX_RAG_TITLE_LEN);
  const safeCategory = (ragDoc.category.trim() || 'General').slice(0, MAX_RAG_CATEGORY_LEN);
  const safeContent = (ragDoc.content.trim() || ' ').slice(0, MAX_RAG_CONTENT_LEN);

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        id: safeDocId,
        ownerId: safeUid,
        title: safeTitle,
        category: safeCategory,
        content: safeContent,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: safeTitle,
        category: safeCategory,
        content: safeContent,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudRagDoc(uid: string, docId: string): Promise<void> {
  const safeUid = sanitizeId(uid, 'user');
  const safeDocId = sanitizeId(docId, 'rag');
  const path = `users/${safeUid}/ragDocs/${safeDocId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'ragDocs', safeDocId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
