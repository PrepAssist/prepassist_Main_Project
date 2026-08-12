"use client";

import { useState, useEffect } from "react";
import { CreditCard, Database, Loader2, CheckCircle2, XCircle, Clock, Users, ArrowRightLeft, Info, Search, Filter, Copy } from "lucide-react";
import { db } from "@/lib/firebase";
import { getDocs, collection } from "firebase/firestore";

interface AdminTransactionRecord {
   id: string;
   userId: string;
   email: string;
   amount: number;
   costINR: number;
   planName: string;
   status: 'Success' | 'Failed' | 'Pending';
   createdAt: Date;
}

interface AccountSummary {
    userId: string;
    email: string;
    fullName: string;
    phoneNumber: string;
    tier: string;
    creditsUsed: number;
    creditsRemaining: number;
    totalSpent: number;
    proCount: number;
    ultimateCount: number;
    vaultCount: number;
    transactions: AdminTransactionRecord[];
}

export default function GlobalPaymentsDashboard() {
   const [viewMode, setViewMode] = useState<'global' | 'account'>('global');
   const [transactions, setTransactions] = useState<AdminTransactionRecord[]>([]);
   const [accounts, setAccounts] = useState<AccountSummary[]>([]);
   const [isLoading, setIsLoading] = useState(true);
   
   // Pagination for global view
   const [globalPage, setGlobalPage] = useState(1);
   const itemsPerPage = 50;

   // Search and Filter states
   const [searchQuery, setSearchQuery] = useState("");

   // Deep Info Modal State
   const [selectedAccount, setSelectedAccount] = useState<AccountSummary | null>(null);
   const [copiedId, setCopiedId] = useState<string | null>(null);

   const handleCopy = (id: string) => {
       navigator.clipboard.writeText(id);
       setCopiedId(id);
       setTimeout(() => setCopiedId(null), 2000);
   };

   const fetchAllData = async () => {
      setIsLoading(true);
      try {
         // We fetch all users and their transactions.
         // (Note: To scale this infinitely in the future, we will use cursor pagination on collectionGroup once indexes are built).
         const usersSnap = await getDocs(collection(db, "users"));
         
         const incomingTx: AdminTransactionRecord[] = [];
         const incomingAccounts: AccountSummary[] = [];
         
         const userMap: Record<string, string> = {};
         usersSnap.forEach((d) => {
            userMap[d.id] = d.data().email || 'Unknown User';
         });
         
         const fetchPromises = usersSnap.docs.map(async (userDoc) => {
            const data = userDoc.data();
            const email = data.email || 'Unknown User';
            const accSummary: AccountSummary = {
                userId: userDoc.id,
                email,
                fullName: data.fullName || 'Not Provided',
                phoneNumber: data.phoneNumber || 'Not Provided',
                tier: data.tier || 'Free',
                creditsUsed: data.creditsUsed || 0,
                creditsRemaining: data.credits || 0,
                totalSpent: 0,
                proCount: 0,
                ultimateCount: 0,
                vaultCount: data.hasCloudNotes ? 1 : 0,
                transactions: []
            };

            try {
               const txSnap = await getDocs(collection(db, "users", userDoc.id, "transactions"));
               txSnap.forEach((txDoc) => {
                  const txData = txDoc.data();
                  const txRecord: AdminTransactionRecord = {
                     id: txDoc.id,
                     userId: txData.userId || userDoc.id,
                     email: email,
                     amount: txData.amount || 0,
                     costINR: txData.costINR || 0,
                     planName: txData.planName || 'Unknown Plan',
                     status: txData.status || 'Pending',
                     createdAt: txData.createdAt?.toDate ? txData.createdAt.toDate() : new Date(0),
                  };
                  
                  if (txRecord.status === 'Success') {
                      accSummary.totalSpent += txRecord.costINR;
                      const p = txRecord.planName.toLowerCase();
                      if (p.includes('pro')) accSummary.proCount++;
                      if (p.includes('ultimate') || p.includes('unlimited')) accSummary.ultimateCount++;
                      if (p.includes('vault') || p.includes('storage')) accSummary.vaultCount++;
                  }
                  
                  accSummary.transactions.push(txRecord);
                  incomingTx.push(txRecord);
               });
            } catch (err) {
               console.error(`[Ledger] Failed to fetch transactions for user ${userDoc.id}:`, err);
            }
            
            // Sort user txs descending
            accSummary.transactions.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
            incomingAccounts.push(accSummary);
         });

         await Promise.all(fetchPromises);

         // Fetch Mobile App transactions from root "payments" collection
         try {
            const mobileTxSnap = await getDocs(collection(db, "payments"));
            mobileTxSnap.forEach((txDoc) => {
               const txData = txDoc.data();
               const txRecord: AdminTransactionRecord = {
                  id: txDoc.id,
                  userId: txData.userId || 'System',
                  email: userMap[txData.userId] || 'Unknown User',
                  amount: txData.credits || 0,
                  costINR: txData.amount || 0,
                  planName: txData.planName || 'Unknown Plan',
                  status: txData.status === "SUCCESS" ? 'Success' : (txData.status || 'Pending'),
                  createdAt: txData.date?.toDate ? txData.date.toDate() : (txData.createdAt?.toDate ? txData.createdAt.toDate() : new Date(0)),
               };
               incomingTx.push(txRecord);
               
               // Attach to account if it exists
               const acc = incomingAccounts.find(a => a.userId === txRecord.userId);
               if (acc) {
                   if (txRecord.status === 'Success') {
                       acc.totalSpent += txRecord.costINR;
                       const p = txRecord.planName.toLowerCase();
                       if (p.includes('pro')) acc.proCount++;
                       if (p.includes('ultimate') || p.includes('unlimited')) acc.ultimateCount++;
                       if (p.includes('vault') || p.includes('storage')) acc.vaultCount++;
                   }
                   acc.transactions.push(txRecord);
                   acc.transactions.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
               }
            });
         } catch (err) {
            console.error("[Ledger] Failed to fetch mobile root payments:", err);
         }

         // Sort globals descending natively
         incomingTx.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
         setTransactions(incomingTx);

         // Sort accounts by total spent descending
         incomingAccounts.sort((a, b) => b.totalSpent - a.totalSpent);
         setAccounts(incomingAccounts);

      } catch (err) {
         console.error("Failed to fetch global ledger:", err);
      }
      setIsLoading(false);
   };

   useEffect(() => {
      fetchAllData();
   }, []);

   const filteredTransactions = transactions.filter(tx => 
      tx.id.toLowerCase().includes(searchQuery.toLowerCase()) || 
      tx.email.toLowerCase().includes(searchQuery.toLowerCase())
   );
   
   const currentGlobalPageTxs = filteredTransactions.slice((globalPage - 1) * itemsPerPage, globalPage * itemsPerPage);

   const filteredAccounts = accounts.filter(acc => 
      acc.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      acc.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      acc.phoneNumber.includes(searchQuery) ||
      acc.transactions.some(tx => tx.id.toLowerCase().includes(searchQuery.toLowerCase()))
   );

   return (
      <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
         
         <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-slate-200">
            <div>
               <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-emerald-50 border border-emerald-100 text-emerald-600 text-xs font-bold uppercase tracking-widest mb-4">
                  <Database className="w-4 h-4" /> Financial Matrix
               </div>
               <h1 className="text-4xl font-black tracking-tight text-slate-900 flex items-center gap-4">
                  <CreditCard className="w-10 h-10 text-emerald-600" />
                  Global Ledger
               </h1>
               <p className="text-slate-500 font-medium mt-2">Every payment executed across the entire PrepAssist ecosystem.</p>
            </div>
            
            <div className="flex flex-col sm:flex-row items-center gap-3">
               <div className="relative">
                   <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                   <input 
                       type="text" 
                       placeholder="Search ID, Email, Phone..." 
                       value={searchQuery}
                       onChange={(e) => {
                          setSearchQuery(e.target.value);
                          setGlobalPage(1);
                       }}
                       className="pl-9 pr-4 py-3 bg-white border border-slate-200 rounded-xl text-sm w-full sm:w-64 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                   />
               </div>
               <button 
                  onClick={fetchAllData}
                  disabled={isLoading}
                  className="bg-white hover:bg-slate-50 text-slate-700 px-6 py-3 rounded-xl font-bold text-sm transition border border-slate-200 shadow-sm flex items-center justify-center gap-2 disabled:opacity-50 w-full sm:w-auto"
               >
                  {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Database className="w-4 h-4" />}
                  Sync Ledger
               </button>
            </div>
         </div>

         {/* Toggle View */}
         <div className="flex bg-slate-100 p-1.5 rounded-xl border border-slate-200 max-w-fit">
            <button 
                onClick={() => setViewMode('global')}
                className={`flex items-center gap-2 px-6 py-2.5 rounded-lg font-bold text-sm transition-all ${viewMode === 'global' ? 'bg-white text-emerald-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
                <ArrowRightLeft className="w-4 h-4" /> Global Stream
            </button>
            <button 
                onClick={() => setViewMode('account')}
                className={`flex items-center gap-2 px-6 py-2.5 rounded-lg font-bold text-sm transition-all ${viewMode === 'account' ? 'bg-white text-emerald-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
                <Users className="w-4 h-4" /> Account-Wise Ledger
            </button>
         </div>

         {isLoading ? (
            <div className="flex flex-col items-center justify-center py-24 text-slate-400">
               <Loader2 className="w-10 h-10 animate-spin text-emerald-500 mb-4" />
               <p className="font-bold tracking-widest uppercase text-sm">Decrypting Ledgers...</p>
            </div>
         ) : (
            <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-sm">
               
               {viewMode === 'global' && (
                  <>
                      <div className="overflow-x-auto custom-scrollbar">
                         <table className="w-full text-left border-collapse">
                            <thead>
                               <tr className="bg-slate-50/50 border-b border-slate-100">
                                  <th className="py-4 px-6 text-xs font-bold text-slate-400 uppercase tracking-widest">Transaction ID</th>
                                  <th className="py-4 px-6 text-xs font-bold text-slate-400 uppercase tracking-widest">User Identity</th>
                                  <th className="py-4 px-6 text-xs font-bold text-slate-400 uppercase tracking-widest">Plan Mapped</th>
                                  <th className="py-4 px-6 text-xs font-bold text-slate-400 uppercase tracking-widest text-right">Value (INR)</th>
                                  <th className="py-4 px-6 text-xs font-bold text-slate-400 uppercase tracking-widest text-center">Status</th>
                                  <th className="py-4 px-6 text-xs font-bold text-slate-400 uppercase tracking-widest text-right">Timestamp</th>
                               </tr>
                            </thead>
                            <tbody>
                               {currentGlobalPageTxs.length === 0 ? (
                                  <tr>
                                     <td colSpan={6} className="py-12 text-center text-slate-400 font-medium">
                                        No transactions match your query.
                                     </td>
                                  </tr>
                               ) : (
                                  currentGlobalPageTxs.map((tx) => (
                                     <tr key={tx.id} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors group">
                                        <td className="py-4 px-6">
                                           <div className="flex items-center gap-2 font-mono text-xs text-slate-500 bg-slate-100 px-2 py-1 rounded w-max">
                                              {tx.id.substring(0, 12)}...
                                              <button onClick={() => handleCopy(tx.id)} className="p-1 hover:bg-slate-200 rounded transition-colors" title="Copy Transaction ID">
                                                  {copiedId === tx.id ? <CheckCircle2 className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3 text-slate-400 hover:text-slate-600" />}
                                              </button>
                                           </div>
                                        </td>
                                        <td className="py-4 px-6">
                                           <p className="font-bold text-slate-900 text-sm">{tx.email}</p>
                                           <p className="text-xs text-slate-400 font-mono mt-0.5">{tx.userId.substring(0, 8)}...</p>
                                        </td>
                                        <td className="py-4 px-6">
                                           <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-bold border border-indigo-100 whitespace-nowrap">
                                              <Database className="w-3 h-3" /> {tx.planName}
                                           </span>
                                           {tx.amount > 0 && (
                                               <p className="text-[10px] font-black text-emerald-500 uppercase tracking-widest mt-1">+{tx.amount} AI Credits</p>
                                           )}
                                        </td>
                                        <td className="py-4 px-6 text-right font-black text-slate-900 whitespace-nowrap">
                                           ₹{tx.costINR}
                                        </td>
                                        <td className="py-4 px-6 text-center">
                                           {tx.status === 'Success' && <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 text-emerald-600 text-xs font-bold rounded-lg border border-emerald-100"><CheckCircle2 className="w-3 h-3"/> Success</span>}
                                           {tx.status === 'Failed' && <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-50 text-rose-600 text-xs font-bold rounded-lg border border-rose-100"><XCircle className="w-3 h-3"/> Failed</span>}
                                           {tx.status === 'Pending' && <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-50 text-amber-600 text-xs font-bold rounded-lg border border-amber-100"><Clock className="w-3 h-3"/> Pending</span>}
                                        </td>
                                        <td className="py-4 px-6 text-right whitespace-nowrap">
                                           <p className="text-sm font-bold text-slate-700">
                                              {tx.createdAt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                                           </p>
                                           <p className="text-xs text-slate-400 font-medium">
                                              {tx.createdAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                                           </p>
                                        </td>
                                     </tr>
                                  ))
                               )}
                            </tbody>
                         </table>
                      </div>
                      
                      {/* Pagination Controls */}
                      {filteredTransactions.length > itemsPerPage && (
                          <div className="flex items-center justify-between p-6 border-t border-slate-100 bg-slate-50/50">
                              <p className="text-sm text-slate-500 font-medium">
                                  Showing {((globalPage - 1) * itemsPerPage) + 1} to {Math.min(globalPage * itemsPerPage, filteredTransactions.length)} of {filteredTransactions.length} entries
                              </p>
                              <div className="flex gap-2">
                                  <button 
                                      onClick={() => setGlobalPage(p => Math.max(1, p - 1))}
                                      disabled={globalPage === 1}
                                      className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-bold text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-50"
                                  >
                                      Previous
                                  </button>
                                  <button 
                                      onClick={() => setGlobalPage(p => p + 1)}
                                      disabled={globalPage * itemsPerPage >= filteredTransactions.length}
                                      className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-bold text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-50"
                                  >
                                      Next
                                  </button>
                              </div>
                          </div>
                      )}
                  </>
               )}

               {viewMode === 'account' && (
                  <div className="overflow-x-auto custom-scrollbar">
                     <table className="w-full text-left border-collapse">
                        <thead>
                           <tr className="bg-slate-50/50 border-b border-slate-100">
                              <th className="py-4 px-6 text-xs font-bold text-slate-400 uppercase tracking-widest">Account Details</th>
                              <th className="py-4 px-6 text-xs font-bold text-slate-400 uppercase tracking-widest">Plan Tier</th>
                              <th className="py-4 px-6 text-xs font-bold text-slate-400 uppercase tracking-widest">Wallet Health</th>
                              <th className="py-4 px-6 text-xs font-bold text-slate-400 uppercase tracking-widest text-right">Lifetime Spent (INR)</th>
                              <th className="py-4 px-6 text-xs font-bold text-slate-400 uppercase tracking-widest text-center">Info / History</th>
                           </tr>
                        </thead>
                        <tbody>
                           {filteredAccounts.length === 0 ? (
                              <tr>
                                 <td colSpan={5} className="py-12 text-center text-slate-400 font-medium">
                                    No accounts match your query.
                                 </td>
                              </tr>
                           ) : (
                              filteredAccounts.map((acc) => (
                                 <tr key={acc.userId} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors group">
                                    <td className="py-4 px-6">
                                       <p className="font-bold text-slate-900 text-sm">{acc.email}</p>
                                       <p className="text-xs text-slate-400 font-medium mt-0.5">{acc.fullName} • {acc.phoneNumber}</p>
                                    </td>
                                    <td className="py-4 px-6">
                                       <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border ${
                                           acc.tier === 'ultimate' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                                           acc.tier === 'pro' ? 'bg-indigo-50 text-indigo-700 border-indigo-200' :
                                           'bg-slate-100 text-slate-600 border-slate-200'
                                       }`}>
                                          {acc.tier.toUpperCase()}
                                       </span>
                                    </td>
                                    <td className="py-4 px-6">
                                       <div className="flex flex-col gap-1 w-32">
                                           <div className="flex items-center justify-between">
                                               <span className="text-[10px] uppercase font-black text-slate-400">Remaining</span>
                                               <span className="text-xs font-bold text-emerald-600">{acc.creditsRemaining} Cr</span>
                                           </div>
                                           <div className="flex items-center justify-between">
                                               <span className="text-[10px] uppercase font-black text-slate-400">Used</span>
                                               <span className="text-xs font-bold text-rose-500">{acc.creditsUsed} Cr</span>
                                           </div>
                                       </div>
                                    </td>
                                    <td className="py-4 px-6 text-right font-black text-slate-900 text-lg">
                                       ₹{acc.totalSpent}
                                    </td>
                                    <td className="py-4 px-6 text-center">
                                       <button 
                                          onClick={() => setSelectedAccount(acc)}
                                          className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-indigo-600 text-white text-xs font-bold rounded-xl transition-colors shadow-sm"
                                       >
                                           <Info className="w-4 h-4" /> Deep Info
                                       </button>
                                    </td>
                                 </tr>
                              ))
                           )}
                        </tbody>
                     </table>
                  </div>
               )}
            </div>
         )}

         {/* Deep Info Modal */}
         {selectedAccount && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setSelectedAccount(null)} />
                <div className="relative bg-white rounded-3xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
                    
                    {/* Header */}
                    <div className="p-6 border-b border-slate-100 flex items-start justify-between bg-slate-50/50">
                        <div>
                            <div className="flex items-center gap-3 mb-2">
                                <h2 className="text-2xl font-black text-slate-900">{selectedAccount.fullName}</h2>
                                <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold border ${
                                    selectedAccount.tier === 'ultimate' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                                    selectedAccount.tier === 'pro' ? 'bg-indigo-50 text-indigo-700 border-indigo-200' :
                                    'bg-slate-100 text-slate-600 border-slate-200'
                                }`}>
                                   {selectedAccount.tier.toUpperCase()} TIER
                                </span>
                            </div>
                            <div className="flex items-center gap-4 text-sm font-medium text-slate-500">
                                <span>{selectedAccount.email}</span>
                                <span className="w-1 h-1 rounded-full bg-slate-300" />
                                <span>{selectedAccount.phoneNumber}</span>
                            </div>
                        </div>
                        <button onClick={() => setSelectedAccount(null)} className="p-2 bg-white border border-slate-200 rounded-full hover:bg-slate-50 text-slate-400 transition-colors">
                            <XCircle className="w-5 h-5" />
                        </button>
                    </div>

                    {/* Stats */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-6 bg-white border-b border-slate-100">
                        <div className="p-4 rounded-2xl bg-indigo-50/50 border border-indigo-100/50">
                            <p className="text-[10px] font-black uppercase tracking-widest text-indigo-400 mb-1">Lifetime Spent</p>
                            <p className="text-2xl font-black text-indigo-700">₹{selectedAccount.totalSpent}</p>
                        </div>
                        <div className="p-4 rounded-2xl bg-emerald-50/50 border border-emerald-100/50">
                            <p className="text-[10px] font-black uppercase tracking-widest text-emerald-400 mb-1">Pro Subscriptions</p>
                            <p className="text-2xl font-black text-emerald-700">{selectedAccount.proCount}x</p>
                        </div>
                        <div className="p-4 rounded-2xl bg-amber-50/50 border border-amber-100/50">
                            <p className="text-[10px] font-black uppercase tracking-widest text-amber-400 mb-1">Ultimate Plans</p>
                            <p className="text-2xl font-black text-amber-700">{selectedAccount.ultimateCount}x</p>
                        </div>
                        <div className="p-4 rounded-2xl bg-sky-50/50 border border-sky-100/50">
                            <p className="text-[10px] font-black uppercase tracking-widest text-sky-400 mb-1">Cloud Vault Extras</p>
                            <p className="text-2xl font-black text-sky-700">{selectedAccount.vaultCount}x</p>
                        </div>
                    </div>

                    {/* Transaction Log */}
                    <div className="flex-1 overflow-y-auto p-6 bg-slate-50/30">
                        <h3 className="text-sm font-black uppercase tracking-widest text-slate-400 mb-4">Complete Payment History</h3>
                        {selectedAccount.transactions.length === 0 ? (
                            <div className="p-8 text-center text-slate-400 border-2 border-dashed border-slate-200 rounded-2xl">
                                No transactions found for this identity.
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {selectedAccount.transactions.map((tx) => (
                                    <div key={tx.id} className="flex flex-col sm:flex-row sm:items-center justify-between p-4 bg-white border border-slate-200 rounded-2xl shadow-sm hover:border-indigo-200 transition-colors gap-4">
                                        <div>
                                            <div className="flex items-center gap-3 mb-1">
                                                <span className="font-bold text-slate-900 text-sm">{tx.planName}</span>
                                                {tx.status === 'Success' && <span className="text-[10px] font-bold px-2 py-0.5 bg-emerald-100 text-emerald-700 rounded-md">Success</span>}
                                                {tx.status === 'Failed' && <span className="text-[10px] font-bold px-2 py-0.5 bg-rose-100 text-rose-700 rounded-md">Failed</span>}
                                                {tx.status === 'Pending' && <span className="text-[10px] font-bold px-2 py-0.5 bg-amber-100 text-amber-700 rounded-md">Pending</span>}
                                            </div>
                                            <div className="flex items-center gap-2 text-xs text-slate-400 font-mono">
                                                {tx.id} 
                                                <button onClick={() => handleCopy(tx.id)} className="p-1 hover:bg-slate-100 rounded transition-colors" title="Copy Transaction ID">
                                                    {copiedId === tx.id ? <CheckCircle2 className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3 text-slate-400 hover:text-slate-600" />}
                                                </button>
                                                • {tx.createdAt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} at {tx.createdAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                                            </div>
                                        </div>
                                        <div className="text-right">
                                            <p className="text-lg font-black text-slate-900">₹{tx.costINR}</p>
                                            {tx.amount > 0 && <p className="text-[10px] font-bold text-emerald-500 uppercase">+{tx.amount} AI Credits</p>}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                </div>
            </div>
         )}
      </div>
   );
}
