import type { Metadata } from 'next';
import { ConnectPage } from '@/components/connect-page';

export const metadata: Metadata = { title: 'Connect Claude · JobHunt AI' };

export default function Page() {
  return <ConnectPage />;
}
