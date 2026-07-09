import { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = 'https://prepassist.com';

  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/blog', '/services', '/pricing'],
      disallow: [
        '/admin/', 
        '/login', 
        '/api/', 
        '/cloud-vault/', 
        '/dashboard/', 
        '/account/',
        '/ai-mentor/',
        '/ai-prelims/',
        '/calendar/',
        '/daily-news/',
        '/evaluate/',
        '/mains-bank/',
        '/mindmaps/',
        '/notes-tracker/',
        '/payment-failed/',
        '/payment-success/',
        '/progress/',
        '/question-bank/',
        '/quiz/',
        '/rag-notes/',
        '/raw-notes/',
        '/saved-articles/',
        '/support/',
        '/update-password/',
        '/xray-reader/'
      ],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
