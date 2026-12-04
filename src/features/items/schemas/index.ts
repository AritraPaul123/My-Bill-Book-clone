import { z } from "zod"

export const CategoryFormSchema = z.object({
  name: z.string().min(1, "Category name is required").max(100),
  code: z.string().max(30).optional().nullable(),
  parentId: z.string().uuid("Invalid parent category ID").optional().nullable(),
  sortOrder: z.number().int().default(0),
})

export type CategoryFormValues = z.infer<typeof CategoryFormSchema>

export const ItemFormSchema = z.object({
  id: z.string().uuid().optional(),
  itemCode: z.string().min(1, "Item code is required").max(50),
  name: z.string().min(1, "Item name is required").max(200),
  hsnSac: z.string().max(20).optional().nullable(),
  unit: z.string().default("PCS"),
  purchaseUnit: z.string().max(20).optional().nullable(),
  unitsPerPack: z.number().positive("Units per pack must be greater than 0").default(1),
  categoryId: z.string().uuid().optional().nullable(),
  subcategoryId: z.string().uuid().optional().nullable(),
  subSubcategoryId: z.string().uuid().optional().nullable(),
  salePrice: z.number().min(0, "Sale price cannot be negative"),
  purchasePrice: z.number().min(0, "Purchase price cannot be negative").default(0),
  packPurchasePrice: z.number().min(0).optional().nullable(),
  dummyPurchasePrice: z.number().min(0).optional().nullable(),
  taxRate: z.number().min(0).max(28, "GST rate must be between 0 and 28%").default(18),
  currentStock: z.number().default(0),
  lowStockAlert: z.number().min(0).default(5),
  description: z.string().max(1000).optional().nullable(),
  imageUrl: z.string().optional().nullable(),
  isPublicStorefront: z.boolean().default(false),
})

export type ItemFormValues = z.infer<typeof ItemFormSchema>

export const BulkItemRowSchema = z.object({
  itemCode: z.string().min(1, "SKU is required").max(50),
  name: z.string().min(1, "Name is required").max(200),
  hsnSac: z.string().max(20).optional().nullable(),
  unit: z.string().default("PCS"),
  purchaseUnit: z.string().max(20).optional().nullable(),
  unitsPerPack: z.number().positive().default(1),
  salePrice: z.number().min(0),
  purchasePrice: z.number().min(0).default(0),
  packPurchasePrice: z.number().min(0).optional().nullable(),
  taxRate: z.number().min(0).max(28).default(18),
  currentStock: z.number().min(0).default(0),
  lowStockAlert: z.number().min(0).default(5),
  isPublicStorefront: z.boolean().default(false),
})

export type BulkItemRowValues = z.infer<typeof BulkItemRowSchema>
