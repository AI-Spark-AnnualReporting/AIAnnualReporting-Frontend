import { useQuery } from "@tanstack/react-query"
import { documentsApi } from "@/lib/api/documents"

/**
 * The server's per-file upload limit in MB (MAX_FILE_SIZE_MB), loaded once and
 * kept for the visit. Undefined until it arrives: callers then skip the early
 * size check, and the server still refuses a file that is too big.
 */
export function useUploadLimit(): number | undefined {
  const { data } = useQuery({
    queryKey: ["upload-limits"],
    queryFn: documentsApi.getUploadLimits,
    staleTime: Infinity,
  })
  return data?.max_file_size_mb
}
