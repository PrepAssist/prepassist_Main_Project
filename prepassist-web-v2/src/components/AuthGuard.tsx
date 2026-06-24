"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { Loader2 } from "lucide-react";
import { isAdminEmail } from "@/lib/rbac";
import { doc, getDoc } from "firebase/firestore";
import { db, auth, adminAuth, adminDb } from "@/lib/firebase";
import { onAuthStateChanged, User } from "firebase/auth";

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() || "";
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [adminUser, setAdminUser] = useState<User | null>(null);
  const [authResolved, setAuthResolved] = useState(false);
  const [adminAuthResolved, setAdminAuthResolved] = useState(false);

  // Normalize pathname by removing trailing slash if it exists
  const normalizedPathname = pathname.endsWith('/') && pathname.length > 1 ? pathname.slice(0, -1) : pathname;

  // The explicitly public pages that completely bypass Authentication locking rules natively.
  const publicRoutes = ["/", "/login", "/admin/login", "/pricing", "/privacy", "/terms", "/support"];

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (u) => {
       setUser(u);
       setAuthResolved(true);
    });
    const unsubAdmin = onAuthStateChanged(adminAuth, (u) => {
       setAdminUser(u);
       setAdminAuthResolved(true);
    });
    return () => { unsubAuth(); unsubAdmin(); };
  }, []);

  useEffect(() => {
    if (!authResolved || !adminAuthResolved) return;

    const checkAccess = async () => {
      const isPublic = publicRoutes.includes(normalizedPathname);
      const isAdminRoute = pathname.startsWith("/admin");

      if (isAdminRoute) {
        if (pathname === "/admin/login") {
           if (adminUser) {
              router.push("/admin");
              setIsAuthenticated(true);
           }
           return;
        }

        if (adminUser) {
           let userIsAdmin = isAdminEmail(adminUser.email);
           if (!userIsAdmin) {
             try {
                const userDoc = await getDoc(doc(adminDb, "users", adminUser.uid));
                if (userDoc.exists() && userDoc.data()?.role === "admin") {
                  userIsAdmin = true;
                }
             } catch (e) {}
           }
           
           if (!userIsAdmin) {
             router.push("/admin/login");
             setIsAuthenticated(false);
           } else {
             setIsAuthenticated(true);
           }
        } else {
           if (!isPublic) {
             router.push("/admin/login");
             setIsAuthenticated(false);
           }
        }
      } else {
        // Non-admin route
        if (user) {
           setIsAuthenticated(true);
        } else {
           if (!isPublic) {
             router.push("/login");
             setIsAuthenticated(false);
           }
        }
      }
    };

    checkAccess();
  }, [pathname, user, adminUser, authResolved, adminAuthResolved, router]);

  // Pass-through explicitly if route is inherently public natively (Landing Page / Login Page)
  if (publicRoutes.includes(normalizedPathname)) {
      return <>{children}</>;
  }

  // Awaiting validation sequence securely. Prevents DOM-flash exposing locked features.
  // We explicitly show the Loader when auth is missing or redirecting, to prevent Next.js Router destruction by null returns.
  if (isAuthenticated === null || (!isAuthenticated && !publicRoutes.includes(normalizedPathname))) {
      return (
         <div className="min-h-screen bg-[#020617] flex flex-col justify-center items-center">
            <Loader2 className="w-12 h-12 text-indigo-500 animate-spin mb-4" />
            <div className="text-white/40 text-[10px] font-black uppercase tracking-widest">Validating Ecosystem Connection...</div>
         </div>
      );
  }

  // Active Authenticated State Execution Map
  return <>{children}</>;
}
