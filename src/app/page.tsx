import { redirect } from 'next/navigation';
import { HOME_PATH } from '@/lib/home';

export default function RootPage() {
  // The middleware has already established a session by the time this renders.
  redirect(HOME_PATH);
}
