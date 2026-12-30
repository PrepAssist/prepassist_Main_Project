"use client";

import { ReactNode, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { LayoutDashboard, Users, FileText, LogOut, BookOpen, ListChecks, Hash, Network, FolderCheck, Tag, PenTool, Layers, Database, Menu, X, HeadphonesIcon, CreditCard, BellRing, StickyNote, Coins, Mail, ShieldAlert } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { auth } from "@/lib/firebase";
import { signOut } from "firebase/auth";
import { recordAuthLog } from "@/lib/auth-logger";

export default function AdminLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() || "";
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const handleAdminSignOut = async () => {
     if (auth.currentUser) {
        recordAuthLog({
           userId: auth.currentUser.uid,
           email: auth.currentUser.email || '',
           fullName: auth.currentUser.displayName,
           action: 'logout',
           method: 'admin',
        });
     }
     await signOut(auth);
     router.push("/admin/login");
  };

  if (pathname === "/admin/login") {
     return <div className="h-full w-full">{children}</div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex font-sans antialiased selection:bg-indigo-500 selection:text-white">
      {/* Mobile Menu Backdrop */}
      {isMobileMenuOpen && (
        <div 
          onClick={() => setIsMobileMenuOpen(false)}
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-40 lg:hidden"
        />
      )}

      {/* Top Mobile Bar */}
      <div className="lg:hidden fixed top-0 left-0 right-0 h-16 bg-white border-b border-slate-200 z-50 px-4 flex items-center justify-between">
        <Image src="/1024x1024.png" unoptimized quality={100} alt="Logo" width={32} height={32} className="object-contain" priority />
        <button onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)} className="p-2 text-slate-600 hover:text-slate-900">
          {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      {/* Modern High-End Sidebar */}
      <aside className={`w-72 border-r border-slate-200 flex flex-col p-4 fixed left-0 top-0 h-full z-30 bg-white shadow-[10px_0_40px_rgba(0,0,0,0.05)] overflow-y-auto transition-transform duration-300 ease-in-out ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <div className="shrink-0 flex items-center gap-2 mb-10 px-2 mt-4 pb-6 border-b border-slate-100">
           <div className="bg-white p-2 rounded-xl w-full flex items-center justify-center border border-slate-100">
              <Image src="/1024x1024.png" unoptimized quality={100} alt="PrepAssist Logo" width={100} height={100} className="object-contain" priority />
           </div>
        </div>

        <nav className="flex-1 space-y-2 pb-8">
          {[
            { name: 'Dashboard Overview', icon: <LayoutDashboard className="w-5 h-5" />, href: '/admin' },
            { name: 'User Ecosystem', icon: <Users className="w-5 h-5 text-indigo-400" />, href: '/admin/users' },
            { name: 'Community Control', icon: <ShieldAlert className="w-5 h-5 text-orange-500" />, href: '/admin/community' },
            { name: 'Notes System', icon: <StickyNote className="w-5 h-5 text-amber-500" />, href: '/admin/notes-system' },
            { name: 'Global Financial Ledger', icon: <CreditCard className="w-5 h-5 text-emerald-500" />, href: '/admin/payments' },
            { name: 'Credits Deduct History & Analytics', icon: <Coins className="w-5 h-5 text-amber-500" />, href: '/admin/credits-history' },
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
            { name: 'Push Notifications', icon: <BellRing className="w-5 h-5 text-amber-400" />, href: '/admin/notifications' },
            { name: 'Email Templates Preview', icon: <Mail className="w-5 h-5 text-sky-500" />, href: '/admin/email-preview' },
            { name: 'Content Blog', icon: <FileText className="w-5 h-5 text-amber-400" />, href: '/admin/blog' },
            { name: 'Marketing Reels', icon: <Menu className="w-5 h-5 text-rose-500" />, href: '/admin/reels' },
            { name: 'User Auth Logs', icon: <FileText className="w-5 h-5 text-indigo-400" />, href: '/admin/logs' },
          ].map((item, i) => (
            <Link key={i} href={item.href} onClick={() => setIsMobileMenuOpen(false)} className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${pathname === item.href ? 'bg-indigo-50 text-indigo-600 border border-indigo-100 shadow-sm' : 'text-slate-500 hover:bg-slate-50 hover:text-indigo-600'}`}>
              {item.icon}
              <span className="font-bold text-sm tracking-wide">{item.name}</span>
            </Link>
          ))}
        </nav>

        <div className="mt-auto flex flex-col gap-2 border-t border-slate-100 pt-4 px-2">
          <Link href="/dashboard" className="px-4 py-3 text-indigo-400 hover:bg-indigo-500/10 rounded-xl flex gap-3 transition font-medium">
            <LayoutDashboard className="w-5 h-5" />
            <span>Student Dashboard</span>
          </Link>
          <button type="button" onClick={handleAdminSignOut} className="!justify-start px-4 py-3 text-red-400 hover:bg-red-500/10 rounded-xl cursor-pointer flex gap-3 transition w-full text-left">
            <LogOut className="w-5 h-5" />
            <span className="font-medium">Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 lg:ml-72 p-4 md:p-8 pt-24 lg:pt-8 relative overflow-x-hidden min-h-screen w-full flex flex-col max-w-[100vw]">
        <div className="absolute top-0 right-0 w-[600px] h-[600px] bg-indigo-500/5 blur-[120px] rounded-full pointer-events-none opacity-50" />
        <div className={pathname.startsWith('/admin/email-preview') ? "w-full -mx-0" : "max-w-7xl mx-auto w-full"}>
          {children}
        </div>
      </main>
    </div>
  );
}
