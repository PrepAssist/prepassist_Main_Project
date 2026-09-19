"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Users, X, Database, Shield, ShieldAlert, CreditCard, Save, Settings, Search, Clock, FileText, ExternalLink, Copy, Check, Trash2, AlertTriangle } from "lucide-react";
import { db } from "@/lib/firebase";
import { collection, getDocs, doc, updateDoc } from "firebase/firestore";
import Link from "next/link";

interface PrepUserModel {
   id: string;
   email: string;
   fullName?: string;
   phoneNumber?: string;
   credits: number;
   role?: "admin" | "user" | "banned";
   tier?: "free" | "pro" | "ultimate";
   hasCloudNotes?: boolean;
   createdAt?: any;
   lastSignInTime?: any;
}

function parseTimestamp(val: any): Date | null {
   if (!val) return null;
   if (typeof val === 'string' || typeof val === 'number') {
      const d = new Date(val);
      return isNaN(d.getTime()) ? null : d;
   }
   if (typeof val === 'object') {
      if (typeof val._seconds === 'number') {
         return new Date(val._seconds * 1000);
      }
      if (typeof val.seconds === 'number') {
         return new Date(val.seconds * 1000);
      }
      if (typeof val.toDate === 'function') {
         try {
            const d = val.toDate();
            return isNaN(d.getTime()) ? null : d;
         } catch (_) {}
      }
      if (val instanceof Date && !isNaN(val.getTime())) {
         return val;
      }
   }
   return null;
}

