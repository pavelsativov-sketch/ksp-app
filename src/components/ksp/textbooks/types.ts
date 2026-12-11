export interface TextbookEmbedding {
  status: "pending" | "processing" | "ready" | "error";
  completed: number;
  total: number;
  error: string | null;
}

export interface Textbook {
  id: string;
  title: string;
  grade: number | null;
  subject_id: string | null;
  status: "pending" | "indexing" | "ready" | "error";
  status_error?: string | null;
  embedding?: TextbookEmbedding;
  page_count: number | null;
  chunk_count: number;
  visibility: "private" | "unlisted" | "public";
  owner_id: string | null;
  armanpv_id?: string | null;
  source_url?: string | null;
  cover_url?: string | null;
  language?: "ru" | "kz" | "ug" | "uz" | null;
  created_at: string;
}

export interface ArmanPvCatalogEntry {
  id: string;
  grade: number;
  title: string;
  description: string;
  language: "ru" | "kz" | "ug" | "uz";
  subjectNameRu: string | null;
  subjectId: string | null;
  isGuide: boolean;
  coverUrl: string | null;
  pdfUrl: string;
  epubUrl: string | null;
  sourcePageUrl: string;
  ingestedTextbookId: string | null;
  status: "not_ingested" | "pending" | "indexing" | "ready" | "error";
  statusError: string | null;
  pageCount: number | null;
  chunkCount: number;
  embedding: TextbookEmbedding | null;
}

export const NONE = "__none__";
export const ALL = "__all__";

export const LANGUAGE_LABELS: Record<ArmanPvCatalogEntry["language"], string> = {
  ru: "Русский",
  kz: "Қазақша",
  ug: "Ұйғырша",
  uz: "O‘zbekcha",
};
