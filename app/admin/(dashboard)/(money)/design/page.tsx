import ProjectsView from '@/components/admin/producing/ProjectsView';

export const dynamic = 'force-dynamic';

// Money → Design.
export default function DesignPage() {
  return <ProjectsView stream="design" />;
}
