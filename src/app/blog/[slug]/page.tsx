"use client";

import { useEffect, useState } from "react";
import { getBlogBySlug, BlogPost } from "@/lib/blog";
import { useParams, useRouter } from "next/navigation";
import { Loader2, ArrowLeft, Calendar } from "lucide-react";
import Link from "next/link";
import Image from "next/image";

export default function BlogPostPage() {
    const params = useParams();
    const router = useRouter();
    const slug = typeof params.slug === 'string' ? params.slug : '';
    
    const [blog, setBlog] = useState<BlogPost | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const fetchBlog = async () => {
            if (!slug) return;
            try {
                const data = await getBlogBySlug(slug);
                // If blog doesn't exist or is still a draft, return 404
                if (!data || data.status !== 'published') {
                    router.push('/404');
                    return;
                }
                setBlog(data);
                
                // Update SEO Meta Tags dynamically
                document.title = data.metaTitle || data.title;
                let metaDesc = document.querySelector('meta[name="description"]');
                if (!metaDesc) {
                    metaDesc = document.createElement('meta');
                    metaDesc.setAttribute('name', 'description');
                    document.head.appendChild(metaDesc);
                }
                metaDesc.setAttribute('content', data.metaDescription || `Read ${data.title} on PrepAssist Insights.`);
            } catch (e) {
                console.error(e);
                router.push('/404');
            } finally {
                setIsLoading(false);
            }
        };
        fetchBlog();
    }, [slug, router]);

    if (isLoading) {
        return (
            <div className="min-h-screen bg-slate-50 flex justify-center items-center">
                <Loader2 className="w-12 h-12 animate-spin text-indigo-500" />
            </div>
        );
    }

    if (!blog) return null;

    return (
        <div className="min-h-screen bg-slate-50 text-slate-900 font-sans selection:bg-indigo-500/20 pt-24 pb-20">
            <div className="max-w-4xl mx-auto px-6">
                <Link href="/blog" className="inline-flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-indigo-600 transition-colors mb-10">
                    <ArrowLeft className="w-4 h-4" /> Back to Insights
                </Link>

                <div className="mb-10 text-center md:text-left">
                    <div className="flex items-center justify-center md:justify-start gap-2 text-sm font-bold text-indigo-500 mb-4 uppercase tracking-widest">
                        <Calendar className="w-4 h-4" />
                        {new Date(blog.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}
                    </div>
                    <h1 className="text-4xl md:text-6xl font-black tracking-tight text-[#0f172a] leading-[1.1] mb-8">
                        {blog.title}
                    </h1>
                </div>

                {blog.coverImage && (
                    <div className="w-full h-64 md:h-[500px] relative rounded-3xl overflow-hidden mb-12 shadow-xl border border-slate-200">
                        <Image src={blog.coverImage} alt={blog.title} fill className="object-cover" unoptimized priority />
                    </div>
                )}

                {/* Rich Text Rendering Area */}
                <article 
                    className="prose prose-lg md:prose-xl prose-slate max-w-none 
                               prose-headings:font-black prose-headings:tracking-tight prose-headings:text-slate-900
                               prose-a:text-indigo-600 prose-a:no-underline hover:prose-a:underline prose-a:font-bold
                               prose-img:rounded-2xl prose-img:shadow-lg prose-img:border prose-img:border-slate-100"
                    dangerouslySetInnerHTML={{ __html: blog.content }}
                />
                
                <div className="mt-16 pt-8 border-t border-slate-200 text-center">
                    <p className="text-slate-500 font-medium">Enjoyed this article? Share it with your fellow aspirants.</p>
                </div>
            </div>
        </div>
    );
}
