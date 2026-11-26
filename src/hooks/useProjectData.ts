import { useQuery } from '@tanstack/react-query';
import api from '@/utils/api';
import { Project, Dataset } from '@/types';

export interface ComparisonSummary {
  name: string;
  deg_up: number;
  deg_down: number;
  deg_total: number;
  has_enrichment: boolean;
  dataset_id: string;
  dataset_type: 'SINGLE' | 'GLOBAL';
}

export interface ProjectStats {
  total_datasets: number;
  total_comparisons: number;
  processing_count: number;
  ready_count: number;
  failed_count: number;
  original_files_count: number;
}

export interface ProjectSummary {
  project: Project;
  stats: ProjectStats;
  comparisons: ComparisonSummary[];
  original_files: string[];
}

export interface PaginatedComparisonsResponse {
  comparisons: ComparisonSummary[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export function useProject(projectId: string) {
  return useQuery({
    queryKey: ['project', projectId],
    queryFn: async () => {
      const response = await api.get<Project>(`/projects/${projectId}`);
      return response.data;
    },
    staleTime: 1000 * 60 * 5, // 5 minutes
    enabled: !!projectId,
  });
}

export function useProjectSummary(projectId: string) {
  return useQuery({
    queryKey: ['project', projectId, 'summary'],
    queryFn: async () => {
      const response = await api.get<ProjectSummary>(`/projects/${projectId}/summary`);
      return response.data;
    },
    staleTime: 1000 * 60 * 2, // 2 minutes
    refetchInterval: (query) => {
      // Smart refetch: only poll if there are processing datasets
      const summary = query.state.data;
      if ((summary?.stats.processing_count ?? 0) > 0) {
        return 10000; // Poll every 10 seconds
      }
      return false; // Don't poll
    },
    enabled: !!projectId,
  });
}

export function useProjectComparisons(
  projectId: string,
  page: number = 1,
  pageSize: number = 20,
  processingCount: number = 0,
) {
  return useQuery({
    queryKey: ['project', projectId, 'comparisons', page, pageSize],
    queryFn: async () => {
      const response = await api.get<PaginatedComparisonsResponse>(
        `/projects/${projectId}/comparisons`,
        { params: { page, page_size: pageSize } }
      );
      return response.data;
    },
    staleTime: 1000 * 60 * 2, // 2 minutes
    refetchInterval: processingCount > 0 ? 10000 : false,
    enabled: !!projectId,
  });
}

/**
 * Les jeux d'une étude. Le serveur les liste du plus récent au plus ancien et plafonne la page à
 * 500 : on demande ce maximum par défaut, pour que tous les lecteurs partagent une seule entrée de
 * cache. Une analyse écrit 1 VST + N DEG + N enrichissements, donc quelques relances dépassent 100
 * jeux — et sous une page de 100 les plus anciens (la feuille d'échantillons, la matrice, la
 * première analyse) disparaissaient, avec ce que la page d'étude en dit. Au-delà de 500, les plus
 * anciens sortent encore : une suite à prévoir.
 */
export function useProjectDatasets(projectId: string, page: number = 1, pageSize: number = 500) {
  return useQuery({
    queryKey: ['datasets', 'project', projectId, page, pageSize],
    queryFn: async () => {
      const response = await api.get<Dataset[]>(`/datasets/project/${projectId}`, {
        params: { page, page_size: pageSize }
      });
      return response.data;
    },
    staleTime: 1000 * 60 * 2, // 2 minutes
    refetchInterval: (query) => {
      // Smart refetch: only poll if there are pending or processing datasets
      const datasets = query.state.data;
      if (datasets?.some(d => d.status === 'PENDING' || d.status === 'PROCESSING')) {
        return 3000; // Poll every 3 seconds
      }
      return false; // Don't poll
    },
    enabled: !!projectId,
  });
}

export function useDatasetQuery(datasetId: string, limit: number = 500) {
  return useQuery({
    queryKey: ['dataset', datasetId, 'query', limit],
    queryFn: async () => {
      const response = await api.post(`/datasets/${datasetId}/query`, { limit });
      return response.data;
    },
    staleTime: 1000 * 60 * 10, // 10 minutes - dataset data rarely changes
    enabled: !!datasetId,
  });
}
