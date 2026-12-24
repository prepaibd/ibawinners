import type { MetadataRoute } from "next";
import { listExams } from "@/lib/api/exams";
import { getTaxonomyTree } from "@/lib/api/taxonomy";
import { SITE_URL } from "@/lib/site";

// The backend isn't reachable while the image builds, so generate on request.
export const dynamic = "force-dynamic";

const STATIC_PATHS = ["", "/papers", "/study", "/study/vocabulary", "/practice", "/pricing", "/about", "/contact", "/privacy", "/terms"];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [exams, tree] = await Promise.all([
    listExams().catch(() => []),
    getTaxonomyTree().catch(() => null),
  ]);
  const topics = tree?.subjects.flatMap((s) => s.modules.flatMap((m) => m.topics)) ?? [];
  return [
    ...STATIC_PATHS,
    ...exams.map((e) => `/papers/${e.slug}`),
    ...topics.map((t) => `/study/${t.slug}`),
  ].map((path) => ({ url: `${SITE_URL}${path}` }));
}
