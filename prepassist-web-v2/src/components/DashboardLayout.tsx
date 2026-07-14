"use client";

import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { useState, useEffect } from "react";
import { LayoutDashboard, FileText, Target, Activity, Settings, User, LogOut, ChevronDown, PenTool, Globe, Cloud, ListChecks, BookOpen, CreditCard, Zap, Network, Bell, FolderUp, Database, HardDrive, Bot, BrainCircuit, ScanText, CalendarDays, Menu, ShieldAlert, GraduationCap } from "lucide-react";
import { useAuth } from "@/lib/useAuth";
import { auth, db } from "@/lib/firebase";
import { signOut } from "firebase/auth";
import { doc, onSnapshot, collection, getDocs, query, orderBy, limit } from "firebase/firestore";
import { fetchUserProfile } from "@/lib/credits";
import { fetchCloudNotes, formatBytes } from "@/lib/cloud_notes";
import { Engagespot } from "@engagespot/react-component";
import SupportWidget from "./SupportWidget";
import ReferralWidget from "./ReferralWidget";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
   const pathname = usePathname() || "";
   const router = useRouter();
   const { user, loading: authLoading } = useAuth();
   const userId = user?.uid;

   const [isMenuOpen, setIsMenuOpen] = useState(false);
   const [userEmail, setUserEmail] = useState<string | null>(null);
   const [userName, setUserName] = useState<string | null>(null);
   const [creditBalance, setCreditBalance] = useState<number | null>(null);
   const [dataVolumeBytes, setDataVolumeBytes] = useState<number>(0);
   const [unreadCount, setUnreadCount] = useState<number>(0);
   const [userTier, setUserTier] = useState<string>("free");
   const [userRole, setUserRole] = useState<string>("student");

   useEffect(() => {
     if (authLoading || !user) return;

     const initialize = async () => {
        try {
           setUserEmail(user.email || null);
           setUserName(user.displayName || user.email?.split('@')[0] || 'Explorer');

           // Ensure native Firebase Profile is strictly initialized with Free Credits if new
           const cachedRef = typeof window !== 'undefined' ? localStorage.getItem('referralPayload') : null;
           await fetchUserProfile(user.uid, user.email || undefined, cachedRef);
           if (cachedRef && typeof window !== 'undefined') localStorage.removeItem('referralPayload');

           // Fetch Vault Storage Native Weight
           try {
              const vaultNodes = await fetchCloudNotes(user.uid);
              const nativeWeight = vaultNodes.reduce((acc, curr) => acc + (curr.fileSizeBytes || 102400), 0);
              setDataVolumeBytes(nativeWeight);
           } catch(e) {}

           // Bind Real-Time Ledger listener directly updating UI on deduction mathematically
           const unsub = onSnapshot(doc(db, "users", user.uid), (docSnap) => {
              if (docSnap.exists()) {
                 const data = docSnap.data();
                 setCreditBalance(data.credits);
                 if (data.tier) setUserTier(data.tier); if (data.role) setUserRole(data.role);
              }
           });
           
           return () => unsub();
        } catch (err: any) {
           console.error("Dashboard Init Fault:", err);
        }
     };

     initialize();

     // Notification Global Synchronization Array (Now using Firestore)
     const syncNotifications = async () => {
        try {
           const q = query(collection(db, "notifications"), orderBy("createdAt", "desc"), limit(20));
           const snap = await getDocs(q);
           const data = snap.docs.map(d => ({ id: d.id }));
           
           if (data) {
              const readArr = JSON.parse(localStorage.getItem('prepassist_read_notifs') || '[]');
              const unread = data.filter((n: { id: string }) => !readArr.includes(n.id)).length;
              setUnreadCount(unread);
           }
        } catch(e) {}
     };

     syncNotifications();
     window.addEventListener('dashboard_notifs_read', syncNotifications);
     
     return () => {
        window.removeEventListener('dashboard_notifs_read', syncNotifications);
     };
   }, [user, authLoading]);
 // Performance Upgrade: Removed pathname dependency protecting Firestore arrays cleanly.

  const handleSignOut = async () => {
     await signOut(auth);
     router.push("/");
  };

  const publicRoutes = ["/", "/login", "/pricing", "/privacy-policy", "/terms", "/support", "/services", "/services/aiforupscpreparation", "/services/upscaiapp", "/services/aiupscpreparationplatform", "/services/upscmainanswerevaluationai", "/services/pdftoquizgeneratorupsc", "/services/upscnotesmakerai", "/services/aiupsctestseries", "/services/upscaianswerwritingpractice", "/services/upsccurrentaffairsaitool", "/services/prepassistupscapp", "/services/upscmainsanswercheckeronline", "/services/aistudyappforupscaspirants", "/services/bestaiappforupsc2025", "/services/bestaitoolforupscpreparation", "/services/upscpreparationappwithai", "/services/aivstraditionalupsccoaching", "/services/freeaitoolforupscnotes", "/services/upscaimocktestplatform", "/services/bestappforupscmainswritingpractice", "/services/upscstudyappwithcurrentaffairs", "/services/aipoweredupsccoachingalternative", "/services/upscappwithpdfquizmaker", "/services/prepassistvsunacademyai"];
  const normalizedPathname = pathname.endsWith('/') && pathname.length > 1 ? pathname.slice(0, -1) : pathname;
  if (publicRoutes.includes(normalizedPathname) || normalizedPathname.startsWith("/blog") || normalizedPathname.startsWith("/404") || normalizedPathname.startsWith("/not-found") || pathname.startsWith("/admin")) {
     return <>{children}</>;
  }

  const NavLink = ({ href, icon: Icon, label }: any) => {
     const isActive = pathname === href;
     return (
       <Link href={href} className={`flex items-center gap-3 px-4 py-3 rounded-xl font-bold text-sm transition-all ${isActive ? 'bg-indigo-500 text-white shadow-[0_0_20px_rgba(99,102,241,0.3)]' : 'text-white/50 hover:text-white hover:bg-white/5'}`}>
         <Icon className="w-5 h-5" /> {label}
       </Link>
     );
  };

  const ExpandableNavLink = ({ icon: Icon, label, defaultExpanded = false, subLinks }: any) => {
     const [isExpanded, setIsExpanded] = useState(defaultExpanded);
     const isChildActive = subLinks.some((sl: any) => pathname.startsWith(sl.href));
     
     return (
       <div className="flex flex-col">
          <button onClick={() => setIsExpanded(!isExpanded)} className={`!flex !items-center !justify-between px-4 py-3 rounded-xl font-bold text-sm transition-all w-full !text-left ${isChildActive ? 'text-indigo-400' : 'text-white/50 hover:text-white hover:bg-white/5'}`}>
            <div className="flex items-center gap-3">
              <Icon className="w-5 h-5" /> {label}
            </div>
            <ChevronDown className={`w-4 h-4 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
          </button>
          
          <div className={`overflow-hidden transition-all duration-300 ease-in-out ${isExpanded ? "max-h-96 mt-1 opacity-100" : "max-h-0 opacity-0"}`}>
            <div className="pl-6 pr-2 py-2 flex flex-col gap-1 border-l-2 border-white/5 ml-6">
               {subLinks.map((link: any, idx: number) => {
                  const isActive = pathname === link.href;
                  return (
                    <Link key={idx} href={link.href} className={`block px-4 py-2 rounded-lg text-xs font-bold transition-all ${isActive ? 'bg-indigo-500/20 text-indigo-300' : 'text-white/40 hover:text-white hover:bg-white/5'}`}>
                      {link.label}
                    </Link>
                  )
               })}
            </div>
          </div>
       </div>
     );
  };

  return (
    <div className="min-h-screen bg-white flex">
      {/* Sidebar Navigation Matrix */}
      <aside className="fixed left-0 top-0 h-screen w-72 bg-[#020617] flex flex-col z-50 shadow-[20px_0_50px_rgba(0,0,0,0.5)] border-r border-white/5">
        <div className="h-24 flex items-center px-8 border-b border-white/5 bg-transparent shrink-0">
           <Link href="/dashboard" className="flex items-center justify-center bg-white px-3 py-1.5 rounded-xl hover:scale-105 transition-all duration-300 w-36 h-10 shadow-sm border border-white/10 overflow-hidden">
             <Image src="/logo.jpeg" quality={100} alt="PrepAssist Branding" width={110} height={32} className="object-contain max-h-full max-w-full" priority/>
           </Link>
        </div>
        
        <div className="flex-1 overflow-y-auto py-8 px-6 space-y-1 custom-scrollbar">
           <div className="text-[10px] font-black uppercase tracking-[0.2em] text-white/30 px-4 mb-4 mt-2">Core Ecosystem</div>
           <NavLink href="/dashboard" icon={LayoutDashboard} label="Dashboard Hub" />
           <NavLink href="/courses" icon={GraduationCap} label="Courses" />
           <NavLink href="/calendar" icon={CalendarDays} label="Study Calendar" />
           <NavLink href="/ai-mentor" icon={Bot} label="AI Mentor" />
           <NavLink href="/account/billing" icon={CreditCard} label="Billing & Plans" />
           <NavLink href="/quiz" icon={FileText} label="PDF Extraction" />
           <ExpandableNavLink 
             icon={ScanText} 
             label="X-Ray Reading" 
             defaultExpanded={pathname.startsWith('/xray-reader')}
             subLinks={[
               { href: '/xray-reader/polity', label: 'Polity Agent' },
               { href: '/xray-reader/history', label: 'History Agent' },
               { href: '/xray-reader/economy', label: 'Economy Agent' },
               { href: '/xray-reader/geography', label: 'Geography Agent' },
               { href: '/xray-reader/environment', label: 'Environment Agent' },
               { href: '/xray-reader/science', label: 'Science Agent' },
             ]}
           />
           <NavLink href="/ai-prelims" icon={Target} label="AI Prelims Array" />
           <NavLink href="/progress" icon={Activity} label="Progress Analytics" />

           <div className="text-[10px] font-black uppercase tracking-[0.2em] text-white/30 px-4 mb-4 mt-10 pt-4 border-t border-white/5">Advanced Subsystems</div>
           <NavLink href="/mains-bank" icon={PenTool} label="Mains Answer Bank" />
           <NavLink href="/evaluate" icon={PenTool} label="Mains Evaluation" />
           <NavLink href="/daily-news" icon={Globe} label="Current Affairs" />
           <NavLink href="/question-bank" icon={ListChecks} label="Question Bank" />
           <NavLink href="/saved-articles" icon={Globe} label="Saved Articles" />
           <NavLink href="/raw-notes" icon={FolderUp} label="Raw Notes" />
           <NavLink href="/rag-notes" icon={Cloud} label="RAG Notes AI" />
           <NavLink href="/mindmaps" icon={Network} label="AI Mindmaps" />
           <NavLink href="/notes-tracker" icon={BookOpen} label="Notes Tracker" />
           <NavLink href="/cloud-vault" icon={Database} label="Cloud Data Vault" />
           
           <div className="pt-4 pb-4">
              <Link href="/account/billing" className="w-full flex items-center justify-center gap-2 px-4 py-3.5 rounded-2xl bg-indigo-500/20 backdrop-blur-md shadow-[0_0_20px_rgba(99,102,241,0.2)] border border-indigo-400/30 group hover:bg-indigo-500/30 transition-all">
                 <BrainCircuit className="w-4 h-4 text-indigo-400" />
                 <span className="font-black text-[10px] uppercase tracking-widest text-indigo-300">UPSC Pro Active</span>
              </Link>
           </div>
        </div>
        
        <div className="p-8 border-t border-white/5 bg-transparent">
           <div className="text-[10px] uppercase font-black tracking-widest text-white/20 text-center">
              PrepAssist Cloud Network
           </div>
        </div>
      </aside>

      {/* Main Execution Content Layer */}
      <main className="flex-1 ml-72 flex flex-col min-h-screen relative overflow-x-hidden text-white selection:bg-indigo-500/30">
         {/* Top Glass Header */}
         <header className="sticky top-0 h-24 bg-white/80 backdrop-blur-xl z-40 px-12 flex items-center justify-between">
            <div className="flex items-center gap-6">
               <button className="p-2.5 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors">
                  <Menu className="w-5 h-5 text-slate-600" />
               </button>
               <span className="text-[10px] font-black uppercase tracking-[0.3em] text-slate-400">
                  Dashboard
               </span>
            </div>
            <div className="flex items-center gap-5">
               {/* Realtime Engagespot Global Notification Hub */}
               {process.env.NEXT_PUBLIC_ENGAGESPOT_API_KEY ? (
                  <div className="relative p-1.5 bg-white/5 hover:bg-white/10 rounded-full transition-colors border border-white/5 cursor-pointer shadow-inner z-[100] flex items-center justify-center">
                     <Engagespot 
                        apiKey={process.env.NEXT_PUBLIC_ENGAGESPOT_API_KEY} 
                        userId={userEmail || "anonymous"}
                        theme={{
                           colors: {
                              brandingPrimary: "#6366f1", // Indigo 500
                           }
                        }}
                     />
                  </div>
               ) : (
                  <Link href="/account/notifications" className="relative p-2.5 bg-white/5 hover:bg-white/10 rounded-full transition-colors border border-white/5 cursor-pointer shadow-inner">
                     <Bell className={`w-5 h-5 ${unreadCount > 0 ? 'text-white' : 'text-white/40'}`} />
                     {unreadCount > 0 && (
                        <span className="absolute -top-1 -right-1 flex h-5 w-5">
                           <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                           <span className="relative shadow-xl shadow-rose-500/50 inline-flex rounded-full h-5 w-5 bg-rose-500 border-2 border-[#020617] text-[9px] font-black items-center justify-center text-white z-10">{unreadCount > 9 ? '9+' : unreadCount}</span>
                        </span>
                     )}
                  </Link>
               )}

               {/* Realtime Credit Rendering Link */}
               <Link href="/account/billing" className="flex items-center gap-2 bg-[#F97316] px-5 py-2.5 rounded-full hover:bg-[#EA580C] transition-all shadow-[0_10px_20px_rgba(249,115,22,0.2)]">
                  <Zap className="w-4 h-4 text-white fill-white" />
                  <span className="text-xs font-black text-white tracking-wider">
                     {creditBalance !== null ? `${creditBalance} Cr` : 'Syncing...'}
                  </span>
               </Link>

               {/* Cloud Vault Volume Tracking Link */}
               <Link href="/cloud-vault" className="flex items-center gap-2 bg-[#059669] px-5 py-2.5 rounded-full hover:bg-[#047857] transition-all shadow-[0_10px_20px_rgba(5,150,105,0.2)]">
                  <HardDrive className="w-4 h-4 text-white" />
                  <span className="text-xs font-black text-white tracking-wider">
                     {formatBytes(dataVolumeBytes)}
                  </span>
               </Link>

               {/* Account Management Dropdown */}
               <div className="relative">
                  <button 
                    onClick={() => setIsMenuOpen(!isMenuOpen)} 
                    className="w-10 h-10 rounded-xl bg-indigo-500 flex items-center justify-center font-black text-white shadow-lg hover:scale-105 transition-transform"
                  >
                     {userName ? userName.charAt(0).toUpperCase() : 'U'}
                  </button>
               </div>

               {isMenuOpen && (
                 <>
                   <div className="fixed inset-0 z-40 cursor-default" onClick={() => setIsMenuOpen(false)} />
                   <div className="absolute right-0 top-full mt-2 w-72 bg-[#0a0f1c] border border-white/10 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.8)] z-50 overflow-hidden backdrop-blur-3xl animate-in fade-in slide-in-from-top-4 duration-200">
                      <div className="p-5 border-b border-white/10 bg-gradient-to-br from-indigo-500/10 to-transparent">
                         <p className="text-xs font-black uppercase tracking-widest text-indigo-400 mb-1 flex items-center gap-2"><User className="w-3 h-3"/> Identity Token</p>
                         <p className="text-sm font-bold text-white/90 truncate">{userEmail || "Secure Session Active"}</p>
                      </div>
                      
                      {/* Active RAG Referral Generation Core */}
                      <ReferralWidget userId={userId || null} />
                      
                      <div className="p-2 space-y-1">
                         <Link href="/account/settings" onClick={() => setIsMenuOpen(false)} className="w-full text-left px-4 py-3 text-sm font-semibold text-white/70 hover:text-white hover:bg-white/5 rounded-xl transition-colors flex items-center gap-3 group">
                            <User className="w-4 h-4 text-sky-400 group-hover:scale-110 transition-transform" /> Account Settings
                         </Link>
                         <Link href="/account/payments" onClick={() => setIsMenuOpen(false)} className="w-full text-left px-4 py-3 text-sm font-semibold text-white/70 hover:text-white hover:bg-white/5 rounded-xl transition-colors flex items-center gap-3 group">
                            <CreditCard className="w-4 h-4 text-amber-400 group-hover:scale-110 transition-transform duration-300" /> Payments Made
                         </Link>
                         {userRole === "admin" && (
                            <Link href="/admin" onClick={() => setIsMenuOpen(false)} className="w-full text-left px-4 py-3 text-sm font-bold text-indigo-400 hover:text-indigo-300 hover:bg-indigo-500/10 rounded-xl transition-colors flex items-center gap-3 group">
                               <ShieldAlert className="w-4 h-4 group-hover:scale-110 transition-transform" /> Admin Console
                            </Link>
                         )}
                         <div className="h-px bg-white/10 my-2 mx-4 rounded-full"></div>
                         <button onClick={handleSignOut} className="w-full text-left px-4 py-3 text-sm font-bold text-rose-400 hover:text-rose-500 hover:bg-rose-500/10 rounded-xl transition-colors flex items-center gap-3 group">
                            <LogOut className="w-4 h-4 group-hover:-translate-x-1 transition-transform" /> Terminate Auth Session
                         </button>
                      </div>
                   </div>
                 </>
               )}
            </div>
         </header>

         {/* Internal Payload Engine */}
         <div className="flex-1 relative mt-0">
            {children}
         </div>

         <SupportWidget />
      </main>
    </div>
  );
}
