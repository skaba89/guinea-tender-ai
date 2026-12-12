import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);

    const sourceId = searchParams.get('source');
    const status = searchParams.get('status');
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');
    const groupBySource = searchParams.get('groupBySource') === 'true';

    const where: Record<string, unknown> = {};

    if (sourceId) {
      where.sourceId = sourceId;
    }

    if (status) {
      where.status = status;
    }

    if (startDate || endDate) {
      where.publicationDate = {};
      const dateFilter = where.publicationDate as Record<string, unknown>;
      if (startDate) dateFilter.gte = new Date(startDate);
      if (endDate) dateFilter.lte = new Date(endDate);
    }

    const tenders = await db.tender.findMany({
      where,
      include: {
        category: true,
        source: true,
      },
      orderBy: { publicationDate: 'desc' },
      take: 500,
    });

    const unreadCount = await db.tender.count({
      where: { ...where, isRead: false },
    });

    if (groupBySource) {
      const grouped = tenders.reduce(
        (acc, tender) => {
          const sourceName = tender.source?.name || 'Source inconnue';
          if (!acc[sourceName]) {
            acc[sourceName] = [];
          }
          acc[sourceName].push(tender);
          return acc;
        },
        {} as Record<string, typeof tenders>
      );

      return NextResponse.json({
        grouped,
        unreadCount,
        total: tenders.length,
      });
    }

    return NextResponse.json({
      tenders,
      unreadCount,
      total: tenders.length,
    });
  } catch (error) {
    console.error('Error fetching veille data:', error);
    return NextResponse.json(
      { error: 'Failed to fetch veille data' },
      { status: 500 }
    );
  }
}
