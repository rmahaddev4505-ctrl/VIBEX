import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';

export const PUBLIC_SHARED_APP_URL =
  'https://ais-pre-dljirxh2vn77rwfroxc3ms-604092859614.asia-southeast1.run.app';
export const DEFAULT_MAX_DEVICES = 1_000_000;
export const DEFAULT_MAX_PHONES = DEFAULT_MAX_DEVICES;
export const UNLIMITED_PASS_CODE = 'VIBEX-PUBLIC';
export const MAX_PASS_LABEL_LEN = 80;
export const MAX_DEVICE_LABEL_LEN = 80;

const DEVICE_ID_STORAGE_KEY = 'vibex_phone_device_id_v1';
const LOCAL_ACCESS_PASS_KEY = 'vibex_local_access_pass_v1';
const CUSTOM_PUBLIC_ORIGIN_KEY = 'vibex_custom_public_origin_v1';
const PASS_CODE_REGEX = /^[a-zA-Z0-9_-]{6,32}$/;
const ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export type PhonePlatform = 'android' | 'ios' | 'desktop';

export interface PhoneAccessPassRecord {
  code: string;
  ownerId: string;
  label: string;
  maxDevices: number;
  activeDevices: number;
  status: 'active' | 'paused';
  lastDeviceId: string;
  createdAt: number;
  updatedAt: number;
}

export interface PhoneDeviceSlotRecord {
  deviceId: string;
  passCode: string;
  userId: string;
  deviceLabel: string;
  platform: PhonePlatform;
  installedAsPwa: boolean;
  offlineReady: boolean;
  slotNumber: number;
  createdAt: number;
  updatedAt: number;
}

export interface LocalAccessActivation {
  passCode: string;
  deviceId: string;
  slotNumber?: number;
  activatedAt: number;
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

export function sanitizePassCode(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  if (PASS_CODE_REGEX.test(cleaned)) return cleaned;
  return UNLIMITED_PASS_CODE;
}

export function generatePassCode(prefix = 'VIBEX'): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    const idx =
      typeof crypto !== 'undefined' && crypto.getRandomValues
        ? crypto.getRandomValues(new Uint32Array(1))[0] % alphabet.length
        : Math.floor(Math.random() * alphabet.length);
    suffix += alphabet[idx];
  }
  return sanitizePassCode(`${prefix}-${suffix}`);
}

export function clampMaxDevices(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_MAX_DEVICES;
  return Math.max(1, Math.min(DEFAULT_MAX_DEVICES, Math.floor(value)));
}

export function detectPhonePlatform(): PhonePlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    return 'ios';
  }
  if (/Android/i.test(ua)) {
    return 'android';
  }
  return 'desktop';
}

export function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Vibex Device';
  const ua = navigator.userAgent || '';
  const platform = detectPhonePlatform();
  const browser = /CriOS|Chrome/i.test(ua)
    ? 'Chrome'
    : /Safari/i.test(ua)
      ? 'Safari'
      : /Firefox/i.test(ua)
        ? 'Firefox'
        : 'Browser';

  const base =
    platform === 'ios'
      ? `iPhone · ${browser}`
      : platform === 'android'
        ? `Android Phone · ${browser}`
        : `Desktop · ${browser}`;
  return base.slice(0, MAX_DEVICE_LABEL_LEN);
}

export function getOrCreateLocalDeviceId(): string {
  if (typeof window === 'undefined') return 'phone-server-fallback';
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.length >= 6 && ID_REGEX.test(existing)) {
      return existing;
    }
    const randomPart =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    const nextId = `ph-${randomPart}`.slice(0, 64);
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, nextId);
    return nextId;
  } catch {
    return `ph-${Date.now().toString(36)}`;
  }
}

