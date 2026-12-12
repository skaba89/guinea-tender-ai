import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const filter = searchParams.get('filter') || 'all';

    const where: Record<string, unknown> = {};
    if (filter === 'unread') where.isRead = false;
    if (filter === 'read') where.isRead = true;

    const [alerts, unreadCount] = await Promise.all([
      db.alert.findMany({
        where,
        include: {
          tender: {
            select: { id: true, title: true, reference: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
      db.alert.count({ where: { isRead: false } }),
    ]);

    return NextResponse.json({ alerts, unreadCount });
  } catch (error) {
    console.error('Error fetching alerts:', error);
    return NextResponse.json(
      { error: 'Failed to fetch alerts' },
      { status: 500 }
    );
  }
}
