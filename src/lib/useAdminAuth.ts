"use client";

import { useEffect, useState } from "react";
import { adminAuth, adminDb } from "./firebase";
import { onAuthStateChanged, User, setPersistence, browserLocalPersistence } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { isAdminEmail } from "./rbac";

export function useAdminAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAuthorized, setIsAuthorized] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const initialize = async () => {
        try {
            // Re-enforce persistence on initialization to ensure the second app instance 
            // properly attaches to its scoped indexedDB session.
            if (typeof window !== "undefined") {
                await setPersistence(adminAuth, browserLocalPersistence);
            }
        } catch(e) {
            console.error("[AdminAuth] Persistence Reinforcement Failed:", e);
        }

        const unsubscribe = onAuthStateChanged(adminAuth, async (currentUser) => {
            if (!isMounted) return;
            
            console.log("[AdminAuth] State Event:", currentUser?.email || "No User");
            
            if (currentUser) {
                setUser(currentUser);
                const staticCheck = isAdminEmail(currentUser.email);
                
                try {
                    const userDoc = await getDoc(doc(adminDb, "users", currentUser.uid));
                    const hasRole = userDoc.exists() && userDoc.data().role === "admin";
                    
                    if (isMounted) setIsAuthorized(staticCheck || hasRole);
                } catch (e) {
                    if (isMounted) setIsAuthorized(staticCheck);
                }
            } else {
                if (isMounted) {
                    setUser(null);
                    setIsAuthorized(false);
                }
            }
            if (isMounted) setLoading(false);
        });

        return unsubscribe;
    };

    const unsubPromise = initialize();

    return () => {
        isMounted = false;
        unsubPromise.then(unsub => unsub && unsub());
    };
  }, []);

  return { user, loading, isAuthorized };
}
