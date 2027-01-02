import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  FileText,
  History,
  KeyRound,
  LayoutTemplate,
  Monitor,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Shield,
  Smartphone,
  Ticket,
} from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { formatUtcToIst } from "@dff/ui";
import { formatPaiseToInr } from "@dff/validation";
import { adminFetch, type AdminStaffSession } from "../lib/admin-api";

/* ============================================================================
 * 1. Catalogue & Inventory Workspace (Live CRUD, Category Creation & CSV Import)
 * ============================================================================ */
interface AdminCatalogueProduct {
  id: string;
  slug: string;
  name: string;
  status: "draft" | "published" | "archived";
  variants: Array<{
    id: string;
    sku: string;
    label: string;
    net_weight_g: number;
    gross_weight_g: number;
    price_paise: number;
    available_qty?: number;
  }>;
}

export function CatalogueWorkspace({ session }: { session: AdminStaffSession }) {
  const [products, setProducts] = useState<AdminCatalogueProduct[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; slug: string; name: string }>>([]);
  const [notice, setNotice] = useState<string | null>(null);

  // Create Category & SKU state (Sec 05 Acceptance Gate)
  const [catName, setCatName] = useState("");
  const [prodName, setProdName] = useState("");
  const [prodSku, setProdSku] = useState("");
  const [prodAliases, setProdAliases] = useState("pista, पिस्ता");
  const [prodNetG, setProdNetG] = useState(250);
  const [prodGrossG, setProdGrossG] = useState(295);
  const [prodPriceRs, setProdPriceRs] = useState(465);

  const [csvText, setCsvText] = useState(
    "sku,slug,name,category_id,net_weight_g,gross_weight_g,mrp_paise,price_paise,hsn_code,gst_rate_bps\nDFF-ANJEER-250G,afghan-jumbo-anjeer-figs,Afghan Jumbo Anjeer Figs,cat_dates,250,295,58000,49900,08042020,500",
  );
  const [csvReport, setCsvReport] = useState<string | null>(null);

  const loadCatalogue = useCallback(async () => {
    const res = await adminFetch<{
      categories: Array<{ id: string; slug: string; name: string }>;
      products: AdminCatalogueProduct[];
    }>("/v1/admin/catalogue", session);
    if (res.ok) {
      setCategories(res.data.categories);
      setProducts(res.data.products);
    } else if (res.status === 403) {
      setNotice(`RBAC Denied (403): ${res.message}`);
    }
  }, [session]);

  useEffect(() => {
    void loadCatalogue();
  }, [loadCatalogue]);

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    const slug = catName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const res = await adminFetch("/v1/admin/categories", session, {
      method: "POST",
      body: JSON.stringify({ slug, name: catName.trim() }),
    });
    if (res.ok) {
      setCatName("");
      setNotice(`Created category "${catName}".`);
      void loadCatalogue();
    } else {
      setNotice(`Rejected (${res.status}): ${res.message}`);
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodName.trim()) return;
    const slug = prodName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const res = await adminFetch("/v1/admin/products", session, {
      method: "POST",
      body: JSON.stringify({
        slug,
        name: prodName.trim(),
        category_id: categories[0]?.id ?? "cat_almonds",
        sku: prodSku.trim() || `DFF-${slug.slice(0, 6).toUpperCase()}-${prodNetG}G`,
        aliases: prodAliases,
        net_weight_g: prodNetG,
        gross_weight_g: prodGrossG,
        mrp_paise: Math.round(prodPriceRs * 115),
        price_paise: Math.round(prodPriceRs * 100),
        initial_stock: 25,
      }),
    });
    if (res.ok) {
      setProdName("");
      setProdSku("");
      setNotice("Published new SKU live — immediately searchable on Storefront!");
      void loadCatalogue();
    } else {
      setNotice(`Rejected (${res.status}): ${res.message}`);
    }
  };

  const handleArchive = async (productId: string) => {
    const res = await adminFetch(`/v1/admin/products/${encodeURIComponent(productId)}/archive`, session, {
      method: "POST",
    });
    if (res.ok) {
      setNotice(`Archived product ${productId} safely without deleting historical references.`);
      void loadCatalogue();
    } else {
      setNotice(`Rejected (${res.status}): ${res.message}`);
    }
  };

  const runCsv = async (dryRun: boolean) => {
    const res = await adminFetch<{
      dry_run: boolean;
      valid_rows: number;
      imported_rows: number;
      errors: Array<{ row_number: number; message: string }>;
    }>("/v1/admin/catalogue/csv-import", session, {
      method: "POST",
      body: JSON.stringify({ csv_text: csvText, dry_run: dryRun }),
    });
    if (res.ok) {
      const s = res.data;
      setCsvReport(
        s.errors.length === 0
          ? dryRun
            ? `Dry-run passed: ${s.valid_rows} valid row(s) ready to commit.`
            : `Committed ${s.imported_rows} SKU row(s) into live catalogue!`
          : `Found ${s.errors.length} error(s): ${s.errors.map((e) => `Row ${e.row_number}: ${e.message}`).join("; ")}`,
      );
      if (!dryRun) void loadCatalogue();
    } else {
      setCsvReport(`Rejected (${res.status}): ${res.message}`);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
        <h2 style={{ margin: "0 0 6px", fontSize: "1.125rem" }}>Catalogue &amp; ATP Inventory (Archive-Safe)</h2>
        <p style={{ margin: "0 0 12px", fontSize: "0.875rem", color: dffColors.mutedText }}>
          Net weight and gross shipping weight remain distinct. Referenced SKUs are archived rather than deleted (V1.3 Sec 05).
        </p>
        {notice && <div style={{ marginBottom: "12px", fontSize: "0.8125rem", color: dffColors.deepNavy, fontWeight: 600 }}>{notice}</div>}

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8125rem" }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${dffColors.border}`, textAlign: "left" }}>
                <th style={{ padding: "8px" }}>SKU</th>
                <th style={{ padding: "8px" }}>Product &amp; Pack</th>
                <th style={{ padding: "8px" }}>Net / Gross</th>
                <th style={{ padding: "8px" }}>Price</th>
                <th style={{ padding: "8px" }}>ATP Stock</th>
                <th style={{ padding: "8px" }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {products.flatMap((p) =>
                p.variants.map((v) => (
                  <tr key={v.id} style={{ borderBottom: `1px solid ${dffColors.border}` }}>
                    <td style={{ padding: "8px" }}><code>{v.sku}</code></td>
                    <td style={{ padding: "8px", fontWeight: 600 }}>{p.name} ({v.label})</td>
                    <td style={{ padding: "8px" }}>{v.net_weight_g}g / {v.gross_weight_g}g</td>
                    <td style={{ padding: "8px" }}>{formatPaiseToInr(v.price_paise)}</td>
                    <td style={{ padding: "8px" }}>{v.available_qty ?? 0}</td>
                    <td style={{ padding: "8px" }}>
                      {p.status === "published" ? (
                        <button
                          type="button"
                          onClick={() => void handleArchive(p.id)}
                          style={{ minHeight: "28px", padding: "2px 8px", borderRadius: "4px", border: "none", backgroundColor: dffColors.sage, color: dffColors.white, fontWeight: 600, cursor: "pointer" }}
                        >
                          Published (Archive)
                        </button>
                      ) : (
                        <span style={{ color: dffColors.mutedText }}>{p.status}</span>
                      )}
                    </td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create New Category & Publish New SKU (Sec 05 Acceptance Gate) */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "16px" }}>
        <form onSubmit={handleCreateCategory} style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "18px", display: "flex", flexDirection: "column", gap: "10px" }}>
          <strong style={{ fontSize: "0.9375rem", display: "flex", alignItems: "center", gap: "6px" }}>
            <PlusCircle size={16} /> Create Category ({categories.length} active)
          </strong>
          <input required value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="Category Name (e.g. Pistachios)" style={{ minHeight: "38px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }} />
          <button type="submit" style={{ minHeight: "38px", borderRadius: "6px", border: "none", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontWeight: 600, cursor: "pointer" }}>
            Save Category
          </button>
        </form>

        <form onSubmit={handleCreateProduct} style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "18px", display: "grid", gap: "8px", minWidth: 0 }}>
          <strong style={{ fontSize: "0.9375rem" }}>Publish New SKU &amp; Hindi/Hinglish Aliases</strong>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 130px)", gap: "8px" }}>
            <input required value={prodName} onChange={(e) => setProdName(e.target.value)} placeholder="Product Name (e.g. Roasted Pistachios)" style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: "36px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }} />
            <input value={prodSku} onChange={(e) => setProdSku(e.target.value)} placeholder="SKU (optional)" style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: "36px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(90px, 1fr))", gap: "6px" }}>
            <label style={{ display: "flex", flexDirection: "column", gap: "3px", fontSize: "0.7rem", fontWeight: 600, minWidth: 0 }}>
              Aliases
              <input value={prodAliases} onChange={(e) => setProdAliases(e.target.value)} placeholder="pista, पिस्ता" style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: "36px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: "3px", fontSize: "0.7rem", fontWeight: 600, minWidth: 0 }}>
              Net (g)
              <input type="number" value={prodNetG} onChange={(e) => setProdNetG(Number(e.target.value) || 250)} style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: "36px", padding: "4px 6px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: "3px", fontSize: "0.7rem", fontWeight: 600, minWidth: 0 }}>
              Gross (g)
              <input type="number" value={prodGrossG} onChange={(e) => setProdGrossG(Number(e.target.value) || 295)} style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: "36px", padding: "4px 6px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: "3px", fontSize: "0.7rem", fontWeight: 600, minWidth: 0 }}>
              Price (₹)
              <input type="number" value={prodPriceRs} onChange={(e) => setProdPriceRs(Number(e.target.value) || 450)} style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: "36px", padding: "4px 6px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }} />
            </label>
          </div>
          <button type="submit" style={{ minHeight: "38px", borderRadius: "6px", border: "none", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontWeight: 600, cursor: "pointer" }}>
            Publish SKU Live
          </button>
        </form>
      </div>

      {/* Bulk CSV Dry-Run & Commit Import */}
      <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
        <h3 style={{ margin: "0 0 8px", fontSize: "1rem" }}>Bulk CSV Dry-Run &amp; Commit Importer</h3>
        <textarea
          rows={3}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontFamily: "monospace", fontSize: "0.8125rem", marginBottom: "10px" }}
        />
        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <button type="button" onClick={() => void runCsv(true)} style={{ minHeight: "38px", padding: "0 14px", borderRadius: "6px", border: `1px solid ${dffColors.brandNavy}`, backgroundColor: dffColors.ivory, fontWeight: 600, cursor: "pointer" }}>
            1. Run Dry-Run Validation
          </button>
          <button type="button" onClick={() => void runCsv(false)} style={{ minHeight: "38px", padding: "0 14px", borderRadius: "6px", border: "none", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontWeight: 600, cursor: "pointer" }}>
            2. Commit Validated CSV
          </button>
          {csvReport && <span style={{ fontSize: "0.8125rem", color: dffColors.deepNavy }}>{csvReport}</span>}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. Website Studio CMS, Viewport Preview, Rollback & SEO Redirects (T11)
 * ============================================================================ */
