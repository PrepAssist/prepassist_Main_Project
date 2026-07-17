"use client";

import { ReactNode, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { LayoutDashboard, Users, FileText, Settings, LogOut, BookOpen, Share2, ListChecks, Hash, Network, FolderCheck, FileKey, Tag, PenTool, Layers, Database, Menu, X, HeadphonesIcon, CreditCard } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

export default function AdminLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() || "";
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const handleAdminSignOut = async () => {
     const { auth } = await import("@/lib/firebase");
     const { signOut } = await import("firebase/auth");
     await signOut(auth);
     router.push("/admin/login");
  };

  if (pathname === "/admin/login") {
     return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-slate-50 flex font-sans">
      
      {/* Mobile Header Controller */}
      <div className="lg:hidden fixed top-0 w-full glass bg-white/80 backdrop-blur-xl border-b border-slate-200 p-4 z-\[90\] flex items-center justify-between">
         <Image src="/1024x1024.png" unoptimized alt="PrepAssist Logo" width={60} height={60} className="object-contain" priority />
         <button onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)} className="p-2 bg-slate-100 border border-slate-200 rounded-xl text-slate-600">
            {isMobileMenuOpen ? <X className="w-6 h-6"/> : <Menu className="w-6 h-6"/>}
         </button>
      </div>

      {/* Mobile Dismissal Overlay */}
      {isMobileMenuOpen && (
         <div onClick={() => setIsMobileMenuOpen(false)} className="lg:hidden fixed inset-0 z-[95] bg-slate-900/20 backdrop-blur-sm" />
      )}

      {/* Sidebar rigidly enforcing absolute click priorities */}
      <aside className={`w-72 border-r border-slate-200 glass flex flex-col p-4 fixed left-0 top-0 h-full z-[100] bg-white shadow-[10px_0_40px_rgba(0,0,0,0.05)] overflow-y-auto custom-scrollbar transition-transform duration-300 ease-in-out ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <div className="shrink-0 flex items-center gap-2 mb-10 px-2 mt-4 pb-6 border-b border-slate-100">
            <div className="bg-white p-2 rounded-xl shadow-\[0_0_20px_rgba(0,0,0,0.05)\] hover:scale-105 transition-transform duration-300 w-full flex items-center justify-center border border-slate-100">
               <Image src="/1024x1024.png" unoptimized quality={100} alt="PrepAssist Logo" width={100} height={100} className="object-contain" priority />
            </div>
         </div>
        
        <nav className="flex-1 space-y-2 pb-8">
          {[
            { name: 'Dashboard Overview', icon: <LayoutDashboard className="w-5 h-5" />, href: '/admin' },
            { name: 'User Ecosystem', icon: <Users className="w-5 h-5 text-indigo-400" />, href: '/admin/users' },
            { name: 'Global Financial Ledger', icon: <CreditCard className="w-5 h-5 text-emerald-500" />, href: '/admin/payments' },
            { name: 'Support Requests', icon: <HeadphonesIcon className="w-5 h-5 text-rose-400" />, href: '/admin/support' },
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
            { name: 'Content Blog', icon: <FileText className="w-5 h-5 text-amber-400" />, href: '/admin/blog' },
            { name: 'System Logs', icon: <FileText className="w-5 h-5" />, href: '#' },
          ].map((item, i) => (
            <Link key={i} href={item.href} className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${pathname === item.href ? 'bg-indigo-50 text-indigo-600 border border-indigo-100 shadow-sm' : 'text-slate-500 hover:bg-slate-50 hover:text-indigo-600'}`}>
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
