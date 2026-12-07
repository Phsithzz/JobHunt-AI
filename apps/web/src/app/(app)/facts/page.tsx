import type { Metadata } from 'next';
import { FactsPage } from '@/components/facts-page';

export const metadata: Metadata = { title: 'My facts · JobHunt AI' };

export default function Page() {
  return <FactsPage />;
}
