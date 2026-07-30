import type { Metadata } from "next";
import DashboardLayout from "@/components/DashboardLayout";
import AuthGuard from "@/components/AuthGuard";
import Script from "next/script";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PrepAssist V2 | Your Personal AI Mentor",
  description: "Advanced RAG-driven AI platform for rigorous UPSC Civil Services Preparation natively extracting test structures dynamically.",
  icons: {
    icon: "/favicon.ico",
    shortcut: "/favicon.ico",
    apple: "/favicon.ico",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
    >
      <head>
        <Script
          strategy="afterInteractive"
          src="https://www.googletagmanager.com/gtag/js?id=G-7SK33BJQWG"
        />
        <Script id="google-analytics" strategy="afterInteractive">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());

            gtag('config', 'G-7SK33BJQWG');
          `}
        </Script>
      </head>
      <body className="min-h-full flex flex-col bg-[#020617] text-white font-sans">
        <AuthGuard>
          <DashboardLayout>
            {children}
          </DashboardLayout>
        </AuthGuard>
        <Analytics endpoint="https://v.vercel-analytics.com/v1/script" />
      </body>
    </html>
  );
}
