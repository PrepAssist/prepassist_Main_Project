import type { Metadata } from "next";
import CommunityShell from "@/components/community/CommunityShell";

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
  return <CommunityShell>{children}</CommunityShell>;
}
