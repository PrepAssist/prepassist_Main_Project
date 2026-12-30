import type { Metadata } from 'next';
import { adminDb } from '@/lib/firebase-admin';
import { isValidFirestoreId } from '@/lib/community/types';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const defaultMeta: Metadata = {
    title: 'Community Brief | PrepAssist',
    description: 'Original UPSC briefs and Mains discussions on PrepAssist Community.',
    icons: {
      icon: '/og-community-logo.jpg',
      apple: '/og-community-logo.jpg',
    },
    openGraph: {
      title: 'Community Brief | PrepAssist',
      description: 'Original UPSC briefs and Mains discussions on PrepAssist Community.',
      images: [
        {
          url: '/og-community-logo.jpg',
          width: 1024,
          height: 1024,
          alt: 'PrepAssist',
        },
      ],
      type: 'article',
    },
    twitter: {
      card: 'summary',
      title: 'Community Brief | PrepAssist',
      description: 'Original UPSC briefs and Mains discussions on PrepAssist Community.',
      images: ['/og-community-logo.jpg'],
    },
  };

  try {
    const { id } = await params;
    if (!adminDb || !isValidFirestoreId(id)) return defaultMeta;

    const snap = await adminDb.collection('community_posts').doc(id).get();
    if (!snap.exists) return defaultMeta;

    const data = snap.data();
    // STRICT privacy guard: never expose private, draft, flagged, or removed posts in OG metadata
    if (!data || data.status !== 'active' || data.visibility === 'private') {
      return defaultMeta;
    }

    const title = String(data.title || 'Community Brief').trim().slice(0, 120);
    const description = String(
      data.summary || 'Original UPSC brief and Mains discussion on PrepAssist Community.'
    )
      .trim()
      .slice(0, 200);

    return {
      title,
      description,
      icons: {
        icon: '/og-community-logo.jpg',
        apple: '/og-community-logo.jpg',
      },
      openGraph: {
        title,
        description,
        siteName: 'PrepAssist',
        type: 'article',
        images: [
          {
            url: '/og-community-logo.jpg',
            width: 1024,
            height: 1024,
            alt: title,
          },
        ],
      },
      twitter: {
        card: 'summary',
        title,
        description,
        images: ['/og-community-logo.jpg'],
      },
    };
  } catch {
    return defaultMeta;
  }
}

export default function CommunityPostLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
