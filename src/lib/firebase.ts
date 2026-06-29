import { initializeApp, getApps, getApp } from "firebase/app";
import { getStorage } from "firebase/storage";
import { getFirestore } from "firebase/firestore";
import { getAuth, setPersistence, browserLocalPersistence } from "firebase/auth";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID
};

const isConfigValid = !!firebaseConfig.apiKey;
const activeConfig = isConfigValid ? firebaseConfig : { ...firebaseConfig, apiKey: "mock-api-key-for-build-safety" };

const app = !getApps().length ? initializeApp(activeConfig) : getApp();
const adminApp = !getApps().find(a => a.name === "admin") ? initializeApp(activeConfig, "admin") : getApp("admin");

// Firebase Auth for Identity management
export const auth = getAuth(app);
export const adminAuth = getAuth(adminApp);

// Ensure local persistence for the administrative app to prevent collisions
if (typeof window !== "undefined") {
  setPersistence(adminAuth, browserLocalPersistence);
}

// Firebase Storage specifically optimized for Cloud Notes Vault
export const storage = getStorage(app);

// Firestore specifically for Current Affairs Database Tables
export const db = getFirestore(app);
export const adminDb = getFirestore(adminApp);