export function loadLocalAccessActivation(): LocalAccessActivation | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LOCAL_ACCESS_PASS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalAccessActivation>;
    if (typeof parsed.passCode === 'string' && typeof parsed.deviceId === 'string') {
      return {
        passCode: sanitizePassCode(parsed.passCode),
        deviceId: parsed.deviceId,
        slotNumber: typeof parsed.slotNumber === 'number' ? parsed.slotNumber : undefined,
        activatedAt: typeof parsed.activatedAt === 'number' ? parsed.activatedAt : Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveLocalAccessActivation(activation: LocalAccessActivation): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_ACCESS_PASS_KEY, JSON.stringify(activation));
  } catch {
    // ignore storage quota errors
  }
}

export function normalizePublicOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.origin.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function loadCustomPublicOrigin(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CUSTOM_PUBLIC_ORIGIN_KEY);
    return raw ? normalizePublicOrigin(raw) : null;
  } catch {
    return null;
  }
}

export function saveCustomPublicOrigin(raw: string | null): string | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!raw || !raw.trim()) {
      localStorage.removeItem(CUSTOM_PUBLIC_ORIGIN_KEY);
      return null;
    }
    const normalized = normalizePublicOrigin(raw);
    if (!normalized) return null;
    localStorage.setItem(CUSTOM_PUBLIC_ORIGIN_KEY, normalized);
    return normalized;
  } catch {
    return null;
  }
}

export function isLivePublicDeployment(): boolean {
  if (typeof window === 'undefined') return false;
  const { hostname } = window.location;
  return !(
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname.startsWith('ais-dev-') ||
    hostname.startsWith('ais-pre-')
  );
}

export function resolveAccessibleShareOrigin(): string {
  if (typeof window === 'undefined') return PUBLIC_SHARED_APP_URL;
  // If already deployed on Vercel or a custom public domain, automatically share this live origin
  if (isLivePublicDeployment()) {
    return window.location.origin;
  }
  const savedCustom = loadCustomPublicOrigin();
  if (savedCustom) {
    return savedCustom;
  }
  return PUBLIC_SHARED_APP_URL;
}

export function buildAccessiblePhoneUrl(
  passCode?: string | null,
  options?: { installPrompt?: boolean; offlineMode?: boolean; originOverride?: string }
): string {
  const baseOrigin = (options?.originOverride || resolveAccessibleShareOrigin()).replace(/\/+$/, '');
  const params = new URLSearchParams();
  if (passCode && passCode.trim().length >= 6) {
    params.set('access', sanitizePassCode(passCode));
  }
  if (options?.installPrompt !== false) {
    params.set('install', '1');
  }
  if (options?.offlineMode) {
    params.set('mode', 'offline');
  }
  const qs = params.toString();
  return qs ? `${baseOrigin}/?${qs}` : baseOrigin;
}

function mapPassDoc(id: string, data: Record<string, unknown>): PhoneAccessPassRecord {
  const now = Date.now();
  return {
    code: typeof data.code === 'string' ? data.code : id,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : '',
    label: typeof data.label === 'string' ? data.label : 'Vibex Open Public Access',
    maxDevices: clampMaxDevices(typeof data.maxDevices === 'number' ? data.maxDevices : DEFAULT_MAX_DEVICES),
    activeDevices:
      typeof data.activeDevices === 'number' && Number.isFinite(data.activeDevices)
        ? Math.max(0, Math.min(DEFAULT_MAX_DEVICES, Math.floor(data.activeDevices)))
        : 0,
    status: data.status === 'paused' ? 'paused' : 'active',
    lastDeviceId: typeof data.lastDeviceId === 'string' ? data.lastDeviceId : '',
    createdAt: toMillis(data.createdAt, now),
    updatedAt: toMillis(data.updatedAt, now),
  };
}

