import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DocumentDetail, DocumentListItem, ReviewBody, ValueView } from '@lomi/core';
import { apiFetch, apiUpload } from './api';
import { detailPollInterval, listPollInterval } from './polling';

export interface UploadAccepted {
  documentId: string;
  versionId: string;
  version: number;
  status: 'queued';
}

export const documentsKey = ['documents'] as const;
export const documentKey = (id: string, version: number | null) => ['document', id, version ?? 'current'] as const;

export function useDocuments() {
  return useQuery({
    queryKey: documentsKey,
    queryFn: () => apiFetch<DocumentListItem[]>('/documents'),
    refetchInterval: (query) => listPollInterval(query.state),
  });
}

export function useDocument(id: string, version: number | null) {
  return useQuery({
    queryKey: documentKey(id, version),
    queryFn: () => apiFetch<DocumentDetail>(`/documents/${encodeURIComponent(id)}${version ? `?version=${version}` : ''}`),
    refetchInterval: (query) => detailPollInterval(query.state),
  });
}

export function useUploadDocument() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (form: FormData) => apiUpload<UploadAccepted>('/documents', form),
    onSuccess: () => client.invalidateQueries({ queryKey: documentsKey }),
  });
}

export function useUploadVersion(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (form: FormData) => apiUpload<UploadAccepted>(`/documents/${encodeURIComponent(id)}/versions`, form),
    onSuccess: () => Promise.all([
      client.invalidateQueries({ queryKey: ['document', id] }),
      client.invalidateQueries({ queryKey: documentsKey }),
    ]),
  });
}

export function useRetry(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<UploadAccepted>(`/documents/${encodeURIComponent(id)}/retry`, { method: 'POST' }),
    onSuccess: () => Promise.all([
      client.invalidateQueries({ queryKey: ['document', id] }),
      client.invalidateQueries({ queryKey: documentsKey }),
    ]),
  });
}

export function requestReview(valueId: string, body: ReviewBody): Promise<ValueView> {
  return apiFetch<ValueView>(`/values/${encodeURIComponent(valueId)}/review`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function useReview(documentId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ valueId, body }: { valueId: string; body: ReviewBody }) => requestReview(valueId, body),
    onSuccess: () => Promise.all([
      client.invalidateQueries({ queryKey: ['document', documentId] }),
      client.invalidateQueries({ queryKey: documentsKey }),
    ]),
  });
}
