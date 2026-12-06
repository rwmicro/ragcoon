import { toast } from "@/components/ui/toast"
import { Attachment, processFiles } from "@/lib/file-handling"
import { useCallback, useState } from "react"

export const useFileUpload = () => {
  const [files, setFiles] = useState<File[]>([])

  const handleFileUploads = async (): Promise<Attachment[] | null> => {
    if (files.length === 0) return []

    try {
      const processed = await processFiles(files)
      setFiles([])
      return processed
    } catch {
      toast({ title: "Failed to process files", status: "error" })
      return null
    }
  }

  const handleFileUpload = useCallback((newFiles: File[]) => {
    setFiles((prev) => [...prev, ...newFiles])
  }, [])

  const handleFileRemove = useCallback((file: File) => {
    setFiles((prev) => prev.filter((f) => f !== file))
  }, [])

  return {
    files,
    setFiles,
    handleFileUploads,
    handleFileUpload,
    handleFileRemove,
  }
}
