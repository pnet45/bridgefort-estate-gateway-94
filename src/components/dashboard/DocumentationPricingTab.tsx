import React, { useEffect, useState } from "react";
import TestDocumentMode from "@/components/admin/TestDocumentMode";
import ClientDocumentationStatus from "./ClientDocumentationStatus";
import ClientDocumentationOverview from "./ClientDocumentationOverview";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/auth";
import { useEcommerce } from "@/contexts/ecommerce";
import { supabase } from "@/integrations/supabase/client";
import { useNavigate } from "react-router-dom";

interface DocumentationType {
  id: string;
  name: string;
  price: number;
  description: string;
}

interface EstateLite {
  id: string;
  name: string;
  location: string;
}

interface DocPricing {
  estate_id: string;
  survey_plan: number | null;
  deed_of_assignment: number | null;
  plot_demarcation: number | null;
  plot_maintenance_fee: number | null;
}

// Maps a documentation_types.name to the matching admin-set field on
// estate_doc_pricing, so each estate's admin-configured fee is what the
// client actually pays instead of the flat, estate-agnostic default price.
const DOC_TYPE_TO_PRICING_FIELD: Record<string, keyof Omit<DocPricing, 'estate_id'>> = {
  'Deed of Assignment': 'deed_of_assignment',
  'Survey & Estate Layout': 'survey_plan',
  'Plot Demarcation': 'plot_demarcation',
};

