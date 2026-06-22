"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { auth, db } from "@/lib/firebase";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { Loader2 } from "lucide-react";
import { isAdminEmail } from "@/lib/rbac";

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() || "";
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);

  // Normalize pathname by removing trailing slash if it exists
  const normalizedPathname = pathname.endsWith('/') && pathname.length > 1 ? pathname.slice(0, -1) : pathname;

  // The explicitly public pages that completely bypass Authentication locking rules natively.
  const publicRoutes = ["/", "/login", "/admin/login", "/pricing", "/privacy", "/terms"];

  useEffect(() => {
    const isAdminPath = pathname.startsWith("/admin");
    
    // Completely delegate Administrative route protection to the dedicated AdminLayout 
    // to prevent session collision between student (auth) and admin (adminAuth) instances.
    if (isAdminPath) {
        setIsAuthenticated(true); 
        return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
       if (user) {
          const email = user.email;
          let userIsAdmin = isAdminEmail(email);

          // Structural Segregation check for Admin paths
          if (isAdminPath && !userIsAdmin && pathname !== "/admin/login") {
             try {
                const userDoc = await getDoc(doc(db, "users", user.uid));
                if (userDoc.exists() && userDoc.data()?.role === "admin") {
                   userIsAdmin = true;
                }
             } catch (e) {
                console.error("Firebase Role Check failed on guard payload");
             }

             if (!userIsAdmin) {
                router.push("/admin/login");
                return;
             }
          }
          
          if (pathname === "/admin/login" && userIsAdmin) {
             router.push("/admin");
             return;
          }
          
          setIsAuthenticated(true);
       } else {
          setIsAuthenticated(false);
          if (!publicRoutes.includes(normalizedPathname)) {
             if (isAdminPath) {
                router.push("/admin/login");
             } else {
                router.push("/login");
             }
          }
       }
    });

    return () => unsubscribe();
  }, [pathname, router]);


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
