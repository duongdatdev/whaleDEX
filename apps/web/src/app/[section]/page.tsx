import { notFound } from 'next/navigation';
import { productPreviews } from '../../lib/product-previews';
import { PageHeading, SiteLayout } from '../../components/site-layout';
import { ExplorerDemo } from '../../components/explorer-demo';
import { SubAccountsDemo } from '../../components/sub-accounts-demo';
import { WalletPoints } from '../../components/wallet-points';
import { Announcements } from '../../components/announcements';
import { OutcomesDemo } from '../../components/outcomes-demo';
import { EarnDemo } from '../../components/earn-demo';
import { StakingDemo } from '../../components/staking-demo';
import { ReferralsDemo } from '../../components/referrals-demo';
import { LeaderboardDemo } from '../../components/leaderboard-demo';

const content = {
  outcomes: OutcomesDemo,
  earn: EarnDemo,
  staking: StakingDemo,
  referrals: ReferralsDemo,
  leaderboard: LeaderboardDemo,
  explorer: ExplorerDemo,
  subAccounts: SubAccountsDemo,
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
    <SiteLayout
      active={section}
      demo={section !== 'explorer' && section !== 'announcements' && section !== 'points'}
    >
      <main id="main-content" className="container app-page">
        {section !== 'earn' && section !== 'referrals' && (
          <PageHeading title={product.title} description={product.description} />
        )}
        <Content description={product.description} />
      </main>
    </SiteLayout>
  );
}
