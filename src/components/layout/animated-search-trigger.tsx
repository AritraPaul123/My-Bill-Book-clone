"use client"

import * as React from "react"
import { useLayoutStore } from "./layout-store"
import { Search } from "lucide-react"

const PLACEHOLDERS = [
  "Search anything (Ctrl + K)",
  "Search 'Create Invoice'",
  "Search 'Create Item'",
  "Search 'POS Billing'",
  "Search 'Staff Attendance'",
  "Search 'GST Reports'",
]

export function AnimatedSearchTrigger() {
  const { setCommandPaletteOpen } = useLayoutStore()
  const [currentIdx, setCurrentIdx] = React.useState(0)
  const [displayText, setDisplayText] = React.useState("")
  const [isDeleting, setIsDeleting] = React.useState(false)

  React.useEffect(() => {
    const fullText = PLACEHOLDERS[currentIdx]
    let timer: NodeJS.Timeout

    if (!isDeleting && displayText === fullText) {
      // Pause at full word
      timer = setTimeout(() => setIsDeleting(true), 2000)
    } else if (isDeleting && displayText === "") {
      // Switch to next text
      setIsDeleting(false)
      setCurrentIdx((prev) => (prev + 1) % PLACEHOLDERS.length)
    } else {
      // Type or delete character
      const speed = isDeleting ? 30 : 60
      timer = setTimeout(() => {
        setDisplayText((current) =>
          isDeleting
            ? fullText.substring(0, current.length - 1)
            : fullText.substring(0, current.length + 1)
        )
      }, speed)
    }

    return () => clearTimeout(timer)
  }, [displayText, isDeleting, currentIdx])

  return (
    <button
      onClick={() => setCommandPaletteOpen(true)}
      className="relative flex items-center w-full max-w-md h-9 px-3 rounded-lg border bg-muted/40 hover:bg-muted/70 text-muted-foreground hover:text-foreground text-xs md:text-sm transition-all focus:outline-none focus:ring-1 focus:ring-ring group"
    >
      <Search className="h-4 w-4 mr-2 text-muted-foreground group-hover:text-primary transition-colors shrink-0" />
      <span className="truncate text-left flex-1 font-normal">
        {displayText}
        <span className="inline-block w-1.5 h-3.5 bg-primary/70 ml-0.5 animate-pulse" />
      </span>
      <kbd className="hidden sm:inline-flex items-center gap-1 rounded border bg-background px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground shadow-sm">
        <span className="text-xs">⌘</span>K
      </kbd>
    </button>
  )
}
