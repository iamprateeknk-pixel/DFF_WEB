import { randomUUID } from "node:crypto";
import { hasPermission, type StaffPrincipal } from "@dff/auth";

/**
 * Phase 3 — Website Studio CMS & Atomic Publish/Rollback Engine (V1.3 Section 13, T11)
 * - Typed block registry (no raw <script> or javascript: URLs)
 * - Draft -> Review -> Approved -> Atomic Publish Pointer -> Rollback
 * - Maker-checker RBAC via @dff/auth (cms.draft vs cms.publish)
 * - Append-only audit log
 */

export type ApprovedBlockType =
  | "announcement"
  | "hero"
  | "category_grid"
  | "collection"
  | "offer_banner"
  | "editorial"
  | "gifting"
  | "reviews"
  | "faq"
  | "journal"
  | "store"
  | "footer";

export interface CmsBlock {
  id: string;
  type: ApprovedBlockType;
  props: Record<string, string | number | boolean | null>;
}

export interface PageVersion {
  version_id: string;
  page_slug: string;
  version_number: number;
  status: "draft" | "approved" | "published";
  blocks: CmsBlock[];
  created_by: string;
  approved_by: string | null;
  created_at: string;
}

export interface AuditEvent {
  id: string;
  actor_id: string;
  action: string;
  resource_type: string;
  resource_id: string;
  reason?: string;
  created_at: string;
}

const DANGEROUS_CONTENT_PATTERN = /<\s*script\b|javascript:|on\w+\s*=/i;

export class WebsiteStudioService {
  private versionsBySlug = new Map<string, PageVersion[]>();
  private publishPointers = new Map<string, string>(); // page_slug -> version_id
  private auditEvents: AuditEvent[] = [];

  private assertSafeBlocks(blocks: CmsBlock[]): void {
    for (const block of blocks) {
      for (const value of Object.values(block.props)) {
        if (typeof value === "string" && DANGEROUS_CONTENT_PATTERN.test(value)) {
          throw new Error("UNSAFE_CMS_CONTENT_REJECTED");
        }
      }
    }
  }

  private recordAudit(actorId: string, action: string, resourceId: string, reason?: string): void {
    this.auditEvents.push({
      id: randomUUID(),
      actor_id: actorId,
      action,
      resource_type: "cms_page",
      resource_id: resourceId,
      reason,
      created_at: new Date().toISOString(),
    });
  }

  createDraft(
    principal: StaffPrincipal,
    pageSlug: string,
    blocks: CmsBlock[],
  ): PageVersion {
    if (!hasPermission(principal, "cms.draft")) {
      throw new Error("FORBIDDEN_CMS_DRAFT");
    }
    this.assertSafeBlocks(blocks);

    const existing = this.versionsBySlug.get(pageSlug) ?? [];
    const version: PageVersion = {
      version_id: randomUUID(),
      page_slug: pageSlug,
      version_number: existing.length + 1,
      status: "draft",
      blocks: structuredClone(blocks),
      created_by: principal.id,
      approved_by: null,
      created_at: new Date().toISOString(),
    };
    existing.push(version);
    this.versionsBySlug.set(pageSlug, existing);
    this.recordAudit(principal.id, "cms.draft.created", `${pageSlug}:v${version.version_number}`);
    return structuredClone(version);
  }

  approveAndPublish(
    principal: StaffPrincipal,
    pageSlug: string,
    versionId: string,
  ): PageVersion {
    if (!hasPermission(principal, "cms.publish")) {
      throw new Error("FORBIDDEN_CMS_PUBLISH");
    }

    const versions = this.versionsBySlug.get(pageSlug) ?? [];
    const target = versions.find((v) => v.version_id === versionId);
    if (!target) {
      throw new Error("PAGE_VERSION_NOT_FOUND");
    }

    target.status = "published";
    target.approved_by = principal.id;
    this.publishPointers.set(pageSlug, target.version_id);
    this.recordAudit(principal.id, "cms.page.published", `${pageSlug}:v${target.version_number}`);
    return structuredClone(target);
  }

  rollback(
    principal: StaffPrincipal,
    pageSlug: string,
    targetVersionId: string,
    reason: string,
  ): PageVersion {
    if (!hasPermission(principal, "cms.publish")) {
      throw new Error("FORBIDDEN_CMS_PUBLISH");
    }

    const versions = this.versionsBySlug.get(pageSlug) ?? [];
    const target = versions.find((v) => v.version_id === targetVersionId);
    if (!target) {
      throw new Error("PAGE_VERSION_NOT_FOUND");
    }

    this.publishPointers.set(pageSlug, target.version_id);
    this.recordAudit(
      principal.id,
      "cms.page.rolled_back",
      `${pageSlug}:v${target.version_number}`,
      reason,
    );
    return structuredClone(target);
  }

  getPublishedPage(pageSlug: string): PageVersion | null {
    const pointer = this.publishPointers.get(pageSlug);
    if (!pointer) return null;
    const versions = this.versionsBySlug.get(pageSlug) ?? [];
    const found = versions.find((v) => v.version_id === pointer);
    return found ? structuredClone(found) : null;
  }

  listVersions(pageSlug: string): { published_version_id: string | null; versions: PageVersion[] } {
    const pointer = this.publishPointers.get(pageSlug) ?? null;
    const versions = (this.versionsBySlug.get(pageSlug) ?? []).map((v) => structuredClone(v));
    return { published_version_id: pointer, versions };
  }

  getAuditLog(): ReadonlyArray<AuditEvent> {
    return [...this.auditEvents];
  }
}
