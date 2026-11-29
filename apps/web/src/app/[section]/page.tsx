import { notFound } from 'next/navigation';
import { productPreviews } from '../../lib/product-previews';
import { PageHeading, SiteLayout } from '../../components/site-layout';
import { ExplorerDemo } from '../../components/explorer-demo';
import { DemoSessionExplorer } from '../../components/demo-session-explorer';
import Link from 'next/link';
import { SubAccountsDemo } from '../../components/sub-accounts-demo';
import { PointsDemo } from '../../components/points-demo';
import { AnnouncementsDemo } from '../../components/announcements-demo';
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
  points: PointsDemo,
  announcements: AnnouncementsDemo,
};

export const dynamicParams = false;

export function generateStaticParams() {
  return productPreviews.map(({ slug }) => ({ section: slug }));
}

export default async function SectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  const { section } = await params;
  const product = productPreviews.find(({ slug }) => slug === section);
  if (!product) notFound();
  const Content = content[product.slug];
  const explorerSandbox = section === 'explorer' && (await searchParams).mode === 'demo';
  return (
    <SiteLayout active={section} demo={section !== 'explorer' || explorerSandbox}>
      <main id="main-content" className="container app-page">
        {section !== 'earn' && section !== 'referrals' && (
          <PageHeading
            title={product.title}
            description={
              explorerSandbox
                ? 'Tra cứu lệnh Spot và lượt đổi token của phiên mô phỏng.'
                : product.description
            }
          />
        )}
        {explorerSandbox ? (
          <DemoSessionExplorer />
        ) : (
          <>
            {section === 'explorer' && (
              <p>
                <Link href="/explorer?mode=demo">Mở Explorer mô phỏng</Link>
              </p>
            )}
            <Content description={product.description} />
          </>
        )}
      </main>
    </SiteLayout>
  );
}
