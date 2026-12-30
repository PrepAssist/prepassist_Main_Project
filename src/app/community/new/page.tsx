"use client";

import { useState, useRef, useEffect, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Upload,
  Link2,
  ShieldCheck,
  ImagePlus,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  FileEdit,
  Send,
  Eye,
  Lock,
  Globe,
  X,
  ChevronDown,
  HelpCircle,
  ExternalLink,
  Bookmark,
  Search,
  Tags,
  Layers,
  Save,
  Plus,
} from "lucide-react";
import { getAuthToken } from "@/lib/auth";
import {
  GS_TAGS,
  GS_TAG_STYLES,
  PRESET_COVERS,
  getPresetCoverForTag,
  parseHashtags,
  safeExternalUrl,
  safeJson,
  type CoverType,
  type DepthContext,
  type GsTag,
  type MainsAnalysis,
  type PostVisibility,
} from "@/lib/community/types";
import { getTaxonomySuggestionsForGs, sanitizeTaxonomyTags } from "@/lib/community/taxonomy";

const LOCAL_DRAFT_KEY = "community_composer_draft_v1";

interface ResourceSearchItem {
  id: string;
  title: string;
  summary?: string;
  gs_tag: GsTag;
  author_handle: string;
  score?: number;
}

function linesToArray(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.replace(/^[-•*]\s*/, "").trim())
    .filter(Boolean);
}

export default function NewCommunityPostPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 flex items-center justify-center text-[#6B645C] text-sm gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#C2410C]" /> Loading composer...
        </div>
      }
    >
      <NewCommunityPostInner />
    </Suspense>
  );
}

function NewCommunityPostInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editPostId = searchParams?.get("edit") || null;
  const channelSlugParam = searchParams?.get("channel") || null;
  const clippingInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  // Ultimate-plan Channel publication state
  const [myChannel, setMyChannel] = useState<{ id: string; slug: string; name: string } | null>(null);
  const [isUltimateOwner, setIsUltimateOwner] = useState(false);
  const [selectedChannelId, setSelectedChannelId] = useState<string>("");

  // Editing existing draft/post state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingStatus, setEditingStatus] = useState<"draft" | "active" | "flagged" | null>(null);
  const [loadingEdit, setLoadingEdit] = useState(false);

  // 3-step flow: Source -> Edit -> Preview & Publish
  const [step, setStep] = useState<"source" | "compose" | "preview">("source");
  const [sourceTab, setSourceTab] = useState<"image" | "link">("image");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedFilePreview, setSelectedFilePreview] = useState<string | null>(null);
  const [pastedUrl, setPastedUrl] = useState("");
  const [pastedText, setPastedText] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [clippingNotice, setClippingNotice] = useState<string | null>(null);

  // Editable Composer fields
  const [title, setTitle] = useState("");
  const [gsTag, setGsTag] = useState<GsTag>("GS2");
  const [visibility, setVisibility] = useState<PostVisibility>("public");
  const [tagsInput, setTagsInput] = useState("");
  const [summary, setSummary] = useState("");
  const [takeaways, setTakeaways] = useState<string[]>(["", "", ""]);
  const [discussionPrompt, setDiscussionPrompt] = useState("");
  const [notes, setNotes] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");

  // Deeper Mains-style analysis fields
  const [showMainsEditor, setShowMainsEditor] = useState(true);
  const [maBackground, setMaBackground] = useState("");
  const [maForText, setMaForText] = useState("");
  const [maChallengesText, setMaChallengesText] = useState("");
  const [maWayForwardText, setMaWayForwardText] = useState("");
  const [maStaticLinksInput, setMaStaticLinksInput] = useState("");

  // Dual-layer Deep Context Pack
  const [showDepthEditor, setShowDepthEditor] = useState(true);
  const [dcExplainerParagraphs, setDcExplainerParagraphs] = useState<string[]>([""]);
  const [dcPrelimsFactsText, setDcPrelimsFactsText] = useState("");
  const [dcDataCommitteesText, setDcDataCommitteesText] = useState("");

  // Two-tier normalized UPSC taxonomy tags (20-25 total for 60% matching)
  const [taxonomyTags, setTaxonomyTags] = useState<string[]>([]);
  const [showTaxonomyEditor, setShowTaxonomyEditor] = useState(false);
  const [taxonomyAddInput, setTaxonomyAddInput] = useState("");

  // Manual Pinned Resources (max 5 public posts)
  const [pinnedResources, setPinnedResources] = useState<ResourceSearchItem[]>([]);
  const [resourceQuery, setResourceQuery] = useState("");
  const [resourceResults, setResourceResults] = useState<ResourceSearchItem[]>([]);
  const [searchingResources, setSearchingResources] = useState(false);
  const resourceSearchSeqRef = useRef(0);

  // Safe Draft state (Firestore + localStorage backup)
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftSavedNotice, setDraftSavedNotice] = useState<string | null>(null);
  const [localDraftAvailable, setLocalDraftAvailable] = useState(false);

  // Safe Cover Image (supports instant local preview before upload!)
  const [coverType, setCoverType] = useState<CoverType>("preset");
  const [coverImageUrl, setCoverImageUrl] = useState<string>(PRESET_COVERS[0].url);
  const [pendingCoverFile, setPendingCoverFile] = useState<File | null>(null);
  const [localCoverPreview, setLocalCoverPreview] = useState<string | null>(null);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);

  // Publish state
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [flaggedBanner, setFlaggedBanner] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (localCoverPreview) URL.revokeObjectURL(localCoverPreview);
    };
  }, [localCoverPreview]);

  useEffect(() => {
    return () => {
      if (selectedFilePreview) URL.revokeObjectURL(selectedFilePreview);
    };
  }, [selectedFilePreview]);

  // Fetch owner's channel (if any) + active Ultimate status
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const token = await getAuthToken();
        if (!token) return;
        const res = await fetch("/api/community/channels?mine=1", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await safeJson(res);
        if (!res.ok || cancelled) return;
        setIsUltimateOwner(Boolean(data.is_ultimate));
        if (data.my_channel) {
          setMyChannel({
            id: data.my_channel.id,
            slug: data.my_channel.slug,
            name: data.my_channel.name,
          });
          if (channelSlugParam && channelSlugParam === data.my_channel.slug && data.is_ultimate) {
            setSelectedChannelId(data.my_channel.id);
          }
        }
      } catch {
        // non-fatal
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [channelSlugParam]);

  // Load existing draft/post when ?edit=<id> is provided
  useEffect(() => {
    if (!editPostId) return;
    let cancelled = false;
    (async () => {
      setLoadingEdit(true);
      setPublishError(null);
      try {
        const token = await getAuthToken();
        if (!token) throw new Error("Please sign in to edit this post.");
        const res = await fetch(`/api/community/posts/${encodeURIComponent(editPostId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await safeJson(res);
        if (!res.ok) throw new Error(data.error || "Could not load post for editing.");
        if (!data.is_author && !data.is_moderator) {
          throw new Error("You can only edit your own posts.");
        }
        if (cancelled) return;
        const p = data.post;
        setEditingId(p.id);
        setEditingStatus(p.status);
        setTitle(p.title || "");
        setSummary(p.summary || "");
        setGsTag(GS_TAGS.includes(p.gs_tag) ? p.gs_tag : "GS2");
        setVisibility(p.visibility === "private" ? "private" : "public");
        setSelectedChannelId(typeof p.channel_id === "string" ? p.channel_id : "");
        setTagsInput(Array.isArray(p.tags) ? p.tags.join(", ") : "");
        setTaxonomyTags(Array.isArray(p.taxonomy_tags) ? p.taxonomy_tags : []);
        const tk = Array.isArray(p.takeaways_json) ? p.takeaways_json : [];
        setTakeaways([tk[0] || "", tk[1] || "", tk[2] || ""]);
        setDiscussionPrompt(p.discussion_prompt || "");
        setNotes(p.notes || "");
        setSourceUrl(p.source_url || "");
        if (p.cover_image_url) setCoverImageUrl(p.cover_image_url);
        setCoverType(p.cover_type === "user_upload" ? "user_upload" : "preset");
        if (p.cover_type === "user_upload") setRightsConfirmed(true);

        if (p.mains_analysis) {
          setMaBackground(p.mains_analysis.background || "");
          setMaForText((p.mains_analysis.arguments_for || []).join("\n"));
          setMaChallengesText((p.mains_analysis.challenges || []).join("\n"));
          setMaWayForwardText((p.mains_analysis.way_forward || []).join("\n"));
          setMaStaticLinksInput((p.mains_analysis.static_links || []).join(", "));
        }
        if (p.depth_context) {
          const paras = p.depth_context.explainer_paragraphs || [];
          setDcExplainerParagraphs(paras.length > 0 ? paras : [""]);
          setDcPrelimsFactsText((p.depth_context.prelims_facts || []).join("\n"));
          setDcDataCommitteesText((p.depth_context.data_committees || []).join("\n"));
        }
        if (Array.isArray(data.resolved_pinned_resources)) {
          setPinnedResources(
            data.resolved_pinned_resources
              .filter((r: any) => !r.unavailable && r.post_id)
              .map((r: any) => ({
                id: r.post_id,
                title: r.title || "Post",
                summary: r.summary,
                gs_tag: r.gs_tag || "GS2",
                author_handle: r.author_handle || "aspirant",
              }))
          );
        }
        setStep("compose");
      } catch (err: any) {
        if (!cancelled) setPublishError(err?.message || "Failed to load post.");
      } finally {
        if (!cancelled) setLoadingEdit(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [editPostId]);

  // Detect unsaved localStorage backup when creating a brand-new post
  useEffect(() => {
    if (editPostId) return;
    try {
      const saved = localStorage.getItem(LOCAL_DRAFT_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && (parsed.title || parsed.summary)) {
          setLocalDraftAvailable(true);
        }
      }
    } catch {
      // ignore
    }
  }, [editPostId]);

  // Debounced localStorage auto-save backup while composing a BRAND-NEW post only
  useEffect(() => {
    if (editPostId || editingId) return;
    if (step !== "compose" && step !== "preview") return;
    if (!title.trim() && !summary.trim()) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(
          LOCAL_DRAFT_KEY,
          JSON.stringify({
            title,
            summary,
            gsTag,
            visibility,
            tagsInput,
            taxonomyTags,
            takeaways,
            discussionPrompt,
            notes,
            sourceUrl,
            maBackground,
            maForText,
            maChallengesText,
            maWayForwardText,
            maStaticLinksInput,
            dcExplainerParagraphs,
            dcPrelimsFactsText,
            dcDataCommitteesText,
            pinnedResources,
            coverType:
              (coverType === "user_upload" && pendingCoverFile) || coverImageUrl.startsWith("blob:")
                ? "preset"
                : coverType,
            coverImageUrl:
              (coverType === "user_upload" && pendingCoverFile) || coverImageUrl.startsWith("blob:")
                ? getPresetCoverForTag(gsTag)
                : coverImageUrl,
            rightsConfirmed,
            savedAt: Date.now(),
          })
        );
      } catch {
        // ignore quota errors
      }
    }, 1200);
    return () => clearTimeout(timer);
  }, [
    editPostId,
    editingId,
    step,
    title,
    summary,
    gsTag,
    visibility,
    tagsInput,
    taxonomyTags,
    takeaways,
    discussionPrompt,
    notes,
    sourceUrl,
    maBackground,
    maForText,
    maChallengesText,
    maWayForwardText,
    maStaticLinksInput,
    dcExplainerParagraphs,
    dcPrelimsFactsText,
    dcDataCommitteesText,
    pinnedResources,
    coverType,
    coverImageUrl,
    pendingCoverFile,
    rightsConfirmed,
  ]);

  const restoreLocalDraft = () => {
    try {
      const raw = localStorage.getItem(LOCAL_DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      setTitle(d.title || "");
      setSummary(d.summary || "");
      if (GS_TAGS.includes(d.gsTag)) setGsTag(d.gsTag);
      setVisibility(d.visibility === "private" ? "private" : "public");
      setTagsInput(d.tagsInput || "");
      setTaxonomyTags(Array.isArray(d.taxonomyTags) ? d.taxonomyTags : []);
      setTakeaways(Array.isArray(d.takeaways) && d.takeaways.length ? d.takeaways : ["", "", ""]);
      setDiscussionPrompt(d.discussionPrompt || "");
      setNotes(d.notes || "");
      setSourceUrl(d.sourceUrl || "");
      setMaBackground(d.maBackground || "");
      setMaForText(d.maForText || "");
      setMaChallengesText(d.maChallengesText || "");
      setMaWayForwardText(d.maWayForwardText || "");
      setMaStaticLinksInput(d.maStaticLinksInput || "");
      setDcExplainerParagraphs(
        Array.isArray(d.dcExplainerParagraphs) && d.dcExplainerParagraphs.length
          ? d.dcExplainerParagraphs
          : [""]
      );
      setDcPrelimsFactsText(d.dcPrelimsFactsText || "");
      setDcDataCommitteesText(d.dcDataCommitteesText || "");
      if (Array.isArray(d.pinnedResources)) setPinnedResources(d.pinnedResources);
      if (d.coverImageUrl && typeof d.coverImageUrl === "string" && !d.coverImageUrl.startsWith("blob:")) {
        setCoverImageUrl(d.coverImageUrl);
        setCoverType(d.coverType === "user_upload" ? "user_upload" : "preset");
      }
      if (typeof d.rightsConfirmed === "boolean") setRightsConfirmed(d.rightsConfirmed);
      setLocalDraftAvailable(false);
      setStep("compose");
    } catch {
      setLocalDraftAvailable(false);
    }
  };

  const clearLocalDraft = () => {
    try {
      localStorage.removeItem(LOCAL_DRAFT_KEY);
    } catch {
      // ignore
    }
    setLocalDraftAvailable(false);
  };

  // Manual pin-resource search removed — related public posts (60%+ match) are auto-linked on publish.

  const buildDepthContext = (): DepthContext | null => {
    const dc: DepthContext = {
      explainer_paragraphs: dcExplainerParagraphs.map((p) => p.trim()).filter(Boolean).slice(0, 6),
      prelims_facts: linesToArray(dcPrelimsFactsText).slice(0, 6),
      data_committees: linesToArray(dcDataCommitteesText).slice(0, 6),
    };
    if (
      dc.explainer_paragraphs.length ||
      dc.prelims_facts.length ||
      dc.data_committees.length
    ) {
      return dc;
    }
    return null;
  };

  const parsedTags = parseHashtags(tagsInput);
  const effectiveCoverPreview =
    coverType === "user_upload" && localCoverPreview
      ? localCoverPreview
      : coverImageUrl;

  const buildMainsAnalysis = (): MainsAnalysis | null => {
    const ma: MainsAnalysis = {
      background: maBackground.trim(),
      arguments_for: linesToArray(maForText),
      challenges: linesToArray(maChallengesText),
      way_forward: linesToArray(maWayForwardText),
      static_links: maStaticLinksInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 8),
    };
    if (
      ma.background ||
      ma.arguments_for.length ||
      ma.challenges.length ||
      ma.way_forward.length ||
      ma.static_links.length
    ) {
      return ma;
    }
    return null;
  };

  const handleExtractDraft = async () => {
    setExtractError(null);
    setClippingNotice(null);
    setExtracting(true);

    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Please sign in to generate a draft.");

      let res: Response;
      if (sourceTab === "image") {
        if (!selectedFile) {
          throw new Error("Please select a newspaper clipping image first.");
        }
        const formData = new FormData();
        formData.append("image", selectedFile);
        if (pastedUrl.trim()) formData.append("source_url", pastedUrl.trim());
        res = await fetch("/api/community/extract-draft", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        });
      } else {
        const trimmedUrl = pastedUrl.trim();
        if (trimmedUrl && !/^https?:\/\//i.test(trimmedUrl) && pastedText.trim().length < 40) {
          throw new Error("Please include https:// at the start of your article URL.");
        }
        if (!trimmedUrl && pastedText.trim().length < 40) {
          throw new Error("Paste an article link or at least 40 characters of text.");
        }
        res = await fetch("/api/community/extract-draft", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            url: pastedUrl.trim() || undefined,
            text: pastedText.trim() || undefined,
          }),
        });
      }

      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Draft generation failed.");

      const d = data.draft;
      setTitle(d.title || "");
      setSummary(d.summary || "");
      const nextTag: GsTag = GS_TAGS.includes(d.gs_tag) ? d.gs_tag : "GS2";
      setGsTag(nextTag);
      setTagsInput(Array.isArray(d.tags) && d.tags.length > 0 ? d.tags.join(", ") : "");
      setTaxonomyTags(
        Array.isArray(d.taxonomy_tags) && d.taxonomy_tags.length > 0
          ? sanitizeTaxonomyTags(d.taxonomy_tags, d.tags || [], 25)
          : []
      );
      setTakeaways([
        d.takeaways?.[0] || "",
        d.takeaways?.[1] || "",
        d.takeaways?.[2] || "",
      ]);
      setDiscussionPrompt(d.discussion_prompt || "");
      setSourceUrl(d.source_url || pastedUrl.trim() || "");

      setMaBackground(d.mains_analysis?.background || "");
      setMaForText((d.mains_analysis?.arguments_for || []).join("\n"));
      setMaChallengesText((d.mains_analysis?.challenges || []).join("\n"));
      setMaWayForwardText((d.mains_analysis?.way_forward || []).join("\n"));
      setMaStaticLinksInput((d.mains_analysis?.static_links || []).join(", "));
      if (d.mains_analysis) setShowMainsEditor(true);

      const paras = Array.isArray(d.depth_context?.explainer_paragraphs)
        ? d.depth_context.explainer_paragraphs.filter(Boolean)
        : [];
      setDcExplainerParagraphs(paras.length > 0 ? paras : [""]);
      setDcPrelimsFactsText((d.depth_context?.prelims_facts || []).join("\n"));
      setDcDataCommitteesText((d.depth_context?.data_committees || []).join("\n"));
      if (d.depth_context) setShowDepthEditor(true);

      if (coverType === "preset") {
        setCoverImageUrl(getPresetCoverForTag(nextTag));
      }

      if (sourceTab === "image") {
        if (selectedFilePreview) URL.revokeObjectURL(selectedFilePreview);
        setSelectedFilePreview(null);
        setSelectedFile(null);
        if (clippingInputRef.current) clippingInputRef.current.value = "";
        setClippingNotice(
          "Your photo was read and removed. Review and edit your draft before posting."
        );
      }
      setStep("compose");
    } catch (err: any) {
      setExtractError(err?.message || "Failed to generate draft.");
    } finally {
      setExtracting(false);
    }
  };

  const handleSelectCustomCover = (file: File) => {
    setPublishError(null);
    if (!["image/png", "image/jpeg", "image/jpg", "image/webp"].includes(file.type)) {
      setPublishError("Only PNG, JPG, or WEBP images are allowed.");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setPublishError("Cover image must be 4 MB or smaller.");
      return;
    }
    if (localCoverPreview) URL.revokeObjectURL(localCoverPreview);
    const previewUrl = URL.createObjectURL(file);
    setPendingCoverFile(file);
    setLocalCoverPreview(previewUrl);
    setCoverType("user_upload");
    if (coverInputRef.current) coverInputRef.current.value = "";
  };

  const clearCustomCover = () => {
    if (localCoverPreview) URL.revokeObjectURL(localCoverPreview);
    setPendingCoverFile(null);
    setLocalCoverPreview(null);
    setCoverType("preset");
    setCoverImageUrl(getPresetCoverForTag(gsTag));
  };

  const validateDraft = (): boolean => {
    setPublishError(null);
    const cleanTakeaways = takeaways.map((t) => t.trim()).filter(Boolean);
    if (title.trim().length < 6) {
      setPublishError("Headline must be at least 6 characters.");
      return false;
    }
    if (summary.trim().length < 20 || summary.trim().length > 1500) {
      setPublishError("Summary must be between 20 and 1500 characters.");
      return false;
    }
    if (cleanTakeaways.length === 0) {
      setPublishError("Include at least 1 key takeaway bullet.");
      return false;
    }
    if (coverType === "user_upload" && !rightsConfirmed) {
      setPublishError(
        "Confirm you own rights to the uploaded cover image and that it is not a newspaper clipping."
      );
      return false;
    }
    return true;
  };

  const handleGoToPreview = (e: React.FormEvent) => {
    e.preventDefault();
    if (validateDraft()) {
      setStep("preview");
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleSaveDraft = async () => {
    setPublishError(null);
    setDraftSavedNotice(null);
    if (!title.trim() && !summary.trim()) {
      setPublishError("Add a headline or summary before saving a draft.");
      return;
    }
    if (coverType === "user_upload" && pendingCoverFile && !rightsConfirmed) {
      setPublishError(
        "Confirm image rights before saving a custom cover image, or switch to a template cover."
      );
      return;
    }
    setSavingDraft(true);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Please sign in to save a draft.");

      let finalCoverUrl = coverImageUrl;
      let finalCoverType: CoverType = coverType;
      if (coverType === "user_upload" && pendingCoverFile) {
        const formData = new FormData();
        formData.append("image", pendingCoverFile);
        formData.append("rights_confirmed", "true");
        const upRes = await fetch("/api/community/upload-cover", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        });
        const upData = await safeJson(upRes);
        if (!upRes.ok) throw new Error(upData.error || "Cover upload failed.");
        finalCoverUrl = upData.url;
        finalCoverType = "user_upload";
        setCoverImageUrl(upData.url);
        setPendingCoverFile(null);
      }

      const payload = {
        title: title.trim(),
        summary: summary.trim(),
        takeaways: takeaways.map((t) => t.trim()).filter(Boolean),
        discussion_prompt: discussionPrompt.trim(),
        notes: notes.trim(),
        mains_analysis: buildMainsAnalysis(),
        depth_context: buildDepthContext(),
        gs_tag: gsTag,
        visibility: "private" as PostVisibility,
        status: "draft" as const,
        channel_id: selectedChannelId || "",
        tags: parsedTags,
        taxonomy_tags: sanitizeTaxonomyTags(taxonomyTags, parsedTags, 25),
        pinned_resource_ids: pinnedResources.map((r) => r.id).slice(0, 5),
        source_url: sourceUrl.trim() || null,
        cover_image_url: finalCoverUrl,
        cover_type: finalCoverType,
        rights_confirmed: rightsConfirmed,
      };

      const isUpdatingExistingDraft = Boolean(editingId && editingStatus === "draft");
      const res = await fetch(
        isUpdatingExistingDraft
          ? `/api/community/posts/${encodeURIComponent(editingId!)}`
          : "/api/community/posts",
        {
          method: isUpdatingExistingDraft ? "PATCH" : "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        }
      );
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Could not save draft.");

      if (!isUpdatingExistingDraft && data.post?.id) {
        setEditingId(data.post.id);
        setEditingStatus("draft");
      }
      clearLocalDraft();
      setDraftSavedNotice("Draft saved privately to your Drafts tab.");
    } catch (err: any) {
      setPublishError(err?.message || "Failed to save draft.");
    } finally {
      setSavingDraft(false);
    }
  };

  const handlePublish = async () => {
    if (!validateDraft()) return;
    setPublishError(null);
    setFlaggedBanner(null);
    setPublishing(true);

    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Please sign in to publish.");

      let finalCoverUrl = coverImageUrl;
      let finalCoverType: CoverType = coverType;

      // Upload custom cover file if user picked a new local image (and clear pending file right away on success)
      if (coverType === "user_upload" && pendingCoverFile) {
        const formData = new FormData();
        formData.append("image", pendingCoverFile);
        formData.append("rights_confirmed", "true");
        const upRes = await fetch("/api/community/upload-cover", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        });
        const upData = await safeJson(upRes);
        if (!upRes.ok) throw new Error(upData.error || "Cover upload failed.");
        finalCoverUrl = upData.url;
        finalCoverType = "user_upload";
        setCoverImageUrl(upData.url);
        setPendingCoverFile(null);
      }

      const cleanTakeaways = takeaways.map((t) => t.trim()).filter(Boolean);
      const bodyPayload = {
        title: title.trim(),
        summary: summary.trim(),
        takeaways: cleanTakeaways,
        discussion_prompt: discussionPrompt.trim(),
        notes: notes.trim(),
        mains_analysis: buildMainsAnalysis(),
        depth_context: buildDepthContext(),
        gs_tag: gsTag,
        visibility,
        status: "active" as const,
        tags: parsedTags,
        taxonomy_tags: sanitizeTaxonomyTags(taxonomyTags, parsedTags, 25),
        pinned_resource_ids: pinnedResources.map((r) => r.id).slice(0, 5),
        channel_id: selectedChannelId || "",
        source_url: sourceUrl.trim() || null,
        cover_image_url: finalCoverUrl,
        cover_type: finalCoverType,
        rights_confirmed: rightsConfirmed,
      };

      const res = await fetch(
        editingId ? `/api/community/posts/${encodeURIComponent(editingId)}` : "/api/community/posts",
        {
          method: editingId ? "PATCH" : "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(bodyPayload),
        }
      );

      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Failed to publish post.");

      clearLocalDraft();

      if (data.flagged_for_review || data.status === "flagged") {
        setFlaggedBanner(
          data.message ||
            "Your post was saved and held for moderator review due to an external promo/invite link."
        );
        return;
      }

      const targetId = editingId || data.post?.id;
      router.push(`/community/${targetId}`);
    } catch (err: any) {
      setPublishError(err?.message || "Could not publish brief.");
    } finally {
      setPublishing(false);
    }
  };

  const previewMains = buildMainsAnalysis();

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/community"
          className="!min-h-[38px] rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#44403C] hover:text-[#1A1917] font-semibold text-xs px-3.5 gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" /> Feed
        </Link>

        <div className="flex items-center gap-1.5 text-xs font-semibold">
          {(["source", "compose", "preview"] as const).map((s, idx) => (
            <div key={s} className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (s === "preview" && !validateDraft()) return;
                  setStep(s);
                }}
                className={`!min-h-[32px] px-3 rounded-lg border transition-colors ${
 step === s
 ? "bg-[#FFF1EB] border-[#FF6719] text-[#C2410C]"
 : "bg-[#F3EEE5] border-[#E5DFD3] text-[#6B645C] hover:text-[#1A1917]"
 }`}
              >
                {idx + 1}. {s === "source" ? "Source" : s === "compose" ? "Edit" : "Preview"}
              </button>
              {idx < 2 && <span className="text-[#D6D3D1]">→</span>}
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold text-[#1A1917] tracking-tight">
          {step === "source"
            ? "New brief"
            : step === "compose"
            ? "Edit draft"
            : "Preview before publishing"}
        </h1>
        <p className="text-sm text-[#57534E]">
          {step === "source"
            ? "Upload a clipping or paste a link/text to generate an editable draft with Mains analysis. Nothing publishes automatically."
            : step === "compose"
            ? "Review the text, add #tags, refine the Mains analysis, pick or upload a safe cover, then preview."
            : "Check how your brief and cover image look before posting to the feed."}
        </p>
      </div>

      {/* Prominent Post Destination Selector for Channel Owners (visible BEFORE creating) */}
      {myChannel && !editingId && (
        <div className="rounded-2xl border border-[#EBEBEB] bg-[#FFFFFF] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#181818]">
                Where do you want to publish this post?
              </h2>
              <p className="text-xs text-[#777777]">
                Choose before you start — you can still switch before publishing.
              </p>
            </div>
            {!isUltimateOwner && (
              <Link
                href="/pricing"
                className="!min-h-[30px] px-3 rounded-full bg-[#FFEFE7] text-[#FF6719] text-xs font-semibold"
              >
                Renew Ultimate
              </Link>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setSelectedChannelId("")}
              className={`!flex !justify-start !items-start !min-h-0 flex-col gap-1 rounded-xl border p-3.5 text-left transition-colors ${
                selectedChannelId === ""
                  ? "border-[#FF6719] bg-[#FFEFE7]/60 ring-1 ring-[#FF6719]/30"
                  : "border-[#EBEBEB] bg-[#FFFFFF] hover:bg-[#FAFAFA]"
              }`}
            >
              <span className="text-sm font-bold text-[#181818]">
                Personal Feed (Self)
              </span>
              <span className="text-xs text-[#666666]">
                Post under your own @handle in the main Community feed.
              </span>
            </button>

            <button
              type="button"
              disabled={!isUltimateOwner}
              onClick={() => setSelectedChannelId(myChannel.id)}
              className={`!flex !justify-start !items-start !min-h-0 flex-col gap-1 rounded-xl border p-3.5 text-left transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                isUltimateOwner && selectedChannelId === myChannel.id
                  ? "border-[#FF6719] bg-[#FFEFE7]/60 ring-1 ring-[#FF6719]/30"
                  : "border-[#EBEBEB] bg-[#FFFFFF] hover:bg-[#FAFAFA]"
              }`}
            >
              <span className="text-sm font-bold text-[#181818] truncate w-full">
                Channel: {myChannel.name}
              </span>
              <span className="text-xs text-[#666666] truncate w-full">
                {isUltimateOwner
                  ? `Publish inside @${myChannel.slug} and notify subscribers.`
                  : "Ultimate plan expired — renew to post in your channel."}
              </span>
            </button>
          </div>
        </div>
      )}

      {loadingEdit && (
        <div className="rounded-xl bg-[#FFFFFF] border border-[#E5DFD3] p-4 text-xs text-[#57534E] flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#C2410C]" /> Loading your post for editing...
        </div>
      )}

      {localDraftAvailable && !editingId && (
        <div className="rounded-xl bg-[#FFF1EB] border border-[#FFD8C4] p-3.5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-medium text-[#9A3412]">
            You have an unsaved local draft backup from earlier.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={restoreLocalDraft}
              className="!min-h-[30px] px-3 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-semibold"
            >
              Restore
            </button>
            <button
              type="button"
              onClick={clearLocalDraft}
              className="!min-h-[30px] px-3 rounded-lg bg-[#FFFFFF] border border-[#E5DFD3] text-[#57534E] text-xs font-semibold"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Step 1: Source Input */}
      {step === "source" && (
        <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] p-5 sm:p-7 space-y-6">
          <div className="flex flex-wrap p-1 rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] gap-1 w-fit">
            <button
              type="button"
              onClick={() => setSourceTab("image")}
              className={`!min-h-[38px] px-4 rounded-lg text-xs font-semibold gap-2 transition-colors ${
 sourceTab === "image"
 ? "bg-[#C2410C] text-white"
 : "text-[#57534E] hover:text-[#1A1917]"
 }`}
            >
              <Upload className="w-4 h-4" /> Photo → Analysis
            </button>
            <button
              type="button"
              onClick={() => setSourceTab("link")}
              className={`!min-h-[38px] px-4 rounded-lg text-xs font-semibold gap-2 transition-colors ${
 sourceTab === "link"
 ? "bg-[#C2410C] text-white"
 : "text-[#57534E] hover:text-[#1A1917]"
 }`}
            >
              <Link2 className="w-4 h-4" /> Link / Text → Analysis
            </button>
            <button
              type="button"
              onClick={() => setStep("compose")}
              className="!min-h-[38px] px-4 rounded-lg text-xs font-semibold gap-2 text-[#C2410C] hover:text-[#1A1917] hover:bg-[#EAE2D6] transition-colors"
            >
              <FileEdit className="w-4 h-4" /> Write Blog / Note
            </button>
          </div>

          {sourceTab === "image" ? (
            <div className="space-y-4">
              {selectedFile ? (
                <div className="rounded-xl border border-[#FFD8C4] bg-[#FFF8F4] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4">
                  {selectedFilePreview && (
                    <div className="w-full sm:w-28 h-28 sm:h-20 rounded-lg overflow-hidden border border-[#E5DFD3] bg-[#FFFFFF] shrink-0 flex items-center justify-center">
                      <img
                        src={selectedFilePreview}
                        alt="Selected clipping preview"
                        className="w-full h-full object-contain"
                      />
                    </div>
                  )}
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#047857]">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      Image ready to scan
                    </div>
                    <p className="text-sm font-semibold text-[#1A1917] truncate">
                      {selectedFile.name}
                    </p>
                    <p className="text-xs text-[#6B645C]">
                      {(selectedFile.size / 1024 / 1024).toFixed(2)} MB · Tap &ldquo;Generate Draft&rdquo; below to create your editable notes
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => clippingInputRef.current?.click()}
                      className="!min-h-[36px] px-3.5 rounded-lg bg-[#FFFFFF] hover:bg-[#FFF1EB] border border-[#E5DFD3] hover:border-[#FFBE9E] text-[#1A1917] hover:text-[#C2410C] text-xs font-semibold gap-1.5"
                    >
                      <ImagePlus className="w-3.5 h-3.5" /> Change
                    </button>
                    <button
                      type="button"
                      aria-label="Remove selected image"
                      onClick={() => {
                        if (selectedFilePreview) URL.revokeObjectURL(selectedFilePreview);
                        setSelectedFilePreview(null);
                        setSelectedFile(null);
                        if (clippingInputRef.current) clippingInputRef.current.value = "";
                      }}
                      className="!min-h-[36px] px-3 rounded-lg bg-[#FFFFFF] hover:bg-[#FFF1F2] border border-[#E5DFD3] hover:border-[#FECDD3] text-[#57534E] hover:text-[#9F1239] text-xs font-semibold gap-1"
                    >
                      <X className="w-3.5 h-3.5" /> Remove
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => clippingInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      clippingInputRef.current?.click();
                    }
                  }}
                  className="cursor-pointer rounded-xl border-2 border-dashed border-[#DBD3C5] hover:border-[#FF6719] bg-[#F3EEE5] p-8 text-center transition-colors space-y-3"
                >
                  <div className="w-12 h-12 mx-auto rounded-xl bg-[#FFFFFF] border border-[#E5DFD3] text-[#C2410C] flex items-center justify-center">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#1A1917]">
                      Select a newspaper clipping image
                    </p>
                    <p className="text-xs text-[#6B645C] mt-1">
                      PNG, JPG, or WEBP · Max 8 MB
                    </p>
                  </div>
                </div>
              )}
              <input
                ref={clippingInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  if (selectedFilePreview) URL.revokeObjectURL(selectedFilePreview);
                  if (f && f.size > 8 * 1024 * 1024) {
                    setExtractError("Clipping image must be 8 MB or smaller.");
                    setSelectedFilePreview(null);
                    setSelectedFile(null);
                    return;
                  }
                  if (f && !["image/png", "image/jpeg", "image/jpg", "image/webp"].includes(f.type)) {
                    setExtractError("Only PNG, JPG, or WEBP images are supported.");
                    setSelectedFilePreview(null);
                    setSelectedFile(null);
                    return;
                  }
                  setExtractError(null);
                  setSelectedFile(f);
                  setSelectedFilePreview(f ? URL.createObjectURL(f) : null);
                }}
              />

              <div className="flex items-start gap-2.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] p-3.5 text-xs text-[#065F46]">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#059669]" />
                <span>
                  Your photo is only used to read the text and is deleted immediately. It is never saved or shown in the feed.
                </span>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#6B645C]">
                  Original source URL (optional)
                </label>
                <input
                  type="url"
                  value={pastedUrl}
                  onChange={(e) => setPastedUrl(e.target.value)}
                  placeholder="https://pib.gov.in/..."
                  className="w-full rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] px-4 py-2.5 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#6B645C]">
                  Article URL (optional if pasting text)
                </label>
                <input
                  type="url"
                  value={pastedUrl}
                  onChange={(e) => setPastedUrl(e.target.value)}
                  placeholder="https://www.pib.gov.in/PressRelease..."
                  className="w-full rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] px-4 py-2.5 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#6B645C]">
                  Or paste article text / notes
                </label>
                <textarea
                  value={pastedText}
                  onChange={(e) => setPastedText(e.target.value)}
                  rows={7}
                  placeholder="Paste key paragraphs or press release text here..."
                  className="w-full rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] px-4 py-3 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
                />
              </div>
            </div>
          )}

          {(extractError || publishError) && (
            <div className="rounded-xl bg-[#FFF1F2] border border-[#FECDD3] p-3.5 text-xs text-[#9F1239] font-medium">
              {extractError || publishError}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="button"
              disabled={extracting}
              onClick={handleExtractDraft}
              className="flex-1 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-50 text-white font-semibold text-sm px-6 py-3 gap-2 transition-colors"
            >
              {extracting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Generating draft &amp; Mains analysis...
                </>
              ) : (
                <>Generate draft</>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Step 2: Editable Composer */}
      {step === "compose" && (
        <form
          onSubmit={handleGoToPreview}
          className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] p-5 sm:p-7 space-y-6"
        >
          {clippingNotice && (
            <div className="flex items-start gap-2.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] p-3.5 text-xs text-[#065F46]">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#059669]" />
              <span>{clippingNotice}</span>
            </div>
          )}

          {/* Headline */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#6B645C]">
              Headline
            </label>
            <input
              type="text"
              required
              minLength={6}
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Rethinking Fiscal Transfers Under the 16th Finance Commission"
              className="w-full rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] px-4 py-3 text-base font-semibold text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
            />
          </div>

          {/* GS Paper Tag */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-[#6B645C]">
              GS Paper Tag
            </label>
            <div className="flex flex-wrap gap-2">
              {GS_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    setGsTag(tag);
                    if (coverType === "preset") {
                      setCoverImageUrl(getPresetCoverForTag(tag));
                    }
                  }}
                  className={`!min-h-[36px] px-4 rounded-xl text-xs font-bold border transition-colors ${
 gsTag === tag
 ? "bg-[#C2410C] border-[#C2410C] text-white"
 : "bg-[#F3EEE5] border-[#E5DFD3] text-[#57534E] hover:text-[#1A1917]"
 }`}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>

          {/* Comma-separated #tags / #nodes */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-[#6B645C]">
              Topic Tags (#nodes, comma-separated)
            </label>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="e.g., federalism, article-280, finance-commission, fiscal-policy"
              className="w-full rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] px-4 py-2.5 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
            />
            {parsedTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {parsedTags.map((t) => (
                  <span
                    key={t}
                    className="px-2.5 py-0.5 rounded-full bg-[#FFF1EB] border border-[#FFD8C4] text-[#C2410C] text-xs font-medium"
                  >
                    #{t}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Summary */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#6B645C]">
              2–3 Sentence Summary
            </label>
            <textarea
              required
              minLength={20}
              maxLength={1500}
              rows={3}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Summarize the issue and why it matters for UPSC..."
              className="w-full rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] px-4 py-3 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
            />
          </div>

          {/* 3 Key Bullet Takeaways */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-[#6B645C]">
              Key Takeaways
            </label>
            <div className="space-y-2">
              {takeaways.map((item, idx) => (
                <div key={idx} className="flex items-center gap-2.5">
                  <span className="w-6 h-6 shrink-0 rounded-full bg-[#EFE9DF] text-[#44403C] text-xs font-bold flex items-center justify-center">
                    {idx + 1}
                  </span>
                  <input
                    type="text"
                    value={item}
                    onChange={(e) => {
                      const next = [...takeaways];
                      next[idx] = e.target.value;
                      setTakeaways(next);
                    }}
                    placeholder={`Takeaway #${idx + 1}`}
                    className="w-full rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] px-3.5 py-2.5 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Deeper Mains-Style Analysis (Collapsible) */}
          <div className="rounded-xl border border-[#E5DFD3] bg-[#F3EEE5]/80 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowMainsEditor((v) => !v)}
              className="w-full !justify-between px-4 py-3 text-left text-xs font-bold text-[#C2410C] hover:bg-[#FFFFFF]"
            >
              <span>Mains Analysis (Background, Pros, Challenges, Way Forward, Static Links)</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${showMainsEditor ? "rotate-180" : ""}`}
              />
            </button>

            {showMainsEditor && (
              <div className="p-4 pt-2 border-t border-[#E5DFD3] space-y-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-[#6B645C]">
                    Background / Context
                  </label>
                  <textarea
                    rows={2}
                    value={maBackground}
                    onChange={(e) => setMaBackground(e.target.value)}
                    placeholder="Why is this topic in the news?"
                    className="w-full rounded-lg bg-[#F3EEE5] border border-[#E5DFD3] px-3.5 py-2 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-[#57534E]">
                      Arguments For / Merits (one per line)
                    </label>
                    <textarea
                      rows={3}
                      value={maForText}
                      onChange={(e) => setMaForText(e.target.value)}
                      placeholder="Point 1&#10;Point 2"
                      className="w-full rounded-lg bg-[#F3EEE5] border border-[#E5DFD3] px-3.5 py-2 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-[#57534E]">
                      Challenges / Concerns (one per line)
                    </label>
                    <textarea
                      rows={3}
                      value={maChallengesText}
                      onChange={(e) => setMaChallengesText(e.target.value)}
                      placeholder="Concern 1&#10;Concern 2"
                      className="w-full rounded-lg bg-[#F3EEE5] border border-[#E5DFD3] px-3.5 py-2 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-[#57534E]">
                    Way Forward (one per line)
                  </label>
                  <textarea
                    rows={3}
                    value={maWayForwardText}
                    onChange={(e) => setMaWayForwardText(e.target.value)}
                    placeholder="Reform 1&#10;Reform 2"
                    className="w-full rounded-lg bg-[#F3EEE5] border border-[#E5DFD3] px-3.5 py-2 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-[#57534E]">
                    Static Links (comma-separated Articles, Committees, Acts)
                  </label>
                  <input
                    type="text"
                    value={maStaticLinksInput}
                    onChange={(e) => setMaStaticLinksInput(e.target.value)}
                    placeholder="e.g., Article 280, Sarkaria Commission, FRBM Act"
                    className="w-full rounded-lg bg-[#F3EEE5] border border-[#E5DFD3] px-3.5 py-2 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Deep Context Pack Editor (Dual-Layer Rich Content) */}
          <div className="rounded-xl bg-[#FFFFFF] border border-[#E5DFD3] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowDepthEditor((v) => !v)}
              className="!flex !justify-between w-full px-4 py-3 text-left hover:bg-[#FAF7F2] transition-colors"
            >
              <span className="inline-flex items-center gap-2 text-xs font-bold text-[#1A1917]">
                <Layers className="w-4 h-4 text-[#C2410C]" />
                Deep Context Pack (editable explainer, Prelims facts &amp; committees)
              </span>
              <ChevronDown
                className={`w-4 h-4 text-[#6B645C] transition-transform ${showDepthEditor ? "rotate-180" : ""}`}
              />
            </button>

            {showDepthEditor && (
              <div className="p-4 pt-2 border-t border-[#E5DFD3] space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-semibold text-[#57534E]">
                      Explainer Paragraphs ({dcExplainerParagraphs.length}/6)
                    </label>
                    {dcExplainerParagraphs.length < 6 && (
                      <button
                        type="button"
                        onClick={() => setDcExplainerParagraphs((prev) => [...prev, ""])}
                        className="!min-h-[28px] px-2.5 rounded-md bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#1A1917] text-[11px] font-semibold gap-1"
                      >
                        <Plus className="w-3 h-3" /> Add paragraph
                      </button>
                    )}
                  </div>
                  {dcExplainerParagraphs.map((para, idx) => (
                    <div key={idx} className="flex gap-2 items-start">
                      <textarea
                        rows={3}
                        value={para}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDcExplainerParagraphs((prev) =>
                            prev.map((item, i) => (i === idx ? val : item))
                          );
                        }}
                        placeholder={`Paragraph ${idx + 1}: concept, evolution, policy mechanics, or UPSC angle...`}
                        className="flex-1 rounded-lg bg-[#F3EEE5] border border-[#E5DFD3] px-3.5 py-2 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
                      />
                      {dcExplainerParagraphs.length > 1 && (
                        <button
                          type="button"
                          aria-label="Remove paragraph"
                          onClick={() =>
                            setDcExplainerParagraphs((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="!min-h-[34px] !min-w-[34px] rounded-lg bg-[#F3EEE5] hover:bg-[#FFF1F2] text-[#6B645C] hover:text-[#9F1239] border border-[#E5DFD3]"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-[#57534E]">
                      Prelims Facts (one per line)
                    </label>
                    <textarea
                      rows={4}
                      value={dcPrelimsFactsText}
                      onChange={(e) => setDcPrelimsFactsText(e.target.value)}
                      placeholder="Key definitions, statutory bodies, timelines, thresholds..."
                      className="w-full rounded-lg bg-[#F3EEE5] border border-[#E5DFD3] px-3.5 py-2 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-[#57534E]">
                      Data, Committees &amp; Reports (one per line)
                    </label>
                    <textarea
                      rows={4}
                      value={dcDataCommitteesText}
                      onChange={(e) => setDcDataCommitteesText(e.target.value)}
                      placeholder="e.g., 16th Finance Commission, Economic Survey data..."
                      className="w-full rounded-lg bg-[#F3EEE5] border border-[#E5DFD3] px-3.5 py-2 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Discussion Questions */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#6B645C]">
              Discussion Question (Mains / Prelims)
            </label>
            <textarea
              rows={2}
              value={discussionPrompt}
              onChange={(e) => setDiscussionPrompt(e.target.value)}
              placeholder="1. Critically examine... (250 words)"
              className="w-full rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] px-4 py-3 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
            />
          </div>

          {/* Optional Personal Notes */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#6B645C]">
              Notes (optional)
            </label>
            <textarea
              rows={2}
              maxLength={3000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add extra data points, quotes, or examples..."
              className="w-full rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] px-4 py-3 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
            />
          </div>

          {/* Source URL */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#6B645C]">
              Original source URL (optional)
            </label>
            <input
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://pib.gov.in/..."
              className="w-full rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] px-4 py-2.5 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
            />
          </div>

          {/* Safe Cover Image Picker + Always-Visible Cover Slot & Live Feed Preview */}
          <div className="space-y-4 pt-4 border-t border-[#E5DFD3]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <label className="text-xs font-semibold text-[#44403C]">
                  Cover image
                </label>
                <p className="text-xs text-[#6B645C] mt-0.5">
                  Upload your own image, or if you don&apos;t have one, pick a template below.
                </p>
              </div>
              <div className="flex items-center gap-2 self-start">
                <button
                  type="button"
                  onClick={() => coverInputRef.current?.click()}
                  className="!min-h-[38px] rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white font-semibold text-xs px-4 gap-1.5 transition-colors"
                >
                  <ImagePlus className="w-4 h-4" />
                  {coverType === "user_upload" ? "Replace cover" : "Upload cover image"}
                </button>
                {coverType === "user_upload" && (
                  <button
                    type="button"
                    onClick={clearCustomCover}
                    className="!min-h-[38px] rounded-lg bg-[#F3EEE5] hover:bg-[#FFF1F2] border border-[#DBD3C5] text-[#44403C] hover:text-[#9F1239] font-semibold text-xs px-3 gap-1"
                    title="Remove custom cover and switch to template"
                  >
                    <X className="w-3.5 h-3.5" /> Remove
                  </button>
                )}
              </div>
              <input
                ref={coverInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleSelectCustomCover(f);
                }}
              />
            </div>

            {/* Always-Visible Active Cover Image Frame (uncropped for custom uploads, no overlaid pills) */}
            <div className="space-y-2">
              <div className="relative aspect-[16/9] max-h-[380px] w-full rounded-xl overflow-hidden border border-[#E5DFD3] bg-[#FFFFFF] flex items-center justify-center">
                <img
                  src={effectiveCoverPreview}
                  alt="Active cover image preview"
                  className={
                    coverType === "user_upload"
                      ? "w-full h-full object-contain"
                      : "w-full h-full object-cover"
                  }
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span
                  className={
                    coverType === "user_upload"
                      ? "text-[#047857] font-medium"
                      : "text-[#6B645C] font-medium"
                  }
                >
                  {coverType === "user_upload"
                    ? "Custom cover uploaded (full image shown, never cropped)"
                    : "Template cover selected"}
                </span>
                <button
                  type="button"
                  onClick={() => coverInputRef.current?.click()}
                  className="!min-h-[32px] px-3 rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-xs font-medium text-[#292524]"
                >
                  Change image
                </button>
              </div>
            </div>

            {/* Live Substack/X Feed Card Preview */}
            <div className="rounded-xl border border-[#E5DFD3] bg-[#F3EEE5] p-4 space-y-2.5">
              <p className="text-[10px] font-bold text-[#6B645C]">
                Live preview (how this appears in the feed)
              </p>
              <div className="flex flex-col-reverse sm:flex-row gap-3.5 items-start">
                <div className="flex-1 min-w-0 space-y-1">
                  <span
                    className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${
 GS_TAG_STYLES[gsTag] || ""
 }`}
                  >
                    {gsTag}
                  </span>
                  <h4 className="text-sm sm:text-base font-bold text-[#1A1917] leading-snug line-clamp-2">
                    {title.trim() || "Your brief headline appears here"}
                  </h4>
                  <p className="text-xs text-[#57534E] line-clamp-2">
                    {summary.trim() || "Your 2–3 sentence summary appears here."}
                  </p>
                  {parsedTags.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {parsedTags.slice(0, 4).map((t) => (
                        <span
                          key={t}
                          className="text-[10px] text-[#C2410C] bg-[#F3EEE5] border border-[#E5DFD3] rounded-full px-2 py-0.5"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="w-full sm:w-36 aspect-[16/9] sm:aspect-[4/3] rounded-lg overflow-hidden bg-[#FFFFFF] border border-[#E5DFD3] shrink-0 flex items-center justify-center">
                  <img
                    src={effectiveCoverPreview}
                    alt="Feed thumbnail preview"
                    className={
                      coverType === "user_upload"
                        ? "w-full h-full object-contain"
                        : "w-full h-full object-cover"
                    }
                  />
                </div>
              </div>
            </div>

            {/* Template Picker (fallback for users without a cover image) */}
            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-[#6B645C]">
                No cover image? Pick a template
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {PRESET_COVERS.map((cover) => {
                  const selected = coverType === "preset" && coverImageUrl === cover.url;
                  return (
                    <button
                      key={cover.id}
                      type="button"
                      onClick={() => {
                        if (localCoverPreview) URL.revokeObjectURL(localCoverPreview);
                        setPendingCoverFile(null);
                        setLocalCoverPreview(null);
                        setCoverType("preset");
                        setCoverImageUrl(cover.url);
                      }}
                      className={`!block !min-h-0 relative rounded-xl overflow-hidden border text-left transition-colors ${
 selected
 ? "border-[#FF6719] ring-2 ring-[#FF6719]/25"
 : "border-[#E5DFD3] hover:border-[#C2B8A6] opacity-80 hover:opacity-100"
 }`}
                    >
                      <img
                        src={cover.url}
                        alt={cover.label}
                        className="w-full aspect-[16/9] object-cover"
                      />
                      <div className="px-2.5 py-1.5 bg-[#FFFFFF]/95 flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-[#1A1917] truncate">
                          {cover.label}
                        </span>
                        {selected && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#FF6719] shrink-0" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Visibility Toggle: Public vs Private (channel destination selector is shown prominently at top) */}

          <div className="space-y-2 pt-2 border-t border-[#E5DFD3]">
            <label className="text-xs font-semibold text-[#57534E]">
              Post visibility
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setVisibility("public")}
                className={`!justify-start px-4 py-3 rounded-xl border text-left gap-3 transition-colors ${
 visibility === "public"
 ? "bg-[#FFF1EB] border-[#FF6719] text-[#1A1917]"
 : "bg-[#FFFFFF] border-[#E5DFD3] text-[#57534E] hover:text-[#1A1917]"
 }`}
              >
                <Globe className={`w-4 h-4 shrink-0 ${visibility === "public" ? "text-[#C2410C]" : "text-[#6B645C]"}`} />
                <div>
                  <p className="text-xs font-bold">Public</p>
                  <p className="text-[11px] text-[#6B645C]">Visible in Community feed &amp; search</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setVisibility("private")}
                className={`!justify-start px-4 py-3 rounded-xl border text-left gap-3 transition-colors ${
 visibility === "private"
 ? "bg-[#FFFBEB] border-amber-400/60 text-[#1A1917]"
 : "bg-[#FFFFFF] border-[#E5DFD3] text-[#57534E] hover:text-[#1A1917]"
 }`}
              >
                <Lock className={`w-4 h-4 shrink-0 ${visibility === "private" ? "text-[#B45309]" : "text-[#6B645C]"}`} />
                <div>
                  <p className="text-xs font-bold">Private (Only me)</p>
                  <p className="text-[11px] text-[#6B645C]">Saved to your profile only</p>
                </div>
              </button>
            </div>
          </div>

          {/* Rights confirmation */}
          <label className="flex items-start gap-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] p-3.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rightsConfirmed}
              onChange={(e) => setRightsConfirmed(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#FF6719] shrink-0"
            />
            <span className="text-xs text-[#78350F] leading-relaxed">
              I confirm I have rights to any cover image I upload and understand copyrighted newspaper photos/snippets aren&apos;t allowed. Admins may remove infringing images or posts.
            </span>
          </label>

          {draftSavedNotice && (
            <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] p-3.5 text-xs text-[#065F46] font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {draftSavedNotice}
            </div>
          )}

          {publishError && (
            <div className="rounded-xl bg-[#FFF1F2] border border-[#FECDD3] p-3.5 text-xs text-[#9F1239] font-medium">
              {publishError}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="submit"
              className="flex-1 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white font-semibold text-sm px-6 py-3 gap-2 transition-colors"
            >
              <Eye className="w-4 h-4" />
              Preview post
            </button>
            {(!editingId || editingStatus === "draft") && (
              <button
                type="button"
                disabled={savingDraft}
                onClick={handleSaveDraft}
                className="rounded-lg bg-[#FFFFFF] hover:bg-[#FFF1EB] border border-[#E5DFD3] hover:border-[#FFBE9E] text-[#1A1917] font-semibold text-sm px-5 py-3 gap-2 disabled:opacity-50"
              >
                {savingDraft ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4 text-[#C2410C]" />
                )}
                {editingId ? "Update draft" : "Save draft"}
              </button>
            )}
            <button
              type="button"
              onClick={() => setStep("source")}
              className="rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#44403C] font-semibold text-sm px-5 py-3"
            >
              Back to source
            </button>
          </div>
        </form>
      )}

      {/* Step 3: Live Preview Before Publish */}
      {step === "preview" && (
        <div className="space-y-5">
          {flaggedBanner && (
            <div className="rounded-2xl bg-[#FFFBEB] border border-[#FCD34D] p-4 space-y-3">
              <div className="flex items-start gap-2.5 text-sm text-[#92400E] font-medium">
                <AlertTriangle className="w-5 h-5 shrink-0 text-[#D97706] mt-0.5" />
                <span>{flaggedBanner}</span>
              </div>
              <Link
                href="/community"
                className="!min-h-[38px] rounded-lg bg-[#EFE9DF] hover:bg-[#E5DFD3] text-[#1A1917] font-semibold text-xs px-4"
              >
                Back to feed
              </Link>
            </div>
          )}

          <article className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] overflow-hidden">
            {/* Clean uncropped cover frame — no overlaid pills or dark mud gradient */}
            <div className="aspect-[16/9] max-h-[420px] w-full bg-[#FFFFFF] border-b border-[#E5DFD3] flex items-center justify-center overflow-hidden">
              <img
                src={effectiveCoverPreview}
                alt={title}
                className={
                  coverType === "user_upload"
                    ? "w-full h-full object-contain"
                    : "w-full h-full object-cover"
                }
              />
            </div>

            <div className="p-5 sm:p-7 space-y-5">
              {/* Quiet metadata row below image */}
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-2.5 py-0.5 rounded-md text-xs font-semibold border ${
                    GS_TAG_STYLES[gsTag] || ""
                  }`}
                >
                  {gsTag}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-medium border ${
                    visibility === "private"
                      ? "bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]"
                      : "bg-[#F3EEE5] text-[#44403C] border-[#E5DFD3]"
                  }`}
                >
                  {visibility === "private" ? (
                    <><Lock className="w-3 h-3" /> Private</>
                  ) : (
                    <><Globe className="w-3 h-3" /> Public</>
                  )}
                </span>
                {coverType === "user_upload" && (
                  <span className="text-xs text-[#6B645C]">
                    Custom cover — no newspaper clippings
                  </span>
                )}
              </div>

              <h2 className="text-2xl font-semibold text-[#1A1917] leading-tight">{title}</h2>

              {parsedTags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {parsedTags.map((t) => (
                    <span
                      key={t}
                      className="px-2.5 py-0.5 rounded-full bg-[#FFF1EB] border border-[#FFD8C4] text-[#C2410C] text-xs font-medium"
                    >
                      #{t}
                    </span>
                  ))}
                </div>
              )}

              <p className="text-sm sm:text-base text-[#292524] leading-relaxed">{summary}</p>

              <div className="rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] p-4 space-y-2">
                <h3 className="text-xs font-bold text-[#57534E]">
                  Key takeaways
                </h3>
                <ul className="space-y-1.5 text-sm text-[#1A1917]">
                  {takeaways
                    .map((t) => t.trim())
                    .filter(Boolean)
                    .map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#059669]" />
                        <span>{item}</span>
                      </li>
                    ))}
                </ul>
              </div>

              {previewMains && (
                <div className="rounded-xl border border-[#E5DFD3] bg-[#F3EEE5] p-4 space-y-4">
                  <h3 className="text-xs font-bold text-[#C2410C]">
                    Mains analysis
                  </h3>
                  {previewMains.background && (
                    <div className="space-y-1">
                      <p className="text-[11px] font-bold uppercase text-[#6B645C]">Background</p>
                      <p className="text-sm text-[#292524]">{previewMains.background}</p>
                    </div>
                  )}
                  {(previewMains.arguments_for.length > 0 ||
                    previewMains.challenges.length > 0) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {previewMains.arguments_for.length > 0 && (
                        <div className="space-y-1">
                          <p className="text-[11px] font-bold uppercase text-[#57534E]">
                            Arguments for
                          </p>
                          <ul className="list-disc pl-4 space-y-1 text-sm text-[#292524]">
                            {previewMains.arguments_for.map((p, i) => (
                              <li key={i}>{p}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {previewMains.challenges.length > 0 && (
                        <div className="space-y-1">
                          <p className="text-[11px] font-bold uppercase text-[#57534E]">
                            Challenges
                          </p>
                          <ul className="list-disc pl-4 space-y-1 text-sm text-[#292524]">
                            {previewMains.challenges.map((p, i) => (
                              <li key={i}>{p}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                  {previewMains.way_forward.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[11px] font-bold uppercase text-[#57534E]">
                        Way forward
                      </p>
                      <ul className="list-disc pl-4 space-y-1 text-sm text-[#292524]">
                        {previewMains.way_forward.map((p, i) => (
                          <li key={i}>{p}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {previewMains.static_links.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {previewMains.static_links.map((sl, i) => (
                        <span
                          key={i}
                          className="px-2.5 py-0.5 rounded bg-[#F3EEE5] border border-[#E5DFD3] text-[#292524] text-xs font-medium"
                        >
                          {sl}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {discussionPrompt.trim() && (
                <div className="rounded-xl bg-[#FFF1EB] border border-[#FFD8C4] p-4 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#C2410C]">
                    <HelpCircle className="w-4 h-4" /> Discussion question
                  </div>
                  <p className="text-sm text-[#431407] whitespace-pre-wrap">
                    {discussionPrompt}
                  </p>
                </div>
              )}

              {notes.trim() && (
                <div className="space-y-1">
                  <p className="text-[11px] font-bold uppercase text-[#6B645C]">Notes</p>
                  <p className="text-sm text-[#44403C] whitespace-pre-wrap">{notes}</p>
                </div>
              )}

              {safeExternalUrl(sourceUrl) && (
                <a
                  href={safeExternalUrl(sourceUrl)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="!min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-[#F3EEE5] border border-[#E5DFD3] px-3 text-xs font-semibold text-[#0369A1]"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Original source link
                </a>
              )}
            </div>
          </article>

          {publishError && (
            <div className="rounded-xl bg-[#FFF1F2] border border-[#FECDD3] p-3.5 text-xs text-[#9F1239] font-medium">
              {publishError}
            </div>
          )}

          {!flaggedBanner && (
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                disabled={publishing}
                onClick={handlePublish}
                className="flex-1 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-50 text-white font-semibold text-sm px-6 py-3 gap-2 transition-colors"
              >
                {publishing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Publishing...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    {visibility === "private" ? "Save private brief" : "Publish to Community"}
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={publishing}
                onClick={() => setStep("compose")}
                className="rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#1A1917] font-semibold text-sm px-5 py-3 gap-2"
              >
                <FileEdit className="w-4 h-4" />
                Back to edit
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
