import ProjectView from '@/components/admin/producing/ProjectView';

export const dynamic = 'force-dynamic';

// Money → Design → one project.
export default async function DesignProjectPage({ params }: { params: Promise<{ id: string }> }) {
  return <ProjectView stream="design" id={(await params).id} />;
}
