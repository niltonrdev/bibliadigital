import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from "firebase/firestore";

export const FIREBASE_NOT_CONFIGURED_MESSAGE =
  "Não foi possível salvar agora. O Firebase ainda não está configurado.";

export class FirebaseNotConfiguredError extends Error {
  constructor() {
    super(FIREBASE_NOT_CONFIGURED_MESSAGE);
    this.name = "FirebaseNotConfiguredError";
  }
}

let db: Firestore | null = null;
let initFailed = false;

export function getFirebaseConfig() {
  return {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  };
}

export function isFirebaseConfigured(): boolean {
  const config = getFirebaseConfig();
  return Boolean(
    config.apiKey &&
      config.authDomain &&
      config.projectId &&
      config.storageBucket &&
      config.messagingSenderId &&
      config.appId,
  );
}

export function initFirestoreWithPersistence(app: FirebaseApp): Firestore {
  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    try {
      return initializeFirestore(app, {
        localCache: memoryLocalCache(),
      });
    } catch {
      return getFirestore(app);
    }
  }
}

function getFirebaseApp(): FirebaseApp | null {
  if (!isFirebaseConfigured()) return null;
  if (getApps().length > 0) return getApp();
  return initializeApp(getFirebaseConfig());
}

export function getDb(): Firestore | null {
  if (db) return db;
  if (initFailed || !isFirebaseConfigured()) return null;
  try {
    const app = getFirebaseApp();
    if (!app) return null;
    db = initFirestoreWithPersistence(app);
    return db;
  } catch {
    initFailed = true;
    db = null;
    return null;
  }
}

export function resetFirebase() {
  db = null;
  initFailed = false;
}
