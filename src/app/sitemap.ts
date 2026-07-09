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
    'aiforupscpreparation',
    'aipoweredupsccoachingalternative',
    'aistudyappforupscaspirants',
    'aiupscpreparationplatform',
    'aiupsctestseries',
    'aivstraditionalupsccoaching',
    'bestaiappforupsc2025',
    'bestaitoolforupscpreparation',
    'bestappforupscmainswritingpractice',
    'freeaitoolforupscnotes',
    'pdftoquizgeneratorupsc',
    'prepassistupscapp',
    'prepassistvsunacademyai',
    'upscaianswerwritingpractice',
    'upscaiapp',
    'upscaimocktestplatform',
    'upscappwithpdfquizmaker',
    'upsccurrentaffairsaitool',
    'upscmainanswerevaluationai',
    'upscmainsanswercheckeronline',
    'upscnotesmakerai',
    'upscpreparationappwithai',
    'upscstudyappwithcurrentaffairs'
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
