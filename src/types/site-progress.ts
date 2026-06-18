export interface SiteProgressReport {
  id: number;
  jobId: number;
  reportDate: string;
  authorName: string;
  weatherConditions: string | null;
  workCompleted: string;
  issuesRaised: string | null;
  nextSteps: string | null;
  createdAt: string;
}

export type NewSiteProgressReport = Omit<SiteProgressReport, "id" | "createdAt">;
