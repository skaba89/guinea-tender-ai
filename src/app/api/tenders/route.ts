import { legacyDemoWritesAllowed, legacyDemoWriteRefused, boundedPage } from '@/lib/legacy-demo-write-gate';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);

    const status = searchParams.get('status');
    const categoryId = searchParams.get('category');
    const search = searchParams.get('search');
    const region = searchParams.get('region');
    const isFavorite = searchParams.get('isFavorite') || searchParams.get('favorites');
    const limit = searchParams.get('limit');
    const skip = boundedPage(searchParams.get('skip'), 0, 100000);
    const take = boundedPage(limit ?? searchParams.get('take'), 20, 100);

    const where: Record<string, unknown> = {};

    if (status) {
      where.status = status;
    }

    if (categoryId) {
      where.categoryId = categoryId;
    }

    if (region) {
      where.region = region;
    }

    if (isFavorite === 'true') {
      where.isFavorite = true;
    }

    if (search) {
      where.OR = [
        { title: { contains: search } },
        { description: { contains: search } },
        { organization: { contains: search } },
      ];
    }

    const [tenders, total] = await Promise.all([
      db.tender.findMany({
        where,
        include: {
          category: true,
          source: true,
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      db.tender.count({ where }),
    ]);

    return NextResponse.json({ tenders, total });
  } catch (error) {
    console.error('Error fetching tenders:', error);
    return NextResponse.json(
      { error: 'Failed to fetch tenders' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  if (!legacyDemoWritesAllowed()) return legacyDemoWriteRefused();
  try {
    const body = await request.json();

    const tender = await db.tender.create({
      data: {
        reference: body.reference,
        title: body.title,
        description: body.description || null,
        organization: body.organization || null,
        categoryId: body.categoryId || null,
        sourceId: body.sourceId || null,
        status: body.status || 'open',
        region: body.region || null,
        budget: body.budget || null,
        currency: body.currency || 'GNF',
        publicationDate: body.publicationDate ? new Date(body.publicationDate) : null,
        deadlineDate: body.deadlineDate ? new Date(body.deadlineDate) : null,
        openingDate: body.openingDate ? new Date(body.openingDate) : null,
        requirements: body.requirements || null,
        contactInfo: body.contactInfo || null,
        documents: body.documents || null,
        isFavorite: body.isFavorite || false,
        isRead: body.isRead || false,
      },
      include: {
        category: true,
        source: true,
      },
    });

    return NextResponse.json(tender, { status: 201 });
  } catch (error) {
    console.error('Error creating tender:', error);
    return NextResponse.json(
      { error: 'Failed to create tender' },
      { status: 500 }
    );
  }
}
