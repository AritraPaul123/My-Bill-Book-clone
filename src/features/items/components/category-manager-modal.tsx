"use client"

import * as React from "react"
import { CategoryNode } from "../types"
import { CategoryFormValues } from "../schemas"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  FolderTree,
  Folder,
  FolderOpen,
  ChevronRight,
  ChevronDown,
  Plus,
  Tag,
  Hash,
  Trash2,
} from "lucide-react"

interface CategoryManagerProps {
  categories: CategoryNode[]
  isOpen: boolean
  isAdmin?: boolean
  onClose: () => void
  onSaveCategory: (values: CategoryFormValues) => Promise<void>
  onDeleteCategory?: (node: CategoryNode) => Promise<void>
}

export function CategoryManagerModal({
  categories,
  isOpen,
  isAdmin = false,
  onClose,
  onSaveCategory,
  onDeleteCategory,
}: CategoryManagerProps) {
  const [expandedIds, setExpandedIds] = React.useState<Set<string>>(new Set())
  const [selectedParentId, setSelectedParentId] = React.useState<string | null>(null)
  const [parentName, setParentName] = React.useState<string>("Root Level (Top Category)")
  const [categoryName, setCategoryName] = React.useState("")
  const [categoryCode, setCategoryCode] = React.useState("")
  const [isSubmitting, setIsSubmitting] = React.useState(false)

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleSelectParent = (id: string | null, name: string) => {
    setSelectedParentId(id)
    setParentName(name)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!categoryName.trim()) return

    setIsSubmitting(true)
    try {
      await onSaveCategory({
        name: categoryName.trim(),
        code: categoryCode.trim() || null,
        parentId: selectedParentId,
        sortOrder: 0,
      })
      setCategoryName("")
      setCategoryCode("")
      setSelectedParentId(null)
      setParentName("Root Level (Top Category)")
    } finally {
      setIsSubmitting(false)
    }
  }

  // Recursive tree node renderer
  const renderTree = (nodes: CategoryNode[], depth = 0) => {
    return (
      <div className="space-y-1">
        {nodes.map((node) => {
          const hasChildren = (node.children || []).length > 0
          const isExpanded = expandedIds.has(node.id)
          const isSelected = selectedParentId === node.id

          return (
            <div key={node.id} className="space-y-1">
              <div
                className={`flex items-center justify-between p-2 rounded-lg text-xs md:text-sm border transition-colors ${
                  isSelected
                    ? "bg-primary/10 border-primary text-primary font-semibold"
                    : "hover:bg-muted/60 border-transparent"
                }`}
                style={{ paddingLeft: `${depth * 1.25 + 0.5}rem` }}
              >
                <div className="flex items-center gap-2 truncate">
                  {hasChildren ? (
                    <button
                      type="button"
                      onClick={() => toggleExpand(node.id)}
                      className="p-0.5 hover:bg-muted rounded text-muted-foreground"
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                    </button>
                  ) : (
                    <span className="w-4.5" />
                  )}

                  {depth === 0 ? (
                    <Folder className="h-4 w-4 text-blue-500 shrink-0" />
                  ) : depth === 1 ? (
                    <FolderOpen className="h-4 w-4 text-amber-500 shrink-0" />
                  ) : (
                    <Tag className="h-4 w-4 text-emerald-500 shrink-0" />
                  )}

                  <span className="truncate">{node.name}</span>
                  {node.code && (
                    <span className="text-[10px] font-mono text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                      {node.code}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {depth < 2 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        handleSelectParent(
                          node.id,
                          `${node.name} (${depth === 0 ? "Subcategory" : "3rd-Level Code"})`
                        )
                      }
                      className="h-7 text-xs px-2 gap-1 text-muted-foreground hover:text-foreground"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Child
                    </Button>
                  )}
                  {isAdmin && onDeleteCategory && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onDeleteCategory(node)}
                      className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                      title="Move Category to Recycle Bin"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>

              {hasChildren && isExpanded && (
                <div className="border-l-2 border-border/40 ml-4">
                  {renderTree(node.children!, depth + 1)}
                </div>
              )}
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-md bg-primary/10 text-primary">
              <FolderTree className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle>3-Level Category Manager</DialogTitle>
              <DialogDescription className="text-xs">
                Manage nested hierarchy: Category &rarr; Subcategory &rarr; 3rd-Level Code.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-6 py-2 overflow-y-auto">
          {/* Left Column: Category Hierarchy Tree */}
          <div className="md:col-span-3 border rounded-xl p-3 bg-muted/20 space-y-3 overflow-y-auto max-h-[350px]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Hierarchy Tree
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleSelectParent(null, "Root Level (Top Category)")}
                className="h-7 text-xs"
              >
                Reset to Root
              </Button>
            </div>

            {categories.length > 0 ? (
              renderTree(categories)
            ) : (
              <div className="text-xs text-muted-foreground text-center py-8">
                No categories created yet. Add your first top-level category below.
              </div>
            )}
          </div>

          {/* Right Column: Add Category Form */}
          <form onSubmit={handleSubmit} className="md:col-span-2 space-y-4">
            <div className="p-3 rounded-lg border bg-card space-y-1">
              <span className="text-[11px] font-medium text-muted-foreground block">
                Target Parent:
              </span>
              <span className="text-xs font-semibold text-primary truncate block">
                {parentName}
              </span>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">
                Category Name *
              </label>
              <Input
                placeholder="e.g. Laptops, Accessories..."
                value={categoryName}
                onChange={(e) => setCategoryName(e.target.value)}
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">
                Category Code (Optional)
              </label>
              <div className="relative">
                <Hash className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="e.g. CAT-LAP-01"
                  value={categoryCode}
                  onChange={(e) => setCategoryCode(e.target.value)}
                  className="pl-8 h-9 text-xs font-mono uppercase"
                />
              </div>
            </div>

            <Button
              type="submit"
              disabled={isSubmitting || !categoryName.trim()}
              className="w-full gap-1.5 h-9 text-xs"
            >
              <Plus className="h-4 w-4" />
              {isSubmitting ? "Saving..." : "Add to Hierarchy"}
            </Button>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  )
}