const DocumentationPricingTab: React.FC = () => {
  const { user } = useAuth();
  const { addToCart, cart } = useEcommerce();
  const navigate = useNavigate();
  const [estates, setEstates] = useState<EstateLite[]>([]);
  const [documentationTypes, setDocumentationTypes] = useState<DocumentationType[]>([]);
  const [docPricing, setDocPricing] = useState<Record<string, DocPricing>>({});
  const [loading, setLoading] = useState(true);
  const [profileCompleted, setProfileCompleted] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [pricingUnavailable, setPricingUnavailable] = useState(false);

  useEffect(() => {
    if (user) fetchData();
  }, [user]);

  const fetchData = async () => {
    setLoading(true);
    setLoadError("");
    setPricingUnavailable(false);
    try {
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("profile_completion_percentage")
        .eq("id", user.id)
        .single();
      if (profileError) throw profileError;
      setProfileCompleted(Number(profile?.profile_completion_percentage ?? 0) >= 50);

      const [estatesResult, docTypesResult, pricingResult] = await Promise.all([
        supabase.from("estate").select("id, name, location"),
        supabase.from("documentation_types").select("*").order("price", { ascending: false }),
        supabase.from("estate_doc_pricing").select("*"),
      ]);

      const queryIssues = [estatesResult.error ? "estate list" : "", docTypesResult.error ? "documentation services" : "", pricingResult.error ? "estate-specific pricing" : ""].filter(Boolean);
      if (queryIssues.length) setLoadError("Some documentation information could not be loaded (" + queryIssues.join(", ") + "). Refresh before making a purchase.");
      if (estatesResult.error || docTypesResult.error) {
        setEstates([]);
        setDocumentationTypes([]);
      } else {
        setEstates(estatesResult.data || []);
        setDocumentationTypes(docTypesResult.data || []);
      }
      if (pricingResult.error) setPricingUnavailable(true);
      if (!pricingResult.error && pricingResult.data) {
        const map: Record<string, DocPricing> = {};
        pricingResult.data.forEach((p: any) => { map[p.estate_id] = p; });
        setDocPricing(map);
      }
    } catch (error) {
      console.error("Error fetching data:", error);
      setLoadError("Your documentation pricing could not be loaded. Please refresh or contact Client Service before making a purchase.");
    } finally {
      setLoading(false);
    }
  };

  const getEstateDocTotal = (estateId: string) => {
    const p = docPricing[estateId];
    if (!p) return documentationTypes.reduce((t, d) => t + d.price, 0);
    return (p.survey_plan || 0) + (p.deed_of_assignment || 0) + (p.plot_demarcation || 0) + (p.plot_maintenance_fee || 0);
  };

  // Resolves what the client actually pays for a single documentation type
  // on a given estate: the admin's per-estate fee if one has been set,
  // falling back to the generic documentation_types price otherwise.
  const getEstateDocTypePrice = (estateId: string, docType: DocumentationType) => {
    const p = docPricing[estateId];
    const field = DOC_TYPE_TO_PRICING_FIELD[docType.name];
    if (p && field && p[field] !== null && p[field] !== undefined) {
      return p[field] as number;
    }
    return docType.price;
  };

  const handleAddDocumentationToCart = (estate: EstateLite, docType: DocumentationType) => {
    if (loadError || pricingUnavailable) {
      toast({ title: "Pricing unavailable", description: "Refresh the documentation prices before adding this service to your cart.", variant: "destructive" });
      return;
    }
    if (!profileCompleted) {
      toast({ title: "Profile Incomplete", description: "Please complete your profile first.", variant: "destructive" });
      navigate('/profile');
      return;
    }
    const price = getEstateDocTypePrice(estate.id, docType);
    addToCart({
      id: `doc-${estate.id}-${docType.id}`,
      propertyId: estate.id,
      propertyName: `${estate.name} - ${docType.name}`,
      location: estate.location,
      plotNumber: 0, size: 0, imageUrl: "/placeholder.svg",
      pricePerPlot: price,
      propertyType: "Documentation",
    }, 1);
    toast({ title: "Added to Cart", description: `${docType.name} for ${estate.name} (₦${price.toLocaleString()}) added.` });
  };

  const handleAddBundleToCart = (estate: EstateLite) => {
    if (loadError || pricingUnavailable) {
      toast({ title: "Pricing unavailable", description: "Refresh the documentation prices before adding this bundle to your cart.", variant: "destructive" });
      return;
    }
    if (!profileCompleted) {
      toast({ title: "Profile Incomplete", description: "Please complete your profile first.", variant: "destructive" });
      navigate('/profile');
      return;
    }
    const bundlePrice = getEstateDocTotal(estate.id);
    addToCart({
      id: `doc-bundle-${estate.id}`,
      propertyId: estate.id,
      propertyName: `${estate.name} - Complete Documentation Bundle`,
      location: estate.location,
      plotNumber: 0, size: 0, imageUrl: "/placeholder.svg",
      pricePerPlot: bundlePrice,
      propertyType: "Documentation Bundle",
    }, 1);
    toast({ title: "Bundle Added", description: `Complete bundle for ${estate.name} (₦${bundlePrice.toLocaleString()}).` });
  };

  if (loading) return <div>Loading...</div>;

  if (!profileCompleted) {
    return (
      <Card>
        <CardHeader><CardTitle>Documentation Services</CardTitle></CardHeader>
        <CardContent>
          <div className="text-center p-6">
            <p className="text-muted-foreground mb-4">Please complete your profile to access documentation services.</p>
            <Button onClick={() => navigate('/profile')}>Complete Profile</Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div>
      {loadError && <div role="alert" className="mb-4 flex flex-col gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100 sm:flex-row sm:items-center sm:justify-between"><span>{loadError}</span><Button variant="outline" onClick={() => void fetchData()} className="min-h-10">Refresh prices</Button></div>}
      <div className="relative mb-4 isolate overflow-hidden rounded-3xl border border-violet-900/30 bg-slate-950 shadow-[8px_8px_22px_rgba(35,25,55,0.18)]">
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-cover bg-center" style={{ backgroundImage: "url('https://images.unsplash.com/photo-1450101499163-c8848c66ca85?auto=format&fit=crop&w=1800&q=85')" }} />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-slate-950/75 dark:bg-slate-950/80" />
        <div className="relative z-10 min-h-[190px] p-5 sm:min-h-[210px] sm:p-7">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-300">Bridgefort Client Services</p>
          <h2 className="mt-1 text-2xl font-extrabold text-white sm:text-3xl">Documentation Centre</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-white/90">View current documentation fees for each estate, understand what each document covers, and follow the payment and issuance status of documents connected to your property. Official documents become available in your account only after Bridgefort has completed and issued them.</p>
        </div>
      </div>
      <ClientDocumentationOverview />
      <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
        <details className="group min-w-0 overflow-hidden rounded-3xl border border-white/70 bg-white/80 shadow-[7px_7px_20px_rgba(35,25,55,0.10),-4px_-4px_14px_rgba(255,255,255,0.85)] backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/80">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-5 hover:bg-violet-50/50 dark:hover:bg-violet-950/20">
            <div><h3 className="font-bold text-slate-950 dark:text-white">Available Documentation Services</h3><p className="mt-1 text-xs text-muted-foreground">Tap to view document descriptions and standard prices.</p></div>
            <span className="shrink-0 text-xs font-semibold text-violet-700 dark:text-violet-300 group-open:hidden">Expand +</span>
            <span className="hidden shrink-0 text-xs font-semibold text-violet-700 dark:text-violet-300 group-open:inline">Collapse −</span>
          </summary>
          <div className="border-t border-violet-200/60 p-4 dark:border-violet-900/50">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {documentationTypes.map((docType) => (
                <div key={docType.id} className="rounded-2xl border border-violet-200/80 bg-gradient-to-br from-violet-50 via-white to-white p-4 shadow-[inset_2px_2px_5px_rgba(0,0,0,0.04),4px_4px_12px_rgba(35,25,55,0.06)] dark:border-violet-900/60 dark:from-violet-950/50 dark:via-slate-900 dark:to-slate-900">
                  <h4 className="font-semibold text-primary">{docType.name}</h4>
                  <p className="mt-2 text-2xl font-extrabold tracking-tight text-violet-900 dark:text-violet-200">₦{docType.price.toLocaleString()}</p>
                  <p className="text-sm text-muted-foreground">{docType.description}</p>
                </div>
              ))}
            </div>
          </div>
        </details>

        <details className="group min-w-0 overflow-hidden rounded-3xl border border-white/70 bg-white/80 shadow-[7px_7px_20px_rgba(35,25,55,0.10),-4px_-4px_14px_rgba(255,255,255,0.85)] backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/80">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-5 hover:bg-violet-50/50 dark:hover:bg-violet-950/20">
            <div><h3 className="font-bold text-slate-950 dark:text-white">Estate-specific documentation prices</h3><p className="mt-1 text-xs text-muted-foreground">Expand an estate to view itemised fees and add documents.</p></div>
            <span className="shrink-0 text-xs font-semibold text-violet-700 dark:text-violet-300 group-open:hidden">Expand +</span>
            <span className="hidden shrink-0 text-xs font-semibold text-violet-700 dark:text-violet-300 group-open:inline">Collapse −</span>
          </summary>
          <div className="border-t border-violet-200/60 p-4 dark:border-violet-900/50">
            {estates.length === 0 ? <div>No estates found.</div> : (
              <div className="space-y-3">
                {estates.map((estate) => {
                  const bundleTotal = getEstateDocTotal(estate.id);
                  return (
                    <details key={estate.id} className="group/estate rounded-2xl border border-border/70 bg-card/70 p-4 shadow-[inset_2px_2px_5px_rgba(0,0,0,0.04),4px_4px_12px_rgba(35,25,55,0.06)] backdrop-blur-xl">
                      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3">
                        <div><h4 className="text-lg font-semibold text-primary">{estate.name}</h4><p className="text-sm text-muted-foreground">{estate.location}</p></div>
                        <div className="text-right"><p className="text-xs text-muted-foreground">Complete bundle</p><p className="text-xl font-extrabold text-primary">₦{bundleTotal.toLocaleString()}</p><span className="text-xs font-semibold text-violet-700 dark:text-violet-300 group-open/estate:hidden">View itemised prices +</span><span className="hidden text-xs font-semibold text-violet-700 dark:text-violet-300 group-open/estate:inline">Hide itemised prices −</span></div>
                      </summary>
                      <div className="mt-4 border-t border-border/70 pt-4">
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-muted-foreground">Choose individual documents or add the full bundle.</p><Button size="sm" onClick={() => handleAddBundleToCart(estate)} className="bg-violet-800 text-white hover:bg-violet-900">Add Complete Bundle</Button></div>
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                          {documentationTypes.map((docType) => {
                            const itemId = `doc-${estate.id}-${docType.id}`;
                            const isAdded = cart?.find(item => item.plot.id === itemId) !== undefined;
                            const price = getEstateDocTypePrice(estate.id, docType);
                            return (
                              <div key={docType.id} className="flex items-center justify-between gap-3 rounded-xl border p-3">
                                <div className="min-w-0"><div className="font-medium">{docType.name}</div><div className="text-lg font-bold text-primary">₦{price.toLocaleString()}</div></div>
                                <Button size="sm" variant="secondary" disabled={isAdded} onClick={() => handleAddDocumentationToCart(estate, docType)}>{isAdded ? "Added" : "Add"}</Button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </details>
                  );
                })}
              </div>
            )}
          </div>
        </details>
      </div>
      <div className="mt-6"><ClientDocumentationStatus /></div>

      <div className="mt-6 space-y-3">
        <div className="rounded-2xl border border-emerald-200/70 bg-emerald-50/80 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/25">
          <h3 className="font-bold text-emerald-950 dark:text-emerald-100">Your document status</h3>
          <p className="mt-1 text-sm text-emerald-900/80 dark:text-emerald-200/80">Payment confirmation and document preparation are handled against your property record. A document is downloadable only after an authorised Bridgefort administrator completes and issues it.</p>
        </div>
        {user?.email?.toLowerCase() === "testmail11@bridgeforthomes.com" && <TestDocumentMode mode="customer" />}
      </div>
    </div>
  );
};

export default DocumentationPricingTab;
