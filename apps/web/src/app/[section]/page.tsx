import { notFound } from 'next/navigation';
import { productPreviews } from '../../lib/product-previews';
import { PageHeading, SiteLayout } from '../../components/site-layout';
import { ExplorerDemo } from '../../components/explorer-demo';
import { WalletPoints } from '../../components/wallet-points';
import { Announcements } from '../../components/announcements';
import {
  EarnLoader,
  PredictLoader,
  StakingLoader,
  SubaccountsLoader,
} from '../../components/testnet-product-loaders';
import { WalletReferrals } from '../../components/wallet-referrals';
import { ActivityLeaderboard } from '../../components/activity-leaderboard';

const content = {
  outcomes: PredictLoader,
  earn: EarnLoader,
  staking: StakingLoader,
  referrals: WalletReferrals,
  leaderboard: ActivityLeaderboard,
  explorer: ExplorerDemo,
  subAccounts: SubaccountsLoader,
  points: WalletPoints,
  announcements: Announcements,
};

export const dynamicParams = false;

export function generateStaticParams() {
  return productPreviews.map(({ slug }) => ({ section: slug }));
}

export default async function SectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const product = productPreviews.find(({ slug }) => slug === section);
  if (!product) notFound();
  const Content = content[product.slug];
  return (
    <SiteLayout active={section}>
      <main
        id="main-content"
        className={
          section === 'outcomes' ? 'container app-page outcomes-page' : 'container app-page'
        }
      >
        <PageHeading title={product.title} description={product.description} />
        <Content description={product.description} />
      </main>
    </SiteLayout>
  );
}
