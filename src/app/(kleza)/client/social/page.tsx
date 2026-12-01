import type { Metadata } from 'next';
import { KzUnconnectedScreen } from '@/components/kleza/KzUnconnectedScreen';

export const metadata: Metadata = { title: 'Social Media · Kleza Reports' };
export const dynamic = 'force-dynamic';

export default function SocialPage({
  searchParams,
}: {
  searchParams?: { month?: string | string[]; compare?: string | string[] };
}) {
  return (
    <KzUnconnectedScreen
      title="Social Media"
      source="Social media"
      shows="engagements, reach, engagement rate, follower growth and post performance across Facebook, Instagram, X and LinkedIn"
      searchParams={searchParams}
    />
  );
}
