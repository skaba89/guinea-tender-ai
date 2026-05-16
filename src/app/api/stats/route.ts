import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export async function GET() {
  try {
    const now = new Date();
    const sevenDaysLater = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    // Total tenders count
    const totalTenders = await db.tender.count();

    // Open tenders count
    const openTenders = await db.tender.count({
      where: { status: 'open' },
    });

    // Tenders about to expire (deadline within 7 days)
    const expiringTenders = await db.tender.count({
      where: {
        status: 'open',
        deadlineDate: {
          gte: now,
          lte: sevenDaysLater,
        },
      },
    });

    // Favorite tenders count
    const favoriteTenders = await db.tender.count({
      where: { isFavorite: true },
    });

    // Unread alerts count
    const unreadAlerts = await db.alert.count({
      where: { isRead: false },
    });

    // Tenders by category
    const tendersByCategory = await db.tenderCategory.findMany({
      include: {
        _count: {
          select: { tenders: true },
        },
      },
    });

    const categoryStats = tendersByCategory.map((cat) => ({
      id: cat.id,
      name: cat.name,
      color: cat.color,
      count: cat._count.tenders,
    }));

    // Tenders by status
    const statusValues = ['open', 'closed', 'awarded', 'cancelled'];
    const statusCounts = await Promise.all(
      statusValues.map(async (status) => ({
        status,
        count: await db.tender.count({ where: { status } }),
      }))
    );

    // Tenders by month (last 6 months)
    const months: { month: string; count: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const startOfMonth = new Date(date.getFullYear(), date.getMonth(), 1);
      const endOfMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59);

      const count = await db.tender.count({
        where: {
          publicationDate: {
            gte: startOfMonth,
            lte: endOfMonth,
          },
        },
      });

      const monthName = date.toLocaleDateString('fr-FR', {
        month: 'short',
        year: '2-digit',
      });

      months.push({ month: monthName, count });
    }

    // Tenders by region
    const allTenders = await db.tender.findMany({
      select: { region: true },
    });

    const regionMap = new Map<string, number>();
    for (const t of allTenders) {
      const region = t.region || 'Non spécifié';
      regionMap.set(region, (regionMap.get(region) || 0) + 1);
    }

    const regionStats = Array.from(regionMap.entries()).map(
      ([region, count]) => ({ region, count })
    );

    // Budget summary (for open tenders)
    const openTendersData = await db.tender.findMany({
      where: { status: 'open' },
      select: { budget: true, currency: true },
    });

    return NextResponse.json({
      totalTenders,
      openTenders,
      expiringTenders,
      favoriteTenders,
      unreadAlerts,
      categoryStats,
      statusStats: statusCounts,
      monthlyStats: months,
      regionStats,
      openBudgets: openTendersData,
    });
  } catch (error) {
    console.error('Error fetching stats:', error);
    return NextResponse.json(
      { error: 'Failed to fetch statistics' },
      { status: 500 }
    );
  }
}
