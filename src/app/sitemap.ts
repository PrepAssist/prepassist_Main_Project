import { MetadataRoute } from 'next';
import { getPublishedBlogPosts } from '@/lib/blog';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = 'https://prepassist.in';

  const blogs = await getPublishedBlogPosts();

  const blogEntries: MetadataRoute.Sitemap = blogs.map((blog) => ({
    url: `${baseUrl}/blog/${blog.slug}`,
    lastModified: new Date(blog.createdAt),
    changeFrequency: 'weekly',
    priority: 0.8,
  }));

  const servicePages = [
    'upsc-topic-wise-ai-explanation',
    'ai-for-upsc-conceptual-clarity',
    'sentence-explanation-tool-for-students',
    'upsc-depth-study-tool',
    'ai-based-concept-builder-upsc',
    'upsc-paragraph-wise-notes',
    'explain-upsc-topics-with-ai',
    'ncert-explanation-app-for-upsc',
    'ai-explanation-for-ncert',
    'upsc-topic-deep-explanation-ai',
    'line-by-line-explanation-upsc',
    'upsc-concept-explanation-app',
    'ai-powered-upsc-study-platform',
    'ai-mentor-for-civil-services',
    'personalised-ai-tutor-upsc',
    'ai-based-upsc-coaching-app',
    'subject-wise-ai-mentor-upsc',
    'ai-for-environment-upsc',
    'ai-for-geography-upsc',
    'ai-for-economy-upsc',
    'ai-for-history-upsc-preparation',
    'ai-for-polity-preparation-upsc',
    'upsc-ai-assistant',
    'ai-tutor-for-upsc',
    'ai-upsc-study-tool',
    'ai-for-upsc-preparation',
    'ai-powered-upsc-coaching-alternative',
    'ai-study-app-for-upsc-aspirants',
    'ai-upsc-preparation-platform',
    'ai-upsc-test-series',
    'ai-vs-traditional-upsc-coaching',
    'best-ai-app-for-upsc-2025',
    'best-ai-tool-for-upsc-preparation',
    'best-app-for-upsc-mains-writing-practice',
    'free-ai-tool-for-upsc-notes',
    'pdf-to-quiz-generator-upsc',
    'prepassist-upsc-app',
    'prepassist-vs-unacademy-ai',
    'upsc-ai-answer-writing-practice',
    'upsc-ai-app',
    'upsc-ai-mock-test-platform',
    'upsc-app-with-pdf-quiz-maker',
    'upsc-current-affairs-ai-tool',
    'upsc-mains-answer-evaluation-ai',
    'upsc-mains-answer-checker-online',
    'upsc-notes-maker-ai',
    'upsc-preparation-app-with-ai',
    'upsc-study-app-with-current-affairs'
  ];

  const serviceEntries: MetadataRoute.Sitemap = servicePages.map((page) => ({
    url: `${baseUrl}/services/${page}`,
    lastModified: new Date(),
    changeFrequency: 'monthly',
    priority: 0.8,
  }));

  return [
    {
      url: `${baseUrl}`,
      lastModified: new Date(),
      changeFrequency: 'yearly',
      priority: 1,
    },
    {
      url: `${baseUrl}/blog`,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/services`,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/pricing`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    ...blogEntries,
    ...serviceEntries,
  ];
}
