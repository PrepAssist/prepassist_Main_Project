"use client";

import { useState } from "react";
import { Mail, Phone, HeadphonesIcon, CheckCircle2, Loader2 } from "lucide-react";
import { db } from "@/lib/firebase";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";

export default function SupportPage() {
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    category: "",
    description: "",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);

    try {
      await addDoc(collection(db, "support_requests"), {
        ...formData,
        status: "open",
        createdAt: serverTimestamp(),
      });
      setIsSuccess(true);
      setFormData({ name: "", email: "", category: "", description: "" });
    } catch (err: any) {
      console.error("Error submitting support request:", err);
      setError("Failed to submit request. Please try again or contact us directly.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 font-sans">
      <div className="max-w-5xl w-full bg-white rounded-[32px] p-8 md:p-12 shadow-xl border border-slate-200/60 relative overflow-hidden flex flex-col md:flex-row gap-12">
        {/* Subtle decorative background element */}
        <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-50 rounded-full blur-[80px] -translate-y-1/2 translate-x-1/2 pointer-events-none"></div>
        
        {/* Left Side - Contact Info */}
        <div className="relative z-10 w-full md:w-5/12 flex flex-col">
          <div className="w-16 h-16 bg-indigo-100 text-indigo-600 rounded-2xl flex items-center justify-center mb-8 shadow-sm">
            <HeadphonesIcon className="w-8 h-8" />
          </div>
          
          <h1 className="text-3xl md:text-4xl font-black text-slate-900 tracking-tight mb-4">
            How can we help?
          </h1>
          <p className="text-slate-600 font-medium text-lg mb-10">
            Our support team is always ready to assist you with any questions or technical issues regarding your PrepAssist workspace.
          </p>

          <div className="space-y-6 mt-auto">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
                <Phone className="w-5 h-5 text-indigo-600" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-500 uppercase tracking-wider mb-1">Call Us</p>
                <p className="text-lg font-black text-slate-800">+91 9986099916</p>
              </div>
            </div>
            
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5 text-indigo-600" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-500 uppercase tracking-wider mb-1">Email Us</p>
                <a href="mailto:vamsi.gdv@gmail.com" className="text-lg font-black text-indigo-600 hover:text-indigo-700 transition-colors">
                  vamsi.gdv@gmail.com
                </a>
              </div>
            </div>
            <p className="text-sm text-slate-500 font-medium mt-4">Expected email response time: 2-4 hours</p>
          </div>
        </div>

        {/* Right Side - Support Form */}
        <div className="relative z-10 w-full md:w-7/12 bg-slate-50 rounded-2xl p-6 md:p-8 border border-slate-200/60 shadow-inner">
          {isSuccess ? (
            <div className="h-full flex flex-col items-center justify-center text-center space-y-4 py-12">
              <div className="w-20 h-20 bg-emerald-100 text-emerald-500 rounded-full flex items-center justify-center mb-2 shadow-sm">
                <CheckCircle2 className="w-10 h-10" />
              </div>
              <h3 className="text-2xl font-black text-slate-800">Request Received</h3>
              <p className="text-slate-600 font-medium max-w-sm">
                Thank you for reaching out. We have received your support request and will get back to you shortly.
              </p>
              <button onClick={() => setIsSuccess(false)} className="mt-6 px-6 py-3 bg-white border border-slate-200 rounded-xl font-bold text-slate-700 hover:bg-slate-100 transition-colors">
                Submit Another Request
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="w-full space-y-4 text-left">
              <h3 className="text-xl font-bold text-slate-800 mb-6 border-b border-slate-200 pb-4">Submit a Request</h3>
              
              {error && (
                <div className="bg-rose-50 text-rose-600 p-4 rounded-xl text-sm font-bold border border-rose-200 mb-4">
                  {error}
                </div>
              )}

              <div className="space-y-1">
                <label className="text-sm font-bold text-slate-700">Full Name</label>
                <input 
                  type="text" 
                  value={formData.name}
                  onChange={(e) => setFormData({...formData, name: e.target.value})}
                  placeholder="John Doe" 
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-medium" 
                  required 
                />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-bold text-slate-700">Email Address</label>
                <input 
                  type="email" 
                  value={formData.email}
                  onChange={(e) => setFormData({...formData, email: e.target.value})}
                  placeholder="john@example.com" 
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-medium" 
                  required 
                />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-bold text-slate-700">Issue Category</label>
                <select 
                  value={formData.category}
                  onChange={(e) => setFormData({...formData, category: e.target.value})}
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-medium" 
                  required
                >
                  <option value="">Select a category...</option>
                  <option value="billing">Billing & Subscriptions</option>
                  <option value="technical">Technical Issue</option>
                  <option value="account">Account Access</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-sm font-bold text-slate-700">Description</label>
                <textarea 
                  value={formData.description}
                  onChange={(e) => setFormData({...formData, description: e.target.value})}
                  placeholder="Please describe your issue in detail..." 
                  rows={4} 
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-medium resize-none" 
                  required
                />
              </div>
              <button 
                type="submit" 
                disabled={isSubmitting}
                className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:bg-indigo-400 text-white py-3.5 rounded-xl font-bold text-lg shadow-lg shadow-indigo-600/20 transition-colors mt-2 flex justify-center items-center h-[54px]"
              >
                {isSubmitting ? <Loader2 className="w-6 h-6 animate-spin" /> : "Submit Request"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
