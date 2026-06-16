import React from "react";

export const metadata = {
  title: "Privacy Policy | PrepAssist",
  description: "Privacy Policy and Data Deletion instructions for PrepAssist.",
};

export default function PrivacyPolicy() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 py-12 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-4xl mx-auto bg-white p-8 md:p-12 shadow-sm rounded-2xl border border-slate-100">
        <h1 className="text-4xl font-extrabold text-slate-900 mb-6 tracking-tight">Privacy Policy</h1>
        <p className="text-sm text-slate-500 mb-10 uppercase tracking-wider font-semibold">Last Updated: June 16, 2026</p>

        <div className="space-y-8 text-slate-700 leading-relaxed">
          <section>
            <h2 className="text-2xl font-bold text-slate-900 mb-4">1. Introduction</h2>
            <p>
              Welcome to PrepAssist. We respect your privacy and are committed to protecting your personal data. 
              This privacy policy will inform you as to how we look after your personal data when you visit our website or use our mobile application (regardless of where you visit it from) and tell you about your privacy rights and how the law protects you.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-bold text-slate-900 mb-4">2. The Data We Collect About You</h2>
            <p className="mb-2">We may collect, use, store and transfer different kinds of personal data about you which we have grouped together as follows:</p>
            <ul className="list-disc pl-6 space-y-2">
              <li><strong>Identity Data:</strong> includes first name, last name, username or similar identifier (via Google Sign-In).</li>
              <li><strong>Contact Data:</strong> includes email address.</li>
              <li><strong>User Content:</strong> includes study notes, PDFs, and essays that you voluntarily upload to generate AI feedback and quizzes.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-2xl font-bold text-slate-900 mb-4">3. How We Use Your Data</h2>
            <p>
              We will only use your personal data when the law allows us to. Most commonly, we will use your personal data to provide and improve the PrepAssist service, specifically to generate tailored study materials, notes, and AI evaluations of your essays. 
              We do <strong>not</strong> sell your data to third-party advertising networks.
            </p>
          </section>

          <section className="bg-indigo-50 p-6 rounded-xl border border-indigo-100">
            <h2 className="text-2xl font-bold text-indigo-900 mb-4">4. Account and Data Deletion</h2>
            <p className="mb-4 text-indigo-800">
              You have the right to request the deletion of your personal data and your account. 
            </p>
            <h3 className="font-bold text-indigo-900 mb-2">How to Delete Your Data:</h3>
            <ul className="list-decimal pl-6 space-y-2 text-indigo-800">
              <li><strong>Inside the App:</strong> You can delete individual study notes, PDFs, and quizzes directly from your Cloud Vault and Notes Tracker.</li>
              <li><strong>Full Account Deletion:</strong> To request a complete deletion of your account and all associated data, please send an email to <strong>support@prepassist.in</strong> with the subject line <em>"Account Deletion Request"</em> from the email address associated with your account.</li>
            </ul>
            <p className="mt-4 text-sm text-indigo-700">
              Upon receiving your request, we will securely delete your account, email address, and all associated files and notes from our active databases within 30 days.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-bold text-slate-900 mb-4">5. Data Security</h2>
            <p>
              We have put in place appropriate security measures to prevent your personal data from being accidentally lost, used or accessed in an unauthorised way, altered or disclosed. All data transmitted between the app and our servers is encrypted in transit using HTTPS.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-bold text-slate-900 mb-4">6. Contact Us</h2>
            <p>
              If you have any questions about this privacy policy or our privacy practices, please contact us at <strong>support@prepassist.in</strong>.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
