"use client";

import { ReactNode, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, usePathname } from "next/navigation";
import { adminAuth } from "@/lib/firebase";
import { useAdminAuth } from "@/lib/useAdminAuth";
import { LayoutDashboard, Users, FileText, Settings, LogOut, BookOpen, Share2, ListChecks, Hash, Network, FolderCheck, FileKey, Tag, PenTool, Layers, Database, Menu, X, Loader2, ShieldAlert } from "lucide-react";


export default function AdminLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() || "";
  const { user, loading, isAuthorized } = useAdminAuth();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const handleAdminSignOut = async () => {
     await adminAuth.signOut();
     router.push("/admin/login");
  };


  if (pathname === "/admin/login") {
     return <>{children}</>;
  }

  if (loading) {
     return (
        <div className="min-h-screen bg-[#020617] flex items-center justify-center">
           <Loader2 className="w-10 h-10 animate-spin text-indigo-500" />
        </div>
     );
  }

  if (!loading && !isAuthorized) {
     if (user) {
        return (
           <div className="min-h-screen bg-[#020617] flex flex-col items-center justify-center p-6 text-center">
              <ShieldAlert className="w-16 h-16 text-rose-500 mb-6 animate-pulse" />
              <h1 className="text-2xl font-black text-white mb-2">Access Denied</h1>
              <p className="text-slate-400 max-w-md mb-8">
                 Your identity (<strong>{user.email}</strong>) is authenticated but lacks administrative clearance for the PrepAssist Nexus.
              </p>
              <button 
                 onClick={handleAdminSignOut}
                 className="px-8 py-3 bg-white text-black font-bold rounded-xl hover:bg-slate-200 transition-all"
              >
                 Switch Account
              </button>
           </div>
        );
     }
     // No user at all, redirect to login
     router.replace("/admin/login");
     return null;
  }

  return (
    <div className="min-h-screen bg-background flex dark font-sans">
      
      {/* Mobile Header Controller */}
      <div className="lg:hidden fixed top-0 w-full glass bg-slate-900/80 backdrop-blur-xl border-b border-white/5 p-4 z-[90] flex items-center justify-between">
         <Image src="/logo.jpeg" alt="PrepAssist Logo" width={110} height={35} className="object-contain" priority />
         <button onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)} className="p-2 bg-white/5 border border-white/10 rounded-xl text-white">
            {isMobileMenuOpen ? <X className="w-6 h-6"/> : <Menu className="w-6 h-6"/>}
         </button>
      </div>

      {/* Mobile Dismissal Overlay */}
      {isMobileMenuOpen && (
         <div onClick={() => setIsMobileMenuOpen(false)} className="lg:hidden fixed inset-0 z-[95] bg-black/60 backdrop-blur-sm" />
      )}

      {/* Sidebar rigidly enforcing absolute click priorities */}
      <aside className={`w-72 border-r border-white/5 glass flex flex-col p-4 fixed left-0 top-0 h-full z-[100] bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 shadow-[20px_0_50px_rgba(0,0,0,0.5)] overflow-y-auto custom-scrollbar transition-transform duration-300 ease-in-out ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <div className="shrink-0 flex items-center gap-2 mb-10 px-2 mt-4 pb-6 border-b border-white/5">
           <div className="bg-white p-2 rounded-xl shadow-[0_0_20px_rgba(255,255,255,0.1)] hover:scale-105 transition-transform duration-300 w-full flex items-center justify-center">
              <Image src="/logo.jpeg" quality={100} alt="PrepAssist Logo" width={140} height={45} className="object-contain" priority />
           </div>
        </div>
        
        <nav className="flex-1 space-y-2 pb-8">
          {[
            { name: 'Dashboard Overview', icon: <LayoutDashboard className="w-5 h-5" />, href: '/admin' },
            { name: 'User Ecosystem', icon: <Users className="w-5 h-5 text-indigo-400" />, href: '/admin/users' },
            { name: 'Hashtag Ontology', icon: <Hash className="w-5 h-5" />, href: '/admin/tags' },
            { name: 'Notes Staging Triage', icon: <FolderCheck className="w-5 h-5" />, href: '/admin/notes' },
            { name: 'X-Ray Matrix Library', icon: <Database className="w-5 h-5 text-sky-400" />, href: '/admin/xray-library' },
            { name: 'Curriculum Maps', icon: <Network className="w-5 h-5" />, href: '/admin/maps' },
            { name: 'Current Affairs Bank', icon: <BookOpen className="w-5 h-5" />, href: '/admin/current-affairs' },
            { name: 'Question Bank DB', icon: <ListChecks className="w-5 h-5" />, href: '/admin/question-bank' },
            { name: 'Mains Answer Bank DB', icon: <PenTool className="w-5 h-5 text-fuchsia-400" />, href: '/admin/mains-bank' },
            { name: 'Flash Cards Config', icon: <Layers className="w-5 h-5 text-emerald-400" />, href: '/admin/flashcards' },
            { name: 'Promotional Matrix', icon: <Tag className="w-5 h-5" />, href: '/admin/promocodes' },
            { name: 'Push Notifications', icon: <span className="relative flex"><span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-30"></span><span className="relative inline-flex"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg></span></span>, href: '/admin/notifications' },
            { name: 'System Logs', icon: <FileText className="w-5 h-5" />, href: '#' },
          ].map((item, i) => (
            <Link key={i} href={item.href} className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${pathname === item.href ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/20 shadow-[inset_0_0_20px_rgba(99,102,241,0.2)]' : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'}`}>
              {item.icon}
              <span className="font-bold text-sm tracking-wide">{item.name}</span>
            </Link>
          ))}
        </nav>
        
        <div className="mt-auto flex flex-col gap-2 border-t border-white/5 pt-4 px-2">
          <Link href="/dashboard" className="px-4 py-3 text-indigo-400 hover:bg-indigo-500/10 rounded-xl flex gap-3 transition font-medium">
            <LayoutDashboard className="w-5 h-5" />
            <span>Student Dashboard</span>
          </Link>
          <div onClick={handleAdminSignOut} className="px-4 py-3 text-red-400 hover:bg-red-500/10 rounded-xl cursor-pointer flex gap-3 transition">
            <LogOut className="w-5 h-5" />
            <span className="font-medium">Sign Out</span>
          </div>
        </div>
      </aside>

      {/* Main Content Area natively spaced from Sidebar bounds */}
      <main className="flex-1 lg:ml-72 p-4 md:p-8 pt-24 lg:pt-8 relative overflow-x-hidden min-h-screen w-full flex flex-col max-w-[100vw]">
        {/* Decorative background glow */}
        <div className="absolute top-0 right-0 w-[600px] h-[600px] bg-primary/10 blur-[120px] rounded-full pointer-events-none opacity-50" />
        <div className="relative z-10 max-w-7xl mx-auto">
          {children}
        </div>
      </main>
    </div>
  );
}
