import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import DOMPurify from 'dompurify';
import { ArrowLeft, Share2 } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import PhoneContactBar from '@/components/PhoneContactBar';
import { Button } from '@/components/ui/button';
import { getAnnouncementById, announcementItems } from '@/data/announcements';
import { supabase } from '@/integrations/supabase/client';
import { toast } from '@/hooks/use-toast';

const setMeta = (name: string, content: string, attr: 'name' | 'property' = 'name') => {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${name}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, name);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
};

const setJsonLd = (id: string, data: object) => {
  let el = document.head.querySelector<HTMLScriptElement>(`script[id="${id}"]`);
  if (!el) {
    el = document.createElement('script');
    el.type = 'application/ld+json';
    el.id = id;
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
};

const removeJsonLd = (id: string) => {
  const el = document.head.querySelector<HTMLScriptElement>(`script[id="${id}"]`);
  if (el) el.remove();
};

const ARTICLE_LD_ID = 'announcement-article-jsonld';
const BREADCRUMB_LD_ID = 'announcement-breadcrumb-jsonld';

const stripHtml = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

const AnnouncementArticle = () => {
  const { id } = useParams<{ id: string }>();
  const [cmsArticle, setCmsArticle] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setCmsArticle(null);
    setLoading(true);
    if (!id) {
      setLoading(false);
      return () => { active = false; };
    }
    const loadCMSArticle = async () => {
      const { data, error } = await (supabase as any)
        .from('content_items')
        .select('id,title,excerpt,body,image_url,created_at,updated_at,metadata')
        .eq('id', id)
        .eq('page', 'home')
        .eq('content_type', 'announcement')
        .eq('is_published', true)
        .maybeSingle();
      if (error) console.error('Could not load CMS announcement:', error);
      if (active && data) {
        setCmsArticle({
          id: data.id,
          title: data.title,
          text: data.excerpt || (data.body || '').slice(0, 180),
          img: data.image_url || '/lovable-uploads/PropertyHero.png',
          fullContent: data.body || data.excerpt || '',
          datePublished: data.created_at?.slice(0, 10),
          dateModified: data.updated_at?.slice(0, 10),
          seoTitle: data.metadata?.seo_title || data.title,
          seoDescription: data.metadata?.seo_description || data.excerpt || data.title,
        });
      }
      if (active) setLoading(false);
    };
    void loadCMSArticle();
    return () => { active = false; };
  }, [id]);

  const article = cmsArticle || (id ? getAnnouncementById(id) : undefined);

  useEffect(() => {
    if (!article && loading) return;
    if (!article) {
      document.title = 'Announcement Not Found | Bridgefort Homes Development Ltd';
      removeJsonLd(ARTICLE_LD_ID);
      removeJsonLd(BREADCRUMB_LD_ID);
      return;
    }
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const seoTitle = article.seoTitle || article.title;
    const desc = (article.seoDescription || article.text || article.title).slice(0, 158);
    const plainText = stripHtml(article.fullContent);
    const wordCount = plainText ? plainText.split(/\s+/).length : 0;
    const datePublished = article.datePublished || new Date().toISOString().slice(0, 10);
    const dateModified = article.dateModified || datePublished;

    document.title = `${seoTitle} | Bridgefort Homes Development Ltd`;
    setMeta('description', desc);
    setMeta('og:title', seoTitle, 'property');
    setMeta('og:description', desc, 'property');
    setMeta('og:type', 'article', 'property');
    setMeta('og:image', article.img, 'property');
    setMeta('og:url', url, 'property');
    setMeta('og:site_name', 'Bridgefort Homes Development Ltd', 'property');
    setMeta('article:published_time', datePublished, 'property');
    setMeta('article:modified_time', dateModified, 'property');
    setMeta('twitter:card', 'summary_large_image');
    setMeta('twitter:title', seoTitle);
    setMeta('twitter:description', desc);
    setMeta('twitter:image', article.img);

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = url;

    setJsonLd(ARTICLE_LD_ID, {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: article.title,
      description: desc,
      image: article.img,
      url: url,
      datePublished,
      dateModified,
      wordCount,
      author: {
        '@type': 'Organization',
        name: 'Bridgefort Homes Development Ltd',
        url: 'https://www.bridgeforthomes.com',
      },
      publisher: {
        '@type': 'Organization',
        name: 'Bridgefort Homes Development Ltd',
        logo: {
          '@type': 'ImageObject',
          url: 'https://www.bridgeforthomes.com/images/bridgefort-logo-2027.webp',
        },
      },
      mainEntityOfPage: {
        '@type': 'WebPage',
        '@id': url,
      },
    });

    setJsonLd(BREADCRUMB_LD_ID, {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: origin || '/' },
        { '@type': 'ListItem', position: 2, name: 'Announcements', item: `${origin}/#announcements` },
        { '@type': 'ListItem', position: 3, name: article.title, item: url },
      ],
    });

    return () => {
      removeJsonLd(ARTICLE_LD_ID);
      removeJsonLd(BREADCRUMB_LD_ID);
    };
  }, [article, loading]);

  const handleShare = async () => {
    const shareData = {
      title: article?.title ?? 'Bridgefort Announcement',
      text: article?.text ?? '',
      url: window.location.href,
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        await navigator.clipboard.writeText(window.location.href);
        toast({ title: 'Link copied', description: 'Shareable link copied to clipboard.' });
      }
    } catch {
      /* user cancelled */
    }
  };

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-background text-foreground">
      <Navbar />
      <PhoneContactBar />

      <main className="flex-grow pt-28 pb-16">
        <div className="container-custom max-w-4xl">
          <div className="mb-6 flex items-center justify-between">
            <Link
              to="/#announcements"
              className="inline-flex items-center text-estate-blue hover:underline text-sm"
            >
              <ArrowLeft className="w-4 h-4 mr-1" /> Back to Announcements
            </Link>
            {article && (
              <Button variant="outline" size="sm" onClick={handleShare}>
                <Share2 className="w-4 h-4 mr-2" /> Share
              </Button>
            )}
          </div>

          {loading && !article ? (
            <div className="rounded-xl border border-border bg-card p-8 text-center text-muted-foreground" aria-live="polite">Loading announcement…</div>
          ) : !article ? (
            <div className="rounded-xl border border-border bg-card p-5 text-center shadow sm:p-8">
              <h1 className="text-2xl font-bold text-estate-blue mb-3">Announcement not found</h1>
              <p className="text-muted-foreground mb-6">
                The announcement you're looking for may have been moved or removed.
              </p>
              <div className="flex flex-wrap gap-2 justify-center">
                {announcementItems.slice(0, 3).map((a) => (
                  <Link
                    key={a.id}
                    to={`/announcements/${a.id}`}
                    className="text-sm bg-estate-blue/10 text-estate-blue px-3 py-1.5 rounded-full hover:bg-estate-blue/20"
                  >
                    {a.title}
                  </Link>
                ))}
              </div>
            </div>
          ) : (
            <article className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
              <div className="w-full bg-muted flex items-center justify-center max-h-[70vh] sm:max-h-[60vh]">
                <img
                  src={article.img}
                  alt={article.title}
                  className="w-full h-auto max-h-[70vh] sm:max-h-[60vh] object-contain"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = '/lovable-uploads/PropertyHero.png';
                  }}
                />
              </div>

              <div className="p-5 sm:p-8 md:p-10">
                <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-estate-blue dark:text-purple-300 leading-tight mb-4">
                  {article.title}
                </h1>
                <p className="text-base sm:text-lg text-muted-foreground mb-6 leading-relaxed">
                  {article.text}
                </p>

                <div
                  className="prose prose-base dark:prose-invert sm:prose-lg max-w-none
                    prose-headings:text-foreground prose-headings:font-bold
                    prose-h2:mt-8 prose-h2:mb-4 prose-h3:mt-6 prose-h3:mb-3
                    prose-p:leading-relaxed prose-p:my-4
                    prose-img:rounded-lg prose-img:shadow prose-img:my-6
                    prose-li:my-1 prose-strong:text-foreground
                    prose-a:text-estate-blue dark:prose-a:text-blue-300 hover:prose-a:underline"
                  dangerouslySetInnerHTML={{
                    __html: DOMPurify.sanitize(article.fullContent, {
                      ALLOWED_TAGS: ['p', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'strong', 'em', 'a', 'img', 'span', 'br', 'div'],
                      ALLOWED_ATTR: ['href', 'src', 'alt', 'class', 'style'],
                    }),
                  }}
                />
              </div>
            </article>
          )}

          {article && (
            <section className="mt-12">
              <h2 className="text-xl font-bold text-estate-blue mb-4">More Announcements</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {announcementItems
                  .filter((a) => a.id !== article.id)
                  .slice(0, 4)
                  .map((a) => (
                    <Link
                      key={a.id}
                      to={`/announcements/${a.id}`}
                      className="flex min-w-0 gap-3 rounded-lg border border-border bg-card p-4 shadow-sm transition hover:shadow-md"
                    >
                      <img
                        src={a.img}
                        alt={a.title}
                        className="w-20 h-20 object-contain bg-muted rounded flex-shrink-0"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = '/lovable-uploads/PropertyHero.png';
                        }}
                      />
                      <div className="min-w-0">
                        <h3 className="line-clamp-2 text-sm font-semibold text-foreground">{a.title}</h3>
                        <p className="text-xs text-muted-foreground line-clamp-2 mt-1">{a.text}</p>
                      </div>
                    </Link>
                  ))}
              </div>
            </section>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default AnnouncementArticle;
