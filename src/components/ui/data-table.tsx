"use client"

import * as React from "react"
import {
  ColumnDef,
  ColumnFiltersState,
  SortingState,
  VisibilityState,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table"
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Columns3,
  MoveHorizontal,
  Search,
  X,
} from "lucide-react"

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyState } from "@/components/ui/empty-state"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

interface DataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[]
  data: TData[]
  searchKey?: string
  searchPlaceholder?: string
  initialPageSize?: number
  isLoading?: boolean
  emptyTitle?: string
  emptyDescription?: string
  emptyAction?: React.ReactNode
  toolbarExtra?: React.ReactNode
  enableColumnToggle?: boolean
}

/**
 * Reusable, standardized <DataTable/> component adhering to Rule 5 of AGENTS.md:
 * - Column sorting (asc/desc indicators)
 * - Global search / column filter with instant clear
 * - Page-size selector (10, 25, 50, 100)
 * - Accessible Previous/Next pagination with range & page indicators
 * - Responsive mobile horizontal scroll container with swipe cue & column visibility toggle
 * - Built-in skeleton loading state & customizable EmptyState
 */
export function DataTable<TData, TValue>({
  columns,
  data,
  searchKey,
  searchPlaceholder = "Search...",
  initialPageSize = 10,
  isLoading = false,
  emptyTitle = "No matching records",
  emptyDescription = "Try adjusting your search or filter criteria, or add a new record to get started.",
  emptyAction,
  toolbarExtra,
  enableColumnToggle = true,
}: DataTableProps<TData, TValue>) {
  const [sorting, setSorting] = React.useState<SortingState>([])
  const [columnFilters, setColumnFilters] = React.useState<ColumnFiltersState>([])
  const [globalFilter, setGlobalFilter] = React.useState("")
  const [columnVisibility, setColumnVisibility] = React.useState<VisibilityState>({})
  const [rowSelection, setRowSelection] = React.useState({})

  const table = useReactTable({
    data,
    columns,
    initialState: {
      pagination: {
        pageSize: initialPageSize,
      },
    },
    state: {
      sorting,
      columnFilters,
      globalFilter: searchKey ? undefined : globalFilter,
      columnVisibility,
      rowSelection,
    },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onGlobalFilterChange: setGlobalFilter,
    onColumnVisibilityChange: setColumnVisibility,
    onRowSelectionChange: setRowSelection,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  })

  const activeSearchValue = searchKey
    ? ((table.getColumn(searchKey)?.getFilterValue() as string) ?? "")
    : (globalFilter ?? "")

  const clearSearch = () => {
    if (searchKey) {
      table.getColumn(searchKey)?.setFilterValue("")
    } else {
      setGlobalFilter("")
    }
  }

  const totalFiltered = table.getFilteredRowModel().rows.length
  const pageIndex = table.getState().pagination.pageIndex
  const pageSize = table.getState().pagination.pageSize
  const rangeStart = totalFiltered === 0 ? 0 : pageIndex * pageSize + 1
  const rangeEnd = Math.min(totalFiltered, (pageIndex + 1) * pageSize)

  const hideableColumns = table
    .getAllColumns()
    .filter((col) => typeof col.accessorFn !== "undefined" && col.getCanHide())

  return (
    <div className="w-full space-y-3">
      {/* Search, Column Toggle & Extra Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
        <div className="relative w-full sm:max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input
            placeholder={searchPlaceholder}
            value={activeSearchValue}
            onChange={(event) => {
              const val = event.target.value
              if (searchKey) {
                table.getColumn(searchKey)?.setFilterValue(val)
              } else {
                setGlobalFilter(val)
              }
            }}
            className="pl-8 pr-8 h-9 text-sm"
            aria-label={searchPlaceholder}
          />
          {activeSearchValue && (
            <button
              type="button"
              onClick={clearSearch}
              className="absolute right-2 top-2 h-5 w-5 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2">
          <span className="inline-flex sm:hidden items-center gap-1 text-[11px] text-muted-foreground">
            <MoveHorizontal className="h-3.5 w-3.5" />
            Swipe table
          </span>

          <div className="flex items-center gap-2 ml-auto">
            {toolbarExtra}
            {enableColumnToggle && hideableColumns.length > 1 && (
              <DropdownMenu>
                <DropdownMenuTrigger className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-md border border-input bg-background hover:bg-muted text-xs font-medium transition-colors">
                  <Columns3 className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="hidden xs:inline">Columns</span>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44 p-1.5">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="text-[11px] text-muted-foreground">
                      Toggle Columns
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {hideableColumns.map((column) => {
                      const visible = column.getIsVisible()
                      const label =
                        typeof column.columnDef.header === "string"
                          ? column.columnDef.header
                          : column.id
                      return (
                        <DropdownMenuItem
                          key={column.id}
                          onClick={() => column.toggleVisibility(!visible)}
                          className="flex items-center justify-between text-xs cursor-pointer py-1.5"
                        >
                          <span className="truncate capitalize">
                            {label.replace(/([A-Z])/g, " $1").replace(/_/g, " ")}
                          </span>
                          <input
                            type="checkbox"
                            checked={visible}
                            readOnly
                            className="h-3.5 w-3.5 rounded accent-primary pointer-events-none"
                          />
                        </DropdownMenuItem>
                      )
                    })}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>
      </div>

      {/* Responsive Scrollable Table Container */}
      <div className="rounded-lg border bg-card shadow-sm overflow-hidden">
        <div className="w-full overflow-x-auto overscroll-x-contain [-webkit-overflow-scrolling:touch]">
          <Table className="min-w-[600px]">
            <TableHeader>
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => {
                    const canSort = header.column.getCanSort()
                    const sorted = header.column.getIsSorted()
                    const headerContent = header.isPlaceholder
                      ? null
                      : flexRender(
                          header.column.columnDef.header,
                          header.getContext()
                        )
                    const isPrimitiveHeader = typeof header.column.columnDef.header === "string"

                    return (
                      <TableHead
                        key={header.id}
                        className="whitespace-nowrap text-xs font-semibold px-3 sm:px-4"
                      >
                        {canSort && isPrimitiveHeader ? (
                          <button
                            type="button"
                            onClick={header.column.getToggleSortingHandler()}
                            className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer select-none"
                          >
                            <span>{headerContent}</span>
                            {sorted === "asc" ? (
                              <ArrowUp className="h-3.5 w-3.5 text-primary" />
                            ) : sorted === "desc" ? (
                              <ArrowDown className="h-3.5 w-3.5 text-primary" />
                            ) : (
                              <ArrowUpDown className="h-3 w-3 opacity-40" />
                            )}
                          </button>
                        ) : (
                          headerContent
                        )}
                      </TableHead>
                    )
                  })}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: Math.min(pageSize, 6) }).map((_, rIdx) => (
                  <TableRow key={`skeleton-${rIdx}`}>
                    {table.getVisibleLeafColumns().map((col) => (
                      <TableCell key={col.id} className="px-3 sm:px-4 py-3">
                        <Skeleton className="h-4 w-4/5" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : table.getRowModel().rows?.length ? (
                table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    data-state={row.getIsSelected() && "selected"}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell
                        key={cell.id}
                        className="px-3 sm:px-4 py-3 align-middle"
                      >
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext()
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : (
                <TableRow className="hover:bg-transparent">
                  <TableCell
                    colSpan={Math.max(1, table.getVisibleLeafColumns().length)}
                    className="p-4"
                  >
                    <EmptyState
                      compact
                      title={
                        activeSearchValue
                          ? `No results for "${activeSearchValue}"`
                          : emptyTitle
                      }
                      description={
                        activeSearchValue
                          ? "Try a different keyword or clear the search filter."
                          : emptyDescription
                      }
                      action={
                        activeSearchValue ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={clearSearch}
                          >
                            Clear Search
                          </Button>
                        ) : (
                          emptyAction
                        )
                      }
                      className="border-0 bg-transparent"
                    />
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Responsive Pagination Controls */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-1 py-1">
        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs sm:text-sm text-muted-foreground">
          <span>Rows:</span>
          <select
            aria-label="Rows per page"
            value={pageSize}
            onChange={(e) => {
              table.setPageSize(Number(e.target.value))
            }}
            className="h-8 rounded-md border border-input bg-background px-2 text-xs sm:text-sm focus:outline-none focus:ring-1 focus:ring-ring"
          >
            {[10, 25, 50, 100].map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
          <span className="tabular-nums">
            Showing {rangeStart}–{rangeEnd} of {totalFiltered}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-xs sm:text-sm font-medium mr-1 tabular-nums">
            Page {pageIndex + 1} / {Math.max(1, table.getPageCount())}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => table.setPageIndex(0)}
            disabled={!table.getCanPreviousPage()}
            className="hidden sm:flex h-8 w-8 p-0"
            aria-label="First page"
          >
            <ChevronsLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
            className="h-8 px-2.5 text-xs"
          >
            <ChevronLeft className="h-4 w-4 sm:mr-1" />
            <span className="hidden xs:inline">Prev</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
            className="h-8 px-2.5 text-xs"
          >
            <span className="hidden xs:inline">Next</span>
            <ChevronRight className="h-4 w-4 sm:ml-1" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => table.setPageIndex(table.getPageCount() - 1)}
            disabled={!table.getCanNextPage()}
            className="hidden sm:flex h-8 w-8 p-0"
            aria-label="Last page"
          >
            <ChevronsRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  )
}
