import type { Metadata } from "next";

export const metadata: Metadata = {
  icons: {
    icon: "/og-community-logo.jpg",
    apple: "/og-community-logo.jpg",
  },
  openGraph: {
    siteName: "PrepAssist",
    images: [
      {
        url: "/og-community-logo.jpg",
        width: 1024,
        height: 1024,
        alt: "PrepAssist",
      },
    ],
  },
  twitter: {
    card: "summary",
    images: ["/og-community-logo.jpg"],
  },
};

export default function CommunityLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div
      className="min-h-screen w-full bg-[#FFFFFF] text-[#181818] selection:bg-[#FF6719]/20 selection:text-[#181818]"
      style={{ colorScheme: "light" }}
    >
      {children}
    </div>
  );
}
