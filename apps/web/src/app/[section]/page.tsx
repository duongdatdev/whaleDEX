import { notFound } from 'next/navigation';
import { productPreviews } from '../../lib/product-previews';
import { PageHeading, SiteLayout } from '../../components/site-layout';
import { PreviewTable } from '../../components/preview-table';
import { OutcomesDemo } from '../../components/outcomes-demo';
import { EarnDemo } from '../../components/earn-demo';
import { StakingDemo } from '../../components/staking-demo';
import { ReferralsDemo } from '../../components/referrals-demo';
import { LeaderboardDemo } from '../../components/leaderboard-demo';

export const dynamicParams = false;

export function generateStaticParams() {
  return productPreviews.map(({ slug }) => ({ section: slug }));
}

export default async function SectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const product = productPreviews.find(({ slug }) => slug === section);
  if (!product) notFound();
  return (
    <SiteLayout active={section} demo>
      <main id="main-content" className="container app-page">
        {section !== 'earn' && section !== 'referrals' && (
          <PageHeading title={product.title} description={product.description} />
        )}
        {section === 'outcomes' ? (
          <OutcomesDemo />
        ) : section === 'earn' ? (
          <EarnDemo description={product.description} />
        ) : section === 'staking' ? (
          <StakingDemo />
        ) : section === 'referrals' ? (
          <ReferralsDemo />
        ) : section === 'leaderboard' ? (
          <LeaderboardDemo />
        ) : (
          <PreviewTable key={section} product={product} />
        )}
      </main>
    </SiteLayout>
  );
}
