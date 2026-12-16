import ProjectView from '@/components/admin/producing/ProjectView';

export const dynamic = 'force-dynamic';

// Studio → Producing → one project.
export default async function ProducingProjectPage({ params }: { params: Promise<{ id: string }> }) {
  return <ProjectView stream="producing" id={(await params).id} />;
}
