
import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';

import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import BlogDetail from '@/components/blog/BlogDetail';
import BlogNewsletter from '@/components/blog/BlogNewsletter';
import PhoneContactBar from '@/components/PhoneContactBar';
import { realEstateArticles } from '@/data/realEstateContent';
import { customerServiceWeekPost } from '@/data/customerServiceWeekPost';
import { salesStrategyBlogPost } from '@/data/salesStrategyBlogPost';
import { valentineBlogPost } from '@/data/valentineBlogPost';
import { listenForPublicDataRevalidation, readPublicDataCache, subscribePublicDataCache, writePublicDataCache } from '@/lib/publicDataCache';

// Convert markdown-ish content to basic HTML for rendering in BlogDetail
const markdownToHtml = (content: string) =>
  content
    .replace(/^### (.*$)/gm, '<h3 class="text-lg font-semibold mb-2 text-estate-brown mt-6">$1</h3>')
    .replace(/^## (.*$)/gm, '<h2 class="text-xl font-semibold mb-3 text-estate-blue mt-8">$1</h2>')
    .replace(/^# (.*$)/gm, '<h1 class="text-2xl font-bold mb-4 text-estate-blue">$1</h1>')
    .replace(/^\s*[-*] (.*)$/gm, '<li class="mb-1">$1</li>')
    .replace(/(<li[\s\S]*?<\/li>)(\n(?!<li))/g, '<ul class="list-disc pl-7 my-4">$1</ul>$2')
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    .replace(/\n\n/g, '</p><p class="mb-4">');

const BlogPost = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = (location.state as { from?: string } | null)?.from;

  const handleBackToBlog = () => {
    // Return to the originating blog URL when opened from the listing; direct
    // article visits always have a safe, deterministic Blog fallback.
    navigate(returnTo?.startsWith('/blog') ? returnTo : '/blog');
  };
  const initialCache = id ? readPublicDataCache<{ post: any; authorProfile: any }>(`public-blog-detail:${id}`) : null;
  const [post, setPost] = useState<any>(initialCache?.post || null);
  const [authorProfile, setAuthorProfile] = useState<any>(initialCache?.authorProfile || null);
  const [loading, setLoading] = useState(!initialCache);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;

    // Static editorial articles are bundled with the application and need no
    // database round-trip or browser cache.
    const staticArticle = realEstateArticles.find((article: any) => article.id === id);
    const editorialArticle = [customerServiceWeekPost, salesStrategyBlogPost, valentineBlogPost].find((article) => article.id === id);

    if (editorialArticle) {
      const articleContent = /<[a-z][\s\S]*>/i.test(editorialArticle.content)
        ? editorialArticle.content
        : `<p class="mb-4">${markdownToHtml(editorialArticle.content)}</p>`;
      setPost({
        id: editorialArticle.id,
        title: editorialArticle.title,
        excerpt: editorialArticle.excerpt,
        content: articleContent,
        category: editorialArticle.category,
        image_path: editorialArticle.image,
        created_at: editorialArticle.publishedAt,
      });
      setAuthorProfile({ first_name: 'Bridgefort', last_name: 'Homes' });
      setError(null);
      setLoading(false);
      return () => { active = false; };
    }

    if (staticArticle) {
      setPost({
        id: staticArticle.id,
        title: staticArticle.title,
        excerpt: staticArticle.excerpt,
        content: `<p class="mb-4">${markdownToHtml(staticArticle.content)}</p>`,
        category: staticArticle.category,
        image_path: staticArticle.image,
        created_at: staticArticle.date,
      });
      setAuthorProfile({ first_name: 'Bridgefort', last_name: 'Homes' });
      setError(null);
      setLoading(false);
      return () => { active = false; };
    }

    const cacheKey = `public-blog-detail:${id}`;
    const cached = readPublicDataCache<{ post: any; authorProfile: any }>(cacheKey);
    if (cached) {
      setPost(cached.post);
      setAuthorProfile(cached.authorProfile);
      setLoading(false);
    } else {
      setLoading(true);
    }

    const fetchPost = async () => {
      try {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
        const { data: cmsItem, error: cmsError } = await (supabase as any)
          .from('content_items')
          .select('*')
          .eq('page', 'blog')
          .eq('content_type', 'blog_post')
          .eq('is_published', true)
          .eq(isUuid ? 'id' : 'slug', id)
          .maybeSingle();
        if (cmsError) throw cmsError;

        let data: any = null;
        let nextAuthor: any = null;
        if (cmsItem) {
          if (cmsItem.created_by) {
            const { data: author } = await supabase
              .from('profiles')
              .select('first_name, last_name')
              .eq('id', cmsItem.created_by)
              .maybeSingle();
            nextAuthor = author || null;
          }
          data = {
            ...cmsItem,
            content: `<p class="mb-4">${markdownToHtml(cmsItem.body || '')}</p>`,
            image_path: cmsItem.image_url || null,
          };
        } else {
          const { data: legacyPost, error: legacyError } = await supabase
            .from('posts')
            .select('*')
            .eq('id', id)
            .eq('published', true)
            .maybeSingle();
          if (legacyError) throw legacyError;
          data = legacyPost;
          if (data?.author_id) {
            const { data: author } = await supabase
              .from('profiles')
              .select('first_name, last_name')
              .eq('id', data.author_id)
              .maybeSingle();
            nextAuthor = author || null;
          }
        }

        if (!data) {
          window.localStorage.removeItem(`bridgefort:public-data:v1:${cacheKey}`);
          if (active) {
            setError('Post not found or not published');
            setPost(null);
            setAuthorProfile(null);
            setLoading(false);
          }
          return;
        }

        if (!active) return;
        writePublicDataCache(cacheKey, { post: data, authorProfile: nextAuthor });
        setPost(data);
        setAuthorProfile(nextAuthor);
        setError(null);
      } catch (fetchError) {
        console.error('Error fetching post:', fetchError);
        if (active && !cached) {
          setError('Failed to load the post');
          setPost(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void fetchPost();
    const channel = supabase
      .channel(`public_blog_detail_${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'content_items' }, (payload) => {
        const previous = payload.old as Record<string, unknown> | undefined;
        const next = payload.new as Record<string, unknown> | undefined;
        if (previous?.id === id || next?.id === id || previous?.slug === id || next?.slug === id) void fetchPost();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'posts' }, (payload) => {
        const previous = payload.old as Record<string, unknown> | undefined;
        const next = payload.new as Record<string, unknown> | undefined;
        if (previous?.id === id || next?.id === id) void fetchPost();
      })
      .subscribe();
    const stopRevalidation = listenForPublicDataRevalidation(cacheKey, () => void fetchPost());
    const stopCacheSync = subscribePublicDataCache<{ post: any; authorProfile: any }>(cacheKey, (next) => {
      setPost(next.post);
      setAuthorProfile(next.authorProfile);
      setLoading(false);
    });

    return () => {
      active = false;
      stopRevalidation();
      stopCacheSync();
      void supabase.removeChannel(channel);
    };
  }, [id]);

  // Pass author profile to BlogDetail as "profiles"
  let mergedPost = post;
  if (post && authorProfile) {
    mergedPost = { ...post, profiles: authorProfile };
  }

  // SEO + JSON-LD (Article + BreadcrumbList) injection
  useEffect(() => {
    if (!mergedPost) return;

    const ARTICLE_LD_ID = 'blog-article-jsonld';
    const BREADCRUMB_LD_ID = 'blog-breadcrumb-jsonld';
    const url = `${window.location.origin}/blog/${mergedPost.id}`;
    const authorName = authorProfile
      ? `${authorProfile.first_name ?? ''} ${authorProfile.last_name ?? ''}`.trim() || 'Bridgefort Homes Development Ltd'
      : 'Bridgefort Homes Development Ltd';

    // Strip HTML to compute wordCount
    const plain = (mergedPost.content || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const wordCount = plain ? plain.split(' ').length : 0;

    const seoTitle = mergedPost.metadata?.seo_title || mergedPost.title;
    const seoDescription = mergedPost.metadata?.seo_description || mergedPost.excerpt || mergedPost.title;
    document.title = `${seoTitle} | Bridgefort Homes Development Ltd`;

    const setMeta = (key: string, value: string, attr: 'name' | 'property' = 'name') => {
      let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', value);
    };

    setMeta('description', seoDescription);
    setMeta('og:title', seoTitle, 'property');
    setMeta('og:description', seoDescription, 'property');
    setMeta('og:image', mergedPost.image_path || '', 'property');
    setMeta('og:url', url, 'property');
    setMeta('og:type', 'article', 'property');
    setMeta('article:published_time', mergedPost.created_at, 'property');
    setMeta('twitter:card', 'summary_large_image');
    setMeta('twitter:title', seoTitle);
    setMeta('twitter:description', seoDescription);
    if (mergedPost.image_path) setMeta('twitter:image', mergedPost.image_path);

    const setJsonLd = (id: string, data: object) => {
      let el = document.getElementById(id) as HTMLScriptElement | null;
      if (!el) {
        el = document.createElement('script');
        el.id = id;
        el.type = 'application/ld+json';
        document.head.appendChild(el);
      }
      el.text = JSON.stringify(data);
    };

    setJsonLd(ARTICLE_LD_ID, {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: mergedPost.title,
      description: mergedPost.excerpt,
      image: mergedPost.image_path ? [mergedPost.image_path] : undefined,
      datePublished: mergedPost.created_at,
      dateModified: mergedPost.updated_at || mergedPost.created_at,
      wordCount,
      author: { '@type': 'Person', name: authorName },
      publisher: {
        '@type': 'Organization',
        name: 'Bridgefort Homes Development Ltd',
        logo: {
          '@type': 'ImageObject',
          url: `${window.location.origin}/images/bridgefort-logo-2027.webp`,
        },
      },
      mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    });

    setJsonLd(BREADCRUMB_LD_ID, {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: window.location.origin },
        { '@type': 'ListItem', position: 2, name: 'Blog', item: `${window.location.origin}/blog` },
        { '@type': 'ListItem', position: 3, name: mergedPost.title, item: url },
      ],
    });

    return () => {
      document.getElementById(ARTICLE_LD_ID)?.remove();
      document.getElementById(BREADCRUMB_LD_ID)?.remove();
    };
  }, [mergedPost, authorProfile]);

  return (
    <div className="flex flex-col min-h-screen">
      <Navbar />
      <PhoneContactBar />

      <main className="flex-grow pt-28 pb-12">
        <div className="container-custom mb-5">
          <button
            type="button"
            onClick={handleBackToBlog}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-estate-blue/40 hover:text-estate-blue dark:hover:text-blue-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-estate-blue focus-visible:ring-offset-2" aria-label="Return to the blog article list"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Blog
          </button>
        </div>
        {loading ? (
          <div className="container-custom space-y-6 py-10" aria-label="Loading article">
            <div className="h-4 w-32 animate-pulse rounded bg-muted" />
            <div className="aspect-[16/9] animate-pulse rounded-3xl bg-muted" />
            <div className="h-9 w-4/5 animate-pulse rounded bg-muted" />
            <div className="h-4 w-1/3 animate-pulse rounded bg-muted" />
            <div className="space-y-3 pt-4">
              <div className="h-4 w-full animate-pulse rounded bg-muted" />
              <div className="h-4 w-full animate-pulse rounded bg-muted" />
              <div className="h-4 w-5/6 animate-pulse rounded bg-muted" />
              <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
            </div>
          </div>
        ) : error ? (
          <div className="container-custom">
            <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-6 text-center">
              <h2 className="text-xl text-destructive font-medium mb-2">Error</h2>
              <p className="text-destructive">{error}</p>
            </div>
          </div>
        ) : mergedPost ? (
          <>
            <BlogDetail post={mergedPost} />
            <BlogNewsletter />
          </>
        ) : null}
      </main>

      <Footer />
    </div>
  );
};

export default BlogPost;