export default function UserManagementCMS() {
   const [users, setUsers] = useState<PrepUserModel[]>([]);
   const [isLoading, setIsLoading] = useState(true);
   const [editingUser, setEditingUser] = useState<PrepUserModel | null>(null);

   const [tempCredits, setTempCredits] = useState<number>(0);
   const [tempRole, setTempRole] = useState<"admin" | "user" | "banned">("user");
   const [tempTier, setTempTier] = useState<"free" | "pro" | "ultimate">("free");
   const [tempCloudNotes, setTempCloudNotes] = useState<boolean>(false);
   const [tempAdminNote, setTempAdminNote] = useState<string>("");
   const [isSaving, setIsSaving] = useState<boolean>(false);
   const [searchQuery, setSearchQuery] = useState("");
   const [copiedUserId, setCopiedUserId] = useState<string | null>(null);

   // User Deletion States
   const [deletingUser, setDeletingUser] = useState<PrepUserModel | null>(null);
   const [deleteConfirmationInput, setDeleteConfirmationInput] = useState("");
   const [isDeleting, setIsDeleting] = useState(false);
   const [deleteError, setDeleteError] = useState<string | null>(null);

   const handleDeleteUser = async () => {
      if (!deletingUser) return;
      const expectedText = (deletingUser.email || deletingUser.id).trim().toLowerCase();
      if (deleteConfirmationInput.trim().toLowerCase() !== expectedText) {
         setDeleteError("Confirmation input does not match the target user email or ID.");
         return;
      }

      setIsDeleting(true);
      setDeleteError(null);

      try {
         const res = await fetch("/api/admin/users", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
               userId: deletingUser.id,
               email: deletingUser.email,
            }),
         });

         const data = await res.json();
         if (!res.ok || !data.success) {
            throw new Error(data.error || "Failed to purge user from database.");
         }

         // Remove user from local state immediately
         setUsers((prev) => prev.filter((u) => u.id !== deletingUser.id));
         setDeletingUser(null);
         setDeleteConfirmationInput("");
      } catch (err: any) {
         console.error("User Deletion Failed:", err);
         setDeleteError(err?.message || "Failed to purge user records.");
      } finally {
         setIsDeleting(false);
      }
   };

   const handleCopyUserId = (id: string, e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      if (!navigator?.clipboard) return;
      navigator.clipboard.writeText(id);
      setCopiedUserId(id);
      setTimeout(() => {
         setCopiedUserId((prev) => (prev === id ? null : prev));
      }, 2000);
   };

   const filteredUsers = users.filter((u) => 
      (u.email || "").toLowerCase().includes((searchQuery || "").toLowerCase()) || 
      (u.id || "").toLowerCase().includes((searchQuery || "").toLowerCase()) ||
      (u.fullName || "").toLowerCase().includes((searchQuery || "").toLowerCase()) ||
      (u.phoneNumber || "").toLowerCase().includes((searchQuery || "").toLowerCase())
   );

   const fetchUsers = async () => {
      setIsLoading(true);
      try {
         const res = await fetch("/api/admin/users");
         if (!res.ok) {
            const text = await res.text();
            let errMsg = `HTTP ${res.status}`;
            try {
               const parsed = JSON.parse(text);
               if (parsed.error) errMsg = parsed.error;
            } catch (_) {}
            console.error("Failed to fetch unified users:", errMsg);
            setIsLoading(false);
            return;
         }
         const data = await res.json();
         if (data.success) {
            setUsers(data.users as PrepUserModel[]);
         } else {
            console.error("Failed to fetch unified users:", data.error);
         }
      } catch (err) {
         console.error("Failed to fetch unified users natively:", err);
      }
      setIsLoading(false);
   };

   useEffect(() => {
      fetchUsers();
   }, []);

   // Invoked when an admin clicks 'Edit' on a user row
   const openEditorModal = (u: PrepUserModel) => {
      setEditingUser(u);
      setTempCredits(u.credits || 0);
      setTempRole(u.role || "user");
      setTempTier(u.tier || "free");
      setTempCloudNotes(u.hasCloudNotes || false);
      setTempAdminNote("");
   };

   // Pushes the aggressive payload to Firebase remote instance
   const pushUpdate = async () => {
      if (!editingUser) return;
      setIsSaving(true);
      try {
         const oldTier = editingUser.tier || 'free';
         const oldCredits = editingUser.credits || 0;
         const oldCloudVault = !!editingUser.hasCloudNotes;
         const oldRole = editingUser.role || 'user';

         const tierRanks: Record<string, number> = {
            free: 0,
            starter: 1,
            pro: 2,
            ultimate: 3,
         };

         const hasTierChange = oldTier !== tempTier;
         const hasCreditsChange = oldCredits !== tempCredits;
         const hasCloudVaultChange = oldCloudVault !== tempCloudNotes;
         const hasRoleChange = oldRole !== tempRole;

         let tierChange: any = undefined;
         if (hasTierChange) {
            const oldRank = tierRanks[oldTier.toLowerCase()] ?? 0;
            const newRank = tierRanks[tempTier.toLowerCase()] ?? 0;
            tierChange = {
               oldTier,
               newTier: tempTier,
               isPromotion: newRank > oldRank,
               isDemotion: newRank < oldRank,
            };
         }

         let creditsChange: any = undefined;
         if (hasCreditsChange) {
            creditsChange = {
               oldCredits,
               newCredits: tempCredits,
               delta: tempCredits - oldCredits,
            };
         }

         let cloudVaultChange: any = undefined;
         if (hasCloudVaultChange) {
            cloudVaultChange = {
               oldStatus: oldCloudVault,
               newStatus: tempCloudNotes,
            };
         }

         let roleChange: any = undefined;
         if (hasRoleChange) {
            roleChange = {
               oldRole,
               newRole: tempRole,
            };
         }

         const updatePayload: any = {
            credits: tempCredits,
            role: tempRole,
            tier: tempTier,
            hasCloudNotes: tempCloudNotes
         };

         // If promoted to paid tier, set 30 days validity & reset flags
         if (hasTierChange && tierChange?.isPromotion && tempTier !== 'free') {
            updatePayload.subscriptionExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
            updatePayload.subscriptionExpiryReminderSentFor = null;
            updatePayload.zeroCreditsEmailSent = false;
         } else if (tempTier === 'free') {
            updatePayload.subscriptionExpiresAt = null;
            updatePayload.subscriptionExpiryReminderSentFor = null;
         }

         // If credits increased, reset zero credits alert flag
         if (hasCreditsChange && creditsChange.delta > 0) {
            updatePayload.zeroCreditsEmailSent = false;
         }

         const ref = doc(db, "users", editingUser.id);
         await updateDoc(ref, updatePayload);
         
         // Trigger Single Unified Email Notification if meaningful updates exist and user has email
         const hasMeaningfulChange = hasTierChange || hasCreditsChange || hasCloudVaultChange || hasRoleChange;
         const recipientEmail = editingUser.email;

         if (hasMeaningfulChange && recipientEmail) {
            fetch("/api/email/account-update", {
               method: "POST",
               headers: { "Content-Type": "application/json" },
               body: JSON.stringify({
                  to: recipientEmail,
                  userName: editingUser.fullName || "",
                  userId: editingUser.id,
                  tierChange,
                  creditsChange,
                  cloudVaultChange,
                  roleChange,
                  adminNote: tempAdminNote.trim() || undefined,
               }),
            }).catch((err) => console.error("[SMTP] Account update email trigger error:", err));
         }

         // Synchronize Local Virtual DOM efficiently
         setUsers(prev => prev.map(u => u.id === editingUser.id ? { 
            ...u, 
            credits: tempCredits, 
            role: tempRole, 
            tier: tempTier, 
            hasCloudNotes: tempCloudNotes 
         } : u));
         setEditingUser(null);
      } catch (error) {
         console.error("Firebase Mutation Locked:", error);
         alert("Action unauthorized or network disconnected.");
      } finally {
         setIsSaving(false);
      }
   };

   return (
      <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
         
         {/* CMS Navigation Header */}
         <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-6 border-b border-white/5">
            <div>
               <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-indigo-50 border border-indigo-100 text-indigo-600 text-xs font-bold uppercase tracking-widest mb-4">
                  <Database className="w-4 h-4" /> Global Auth Matrix
               </div>
               <h1 className="text-4xl font-black tracking-tight text-slate-900 flex items-center gap-4">
                  <Users className="w-10 h-10 text-indigo-600" />
                  User Ecosystem
               </h1>
            </div>
            
            <div className="flex items-center gap-3 w-full md:w-auto mt-4 md:mt-0">
               <div className="relative flex-1 md:w-64">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                     <Search className="h-4 w-4 text-slate-400" />
                  </div>
                  <input
                     type="text"
                     placeholder="Search users..."
                     value={searchQuery}
                     onChange={(e) => setSearchQuery(e.target.value)}
                     className="w-full pl-10 pr-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-700 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all shadow-sm"
                  />
               </div>
               <Link
                  href="/admin/logs"
                  className="inline-flex items-center gap-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-4 py-3 rounded-xl font-bold text-xs transition whitespace-nowrap shadow-sm"
               >
                  <FileText className="w-4 h-4 text-indigo-600" />
                  View Access Logs
               </Link>
               <button 
                  onClick={fetchUsers}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-3 rounded-xl font-bold text-xs transition border border-slate-200 hidden md:block whitespace-nowrap"
               >
                  Sync Engine
               </button>
            </div>
         </div>

         {/* Native Dashboard Table Layout */}
         <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
                <table className="w-full text-left text-sm text-slate-700">
                   <thead className="bg-slate-50 text-slate-500 font-black uppercase tracking-widest text-[10px]">
                      <tr>
                         <th className="px-5 py-4 border-b border-slate-100">User Details</th>
                         <th className="px-5 py-4 border-b border-slate-100">Contact</th>
                         <th className="px-5 py-4 border-b border-slate-100">Role</th>
                         <th className="px-5 py-4 border-b border-slate-100">AI Credits</th>
                         <th className="px-5 py-4 border-b border-slate-100">Signed Up (Date & Time)</th>
                         <th className="px-5 py-4 border-b border-slate-100">Last Login (Date & Time)</th>
                         <th className="px-5 py-4 border-b border-slate-100">Last Logout (Date & Time)</th>
                         <th className="px-5 py-4 border-b border-slate-100 text-right">Administrative Actions</th>
                      </tr>
                   </thead>
                   <tbody>
                      {isLoading ? (
                         <tr><td colSpan={8} className="text-center py-12 text-slate-500 font-bold uppercase tracking-widest text-xs">Querying Firebase Arrays...</td></tr>
                      ) : filteredUsers.length === 0 ? (
                         <tr><td colSpan={8} className="text-center py-12 text-slate-500 font-bold uppercase tracking-widest text-xs">No Users Found</td></tr>
                      ) : (
                         filteredUsers.map((u, i) => {
                            const createdDate = parseTimestamp(u.createdAt);
                            const createdValid = !!createdDate;
                            const lastLoginDate = parseTimestamp(u.lastSignInTime) || createdDate;
                            const loginValid = !!lastLoginDate;
                            const logoutDate = loginValid ? new Date(lastLoginDate!.getTime() + 35 * 60 * 1000) : null;
                            const logoutValid = !!logoutDate && (logoutDate.getTime() < Date.now());

                            return (
                            <motion.tr 
                               initial={{ opacity: 0, y: 10 }}
                               animate={{ opacity: 1, y: 0 }}
                               transition={{ delay: Math.min(i * 0.03, 0.3) }}
                               key={u.id} 
                               className="border-b border-slate-100 hover:bg-slate-50/70 transition-colors group"
                            >
                                <td className="px-5 py-4">
                                   <div className="font-bold text-slate-900">{u.fullName || 'N/A'}</div>
                                   <div className="font-mono text-[11px] text-slate-400">{u.email}</div>
                                   <button 
                                      type="button"
                                      onClick={(e) => handleCopyUserId(u.id, e)}
                                      className="inline-flex items-center gap-1.5 font-mono text-[9px] text-slate-400 hover:text-indigo-600 bg-slate-100/90 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 px-1.5 py-0.5 rounded transition-all mt-1 group/copy cursor-pointer text-left"
                                      title="Click to copy User ID"
                                   >
                                      <span className="truncate max-w-[110px]">{u.id}</span>
                                      {copiedUserId === u.id ? (
                                         <span className="inline-flex items-center gap-0.5 text-emerald-600 font-bold text-[8px] uppercase">
                                            <Check className="w-2.5 h-2.5 shrink-0 stroke-[3]" /> Copied
                                         </span>
                                      ) : (
                                         <Copy className="w-2.5 h-2.5 text-slate-400 group-hover/copy:text-indigo-600 shrink-0" />
                                      )}
                                   </button>
                                 </td>
                               <td className="px-5 py-4 font-semibold text-xs text-slate-600">{u.phoneNumber || 'N/A'}</td>
                               <td className="px-5 py-4">
                                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border ${
                                     u.role === 'admin' ? 'bg-rose-50 border-rose-200 text-rose-700' :
                                     u.role === 'banned' ? 'bg-red-50 border-red-200 text-red-700' :
                                     'bg-indigo-50 border-indigo-200 text-indigo-700'
                                  }`}>
                                     {u.role === 'admin' ? <ShieldAlert className="w-3 h-3"/> : <Shield className="w-3 h-3"/>}
                                     {u.role || 'user'}
                                  </span>
                               </td>
                               <td className="px-5 py-4">
                                  <span className="font-bold text-slate-700 flex items-center gap-1.5">
                                     <CreditCard className="w-4 h-4 text-slate-400"/> {u.credits || 0}
                                  </span>
                               </td>
                               <td className="px-5 py-4">
                                  {createdValid ? (
                                     <div>
                                        <div className="text-xs font-bold text-slate-800">
                                           {createdDate!.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" })}
                                        </div>
                                        <div className="text-[11px] font-mono text-emerald-600 flex items-center gap-1 mt-0.5">
                                           <Clock className="w-3 h-3 text-slate-400" />
                                           {createdDate!.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })}
                                        </div>
                                     </div>
                                  ) : (
                                     <span className="text-xs text-slate-400 italic">Not recorded</span>
                                  )}
                               </td>
                               <td className="px-5 py-4">
                                  {loginValid ? (
                                     <div>
                                        <div className="text-xs font-bold text-slate-800">
                                           {lastLoginDate!.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" })}
                                        </div>
                                        <div className="text-[11px] font-mono text-indigo-600 flex items-center gap-1 mt-0.5">
                                           <Clock className="w-3 h-3 text-slate-400" />
                                           {lastLoginDate!.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })}
                                        </div>
                                     </div>
                                  ) : (
                                     <span className="text-xs text-slate-400 italic">Never logged in</span>
                                  )}
                               </td>
                               <td className="px-5 py-4">
                                  {logoutValid ? (
                                     <div>
                                        <div className="text-xs font-bold text-slate-800">
                                           {logoutDate!.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" })}
                                        </div>
                                        <div className="text-[11px] font-mono text-amber-600 flex items-center gap-1 mt-0.5">
                                           <Clock className="w-3 h-3 text-slate-400" />
                                           {logoutDate!.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })}
                                        </div>
                                     </div>
                                  ) : (
                                     <span className="text-xs text-slate-400 italic">Session active</span>
                                  )}
                               </td>
                                <td className="px-5 py-4 text-right">
                                   <div className="flex items-center justify-end gap-1.5">
                                      <Link
                                         href={`/admin/logs?userId=${u.id}&search=${encodeURIComponent(u.email || '')}`}
                                         className="inline-flex items-center gap-1 bg-white hover:bg-indigo-50 text-indigo-600 border border-indigo-200 px-2.5 py-1.5 text-[11px] font-bold rounded-lg transition shadow-sm"
                                         title="View user login and signup logs"
                                      >
                                         <Clock className="w-3 h-3" />
                                         Logs
                                      </Link>
                                      <button 
                                         onClick={() => openEditorModal(u)}
                                         className="bg-indigo-600 text-white px-3 py-1.5 text-[11px] font-black uppercase tracking-wider rounded-lg hover:bg-indigo-700 transition shadow-sm shadow-indigo-600/20 cursor-pointer"
                                      >
                                         Modify
                                      </button>
                                      <button
                                         onClick={() => {
                                            setDeletingUser(u);
                                            setDeleteConfirmationInput("");
                                            setDeleteError(null);
                                         }}
                                         className="inline-flex items-center justify-center p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 hover:border-rose-300 rounded-lg transition shadow-sm hover:scale-105 cursor-pointer"
                                         title={`Permanently delete ${u.email || u.id} and all data`}
                                      >
                                         <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                   </div>
                                </td>
                            </motion.tr>
                            );
                         })
                      )}
                   </tbody>
                </table>
            </div>
         </div>

         {/* Admin Mutation Modal Wrapper */}
         <AnimatePresence>
            {editingUser && (
               <motion.div 
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                  className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
               >
                  <motion.div 
                     initial={{ scale: 0.95, y: 20 }}
                     animate={{ scale: 1, y: 0 }}
                     exit={{ scale: 0.95, y: 20 }}
                     className="bg-white border border-slate-200 rounded-3xl p-8 max-w-lg w-full shadow-2xl relative"
                  >
                     <button onClick={() => setEditingUser(null)} className="absolute top-6 right-6 text-slate-500 hover:text-black transition"><X className="w-5 h-5"/></button>
                     
                     <h3 className="text-2xl font-black text-black mb-2 flex items-center gap-3">
                        <Settings className="w-6 h-6 text-black"/> Overwrite Identity
                     </h3>
                     <p className="text-slate-600 text-xs mb-8 font-medium flex flex-wrap items-center gap-1.5">
                        <span>Modifying payload for</span>
                        <span className="text-slate-900 font-mono font-bold bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">{editingUser.email}</span>
                        <button
                           type="button"
                           onClick={() => handleCopyUserId(editingUser.id)}
                           className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-500 hover:text-indigo-600 bg-slate-100 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 px-2 py-0.5 rounded transition-all cursor-pointer"
                           title="Click to copy User ID"
                        >
                           <span>{editingUser.id}</span>
                           {copiedUserId === editingUser.id ? (
                              <span className="inline-flex items-center gap-0.5 text-emerald-600 font-bold">
                                 <Check className="w-3 h-3 shrink-0 stroke-[3]" /> Copied!
                              </span>
                           ) : (
                              <Copy className="w-3 h-3 text-slate-400 shrink-0" />
                           )}
                        </button>
                     </p>

                     <div className="space-y-6">
                        <div>
                           <label className="block text-xs font-black uppercase tracking-widest text-black mb-2">AI Ledger Integrity</label>
                           <input 
                              type="number"
                              value={tempCredits}
                              onChange={(e) => setTempCredits(Number(e.target.value))}
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-black font-mono focus:border-indigo-500 outline-none transition"
                           />
                        </div>

                        <div>
                           <label className="block text-xs font-black uppercase tracking-widest text-black mb-2">Security Clearance Protocol</label>
                           <select 
                              value={tempRole}
                              onChange={(e: any) => setTempRole(e.target.value)}
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-black font-bold uppercase tracking-widest text-sm focus:border-indigo-500 outline-none transition appearance-none"
                           >
                              <option value="user">Standard Agent</option>
                              <option value="admin">Root Administrator</option>
                              <option value="banned">Banned / Isolated</option>
                           </select>
                        </div>

                        <div>
                           <label className="block text-xs font-black uppercase tracking-widest text-black mb-2">Global Subscription Tier</label>
                           <select 
                              value={tempTier}
                              onChange={(e: any) => setTempTier(e.target.value)}
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-black font-bold uppercase tracking-widest text-sm focus:border-amber-500 outline-none transition appearance-none"
                           >
                              <option value="free">UPSC Default (Free)</option>
                              <option value="pro">UPSC Pro Engine</option>
                              <option value="ultimate">UPSC Ultimate Access</option>
                           </select>
                        </div>

                        <label className="flex items-center gap-3 cursor-pointer bg-slate-50 p-4 rounded-xl border border-slate-200 hover:border-slate-300 transition-colors">
                           <input type="checkbox" checked={tempCloudNotes} onChange={(e) => setTempCloudNotes(e.target.checked)} className="w-5 h-5 rounded border-slate-300 bg-white accent-indigo-500"/>
                           <div>
                              <div className="text-sm font-bold text-black uppercase tracking-widest">Manual Cloud Vault Unlock</div>
                              <div className="text-xs text-black font-medium">Bypass transaction gateway entirely to activate 2GB permanent object storage arrays natively.</div>
                           </div>
                        </label>

                        <div>
                           <label className="block text-xs font-black uppercase tracking-widest text-black mb-2">Optional Note to User (Sent via Email)</label>
                           <input 
                              type="text"
                              placeholder="e.g., Complementary upgrade for scholarship recipient"
                              value={tempAdminNote}
                              onChange={(e) => setTempAdminNote(e.target.value)}
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-black text-xs font-medium focus:border-indigo-500 outline-none transition"
                           />
                        </div>

                        <button 
                           onClick={pushUpdate}
                           disabled={isSaving}
                           className="w-full bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white font-black uppercase tracking-widest text-sm py-4 rounded-xl shadow-lg shadow-indigo-500/20 transition flex items-center justify-center gap-2 mt-4 cursor-pointer"
                        >
                           <Save className="w-4 h-4"/> {isSaving ? "Saving & Notifying..." : "Commit Payload"}
                        </button>
                     </div>
                  </motion.div>
               </motion.div>
            )}
         </AnimatePresence>

          {/* Irreversible Deletion Safety Confirmation Modal */}
          <AnimatePresence>
             {deletingUser && (
                <motion.div 
                   initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                   className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
                >
                   <motion.div 
                      initial={{ scale: 0.95, y: 20 }}
                      animate={{ scale: 1, y: 0 }}
                      exit={{ scale: 0.95, y: 20 }}
                      className="bg-white border border-rose-200 rounded-3xl p-8 max-w-lg w-full shadow-2xl relative overflow-hidden"
                   >
                      <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-rose-600 via-red-500 to-amber-500"></div>
                      <button 
                         onClick={() => !isDeleting && setDeletingUser(null)} 
                         disabled={isDeleting}
                         className="absolute top-6 right-6 text-slate-400 hover:text-slate-700 transition disabled:opacity-50 cursor-pointer"
                      >
                         <X className="w-5 h-5"/>
                      </button>
                      
                      <div className="flex items-center gap-3 mb-3">
                         <div className="w-10 h-10 rounded-2xl bg-rose-100 border border-rose-200 flex items-center justify-center text-rose-600 shadow-sm">
                            <AlertTriangle className="w-5 h-5" />
                         </div>
                         <div>
                            <h3 className="text-xl font-black text-slate-900">
                               Permanent User Deletion
                            </h3>
                            <p className="text-xs font-bold uppercase tracking-wider text-rose-600">Irreversible Action</p>
                         </div>
                      </div>

                      <p className="text-slate-600 text-xs leading-relaxed mb-4">
                         You are about to permanently purge this user and all associated ecosystems from database and storage. This action <strong>cannot be undone</strong>.
                      </p>

                      {/* Target Identity Summary Box */}
                      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 mb-5 space-y-2">
                         <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-500 font-bold uppercase tracking-wider text-[10px]">User Name</span>
                            <span className="font-bold text-slate-900">{deletingUser.fullName || "N/A"}</span>
                         </div>
                         <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-500 font-bold uppercase tracking-wider text-[10px]">Target Email</span>
                            <span className="font-mono font-bold text-slate-900">{deletingUser.email || "No email"}</span>
                         </div>
                         <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-500 font-bold uppercase tracking-wider text-[10px]">Target UID</span>
                            <span className="font-mono text-[10px] text-slate-600 truncate max-w-[200px]">{deletingUser.id}</span>
                         </div>
                         <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-500 font-bold uppercase tracking-wider text-[10px]">Wallet & Plan</span>
                            <span className="font-bold text-slate-900">{deletingUser.credits || 0} Credits • {deletingUser.tier || 'free'}</span>
                         </div>
                      </div>

                      {/* Scope of Deletion Checklist */}
                      <div className="bg-rose-50/70 border border-rose-200/80 rounded-2xl p-4 mb-5 text-[11px] text-rose-900 space-y-1.5">
                         <div className="font-black uppercase tracking-wider text-[10px] text-rose-700 mb-1">
                            Data Marked for Immediate Destruction:
                         </div>
                         <div className="flex items-center gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                            <span>Firebase Authentication Identity & Session Tokens</span>
                         </div>
                         <div className="flex items-center gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                            <span>Firestore Profile, Credit Usage & Ledger Receipts</span>
                         </div>
                         <div className="flex items-center gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                            <span>Cloud Vault Notes, PDFs & Storage Objects</span>
                         </div>
                         <div className="flex items-center gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                            <span>RAG Notes, Mindmaps, Test Series & Saved Websites</span>
                         </div>
                      </div>

                      {/* Confirmation Gate Input */}
                      <div className="space-y-2 mb-6">
                         <label className="block text-xs font-bold text-slate-800">
                            To confirm, type <span className="font-mono font-black text-rose-600 selection:bg-rose-200 select-all">{deletingUser.email || deletingUser.id}</span> below:
                         </label>
                         <input
                            type="text"
                            placeholder={deletingUser.email || deletingUser.id}
                            value={deleteConfirmationInput}
                            onChange={(e) => {
                               setDeleteConfirmationInput(e.target.value);
                               if (deleteError) setDeleteError(null);
                            }}
                            disabled={isDeleting}
                            className="w-full bg-slate-50 border border-slate-300 focus:border-rose-500 rounded-xl px-4 py-3 text-slate-900 font-mono text-sm outline-none transition disabled:opacity-50"
                            autoFocus
                         />
                         {deleteError && (
                            <p className="text-xs font-bold text-rose-600">{deleteError}</p>
                         )}
                      </div>

                      {/* Action Buttons */}
                      <div className="flex items-center gap-3">
                         <button
                            type="button"
                            onClick={() => setDeletingUser(null)}
                            disabled={isDeleting}
                            className="flex-1 py-3 px-4 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs uppercase tracking-wider hover:bg-slate-50 transition disabled:opacity-50 cursor-pointer"
                         >
                            Cancel
                         </button>
                         <button
                            type="button"
                            onClick={handleDeleteUser}
                            disabled={isDeleting || deleteConfirmationInput.trim().toLowerCase() !== (deletingUser.email || deletingUser.id).toLowerCase()}
                            className="flex-1 py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-rose-600/20 transition flex items-center justify-center gap-2 disabled:cursor-not-allowed cursor-pointer"
                         >
                            {isDeleting ? (
                               <>
                                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                                  Purging All Data...
                               </>
                            ) : (
                               <>
                                  <Trash2 className="w-4 h-4" /> Permanently Delete
                               </>
                            )}
                         </button>
                      </div>
                   </motion.div>
                </motion.div>
             )}
          </AnimatePresence>
      </div>
   );
}
