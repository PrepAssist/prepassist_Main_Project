"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { Loader2 } from "lucide-react";
import { isAdminEmail } from "@/lib/rbac";
import { doc, getDoc } from "firebase/firestore";
import { db, auth } from "@/lib/firebase";
import { onAuthStateChanged, User } from "firebase/auth";

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() || "";
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [authResolved, setAuthResolved] = useState(false);

  const normalizedPathname = pathname.endsWith('/') && pathname.length > 1 ? pathname.slice(0, -1) : pathname;
  const isAdminRoute = pathname.startsWith("/admin");

  const publicRoutes = ["/", "/login", "/admin/login", "/pricing", "/privacy-policy", "/terms", "/support", "/delete-account", "/payment-success", "/payment-failed", "/services", "/services/explain-upsc-topics-with-ai", "/services/ncert-explanation-app-for-upsc", "/services/ai-explanation-for-ncert", "/services/upsc-topic-deep-explanation-ai", "/services/upsc-concept-explanation-app", "/services/ai-powered-upsc-study-platform", "/services/ai-mentor-for-civil-services", "/services/personalised-ai-tutor-upsc", "/services/ai-based-upsc-coaching-app", "/services/subject-wise-ai-mentor-upsc", "/services/ai-for-environment-upsc", "/services/ai-for-geography-upsc", "/services/ai-for-economy-upsc", "/services/ai-for-history-upsc-preparation", "/services/ai-for-polity-preparation-upsc", "/services/upsc-ai-assistant", "/services/ai-tutor-for-upsc", "/services/ai-upsc-study-tool", "/services/ai-for-upsc-preparation", "/services/upsc-ai-app", "/services/ai-upsc-preparation-platform", "/services/upsc-mains-answer-evaluation-ai", "/services/pdf-to-quiz-generator-upsc", "/services/upsc-notes-maker-ai", "/services/ai-upsc-test-series", "/services/upsc-ai-answer-writing-practice", "/services/upsc-current-affairs-ai-tool", "/services/prepassist-upsc-app", "/services/upsc-mains-answer-checker-online", "/services/ai-study-app-for-upsc-aspirants", "/services/best-ai-app-for-upsc-2025", "/services/best-ai-tool-for-upsc-preparation", "/services/upsc-preparation-app-with-ai", "/services/ai-vs-traditional-upsc-coaching", "/services/free-ai-tool-for-upsc-notes", "/services/upsc-ai-mock-test-platform", "/services/best-app-for-upsc-mains-writing-practice", "/services/upsc-study-app-with-current-affairs", "/services/ai-powered-upsc-coaching-alternative", "/services/upsc-app-with-pdf-quiz-maker", "/services/prepassist-vs-unacademy-ai"];

  const isPublicRoute = (path: string) => {
    return (
      publicRoutes.includes(path) ||
      path.startsWith("/services") ||
      path.startsWith("/blog") ||
      path.startsWith("/auth/action") ||
      path.startsWith("/404") ||
      path.startsWith("/not-found")
    );
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
       setUser(u);
       setAuthResolved(true);
    });
    // Handle back-button from external sites (Razorpay payment links).
    // bfcache freezes React state — pageshow fires on restore.
    // auth.currentUser is always synchronously available so we resolve instantly.
    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        const currentUser = auth.currentUser;
        setUser(currentUser);
        setAuthResolved(true);
        setIsAuthenticated(currentUser ? true : null);
      }
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      unsub();
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, []);

  useEffect(() => {
    if (!authResolved) return;

    const checkAccess = async () => {
      const isPublic = isPublicRoute(normalizedPathname);

      if (isAdminRoute) {
        if (pathname === "/admin/login") {
           setIsAuthenticated(true);
           return;
        }
        if (!user) {
           router.push("/admin/login");
           setIsAuthenticated(false);
           return;
        }
        let userIsAdmin = isAdminEmail(user.email);
        if (!userIsAdmin) {
          try {
             const userDoc = await getDoc(doc(db, "users", user.uid));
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
        if (user) {
           const isAdmin = isAdminEmail(user.email);
           const isPhoneAuthenticated = !!user.phoneNumber || user.providerData.some((p: any) => p.providerId === 'phone');
           const isGoogleProvider = user.providerData.some((p: any) => p.providerId === 'google.com');
           const hasEmail = !!user.email;
           // If user has an email, it MUST be verified unless admin.
           // Merely possessing a phone number does not bypass unverified email requirement.
           const hasVerifiedIdentity = isAdmin || (hasEmail ? user.emailVerified : isPhoneAuthenticated);

           if (!hasVerifiedIdentity && !isPublic && !normalizedPathname.startsWith("/verify-email") && !normalizedPathname.startsWith("/auth/action")) {
               router.push("/verify-email");
               setIsAuthenticated(false);
           } else if (!isAdmin && !isPublic && isGoogleProvider && !user.phoneNumber) {
               // Enforce mandatory phone number capture & verification for Google signups
               try {
                 const userDoc = await getDoc(doc(db, "users", user.uid));
                 const storedPhone = userDoc.exists() ? String(userDoc.data()?.phoneNumber || "").replace(/\D/g, "") : "";
                 if (!userDoc.exists() || storedPhone.length < 10) {
                   router.push("/login");
                   setIsAuthenticated(false);
                   return;
                 }
               } catch (e) {
                 router.push("/login");
                 setIsAuthenticated(false);
                 return;
               }
               setIsAuthenticated(true);
           } else {
               setIsAuthenticated(true);
           }
        } else if (!isPublic) {
           router.push("/login");
           setIsAuthenticated(false);
        } else {
           setIsAuthenticated(true);
        }
      }
    };

    checkAccess();
  }, [pathname, user, authResolved, router]);

  // Allow unauthenticated access to public routes immediately without layout flash / CLS
  if (isPublicRoute(normalizedPathname)) {
    return <>{children}</>;
  }

  // Prevent DOM leak: when !isAuthenticated (null or false during redirects), render loading/redirecting spinner
  if (!isAuthenticated) {
      return (
         <div className="min-h-screen bg-[#020617] flex flex-col justify-center items-center">
            <Loader2 className="w-12 h-12 text-indigo-500 animate-spin mb-4" />
            <div className="text-white/40 text-[10px] font-black uppercase tracking-widest">Validating Ecosystem Connection...</div>
         </div>
      );
  }

  return <>{children}</>;
}
