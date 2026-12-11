import ProjectsView from '@/components/admin/producing/ProjectsView';

export const dynamic = 'force-dynamic';

// Studio → Design.
export default function DesignPage() {
  return <ProjectsView stream="design" />;
}