function mapDeviceDoc(id: string, data: Record<string, unknown>): PhoneDeviceSlotRecord {
  const now = Date.now();
  return {
    deviceId: typeof data.deviceId === 'string' ? data.deviceId : id,
    passCode: typeof data.passCode === 'string' ? data.passCode : '',
    userId: typeof data.userId === 'string' ? data.userId : '',
    deviceLabel: typeof data.deviceLabel === 'string' ? data.deviceLabel : 'Vibex Device',
    platform:
      data.platform === 'android' || data.platform === 'ios' || data.platform === 'desktop'
        ? data.platform
        : 'android',
    installedAsPwa: Boolean(data.installedAsPwa),
    offlineReady: Boolean(data.offlineReady),
    slotNumber:
      typeof data.slotNumber === 'number'
        ? Math.max(1, Math.min(DEFAULT_MAX_DEVICES, Math.floor(data.slotNumber)))
        : 1,
    createdAt: toMillis(data.createdAt, now),
    updatedAt: toMillis(data.updatedAt, now),
  };
}

export async function fetchOwnedAccessPasses(uid: string): Promise<PhoneAccessPassRecord[]> {
  const path = 'accessPasses';
  try {
    const q = query(collection(db, 'accessPasses'), where('ownerId', '==', uid), limit(10));
    const snap = await getDocs(q);
    const passes: PhoneAccessPassRecord[] = [];
    snap.forEach((d) => {
      passes.push(mapPassDoc(d.id, d.data() as Record<string, unknown>));
    });
    return passes.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAccessPassByCode(passCode: string): Promise<PhoneAccessPassRecord | null> {
  const safeCode = sanitizePassCode(passCode);
  const path = `accessPasses/${safeCode}`;
  try {
    const snap = await getDoc(doc(db, 'accessPasses', safeCode));
    if (!snap.exists()) return null;
    return mapPassDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createPhoneAccessPass(
  user: User,
  options?: { code?: string; label?: string; maxDevices?: number }
): Promise<PhoneAccessPassRecord> {
  const safeCode = options?.code ? sanitizePassCode(options.code) : generatePassCode('VIBEX');
  const safeLabel = (options?.label?.trim() || 'Vibex Open Public Access').slice(0, MAX_PASS_LABEL_LEN);
  const safeMax = clampMaxDevices(options?.maxDevices ?? DEFAULT_MAX_DEVICES);
  const path = `accessPasses/${safeCode}`;
  const ref = doc(db, 'accessPasses', safeCode);

  try {
    await setDoc(ref, {
      code: safeCode,
      ownerId: user.uid,
      label: safeLabel,
      maxDevices: safeMax,
      activeDevices: 0,
      status: 'active',
      lastDeviceId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = Date.now();
    return {
      code: safeCode,
      ownerId: user.uid,
      label: safeLabel,
      maxDevices: safeMax,
      activeDevices: 0,
      status: 'active',
      lastDeviceId: '',
      createdAt: now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAccessPassSettings(
  passCode: string,
  patch: Partial<{ label: string; maxDevices: number; status: 'active' | 'paused' }>
): Promise<void> {
  const safeCode = sanitizePassCode(passCode);
  const path = `accessPasses/${safeCode}`;
  const ref = doc(db, 'accessPasses', safeCode);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof patch.label === 'string' && patch.label.trim().length > 0) {
    payload.label = patch.label.trim().slice(0, MAX_PASS_LABEL_LEN);
  }
  if (typeof patch.maxDevices === 'number') {
    payload.maxDevices = clampMaxDevices(patch.maxDevices);
  }
  if (patch.status === 'active' || patch.status === 'paused') {
    payload.status = patch.status;
  }

  try {
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchPassDevices(passCode: string): Promise<PhoneDeviceSlotRecord[]> {
  const safeCode = sanitizePassCode(passCode);
  const path = `accessPasses/${safeCode}/devices`;
  try {
    const q = query(collection(db, 'accessPasses', safeCode, 'devices'), limit(100));
    const snap = await getDocs(q);
    const devices: PhoneDeviceSlotRecord[] = [];
    snap.forEach((d) => {
      devices.push(mapDeviceDoc(d.id, d.data() as Record<string, unknown>));
    });
    return devices.sort((a, b) => a.slotNumber - b.slotNumber);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function claimPhoneSlotAtomically(
  user: User,
  passCode: string,
  status: { installedAsPwa: boolean; offlineReady: boolean; deviceLabel?: string }
): Promise<{ device: PhoneDeviceSlotRecord; alreadyEnrolled: boolean }> {
  const safeCode = sanitizePassCode(passCode);
  const deviceId = getOrCreateLocalDeviceId();
  const deviceLabel = (status.deviceLabel || detectDeviceLabel()).slice(0, MAX_DEVICE_LABEL_LEN);
  const platform = detectPhonePlatform();

  const passRef = doc(db, 'accessPasses', safeCode);
  const deviceRef = doc(db, 'accessPasses', safeCode, 'devices', deviceId);
  const path = `accessPasses/${safeCode}/devices/${deviceId}`;

  try {
    const existingDeviceSnap = await getDoc(deviceRef);
    if (existingDeviceSnap.exists()) {
      await updateDoc(deviceRef, {
        deviceLabel,
        installedAsPwa: Boolean(status.installedAsPwa),
        offlineReady: Boolean(status.offlineReady),
        updatedAt: serverTimestamp(),
      });
      const existingData = mapDeviceDoc(
        existingDeviceSnap.id,
        existingDeviceSnap.data() as Record<string, unknown>
      );
      const updatedDevice: PhoneDeviceSlotRecord = {
        ...existingData,
        deviceLabel,
        installedAsPwa: Boolean(status.installedAsPwa),
        offlineReady: Boolean(status.offlineReady),
        updatedAt: Date.now(),
      };
      saveLocalAccessActivation({
        passCode: safeCode,
        deviceId,
        slotNumber: updatedDevice.slotNumber,
        activatedAt: Date.now(),
      });
      return { device: updatedDevice, alreadyEnrolled: true };
    }

    const passSnap = await getDoc(passRef);
    if (!passSnap.exists()) {
      throw new Error('This access link code was not found.');
    }
    const passData = mapPassDoc(passSnap.id, passSnap.data() as Record<string, unknown>);
    if (passData.status !== 'active') {
      throw new Error('New phone registrations for this access pass are currently paused.');
    }
    if (passData.activeDevices >= passData.maxDevices) {
      throw new Error(`All ${passData.maxDevices} phone seats on this access pass are already claimed.`);
    }

    const nextSlot = passData.activeDevices + 1;
    const batch = writeBatch(db);
    batch.set(deviceRef, {
      deviceId,
      passCode: safeCode,
      userId: user.uid,
      deviceLabel,
      platform,
      installedAsPwa: Boolean(status.installedAsPwa),
      offlineReady: Boolean(status.offlineReady),
      slotNumber: nextSlot,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(passRef, {
      activeDevices: nextSlot,
      lastDeviceId: deviceId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    const now = Date.now();
    const enrolled: PhoneDeviceSlotRecord = {
      deviceId,
      passCode: safeCode,
      userId: user.uid,
      deviceLabel,
      platform,
      installedAsPwa: Boolean(status.installedAsPwa),
      offlineReady: Boolean(status.offlineReady),
      slotNumber: nextSlot,
      createdAt: now,
      updatedAt: now,
    };
    saveLocalAccessActivation({
      passCode: safeCode,
      deviceId,
      slotNumber: nextSlot,
      activatedAt: now,
    });
    return { device: enrolled, alreadyEnrolled: false };
  } catch (error) {
    if (error instanceof Error && (error.message.includes('not found') || error.message.includes('paused') || error.message.includes('already claimed'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function revokePhoneSlot(
  passCode: string,
  deviceId: string,
  currentActiveDevices: number
): Promise<void> {
  const safeCode = sanitizePassCode(passCode);
  const path = `accessPasses/${safeCode}/devices/${deviceId}`;
  const passRef = doc(db, 'accessPasses', safeCode);
  const deviceRef = doc(db, 'accessPasses', safeCode, 'devices', deviceId);

  try {
    const batch = writeBatch(db);
    batch.delete(deviceRef);
    batch.update(passRef, {
      activeDevices: Math.max(0, Math.floor(currentActiveDevices) - 1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
