import { backendUrl } from '../../../../lib/backend';
export async function GET(request: Request, context: { params: Promise<{ resource: string }> }) {
  const { resource } = await context.params;
  if (!['announcements', 'leaderboard'].includes(resource))
    return Response.json({ error: 'UNKNOWN_DEMO_FEED' }, { status: 404 });
  const incoming = new URL(request.url);
  try {
    const url = backendUrl(`/v1/demo/${resource}`);
    url.search = incoming.search;
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    return Response.json(await response.json(), { status: response.status });
  } catch {
    return Response.json({ error: 'DEMO_FEED_UNAVAILABLE' }, { status: 503 });
  }
}
