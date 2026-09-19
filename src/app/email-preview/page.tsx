"use client";

import React, { useState, useEffect } from "react";
import { 
  Mail, 
  Smartphone, 
  Monitor, 
  Send, 
  Copy, 
  Check, 
  Sparkles, 
  RefreshCw, 
  ExternalLink,
  ShieldCheck,
  CreditCard,
  HardDrive,
  Zap,
  Clock,
  AlertTriangle,
  XCircle
} from "lucide-react";

interface Preset {
  id: string;
  title: string;
  icon: any;
  userName: string;
  planName: string;
  amount: number | string;
  paymentId: string;
  orderId: string;
  itemType: "plan" | "credits" | "storage" | "general" | "account_update";
  daysRemaining?: number;
  tierChange?: any;
  creditsChange?: any;
  cloudVaultChange?: any;
  adminNote?: string;
}

const PRESETS: Preset[] = [
  {
    id: "account_update_promo",
    title: "Admin: Upgrade Free to Pro (+Vault & 100 Credits)",
    icon: Sparkles,
    userName: "Rayulu",
    planName: "UPSC Pro Plan",
    amount: "Admin Grant",
    paymentId: "",
    orderId: "",
    itemType: "account_update",
    tierChange: { oldTier: "free", newTier: "pro", isPromotion: true, isDemotion: false },
    creditsChange: { oldCredits: 0, newCredits: 100, delta: 100 },
    cloudVaultChange: { oldStatus: false, newStatus: true },
    adminNote: "Complementary upgrade granted by PrepAssist administration.",
  },
  {
    id: "account_update_demote",
    title: "Admin: Demote Ultimate to Pro (Plan Only)",
    icon: AlertTriangle,
    userName: "Rayulu",
    planName: "UPSC Pro Plan",
    amount: "Admin Action",
    paymentId: "",
    orderId: "",
    itemType: "account_update",
    tierChange: { oldTier: "ultimate", newTier: "pro", isPromotion: false, isDemotion: true },
  },
  {
    id: "account_update_credits",
    title: "Admin: Bonus +250 Credits Grant Only",
    icon: Zap,
    userName: "Rayulu",
    planName: "AI Credits Injection",
    amount: "+250 Credits",
    paymentId: "",
    orderId: "",
    itemType: "account_update",
    creditsChange: { oldCredits: 15, newCredits: 265, delta: 250 },
    adminNote: "Bonus credits awarded for beta testing participation.",
  },
  {
    id: "account_update_vault",
    title: "Admin: Cloud Vault Unlock Only",
    icon: HardDrive,
    userName: "Rayulu",
    planName: "Cloud Vault Storage",
    amount: "Vault Active",
    paymentId: "",
    orderId: "",
    itemType: "account_update",
    cloudVaultChange: { oldStatus: false, newStatus: true },
  },
  {
    id: "welcome_email",
    title: "New User Welcome & Onboarding",
    icon: Sparkles,
    userName: "Rayulu",
    planName: "PrepAssist Account Activation",
    amount: "Free",
    paymentId: "",
    orderId: "",
    itemType: "general",
  },
  {
    id: "expiry_reminder_pro",
    title: "Subscription Expiry (Pro - 3 Days Left)",
    icon: Clock,
    userName: "Rayulu",
    planName: "UPSC Pro Plan",
    amount: "₹399 / month",
    paymentId: "",
    orderId: "",
    itemType: "plan",
    daysRemaining: 3,
  },
  {
    id: "expiry_reminder_ultimate",
    title: "Subscription Expiry (Ultimate - 3 Days Left)",
    icon: Clock,
    userName: "Rayulu",
    planName: "UPSC Ultimate Plan",
    amount: "₹699 / month",
    paymentId: "",
    orderId: "",
    itemType: "plan",
    daysRemaining: 3,
  },
  {
    id: "subscription_expired_pro",
    title: "Subscription Expired Notice: UPSC Pro Plan",
    icon: XCircle,
    userName: "Rayulu",
    planName: "UPSC Pro Plan",
    amount: "Expired",
    paymentId: "",
    orderId: "",
    itemType: "plan",
  },
  {
    id: "subscription_expired_ultimate",
    title: "Subscription Expired Notice: UPSC Ultimate Plan",
    icon: XCircle,
    userName: "Rayulu",
    planName: "UPSC Ultimate Plan",
    amount: "Expired",
    paymentId: "",
    orderId: "",
    itemType: "plan",
  },
  {
    id: "credits_depleted",
    title: "Zero Credits Depleted Alert (0 Credits)",
    icon: AlertTriangle,
    userName: "Rayulu",
    planName: "AI Wallet Balance Alert",
    amount: "0 Credits",
    paymentId: "",
    orderId: "",
    itemType: "credits",
  },
  {
    id: "pro_plan",
    title: "Invoice: UPSC Pro Plan (₹399)",
    icon: Sparkles,
    userName: "Rayulu",
    planName: "UPSC Pro Plan",
    amount: 399,
    paymentId: "pay_PRO9821XLA",
    orderId: "order_PRO_9821",
    itemType: "plan",
  },
  {
    id: "ultimate_plan",
    title: "Invoice: UPSC Ultimate Plan (₹699)",
    icon: Zap,
    userName: "Rayulu",
    planName: "UPSC Ultimate Plan",
    amount: 699,
    paymentId: "pay_ULT3310NLM",
    orderId: "order_ULT_3310",
    itemType: "plan",
  },
  {
    id: "starter_plan",
    title: "Invoice: UPSC Starter Trial (₹10)",
    icon: Sparkles,
    userName: "Rayulu",
    planName: "UPSC Starter Plan",
    amount: 10,
    paymentId: "pay_STR1019XAB",
    orderId: "order_STR_101",
    itemType: "plan",
  },
  {
    id: "cloud_vault",
    title: "Invoice: Cloud Vault Storage (₹149)",
    icon: HardDrive,
    userName: "Rayulu",
    planName: "PrepAssist Cloud Vault Storage",
    amount: 149,
    paymentId: "pay_STG99182C",
    orderId: "order_VAULT_01",
    itemType: "storage",
  },
  {
    id: "credits_ultra",
    title: "Invoice: Ultra Pack - 399 Credits (₹399)",
    icon: CreditCard,
    userName: "Rayulu",
    planName: "Ultra Pack (399 Credits)",
    amount: 399,
    paymentId: "pay_CR399XLA",
    orderId: "order_CR_399",
    itemType: "credits",
  },
  {
    id: "credits_mega",
    title: "Invoice: Mega Pack - 280 Credits (₹299)",
    icon: CreditCard,
    userName: "Rayulu",
    planName: "Mega Pack (280 Credits)",
    amount: 299,
    paymentId: "pay_CR280XLB",
    orderId: "order_CR_280",
    itemType: "credits",
  },
  {
    id: "credits_standard",
    title: "Invoice: Standard Pack - 170 Credits (₹199)",
    icon: CreditCard,
    userName: "Rayulu",
    planName: "Standard Pack (170 Credits)",
    amount: 199,
    paymentId: "pay_CR170XLC",
    orderId: "order_CR_170",
    itemType: "credits",
  },
  {
    id: "credits_micro",
    title: "Invoice: Micro Pack - 80 Credits (₹99)",
    icon: CreditCard,
    userName: "Rayulu",
    planName: "Micro Pack (80 Credits)",
    amount: 99,
    paymentId: "pay_CR80XLD",
    orderId: "order_CR_80",
    itemType: "credits",
  },
  {
    id: "credits_single",
    title: "Invoice: Single Pack - 1 Credit (₹10)",
    icon: CreditCard,
    userName: "Rayulu",
    planName: "Single Pack (1 Credit)",
    amount: 10,
    paymentId: "pay_CR1XLE",
    orderId: "order_CR_1",
    itemType: "credits",
  },
];

