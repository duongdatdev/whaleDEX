import type { FastifyInstance } from 'fastify';
import { announcementCategorySchema, announcementsResponseSchema } from '@whaledex/shared';
const announcements = [
  {
    id: 'demo-listing',
    title: 'Mở phiên giao dịch SUI/DBUSDC',
    kind: 'Niêm yết',
    date: '2026-12-07',
    excerpt: 'Cặp SUI/DBUSDC trong phiên trình diễn.',
    body: 'Nội dung mẫu để minh họa thông báo niêm yết, không phải thông báo vận hành Testnet.',
  },
  {
    id: 'demo-update',
    title: 'Cập nhật lịch sử giao dịch',
    kind: 'Cập nhật',
    date: '2026-12-05',
    excerpt: 'Ví dụ thông báo về lịch sử khớp lệnh.',
    body: 'Nội dung mẫu để minh họa bản tin cập nhật sản phẩm.',
  },
  {
    id: 'demo-delisting',
    title: 'Kết thúc phiên thị trường thử nghiệm cũ',
    kind: 'Ngừng niêm yết',
    date: '2026-12-03',
    excerpt: 'Phiên mẫu SUI/DEMO đã kết thúc.',
    body: 'Nội dung mẫu minh họa việc ngừng niêm yết, không ảnh hưởng thị trường Testnet.',
  },
];
export function registerDemoContentRoutes(app: FastifyInstance) {
  app.get<{ Querystring: { category?: string } }>(
    '/v1/demo/announcements',
    async (request, reply) => {
      const category = request.query.category;
      if (category !== undefined && !announcementCategorySchema.safeParse(category).success)
        return reply.code(400).send({ error: 'INVALID_CATEGORY' });
      return announcementsResponseSchema.parse({
        mode: 'demo',
        source: 'seeded',
        items: announcements.filter((item) => category === undefined || item.kind === category),
      });
    },
  );
}
