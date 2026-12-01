import type { Metadata } from 'next';
import { KzUnconnectedScreen } from '@/components/kleza/KzUnconnectedScreen';

export const metadata: Metadata = { title: 'Yelp Ads · Kleza Reports' };
export const dynamic = 'force-dynamic';

export default function YelpPage({
  searchParams,
}: {
  searchParams?: { month?: string | string[]; compare?: string | string[] };
}) {
  return (
    <KzUnconnectedScreen
      title="Yelp Ads"
      source="Yelp Ads"
      shows="leads, calls, clicks, impressions, cost per click and call length"
      searchParams={searchParams}
    />
  );
}
