import { notFound } from 'next/navigation';
import { CityPlannerClient } from '@/components/planner/CityPlannerClient';
import { isPlannerEnabled } from '@/lib/planner/auth';

export const dynamic = 'force-dynamic';

export default function PlannerPage() {
  if (!isPlannerEnabled()) {
    notFound();
  }

  return <CityPlannerClient />;
}