export default function EmailPreviewPage() {
  const [selectedPreset, setSelectedPreset] = useState<string>("welcome_email");
  const [deviceMode, setDeviceMode] = useState<"desktop" | "mobile">("desktop");
  
  // Form State
  const [userName, setUserName] = useState("Rayulu");
  const [planName, setPlanName] = useState("PrepAssist Account Activation");
  const [amount, setAmount] = useState<number | string>("Free");
  const [paymentId, setPaymentId] = useState("");
  const [orderId, setOrderId] = useState("");
  const [itemType, setItemType] = useState<"plan" | "credits" | "storage" | "general" | "account_update">("general");
  const [daysRemaining, setDaysRemaining] = useState(3);
  const [targetEmail, setTargetEmail] = useState("rayulumukku@gmail.com");

  // Rendered HTML & UI State
  const [renderedHtml, setRenderedHtml] = useState<string>("");
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [sendResult, setSendResult] = useState<{ success: boolean; message: string } | null>(null);
  const [copied, setCopied] = useState(false);

  // Apply Preset
  const [activeChanges, setActiveChanges] = useState<{
    tierChange?: any;
    creditsChange?: any;
    cloudVaultChange?: any;
    adminNote?: string;
  }>({});

  const handleSelectPreset = (preset: Preset) => {
    setSelectedPreset(preset.id);
    setUserName(preset.userName);
    setPlanName(preset.planName);
    setAmount(preset.amount);
    setPaymentId(preset.paymentId);
    setOrderId(preset.orderId);
    setItemType(preset.itemType);
    if (preset.daysRemaining !== undefined) {
      setDaysRemaining(preset.daysRemaining);
    }
    setActiveChanges({
      tierChange: preset.tierChange,
      creditsChange: preset.creditsChange,
      cloudVaultChange: preset.cloudVaultChange,
      adminNote: preset.adminNote,
    });
  };

  // Fetch or regenerate preview
  useEffect(() => {
    let isCancelled = false;
    const updatePreview = async () => {
      setLoadingPreview(true);
      try {
        let templateType = "invoice";
        if (selectedPreset === "welcome_email") {
          templateType = "welcome";
        } else if (selectedPreset.startsWith("expiry_reminder")) {
          templateType = "expiry_reminder";
        } else if (selectedPreset.startsWith("subscription_expired")) {
          templateType = "subscription_expired";
        } else if (selectedPreset === "credits_depleted") {
          templateType = "credits_depleted";
        } else if (selectedPreset.startsWith("account_update")) {
          templateType = "account_update";
        }

        const res = await fetch("/api/email/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            template: templateType,
            to: targetEmail,
            userName,
            planName,
            amount,
            paymentId,
            orderId,
            itemType,
            daysRemaining,
            tierChange: activeChanges.tierChange,
            creditsChange: activeChanges.creditsChange,
            cloudVaultChange: activeChanges.cloudVaultChange,
            adminNote: activeChanges.adminNote,
          }),
        });
        const data = await res.json();
        if (!isCancelled && data.html) {
          setRenderedHtml(data.html);
        }
      } catch (err) {
        console.error("Failed to generate preview:", err);
      } finally {
        if (!isCancelled) setLoadingPreview(false);
      }
    };

    updatePreview();
    return () => {
      isCancelled = true;
    };
  }, [selectedPreset, userName, planName, amount, paymentId, orderId, itemType, daysRemaining, targetEmail, activeChanges]);

  // Dispatch Test Email
  const handleSendTest = async () => {
    if (!targetEmail) {
      alert("Please enter a destination email address.");
      return;
    }
    setIsSending(true);
    setSendResult(null);

    let endpoint = "/api/email/receipt";
    let payload: any = {
      to: targetEmail,
      userName,
      planName,
      amount,
      paymentId,
      orderId,
      itemType,
    };

    if (selectedPreset === "welcome_email") {
      endpoint = "/api/email/welcome";
      payload = { to: targetEmail, userName };
    } else if (selectedPreset.startsWith("expiry_reminder")) {
      endpoint = "/api/email/expiry-reminder";
      payload = {
        to: targetEmail,
        userName,
        planName,
        daysRemaining,
      };
    } else if (selectedPreset.startsWith("subscription_expired")) {
      endpoint = "/api/email/subscription-expired";
      payload = {
        to: targetEmail,
        userName,
        planName,
        expiredDate: new Date().toISOString(),
      };
    } else if (selectedPreset === "credits_depleted") {
      endpoint = "/api/email/credits-depleted";
      payload = {
        to: targetEmail,
        userName,
        lastFeatureUsed: "Sentence X-Ray Engine",
      };
    } else if (selectedPreset.startsWith("account_update")) {
      endpoint = "/api/email/account-update";
      payload = {
        to: targetEmail,
        userName,
        tierChange: activeChanges.tierChange,
        creditsChange: activeChanges.creditsChange,
        cloudVaultChange: activeChanges.cloudVaultChange,
        adminNote: activeChanges.adminNote,
      };
    }

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSendResult({ success: true, message: `Dispatched to ${targetEmail} (ID: ${data.messageId || "OK"})` });
      } else {
        setSendResult({ success: false, message: data.error || "Failed to dispatch email" });
      }
    } catch (e: any) {
      setSendResult({ success: false, message: e?.message || "Network Error" });
    } finally {
      setIsSending(false);
    }
  };

  const handleCopyHtml = () => {
    if (renderedHtml) {
      navigator.clipboard.writeText(renderedHtml);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100 flex flex-col font-sans selection:bg-indigo-500 selection:text-white">
      {/* Top Navbar */}
      <header className="h-16 border-b border-slate-800/80 bg-[#0f172a]/90 backdrop-blur px-6 flex items-center justify-between sticky top-0 z-30">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-emerald-500 flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <Mail className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight text-white flex items-center gap-2">
              Email Template Studio <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">Hostinger SMTP Active</span>
            </h1>
            <p className="text-xs text-slate-400">Live preview & visual validator for transactional subscription receipts</p>
          </div>
        </div>

        {/* Device Viewport Toggle & Actions */}
        <div className="flex items-center gap-3">
          <div className="bg-slate-900 border border-slate-700/60 p-1 rounded-xl flex items-center gap-1">
            <button
              onClick={() => setDeviceMode("desktop")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                deviceMode === "desktop"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Monitor className="w-3.5 h-3.5" /> Desktop
            </button>
            <button
              onClick={() => setDeviceMode("mobile")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                deviceMode === "mobile"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" /> Mobile
            </button>
          </div>

          <button
            onClick={handleCopyHtml}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-700 hover:border-slate-600 bg-slate-800/80 hover:bg-slate-800 text-xs font-medium text-slate-200 transition-all"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? "Copied!" : "Copy HTML"}
          </button>

          <a
            href={
              selectedPreset === "welcome_email"
                ? `/api/email/preview?template=welcome&name=${encodeURIComponent(userName)}&email=${encodeURIComponent(targetEmail)}`
                : selectedPreset.startsWith("expiry_reminder")
                ? `/api/email/preview?template=expiry_reminder&plan=${encodeURIComponent(planName)}&days=${daysRemaining}&name=${encodeURIComponent(userName)}&email=${encodeURIComponent(targetEmail)}`
                : selectedPreset === "credits_depleted"
                ? `/api/email/preview?template=credits_depleted&name=${encodeURIComponent(userName)}&email=${encodeURIComponent(targetEmail)}`
                : `/api/email/preview?plan=${encodeURIComponent(planName)}&amount=${amount}&name=${encodeURIComponent(userName)}&payId=${encodeURIComponent(paymentId)}&type=${itemType}&email=${encodeURIComponent(targetEmail)}`
            }
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-700 hover:border-slate-600 bg-slate-800/80 hover:bg-slate-800 text-xs font-medium text-slate-200 transition-all"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Open Tab
          </a>
        </div>
      </header>

      {/* Main Studio Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        {/* Left Sidebar: Controls & Presets */}
        <aside className="w-full lg:w-96 border-r border-slate-800/80 bg-[#0c1220] p-6 overflow-y-auto flex flex-col gap-6">
          
          {/* Preset Cards */}
          <div>
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3 block">
              Quick Presets
            </label>
            <div className="grid grid-cols-1 gap-2">
              {PRESETS.map((preset) => {
                const Icon = preset.icon;
                const isSelected = selectedPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    onClick={() => handleSelectPreset(preset)}
                    className={`flex items-center justify-between p-3 rounded-xl border text-left transition-all ${
                      isSelected
                        ? "border-indigo-500 bg-indigo-500/10 text-white shadow-sm shadow-indigo-500/10"
                        : "border-slate-800/80 bg-slate-900/40 text-slate-300 hover:border-slate-700 hover:bg-slate-900/80"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${isSelected ? "bg-indigo-600 text-white" : "bg-slate-800 text-slate-400"}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="truncate">
                        <div className="text-xs font-semibold truncate">{preset.title}</div>
                        <div className="text-[11px] text-slate-400">₹{preset.amount}</div>
                      </div>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-indigo-400 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          <hr className="border-slate-800" />

          {/* Dynamic Payload Form */}
          <div className="space-y-4">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-400 block">
              Customize Payload
            </label>

            <div>
              <label className="text-xs text-slate-400 mb-1 block">Recipient Name</label>
              <input
                type="text"
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                className="w-full bg-slate-900/80 border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 transition-colors"
                placeholder="Student Name"
              />
            </div>

            <div>
              <label className="text-xs text-slate-400 mb-1 block">Plan / Product Name</label>
              <input
                type="text"
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                className="w-full bg-slate-900/80 border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 transition-colors"
                placeholder="e.g. PrepAssist Pro Plan"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Amount (₹)</label>
                <input
                  type="text"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full bg-slate-900/80 border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 transition-colors"
                  placeholder="1499"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Item Badge Type</label>
                <select
                  value={itemType}
                  onChange={(e) => setItemType(e.target.value as any)}
                  className="w-full bg-slate-900/80 border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 transition-colors"
                >
                  <option value="plan">Plan Upgrade</option>
                  <option value="credits">Credit Pack</option>
                  <option value="storage">Storage Pack</option>
                  <option value="general">General</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Payment ID</label>
                <input
                  type="text"
                  value={paymentId}
                  onChange={(e) => setPaymentId(e.target.value)}
                  className="w-full bg-slate-900/80 border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-indigo-500 transition-colors"
                  placeholder="pay_..."
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Order ID</label>
                <input
                  type="text"
                  value={orderId}
                  onChange={(e) => setOrderId(e.target.value)}
                  className="w-full bg-slate-900/80 border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-indigo-500 transition-colors"
                  placeholder="order_..."
                />
              </div>
            </div>
          </div>

          <hr className="border-slate-800" />

          {/* Test Email Dispatcher */}
          <div className="space-y-3 bg-slate-900/60 p-4 rounded-xl border border-slate-800/80">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
              <Send className="w-3.5 h-3.5" /> Dispatch Real Test Email
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Send this exact rendered template directly to any inbox via Hostinger SMTP (<code className="text-slate-300">support@prepassist.in</code>).
            </p>

            <input
              type="email"
              value={targetEmail}
              onChange={(e) => setTargetEmail(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 transition-colors"
              placeholder="Enter test email..."
            />

            <button
              onClick={handleSendTest}
              disabled={isSending}
              className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold py-2.5 rounded-lg flex items-center justify-center gap-2 shadow-sm shadow-emerald-500/20 transition-all cursor-pointer"
            >
              {isSending ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Sending via Hostinger...
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" /> Send Test Email Now
                </>
              )}
            </button>

            {sendResult && (
              <div
                className={`p-2.5 rounded-lg text-xs leading-relaxed border ${
                  sendResult.success
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                    : "bg-rose-500/10 border-rose-500/30 text-rose-300"
                }`}
              >
                {sendResult.success ? "✓ " : "✕ "}
                {sendResult.message}
              </div>
            )}
          </div>
        </aside>

        {/* Right Area: Live Interactive Preview Stage */}
        <main className="flex-1 bg-[#050811] flex flex-col items-center justify-start p-6 lg:p-10 overflow-y-auto relative">
          {loadingPreview && (
            <div className="absolute top-4 right-4 bg-indigo-600/80 backdrop-blur text-white text-xs px-3 py-1.5 rounded-full flex items-center gap-2 shadow-lg animate-pulse">
              <RefreshCw className="w-3 h-3 animate-spin" /> Updating Preview...
            </div>
          )}

          {/* Canvas Wrapper */}
          <div
            className={`transition-all duration-300 shadow-2xl rounded-2xl overflow-hidden border border-slate-700/60 bg-white ${
              deviceMode === "mobile" ? "w-[380px] h-[780px]" : "w-full max-w-[620px] min-h-[700px]"
            }`}
          >
            {/* Fake Browser/Mobile Bar */}
            <div className="bg-slate-100 border-b border-slate-200 px-4 py-2 flex items-center justify-between select-none">
              <div className="flex items-center gap-1.5">
                <div className="w-2.5 h-2.5 rounded-full bg-rose-400" />
                <div className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                <div className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
              </div>
              <div className="text-[11px] font-mono text-slate-500 truncate max-w-[240px]">
                {selectedPreset === "welcome_email" 
                  ? "Welcome Onboarding" 
                  : (selectedPreset.startsWith("expiry_reminder") 
                      ? `Expiry Notice: ${planName}` 
                      : (selectedPreset === "credits_depleted" 
                          ? "Alert: Credits Depleted" 
                          : `Receipt: ${planName}`))}
              </div>
              <div className="text-[10px] text-slate-400 font-medium">
                {deviceMode === "mobile" ? "380 × 780" : "600px Responsive"}
              </div>
            </div>

            {/* Live iframe */}
            <iframe
              title="Email Template Live Preview"
              srcDoc={renderedHtml}
              className="w-full h-[calc(100%-37px)] border-0"
            />
          </div>
        </main>
      </div>
    </div>
  );
}
