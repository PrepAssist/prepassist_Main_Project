"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Loader2 } from "lucide-react";
import { isAdminEmail } from "@/lib/rbac";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() || "";
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);

  // The explicitly public pages that completely bypass Authentication locking rules natively.
  const publicRoutes = ["/", "/login", "/admin/login", "/pricing"];

  useEffect(() => {
    const strictAuthCheck = async () => {
       try {
          // Robust Session Recovery natively for Web & Mobile
          const { data, error } = await supabase.auth.getSession();
          let session = data?.session;

          // If getSession is null, try refreshing once to be absolutely sure before lockout
          if (!session) {
             const { data: refreshData } = await supabase.auth.refreshSession();
             session = refreshData?.session;
          }
          
          if (session) {
             const email = session.user?.email;
             let userIsAdmin = isAdminEmail(email);

             if (pathname.startsWith("/admin") && !userIsAdmin && pathname !== "/admin/login") {
                try {
                   const userDoc = await getDoc(doc(db, "users", session.user.id));
                   if (userDoc.exists() && userDoc.data()?.role === "admin") {
                      userIsAdmin = true;
                   }
                } catch (e) {}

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
             // Final Verification: Only logout if we are absolutely sure there is no local token
             setIsAuthenticated(false);
             if (!publicRoutes.includes(pathname)) {
                if (pathname.startsWith("/admin")) {
                   router.push("/admin/login");
                } else {
                   router.push("/login");
                }
             }
          }
       } catch (err) {
          console.error("Auth Guard Error Payload", err);
          setIsAuthenticated(false);
          if (!publicRoutes.includes(pathname)) router.push("/login");
       }
    };

    strictAuthCheck();

    const { data: authData } = supabase.auth.onAuthStateChange(async (_event: any, session: any) => {
       if (session) {
          const email = session.user?.email;
          let userIsAdmin = isAdminEmail(email);

          if (pathname.startsWith("/admin") && !userIsAdmin && pathname !== "/admin/login") {
             try {
                const userDoc = await getDoc(doc(db, "users", session.user.id));
                if (userDoc.exists() && userDoc.data()?.role === "admin") {
                   userIsAdmin = true;
                }
             } catch (e) {}

             if (!userIsAdmin) {
                router.push("/admin/login");
                return;
             }
          }
          // Allowing Admins to access both portals natively without lockout

          setIsAuthenticated(true);
       } else {
          setIsAuthenticated(false);
          if (!publicRoutes.includes(pathname)) {
             if (pathname.startsWith("/admin")) {
                router.push("/admin/login");
             } else {
                router.push("/login");
             }
          }
       }
    });

    return () => {
        if (authData?.subscription) {
            authData.subscription.unsubscribe();
        }
    };
  }, [pathname, router]);

  // Pass-through explicitly if route is inherently public natively (Landing Page / Login Page)
  if (publicRoutes.includes(pathname)) {
      return <>{children}</>;
  }

  // Awaiting validation sequence securely. Prevents DOM-flash exposing locked features.
  // We explicitly show the Loader when auth is missing or redirecting, to prevent Next.js Router destruction by null returns.
  if (isAuthenticated === null || (!isAuthenticated && !publicRoutes.includes(pathname))) {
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