interface CmsVersionDto {
  version_id: string;
  version_number: number;
  status: string;
  blocks: Array<{ id: string; type: string; props: Record<string, unknown> }>;
}

export function WebsiteStudioWorkspace({ session }: { session: AdminStaffSession }) {
  const [versions, setVersions] = useState<CmsVersionDto[]>([]);
  const [publishedId, setPublishedId] = useState<string | null>(null);
  const [draftHeadline, setDraftHeadline] = useState(
    "Festive Heritage Harvest — Graded Dry Fruits & Custom 4-Jar Hampers",
  );
  const [draftSub, setDraftSub] = useState(
    "Zero PIN gate on browsing. Transparent per-100g pricing and automatic checkout serviceability.",
  );
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");
  const [fromPath, setFromPath] = useState("/diwali-gifts");
  const [toPath, setToPath] = useState("/gifting");
  const [journalTitle, setJournalTitle] = useState("How to Identify Authentic Kashmiri Mamra Almonds");
  const [journalSlug, setJournalSlug] = useState("identify-authentic-mamra-almonds");
  const [journalSummary, setJournalSummary] = useState(
    "A buyer guide to natural oil content, shell grading, and cool-dry home storage.",
  );
  const [msg, setMsg] = useState<string | null>(null);

  const loadCms = useCallback(async () => {
    const res = await adminFetch<{ published_version_id: string | null; versions: CmsVersionDto[] }>(
      "/v1/admin/cms/home",
      session,
    );
    if (res.ok) {
      setPublishedId(res.data.published_version_id);
      setVersions(res.data.versions);
    }
  }, [session]);

  useEffect(() => {
    void loadCms();
  }, [loadCms]);

  const handleCreateDraft = async () => {
    const res = await adminFetch<{ version: CmsVersionDto }>("/v1/admin/cms/home/draft", session, {
      method: "POST",
      body: JSON.stringify({
        blocks: [
          {
            id: "blk_hero_live",
            type: "hero",
            props: {
              eyebrow: "Modern Heritage Commerce V3 • Chirasvi Retail Pvt. Ltd.",
              headline: draftHeadline,
              subheadline: draftSub,
            },
          },
        ],
      }),
    });
    if (res.ok) {
      setMsg(`Saved draft v${res.data.version.version_number}. Ready for maker-checker publish.`);
      void loadCms();
    } else {
      setMsg(`Rejected (${res.status}): ${res.message}`);
    }
  };

  const handlePublish = async (versionId: string) => {
    const res = await adminFetch("/v1/admin/cms/home/publish", session, {
      method: "POST",
      body: JSON.stringify({ version_id: versionId }),
    });
    if (res.ok) {
      setMsg("Published atomic homepage pointer — live on Storefront `/`!");
      void loadCms();
    } else {
      setMsg(`Rejected (${res.status}): ${res.message}`);
    }
  };

  const handleRollback = async (versionId: string) => {
    const res = await adminFetch("/v1/admin/cms/home/rollback", session, {
      method: "POST",
      body: JSON.stringify({ version_id: versionId, reason: "Operator rollback in Website Studio" }),
    });
    if (res.ok) {
      setMsg("Rolled back live homepage pointer atomically.");
      void loadCms();
    } else {
      setMsg(`Rejected (${res.status}): ${res.message}`);
    }
  };

  const handleSaveRedirect = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await adminFetch("/v1/admin/redirects", session, {
      method: "POST",
      body: JSON.stringify({ from_path: fromPath, to_path: toPath, status_code: 301 }),
    });
    if (res.ok) {
      setMsg(`Saved 301 redirect ${fromPath} -> ${toPath} (cycle-checked).`);
    } else {
      setMsg(`Rejected (${res.status}): ${res.message}`);
    }
  };

  const handlePublishJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await adminFetch<{ article: { slug: string; title: string } }>(
      "/v1/admin/journal",
      session,
      {
        method: "POST",
        body: JSON.stringify({
          slug: journalSlug.trim().toLowerCase(),
          title: journalTitle.trim(),
          summary: journalSummary.trim(),
          body_markdown: journalSummary.trim(),
          status: "published",
        }),
      },
    );
    if (res.ok) {
      setMsg(`Published Journal article "${res.data.article.title}" live on /journal!`);
    } else {
      setMsg(`Rejected (${res.status}): ${res.message}`);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px", display: "flex", flexDirection: "column", gap: "14px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <LayoutTemplate size={18} color={dffColors.brandNavy} />
            <h2 style={{ margin: 0, fontSize: "1.125rem" }}>Website Studio — Draft, Preview, Publish &amp; Rollback (T11)</h2>
          </div>
          <div style={{ display: "flex", gap: "6px" }}>
            <button type="button" onClick={() => setViewport("desktop")} style={{ display: "inline-flex", alignItems: "center", gap: "4px", minHeight: "32px", padding: "2px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, backgroundColor: viewport === "desktop" ? dffColors.champagne : dffColors.white, cursor: "pointer" }}>
              <Monitor size={14} /> Desktop
            </button>
            <button type="button" onClick={() => setViewport("mobile")} style={{ display: "inline-flex", alignItems: "center", gap: "4px", minHeight: "32px", padding: "2px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, backgroundColor: viewport === "mobile" ? dffColors.champagne : dffColors.white, cursor: "pointer" }}>
              <Smartphone size={14} /> Mobile
            </button>
          </div>
        </div>

        <input value={draftHeadline} onChange={(e) => setDraftHeadline(e.target.value)} placeholder="Hero Headline" style={{ minHeight: "38px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }} />
        <input value={draftSub} onChange={(e) => setDraftSub(e.target.value)} placeholder="Hero Subheadline" style={{ minHeight: "38px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }} />

        {/* Responsive Viewport Preview */}
        <div style={{ maxWidth: viewport === "mobile" ? "360px" : "100%", backgroundColor: dffColors.brandNavy, color: dffColors.white, padding: "18px", borderRadius: "8px" }}>
          <div style={{ color: dffColors.brandGold, fontSize: "0.75rem", fontWeight: 700 }}>PREVIEW ({viewport.toUpperCase()})</div>
          <div style={{ fontWeight: 700, fontSize: "1.125rem", margin: "6px 0" }}>{draftHeadline}</div>
          <div style={{ color: dffColors.champagne, fontSize: "0.8125rem" }}>{draftSub}</div>
        </div>

        <div>
          <button type="button" onClick={() => void handleCreateDraft()} style={{ minHeight: "38px", padding: "0 16px", borderRadius: "6px", border: "none", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontWeight: 600, cursor: "pointer" }}>
            Save New Draft Version (cms.draft)
          </button>
        </div>
        {msg && <div style={{ fontSize: "0.8125rem", color: dffColors.deepNavy, fontWeight: 600 }}>{msg}</div>}

        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {versions.map((v) => {
            const isLive = v.version_id === publishedId;
            const hero = v.blocks.find((b) => b.type === "hero");
            return (
              <div key={v.version_id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", padding: "10px 12px", borderRadius: "6px", backgroundColor: isLive ? "#EEF5EF" : dffColors.ivory, border: `1px solid ${dffColors.border}`, fontSize: "0.8125rem" }}>
                <div>
                  <strong>v{v.version_number}</strong> ({v.status}) — {String(hero?.props.headline ?? "Homepage blocks")}
                  {isLive && <span style={{ marginLeft: "8px", color: dffColors.sage, fontWeight: 700 }}>LIVE POINTER</span>}
                </div>
                <div style={{ display: "flex", gap: "6px" }}>
                  {!isLive && v.status === "draft" && (
                    <button type="button" onClick={() => void handlePublish(v.version_id)} style={{ minHeight: "30px", padding: "2px 10px", borderRadius: "4px", border: "none", backgroundColor: dffColors.sage, color: dffColors.white, fontWeight: 600, cursor: "pointer" }}>
                      Approve &amp; Publish
                    </button>
                  )}
                  {!isLive && v.status === "published" && (
                    <button type="button" onClick={() => void handleRollback(v.version_id)} style={{ display: "inline-flex", alignItems: "center", gap: "4px", minHeight: "30px", padding: "2px 10px", borderRadius: "4px", border: `1px solid ${dffColors.border}`, backgroundColor: dffColors.white, cursor: "pointer" }}>
                      <RotateCcw size={12} /> Rollback to v{v.version_number}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Journal CMS Publisher (V1.3 Sec 13) */}
      <form onSubmit={handlePublishJournal} style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "18px", display: "grid", gap: "8px" }}>
        <strong style={{ fontSize: "0.9375rem" }}>Journal CMS Publisher (Live on Storefront /journal)</strong>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 220px", gap: "8px" }}>
          <input required value={journalTitle} onChange={(e) => setJournalTitle(e.target.value)} placeholder="Article Title" style={{ minHeight: "36px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.8125rem" }} />
          <input required value={journalSlug} onChange={(e) => setJournalSlug(e.target.value)} placeholder="url-slug" style={{ minHeight: "36px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.8125rem" }} />
        </div>
        <textarea rows={2} required value={journalSummary} onChange={(e) => setJournalSummary(e.target.value)} placeholder="Reviewed buyer guide summary & storage notes..." style={{ padding: "6px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.8125rem" }} />
        <div>
          <button type="submit" style={{ minHeight: "36px", padding: "0 14px", borderRadius: "6px", border: "none", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontWeight: 600, cursor: "pointer" }}>
            Publish Journal Article (cms.publish)
          </button>
        </div>
      </form>

      {/* SEO Canonical Redirect Registry */}
      <form onSubmit={handleSaveRedirect} style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "18px", display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
        <strong style={{ fontSize: "0.875rem" }}>SEO 301 Redirect Rule:</strong>
        <input value={fromPath} onChange={(e) => setFromPath(e.target.value)} placeholder="/old-slug" style={{ minHeight: "36px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }} />
        <span>→</span>
        <input value={toPath} onChange={(e) => setToPath(e.target.value)} placeholder="/collections/almonds" style={{ minHeight: "36px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }} />
        <button type="submit" style={{ minHeight: "36px", padding: "0 14px", borderRadius: "6px", border: "none", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontWeight: 600, cursor: "pointer" }}>
          Add Redirect
        </button>
      </form>
    </div>
  );
}

/* ============================================================================
 * 3. Payments, GST Invoices, Credit Notes, Quotations, Challans & Settlements
 * ============================================================================ */
interface InvexaStatusPayload {
  guide_version?: string;
  step2_later_channels?: string[];
  billing_enabled: boolean;
  mode: "live" | "mock" | "disabled";
  endpoint_url: string;
  masked_key: string;
  channel_billing_enabled: Record<string, boolean>;
  counts: {
    billed_parcels: number;
    needs_attention_parcels: number;
    pending_retries?: number;
    held_for_compliance: number;
    credited_returns: number;
    dead_lettered: number;
  };
  parcels: Array<{
    key: string;
    order_id: string;
    parcel_id: string;
    channel: string;
    channel_order_id: string | null;
    channel_invoice_number?: string | null;
    channel_invoice_date?: string | null;
    channel_self_ship?: boolean;
    buyer_name?: string | null;
    buyer_gstin?: string | null;
    billing_status: string;
    external_number: string | null;
    external_url: string | null;
    total_paise: number;
    cgst_paise: number;
    sgst_paise: number;
    igst_paise: number;
    hold_for: string[];
    last_error_message: string | null;
  }>;
}

interface FinancePayload {
  invexa_billing_enabled?: boolean;
  invoices: Array<{
    id: string;
    invoice_number: string;
    order_id: string;
    issued_by?: "website" | "invexa";
    net_receivable_paise: number;
    snapshot: { grand_total_paise: number; supply_type: string };
  }>;
  invexa_bills?: InvexaStatusPayload["parcels"];
  credit_notes: Array<{ id: string; credit_note_number: string; refund_amount_paise: number; reason: string }>;
  quotations: Array<{ id: string; quote_number: string; customer_or_company: string; total_paise: number; status: string }>;
  challans: Array<{ id: string; challan_number: string; movement_type: string; destination_summary: string }>;
  settlements: Array<{ id: string; settlement_ref: string; provider: string; order_id: string; status: string; settled_amount_paise: number }>;
}

export function FinanceWorkspace({ session }: { session: AdminStaffSession }) {
  const [fin, setFin] = useState<FinancePayload | null>(null);
  const [invexaStatus, setInvexaStatus] = useState<InvexaStatusPayload | null>(null);
  const [skuCheck, setSkuCheck] = useState<{
    company: string;
    ships_from: string;
    items: Array<{ sku: string; found: boolean; hsn_code?: string; gst_rate_bps?: number }>;
  } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [quoteCompany, setQuoteCompany] = useState("Jaipur Heritage Hotels Pvt. Ltd.");
  const [quoteBoxes, setQuoteBoxes] = useState(30);
  const [codOrderId, setCodOrderId] = useState("DFF-2026-00412");

  const loadFinance = useCallback(async () => {
    const [res, invRes] = await Promise.all([
      adminFetch<FinancePayload>("/v1/admin/finance", session),
      adminFetch<InvexaStatusPayload>("/v1/admin/invexa/status", session),
    ]);
    if (res.ok) setFin(res.data);
    else if (res.status === 403) setMsg(`RBAC Denied (403): ${res.message}`);
    if (invRes.ok) setInvexaStatus(invRes.data);
  }, [session]);

  useEffect(() => {
    void loadFinance();
  }, [loadFinance]);

  const toggleInvexaBilling = async (nextEnabled: boolean) => {
    const res = await adminFetch<InvexaStatusPayload>("/v1/admin/invexa/config", session, {
      method: "PATCH",
      body: JSON.stringify({ billing_enabled: nextEnabled }),
    });
    if (res.ok) {
      setInvexaStatus(res.data);
      setMsg(
        nextEnabled
          ? `Invexa One Billing ENABLED (${res.data.mode.toUpperCase()} mode). Separate from stock sync — website stops issuing new local GST invoices.`
          : "Invexa One Billing DISABLED — website fallback GST invoicing active.",
      );
      void loadFinance();
    } else {
      setMsg(`Rejected (${res.status}): ${res.message}`);
    }
  };

  const toggleInvexaChannel = async (channel: string, enabled: boolean) => {
    const res = await adminFetch<InvexaStatusPayload>("/v1/admin/invexa/config", session, {
      method: "PATCH",
      body: JSON.stringify({ channel_billing_enabled: { [channel]: enabled } }),
    });
    if (res.ok) {
      setInvexaStatus(res.data);
      setMsg(`Invexa billing for channel '${channel}' ${enabled ? "enabled" : "paused"}.`);
    } else {
      setMsg(`Rejected (${res.status}): ${res.message}`);
    }
  };

  const runInvexaSkuCheck = async () => {
    const res = await adminFetch<{
      ok: boolean;
      company: string;
      ships_from: string;
      items: Array<{ sku: string; found: boolean; hsn_code?: string; gst_rate_bps?: number }>;
    }>("/v1/admin/invexa/check", session, { method: "POST", body: JSON.stringify({}) });
    if (res.ok) {
      setSkuCheck(res.data);
      const missing = res.data.items.filter((i) => !i.found).length;
      setMsg(
        `Invexa One check (${res.data.company}): ${res.data.items.length - missing}/${res.data.items.length} website SKUs verified with HSN & GST rate.`,
      );
    } else {
      setMsg(`Invexa check failed (${res.status}): ${res.message}`);
    }
  };

  const runInvexaDueRetries = async () => {
    const res = await adminFetch<{
      attempted: number;
      billed: number;
      still_failing: number;
      dead_lettered: number;
      status: InvexaStatusPayload;
    }>("/v1/admin/invexa/retries/run", session, { method: "POST", body: JSON.stringify({}) });
    if (res.ok) {
      setInvexaStatus(res.data.status);
      setMsg(
        `Invexa retry sweep complete: ${res.data.attempted} attempted, ${res.data.billed} billed, ${res.data.still_failing} still failing, ${res.data.dead_lettered} moved to 6h DLQ.`,
      );
      void loadFinance();
    } else {
      setMsg(`Invexa retry sweep failed (${res.status}): ${res.message}`);
    }
  };

  const issueCredit = async (invoiceId: string) => {
    const res = await adminFetch("/v1/admin/finance/credit-notes", session, {
      method: "POST",
      body: JSON.stringify({
        invoice_id: invoiceId,
        refund_amount_paise: 25000,
        reason: "Partial pack adjustment approved",
      }),
    });
    if (res.ok) {
      setMsg("Issued ₹250 GST Credit Note against immutable invoice.");
      void loadFinance();
    } else {
      setMsg(`Rejected (${res.status}): ${res.message}`);
    }
  };

  const createQuotation = async () => {
    const res = await adminFetch("/v1/admin/finance/quotations", session, {
      method: "POST",
      body: JSON.stringify({ customer_or_company: quoteCompany, quantity: quoteBoxes }),
    });
    if (res.ok) {
      setMsg("Created formal corporate GST Quotation.");
      void loadFinance();
    } else {
      setMsg(`Rejected (${res.status}): ${res.message}`);
    }
  };

  const approveQuotation = async (quoteId: string) => {
    const res = await adminFetch<{ quotation: { quote_number: string; status: string } }>(
      `/v1/admin/finance/quotations/${encodeURIComponent(quoteId)}/approve`,
      session,
      { method: "POST", body: JSON.stringify({}) },
    );
    if (res.ok) {
      setMsg(`Approved quotation ${res.data.quotation.quote_number} (${res.data.quotation.status}).`);
      void loadFinance();
    } else {
      setMsg(`Rejected (${res.status}): ${res.message}`);
    }
  };

  const advanceCodStatus = async (targetStatus: "cod_collected" | "cod_remitted") => {
    if (!codOrderId.trim()) return;
    const res = await adminFetch<{ order_id: string; cod_status: string }>(
      "/v1/admin/finance/cod-status",
      session,
      {
        method: "POST",
        body: JSON.stringify({ order_id: codOrderId.trim(), target_status: targetStatus }),
      },
    );
    if (res.ok) {
      setMsg(`Order ${res.data.order_id} COD lifecycle advanced to ${res.data.cod_status}.`);
    } else {
      setMsg(`Rejected (${res.status}): ${res.message}`);
    }
  };

  const createChallan = async () => {
    const res = await adminFetch("/v1/admin/finance/challans", session, {
      method: "POST",
      body: JSON.stringify({ movement_type: "branch_transfer", destination_summary: "JDH_S1 — Jodhpur Store 1" }),
    });
    if (res.ok) {
      setMsg("Issued non-invoice Delivery Challan for HO -> Store stock transfer.");
      void loadFinance();
    } else {
      setMsg(`Rejected (${res.status}): ${res.message}`);
    }
  };

  const reconcileSettlement = async () => {
    const res = await adminFetch("/v1/admin/finance/settlements", session, {
      method: "POST",
      body: JSON.stringify({
        provider: "razorpay",
        order_id: fin?.invoices[0]?.order_id ?? "DFF-2026-00412",
        expected_amount_paise: 162500,
        gateway_fee_paise: 3250,
        settled_amount_paise: 159250,
      }),
    });
    if (res.ok) {
      setMsg("Reconciled bank UTR settlement record.");
      void loadFinance();
    } else {
      setMsg(`Rejected (${res.status}): ${res.message}`);
    }
  };

  const exportGstr1Csv = () => {
    // Section 3: Strictly exclude issued_by='invexa' bills so the same sale is NEVER reported twice!
    const rows = (fin?.invoices ?? []).filter((inv) => (inv.issued_by ?? "website") === "website");
    const header = [
      "Invoice_Number",
      "Order_ID",
      "Issued_By",
      "Supply_Type",
      "Grand_Total_INR",
      "Net_Receivable_INR",
      "Credit_Note_Adjustment_INR",
    ].join(",");
    const body = rows.map((inv) =>
      [
        inv.invoice_number,
        inv.order_id,
        inv.issued_by ?? "website",
        inv.snapshot.supply_type,
        (inv.snapshot.grand_total_paise / 100).toFixed(2),
        (inv.net_receivable_paise / 100).toFixed(2),
        (Math.max(0, inv.snapshot.grand_total_paise - inv.net_receivable_paise) / 100).toFixed(2),
      ].join(","),
    );
    const csv = [header, ...body].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `DFF_WebsiteOnly_GSTR1_Invoices_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    const skippedInvexa = (fin?.invexa_bills ?? []).filter((b) => b.billing_status === "billed").length;
    setMsg(
      `Exported ${rows.length} website-issued GST invoice(s) to GSTR-1 / Tally CSV (${skippedInvexa} Invexa One bill(s) excluded to prevent double reporting).`,
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      {/* Invexa One Billing & Unified Points Control Card (Guide v3 Sections 2, 3, 4, 8) */}
      <div
        style={{
          backgroundColor: dffColors.white,
          border: `2px solid ${invexaStatus?.billing_enabled ? dffColors.sage : dffColors.brandGold}`,
          borderRadius: "8px",
          padding: "20px",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
          <div>
            <div style={{ fontSize: "0.72rem", fontWeight: 700, color: dffColors.brandGold, letterSpacing: "0.05em" }}>
              INVEXA ONE BILLING CONNECTOR (GUIDE V3 • STEP 1 LIVE • STEP 2 [LATER] AMAZON/FLIPKART OFF BY DEFAULT)
            </div>
            <h2 style={{ margin: "2px 0", fontSize: "1.125rem" }}>
              Invexa One GST Invoicing &amp; Unified Store+Web Loyalty{" "}
              <span
                style={{
                  fontSize: "0.75rem",
                  padding: "2px 8px",
                  borderRadius: "999px",
                  backgroundColor: invexaStatus?.billing_enabled ? "#DCFCE7" : "#FEF3C7",
                  color: invexaStatus?.billing_enabled ? "#166534" : "#92400E",
                }}
              >
                {(invexaStatus?.mode ?? "disabled").toUpperCase()}
              </span>
            </h2>
            <div style={{ fontSize: "0.78rem", color: dffColors.mutedText }}>
              Endpoint: <code>{invexaStatus?.endpoint_url ?? "in-process://mock-invexa-one"}</code> • Key:{" "}
              <code>{invexaStatus?.masked_key ?? "mock-key"}</code> • Billed Parcels:{" "}
              <strong>{invexaStatus?.counts.billed_parcels ?? 0}</strong> • Needs Attention:{" "}
              <strong style={{ color: (invexaStatus?.counts.needs_attention_parcels ?? 0) > 0 ? "#B91C1C" : dffColors.sage }}>
                {invexaStatus?.counts.needs_attention_parcels ?? 0}
              </strong>{" "}
              • Pending Retries: <strong>{invexaStatus?.counts.pending_retries ?? 0}</strong> • 6h DLQ:{" "}
              <strong style={{ color: (invexaStatus?.counts.dead_lettered ?? 0) > 0 ? "#B91C1C" : dffColors.sage }}>
                {invexaStatus?.counts.dead_lettered ?? 0}
              </strong>
            </div>
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => void toggleInvexaBilling(!(invexaStatus?.billing_enabled ?? false))}
              style={{
                minHeight: "36px",
                padding: "0 14px",
                borderRadius: "6px",
                border: "none",
                backgroundColor: invexaStatus?.billing_enabled ? "#DC2626" : dffColors.sage,
                color: dffColors.white,
                fontWeight: 700,
                fontSize: "0.8rem",
                cursor: "pointer",
              }}
            >
              {invexaStatus?.billing_enabled
                ? "Disable INVEXA_BILLING_ENABLED"
                : "Enable INVEXA_BILLING_ENABLED (Mock/Live)"}
            </button>
            <button
              type="button"
              onClick={() => void runInvexaSkuCheck()}
              style={{
                minHeight: "36px",
                padding: "0 14px",
                borderRadius: "6px",
                border: `1px solid ${dffColors.brandNavy}`,
                backgroundColor: dffColors.ivory,
                color: dffColors.brandNavy,
                fontWeight: 700,
                fontSize: "0.8rem",
                cursor: "pointer",
              }}
            >
              Run Invexa SKU Check (`check`)
            </button>
            <button
              type="button"
              onClick={() => void runInvexaDueRetries()}
              style={{
                minHeight: "36px",
                padding: "0 12px",
                borderRadius: "6px",
                border: `1px solid ${dffColors.border}`,
                backgroundColor: dffColors.white,
                color: dffColors.brandNavy,
                fontWeight: 600,
                fontSize: "0.78rem",
                cursor: "pointer",
              }}
            >
              Run Due Retries
            </button>
          </div>
        </div>

        {/* Per-channel billing switches (Guide v3 Two-Step Rollout: Amazon & Flipkart OFF until Step 2) */}
        {invexaStatus && (
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center", fontSize: "0.75rem" }}>
              <strong>Channels Billed via Invexa:</strong>
              {Object.entries(invexaStatus.channel_billing_enabled).map(([ch, on]) => {
                const isStep2Later = (invexaStatus.step2_later_channels ?? ["amazon", "flipkart"]).includes(ch);
                return (
                  <label
                    key={ch}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      padding: "3px 8px",
                      borderRadius: "6px",
                      backgroundColor: on ? "#ECFDF5" : isStep2Later ? "#FFFBEB" : dffColors.ivory,
                      border: `1px solid ${on ? "#10B981" : isStep2Later ? "#F59E0B" : dffColors.border}`,
                      cursor: "pointer",
                      fontWeight: 600,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={(e) => void toggleInvexaChannel(ch, e.target.checked)}
                    />
                    {ch}
                    {isStep2Later && (
                      <span
                        style={{
                          fontSize: "0.65rem",
                          padding: "1px 4px",
                          borderRadius: "4px",
                          backgroundColor: on ? "#D1FAE5" : "#FEF3C7",
                          color: on ? "#065F46" : "#92400E",
                          fontWeight: 700,
                        }}
                      >
                        Step 2 LATER
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
            <div style={{ fontSize: "0.72rem", color: dffColors.mutedText }}>
              Guide v3 Rule: Keep <strong>amazon</strong> &amp; <strong>flipkart</strong> OFF until Invexa One Step 2 is live (prevents duplicate invoice numbers).{" "}
              <strong>blinkit</strong> &amp; <strong>zepto</strong> bill B2B POs directly to buyer company + GSTIN. Reward points start at <strong>0</strong> on go-live day.
            </div>
          </div>
        )}

        {/* SKU Check Verification Results */}
        {skuCheck && (
          <div style={{ padding: "10px", borderRadius: "6px", backgroundColor: dffColors.ivory, border: `1px solid ${dffColors.border}`, fontSize: "0.75rem" }}>
            <strong>
              Invexa SKU Check ({skuCheck.company} • Ships from: {skuCheck.ships_from}):
            </strong>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "6px" }}>
              {skuCheck.items.map((it) => (
                <span
                  key={it.sku}
                  style={{
                    padding: "3px 8px",
                    borderRadius: "4px",
                    backgroundColor: it.found ? "#DCFCE7" : "#FEE2E2",
                    color: it.found ? "#166534" : "#991B1B",
                    fontWeight: 600,
                  }}
                >
                  {it.sku}: {it.found ? `✓ HSN ${it.hsn_code} (${(it.gst_rate_bps ?? 0) / 100}%)` : "✗ MISSING"}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Invexa-Issued Bills (Excluded from Website GSTR-1 Export!) */}
        {(fin?.invexa_bills?.length ?? 0) > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <strong style={{ fontSize: "0.82rem" }}>
              Invexa-Issued Bills ({fin!.invexa_bills!.length}) — Excluded from Website GSTR-1 CSV to Prevent Double Reporting
            </strong>
            {fin!.invexa_bills!.map((b) => (
              <div
                key={b.key}
                style={{
                  padding: "8px 12px",
                  borderRadius: "6px",
                  backgroundColor: "#ECFDF5",
                  border: "1px solid #A7F3D0",
                  display: "flex",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: "8px",
                  fontSize: "0.78rem",
                }}
              >
                <span>
                  <strong>{b.external_number ?? b.billing_status.toUpperCase()}</strong> ({b.channel}
                  {b.channel_self_ship ? " • Self-Ship" : ""}
                  {b.channel_order_id ? ` • ${b.channel_order_id}` : ""} • Order {b.order_id} / {b.parcel_id})
                  {b.buyer_gstin ? ` • Bill-To: ${b.buyer_name ?? "B2B"} (${b.buyer_gstin})` : ""} —{" "}
                  {formatPaiseToInr(b.total_paise)}
                </span>
                {b.external_url && (
                  <a href={b.external_url} target="_blank" rel="noreferrer" style={{ fontWeight: 700, color: dffColors.brandNavy }}>
                    Open Invexa PDF
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "8px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <FileText size={18} color={dffColors.brandNavy} />
            <h2 style={{ margin: 0, fontSize: "1.125rem" }}>Website-Issued GST Invoices &amp; Credit Notes (Legacy / Fallback)</h2>
          </div>
          <button
            type="button"
            onClick={exportGstr1Csv}
            style={{
              minHeight: "34px",
              padding: "0 12px",
              borderRadius: "6px",
              border: `1px solid ${dffColors.brandNavy}`,
              backgroundColor: dffColors.ivory,
              color: dffColors.brandNavy,
              fontSize: "0.78rem",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Export Website-Only GSTR-1 / Tally CSV
          </button>
        </div>
        {msg && <div style={{ marginBottom: "10px", fontSize: "0.8125rem", color: dffColors.deepNavy, fontWeight: 600 }}>{msg}</div>}
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {(fin?.invoices ?? []).map((inv) => (
            <div key={inv.id} style={{ padding: "12px", borderRadius: "6px", backgroundColor: dffColors.ivory, border: `1px solid ${dffColors.border}`, display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", fontSize: "0.8125rem" }}>
              <div style={{ flex: "1 1 320px", minWidth: 0, overflowWrap: "anywhere" }}>
                <strong>{inv.invoice_number}</strong> (Order {inv.order_id} • {inv.snapshot.supply_type} •{" "}
                <code>issued_by={inv.issued_by ?? "website"}</code>)
                <div style={{ color: dffColors.mutedText }}>
                  Invoiced: {formatPaiseToInr(inv.snapshot.grand_total_paise)} • Net Receivable: {formatPaiseToInr(inv.net_receivable_paise)}
                </div>
              </div>
              <button
                type="button"
                disabled={inv.net_receivable_paise < 25000}
                onClick={() => void issueCredit(inv.id)}
                style={{ minHeight: "34px", padding: "0 12px", borderRadius: "6px", border: "none", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontWeight: 600, cursor: "pointer", flexShrink: 0, whiteSpace: "nowrap" }}
              >
                Issue ₹250 Credit Note (Owner Approval)
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Quotations, Delivery Challans, COD Lifecycle & Gateway Settlements (V1.3 Sec 08) */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "16px" }}>
        <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "18px", display: "flex", flexDirection: "column", gap: "8px" }}>
          <strong>Corporate Quotations ({fin?.quotations.length ?? 0})</strong>
          <label style={{ display: "flex", flexDirection: "column", gap: "3px", fontSize: "0.75rem", fontWeight: 600 }}>
            Company / Client Name
            <input value={quoteCompany} onChange={(e) => setQuoteCompany(e.target.value)} style={{ width: "100%", boxSizing: "border-box", minHeight: "34px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.8125rem" }} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: "3px", fontSize: "0.75rem", fontWeight: 600 }}>
            Gift Box Quantity
            <input type="number" value={quoteBoxes} onChange={(e) => setQuoteBoxes(Number(e.target.value) || 10)} style={{ width: "100%", boxSizing: "border-box", minHeight: "34px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.8125rem" }} />
          </label>
          <button type="button" onClick={() => void createQuotation()} style={{ minHeight: "36px", borderRadius: "6px", border: "none", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontWeight: 600, cursor: "pointer" }}>
            Generate GST Quotation
          </button>
          {(fin?.quotations ?? []).map((q) => (
            <div key={q.id} style={{ fontSize: "0.75rem", color: dffColors.mutedText, display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", padding: "6px 8px", borderRadius: "6px", backgroundColor: dffColors.ivory }}>
              <span>
                <code>{q.quote_number}</code> — {q.customer_or_company} ({formatPaiseToInr(q.total_paise)}) •{" "}
                <strong>{q.status}</strong>
              </span>
              {q.status !== "approved" && q.status !== "converted" && (
                <button
                  type="button"
                  onClick={() => void approveQuotation(q.id)}
                  style={{ minHeight: "26px", padding: "0 8px", borderRadius: "4px", border: "none", backgroundColor: dffColors.sage, color: dffColors.white, fontSize: "0.7rem", fontWeight: 600, cursor: "pointer" }}
                >
                  Approve
                </button>
              )}
            </div>
          ))}
        </div>

        <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "18px", display: "flex", flexDirection: "column", gap: "8px" }}>
          <strong>Delivery Challans, COD Remittance &amp; Settlements</strong>
          <button type="button" onClick={() => void createChallan()} style={{ minHeight: "36px", borderRadius: "6px", border: `1px solid ${dffColors.brandNavy}`, backgroundColor: dffColors.ivory, fontWeight: 600, cursor: "pointer" }}>
            Issue Branch Transfer Challan
          </button>
          <button type="button" onClick={() => void reconcileSettlement()} style={{ minHeight: "36px", borderRadius: "6px", border: "none", backgroundColor: dffColors.sage, color: dffColors.white, fontWeight: 600, cursor: "pointer" }}>
            Reconcile Gateway Settlement UTR
          </button>
          <div style={{ borderTop: `1px solid ${dffColors.border}`, paddingTop: "8px", marginTop: "4px", display: "grid", gap: "6px" }}>
            <span style={{ fontSize: "0.75rem", fontWeight: 700 }}>COD Lifecycle (cod_due → cod_collected → cod_remitted)</span>
            <input
              value={codOrderId}
              onChange={(e) => setCodOrderId(e.target.value)}
              placeholder="COD Order ID"
              style={{ minHeight: "32px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.75rem" }}
            />
            <div style={{ display: "flex", gap: "6px" }}>
              <button
                type="button"
                onClick={() => void advanceCodStatus("cod_collected")}
                style={{ flex: 1, minHeight: "32px", borderRadius: "6px", border: `1px solid ${dffColors.brandNavy}`, backgroundColor: dffColors.white, fontSize: "0.75rem", fontWeight: 600, cursor: "pointer" }}
              >
                Mark Collected
              </button>
              <button
                type="button"
                onClick={() => void advanceCodStatus("cod_remitted")}
                style={{ flex: 1, minHeight: "32px", borderRadius: "6px", border: "none", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontSize: "0.75rem", fontWeight: 600, cursor: "pointer" }}
              >
                Mark Remitted
              </button>
            </div>
          </div>
          {(fin?.challans ?? []).map((c) => (
            <div key={c.id} style={{ fontSize: "0.75rem", color: dffColors.mutedText }}>
              <code>{c.challan_number}</code> — {c.destination_summary}
            </div>
          ))}
          {(fin?.settlements ?? []).map((s) => (
            <div key={s.id} style={{ fontSize: "0.75rem", color: dffColors.sage, fontWeight: 600 }}>
              <code>{s.settlement_ref}</code> ({s.provider}) — {s.status} ({formatPaiseToInr(s.settled_amount_paise)})
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. Customers, Masked Support Tickets & Corporate Gifting Leads
 * ============================================================================ */
export function CustomersSupportWorkspace({ session }: { session: AdminStaffSession }) {
  const [tickets, setTickets] = useState<
    Array<{ ticket_id: string; order_id: string; customer_id: string; subject: string; status: string }>
  >([]);
  const [leads, setLeads] = useState<
    Array<{ lead_id: string; company_name: string; contact_email: string; estimated_boxes: number; status: string }>
  >([]);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const loadSupport = useCallback(async () => {
    const res = await adminFetch<{
      tickets: typeof tickets;
      corporate_leads: typeof leads;
    }>("/v1/admin/tickets", session);
    if (res.ok) {
      setTickets(res.data.tickets);
      setLeads(res.data.corporate_leads);
      setErrMsg(null);
    } else if (res.status === 403) {
      setErrMsg(`RBAC Denied (403): ${res.message}`);
    }
  }, [session]);

  useEffect(() => {
    void loadSupport();
  }, [loadSupport]);

  const toggleTicket = async (id: string, current: string) => {
    const next = current === "resolved" ? "open" : "resolved";
    const res = await adminFetch(`/v1/admin/tickets/${encodeURIComponent(id)}`, session, {
      method: "PATCH",
      body: JSON.stringify({ status: next, resolution_note: "Updated by DFF Support Desk" }),
    });
    if (res.ok) void loadSupport();
    else setErrMsg(res.message);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
          <Ticket size={18} color={dffColors.brandNavy} />
          <h2 style={{ margin: 0, fontSize: "1.125rem" }}>Order-Linked Support Tickets ({tickets.length})</h2>
        </div>
        {errMsg && <div style={{ marginBottom: "10px", color: "#B91C1C", fontSize: "0.8125rem" }}>{errMsg}</div>}
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {tickets.map((t) => (
            <div key={t.ticket_id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px", borderRadius: "6px", backgroundColor: dffColors.ivory, border: `1px solid ${dffColors.border}`, fontSize: "0.875rem" }}>
              <div>
                <strong>{t.ticket_id}</strong> (Order {t.order_id} • {t.customer_id})
                <div style={{ fontSize: "0.8125rem", color: dffColors.mutedText }}>{t.subject}</div>
              </div>
              <button
                type="button"
                onClick={() => void toggleTicket(t.ticket_id, t.status)}
                style={{ minHeight: "34px", padding: "4px 12px", borderRadius: "6px", border: "none", backgroundColor: t.status === "resolved" ? dffColors.sage : dffColors.brandNavy, color: dffColors.white, fontWeight: 600, cursor: "pointer" }}
              >
                {t.status === "resolved" ? "Resolved" : "Mark Resolved"}
              </button>
            </div>
          ))}
        </div>
      </div>

      <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
        <h3 style={{ margin: "0 0 8px", fontSize: "1rem" }}>Corporate Gifting Enquiries ({leads.length})</h3>
        {leads.length === 0 ? (
          <p style={{ margin: 0, fontSize: "0.8125rem", color: dffColors.mutedText }}>
            Enquiries submitted on Storefront <code>/gifting</code> appear here automatically.
          </p>
        ) : (
          leads.map((l) => (
            <div key={l.lead_id} style={{ padding: "10px", borderRadius: "6px", backgroundColor: dffColors.ivory, marginBottom: "6px", fontSize: "0.8125rem" }}>
              <strong>{l.lead_id}</strong> — {l.company_name} ({l.contact_email}) • {l.estimated_boxes} boxes ({l.status})
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 5. Integration Hub, Outbox DLQ Replay & Append-Only Redacted Audit Trail
 * ============================================================================ */
interface OutboxEventDto {
  id: string;
  event_type: string;
  aggregate_id: string;
  state: string;
  attempts: number;
  last_error?: string | null;
}

export function IntegrationSettingsWorkspace({ session }: { session: AdminStaffSession }) {
  const [providers, setProviders] = useState<
    Array<{ provider: string; mode: string; healthy: boolean; masked_credential: string }>
  >([]);
  const [outbox, setOutbox] = useState<{
    pending: OutboxEventDto[];
    dead_letter: OutboxEventDto[];
    dispatched: OutboxEventDto[];
  }>({ pending: [], dead_letter: [], dispatched: [] });
  const [outboxNotice, setOutboxNotice] = useState<string | null>(null);
  const [auditEvents, setAuditEvents] = useState<
    Array<{ id: string; actor_id: string; action: string; resource_type: string; resource_id: string; created_at: string }>
  >([]);
  const [accessMsg, setAccessMsg] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    const [healthRes, outboxRes, auditRes] = await Promise.all([
      adminFetch<{ providers: typeof providers }>("/v1/admin/integrations/health", session),
      adminFetch<{
        pending: OutboxEventDto[];
        dead_letter: OutboxEventDto[];
        dispatched: OutboxEventDto[];
      }>("/v1/admin/outbox", session),
      adminFetch<{ events: typeof auditEvents }>("/v1/admin/audit-events", session),
    ]);

    if (healthRes.ok) {
      setProviders(healthRes.data.providers);
      setAccessMsg(null);
    } else if (healthRes.status === 403) {
      setProviders([]);
      setAccessMsg(
        `Restricted Technical Settings require 'technical_maintainer' role with MFA Verified (currently '${session.role}', MFA=${String(session.mfaVerified)}). Switch Role in top header to test!`,
      );
    }

    if (outboxRes.ok) {
      setOutbox(outboxRes.data);
    }

    if (auditRes.ok) {
      setAuditEvents(auditRes.data.events);
    }
  }, [session]);

  const handleReplayDlq = async (eventId: string) => {
    setOutboxNotice(null);
    const res = await adminFetch<{ event_id: string; state: string }>(
      `/v1/admin/outbox/${encodeURIComponent(eventId)}/replay`,
      session,
      { method: "POST", body: JSON.stringify({}) },
    );
    if (res.ok) {
      setOutboxNotice(`Re-queued dead-letter event ${res.data.event_id} back to pending.`);
      void loadSettings();
    } else {
      setOutboxNotice(`Rejected (${res.status}): ${res.message}`);
    }
  };

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <KeyRound size={18} color={dffColors.brandNavy} />
            <h2 style={{ margin: 0, fontSize: "1.125rem" }}>Restricted Technical Settings (MFA Required)</h2>
          </div>
          <button type="button" onClick={() => void loadSettings()} style={{ display: "inline-flex", alignItems: "center", gap: "4px", minHeight: "32px", padding: "2px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, backgroundColor: dffColors.ivory, fontSize: "0.75rem", cursor: "pointer" }}>
            <RefreshCw size={12} /> Refresh
          </button>
        </div>

        {accessMsg ? (
          <div style={{ padding: "12px", borderRadius: "6px", backgroundColor: "#FFFBEB", border: "1px solid #D97706", color: "#92400E", fontSize: "0.8125rem" }}>
            {accessMsg}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {providers.map((p) => (
              <div key={p.provider} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px", borderRadius: "6px", backgroundColor: dffColors.ivory, border: `1px solid ${dffColors.border}`, fontSize: "0.875rem" }}>
                <div>
                  <strong style={{ textTransform: "uppercase" }}>{p.provider}</strong> •{" "}
                  <span style={{ color: dffColors.mutedText }}>{p.mode}</span>
                  <div style={{ fontSize: "0.75rem", color: dffColors.mutedText }}>
                    <code>{p.masked_credential}</code>
                  </div>
                </div>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", color: dffColors.sage, fontWeight: 600 }}>
                  {p.healthy ? <CheckCircle2 size={15} /> : <Shield size={15} />}
                  {p.healthy ? "Healthy" : "Standby"}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Durable Outbox & Dead-Letter Queue (DLQ) Replay (V1.3 Sec 09 / T12) */}
      <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
          <h3 style={{ margin: 0, fontSize: "1rem" }}>Durable Integration Outbox &amp; DLQ Replay</h3>
          <div style={{ fontSize: "0.75rem", color: dffColors.mutedText }}>
            Pending: <strong>{outbox.pending.length}</strong> • Dead-Letter:{" "}
            <strong style={{ color: outbox.dead_letter.length > 0 ? "#B91C1C" : dffColors.sage }}>
              {outbox.dead_letter.length}
            </strong>{" "}
            • Dispatched: <strong>{outbox.dispatched.length}</strong>
          </div>
        </div>
        {outboxNotice && (
          <div style={{ marginBottom: "8px", fontSize: "0.8125rem", color: dffColors.deepNavy, fontWeight: 600 }}>
            {outboxNotice}
          </div>
        )}
        {outbox.dead_letter.length === 0 ? (
          <p style={{ margin: 0, fontSize: "0.8125rem", color: dffColors.mutedText }}>
            Zero dead-letter events. Failed downstream provider webhooks or dispatches automatically
            land here for audited one-click replay.
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {outbox.dead_letter.map((ev) => (
              <div key={ev.id} style={{ padding: "10px", borderRadius: "6px", backgroundColor: "#FEF2F2", border: "1px solid #FCA5A5", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", fontSize: "0.75rem" }}>
                <div>
                  <strong>{ev.event_type}</strong> (<code>{ev.aggregate_id}</code>) • Attempts: {ev.attempts}
                  {ev.last_error && <div style={{ color: "#991B1B" }}>{ev.last_error}</div>}
                </div>
                <button
                  type="button"
                  onClick={() => void handleReplayDlq(ev.id)}
                  style={{ minHeight: "30px", padding: "0 10px", borderRadius: "4px", border: "none", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontWeight: 600, cursor: "pointer" }}
                >
                  Replay Event
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Live Append-Only Audit Timeline (V1.3 Sec 19) */}
      <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px" }}>
          <History size={18} color={dffColors.brandNavy} />
          <h3 style={{ margin: 0, fontSize: "1rem" }}>
            Append-Only Redacted Audit Trail ({auditEvents.length} recorded events)
          </h3>
        </div>
        {auditEvents.length === 0 ? (
          <p style={{ margin: 0, fontSize: "0.8125rem", color: dffColors.mutedText }}>
            Perform any admin mutation (toggle courier, publish SKU, issue credit note, publish CMS)
            to inspect live redacted audit records here.
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "6px", maxHeight: "280px", overflowY: "auto" }}>
            {auditEvents.map((ev) => (
              <div key={ev.id} style={{ padding: "8px 10px", borderRadius: "6px", backgroundColor: dffColors.ivory, fontSize: "0.75rem", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                <span>
                  <strong>{ev.action}</strong> on <code>{ev.resource_type}:{ev.resource_id}</code> by{" "}
                  <code>{ev.actor_id}</code>
                </span>
                <span style={{ color: dffColors.mutedText }}>{formatUtcToIst(ev.created_at)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
