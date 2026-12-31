export interface AdminCommandItem {
  id: string;
  label: string;
  category: "Workspace" | "SKU" | "Action";
  workspace: "dashboard" | "marketplaces" | "catalogue" | "shipping" | "customers" | "finance" | "marketing" | "studio" | "settings";
  keywords: string[];
}

export const ADMIN_COMMAND_ITEMS: AdminCommandItem[] = [
  { id: "cmd_dash", label: "Dashboard & Exception Inbox", category: "Workspace", workspace: "dashboard", keywords: ["kpi", "exceptions", "overview"] },
  { id: "cmd_mp", label: "Omnichannel Marketplaces & Quick-Commerce Hub", category: "Workspace", workspace: "marketplaces", keywords: ["amazon", "flipkart", "meesho", "blinkit", "instamart", "swiggy", "zepto", "jiomart", "qcom", "po", "marketplace", "stock sync", "tcs", "settlement"] },
  { id: "cmd_ship", label: "Fulfillment, Warehouse QC & Courier Policy", category: "Workspace", workspace: "shipping", keywords: ["courier", "shiprocket", "awb", "pick", "pack", "qc", "t05", "t08"] },
  { id: "cmd_coupon", label: "No-Code Coupon & Campaign Studio", category: "Workspace", workspace: "marketing", keywords: ["coupon", "promo", "welcome10", "festive150", "banner"] },
  { id: "cmd_cat", label: "Catalogue, Inventory & CSV Bulk Import", category: "Workspace", workspace: "catalogue", keywords: ["sku", "product", "csv", "import", "stock", "badam", "kaju"] },
  { id: "cmd_cust", label: "Customers & Masked Support Tickets", category: "Workspace", workspace: "customers", keywords: ["ticket", "support", "crm", "masked"] },
  { id: "cmd_fin", label: "Payments, GST Invoices & Credit Notes", category: "Workspace", workspace: "finance", keywords: ["invoice", "gst", "refund", "credit note", "razorpay"] },
  { id: "cmd_cms", label: "Website Studio (CMS Publish & Rollback)", category: "Workspace", workspace: "studio", keywords: ["cms", "publish", "rollback", "homepage"] },
  { id: "cmd_set", label: "Integration & Restricted Technical Settings", category: "Workspace", workspace: "settings", keywords: ["api", "mfa", "secrets", "health", "erp", "invexa"] },
  { id: "sku_mamra", label: "SKU: DFF-MAMRA-500G — Iranian Mamra Almonds", category: "SKU", workspace: "catalogue", keywords: ["mamra", "almonds", "badam", "500g"] },
  { id: "sku_kaju", label: "SKU: DFF-W180-500G — Jumbo Whole Cashews W180", category: "SKU", workspace: "catalogue", keywords: ["kaju", "cashews", "w180"] },
];

export function filterAdminCommands(query: string): AdminCommandItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return ADMIN_COMMAND_ITEMS;
  return ADMIN_COMMAND_ITEMS.filter(
    (item) =>
      item.label.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.keywords.some((k) => k.includes(q)),
  );
}
