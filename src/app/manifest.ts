import type { MetadataRoute } from "next"

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "myBillBook — Enterprise GST Billing & ERP",
    short_name: "myBillBook",
    description:
      "Multi-user Indian GST billing, POS retail checkout, inventory, payroll, and accounting PWA.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#ffffff",
    theme_color: "#2563eb",
    categories: ["business", "finance", "productivity"],
    icons: [
      {
        src: "/icons/icon-192.svg",
        sizes: "192x192",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.svg",
        sizes: "512x512",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "POS Billing",
        short_name: "POS",
        description: "Open high-speed retail POS checkout",
        url: "/pos",
      },
      {
        name: "Sales Invoices",
        short_name: "Sales",
        description: "Create & manage GST sales invoices",
        url: "/sales",
      },
      {
        name: "Inventory & Items",
        short_name: "Items",
        description: "Manage stock and item categories",
        url: "/items",
      },
      {
        name: "Staff Attendance",
        short_name: "Staff",
        description: "Geo-fenced check-in and payroll",
        url: "/staff",
      },
    ],
  }
}
