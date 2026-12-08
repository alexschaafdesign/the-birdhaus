import ProjectsView from '@/components/admin/producing/ProjectsView';

export const dynamic = 'force-dynamic';

// Money → Producing.
export default function ProducingPage() {
  return <ProjectsView stream="producing" />;
}
