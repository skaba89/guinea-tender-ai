import { legacyDemoWritesAllowed, legacyDemoWriteRefused } from '@/lib/legacy-demo-write-gate';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const tender = await db.tender.findUnique({
      where: { id },
      include: {
        category: true,
        source: true,
      },
    });

    if (!tender) {
      return NextResponse.json(
        { error: 'Tender not found' },
        { status: 404 }
      );
    }

    return NextResponse.json(tender);
  } catch (error) {
    console.error('Error fetching tender:', error);
    return NextResponse.json(
      { error: 'Failed to fetch tender' },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!legacyDemoWritesAllowed()) return legacyDemoWriteRefused();
  try {
    const { id } = await params;
    const body = await request.json();

    const existingTender = await db.tender.findUnique({ where: { id } });

    if (!existingTender) {
      return NextResponse.json(
        { error: 'Tender not found' },
        { status: 404 }
      );
    }

    const data: Record<string, unknown> = {};

    if (body.title !== undefined) data.title = body.title;
    if (body.description !== undefined) data.description = body.description;
    if (body.organization !== undefined) data.organization = body.organization;
    if (body.categoryId !== undefined) data.categoryId = body.categoryId;
    if (body.sourceId !== undefined) data.sourceId = body.sourceId;
    if (body.status !== undefined) data.status = body.status;
    if (body.region !== undefined) data.region = body.region;
    if (body.budget !== undefined) data.budget = body.budget;
    if (body.currency !== undefined) data.currency = body.currency;
    if (body.publicationDate !== undefined) data.publicationDate = body.publicationDate ? new Date(body.publicationDate) : null;
    if (body.deadlineDate !== undefined) data.deadlineDate = body.deadlineDate ? new Date(body.deadlineDate) : null;
    if (body.openingDate !== undefined) data.openingDate = body.openingDate ? new Date(body.openingDate) : null;
    if (body.requirements !== undefined) data.requirements = body.requirements;
    if (body.contactInfo !== undefined) data.contactInfo = body.contactInfo;
    if (body.documents !== undefined) data.documents = body.documents;
    if (body.isFavorite !== undefined) data.isFavorite = body.isFavorite;
    if (body.isRead !== undefined) data.isRead = body.isRead;
    if (body.aiScore !== undefined) data.aiScore = body.aiScore;
    if (body.aiSummary !== undefined) data.aiSummary = body.aiSummary;
    if (body.aiRecommendation !== undefined) data.aiRecommendation = body.aiRecommendation;
    if (body.aiKeywords !== undefined) data.aiKeywords = body.aiKeywords;

    const tender = await db.tender.update({
      where: { id },
      data,
      include: {
        category: true,
        source: true,
      },
    });

    return NextResponse.json(tender);
  } catch (error) {
    console.error('Error updating tender:', error);
    return NextResponse.json(
      { error: 'Failed to update tender' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!legacyDemoWritesAllowed()) return legacyDemoWriteRefused();
  try {
    const { id } = await params;
    const body = await request.json();

    const existingTender = await db.tender.findUnique({ where: { id } });

    if (!existingTender) {
      return NextResponse.json(
        { error: 'Tender not found' },
        { status: 404 }
      );
    }

    const data: Record<string, unknown> = {};

    if (body.title !== undefined) data.title = body.title;
    if (body.description !== undefined) data.description = body.description;
    if (body.organization !== undefined) data.organization = body.organization;
    if (body.categoryId !== undefined) data.categoryId = body.categoryId;
    if (body.sourceId !== undefined) data.sourceId = body.sourceId;
    if (body.status !== undefined) data.status = body.status;
    if (body.region !== undefined) data.region = body.region;
    if (body.budget !== undefined) data.budget = body.budget;
    if (body.currency !== undefined) data.currency = body.currency;
    if (body.publicationDate !== undefined) data.publicationDate = body.publicationDate ? new Date(body.publicationDate) : null;
    if (body.deadlineDate !== undefined) data.deadlineDate = body.deadlineDate ? new Date(body.deadlineDate) : null;
    if (body.openingDate !== undefined) data.openingDate = body.openingDate ? new Date(body.openingDate) : null;
    if (body.requirements !== undefined) data.requirements = body.requirements;
    if (body.contactInfo !== undefined) data.contactInfo = body.contactInfo;
    if (body.documents !== undefined) data.documents = body.documents;
    if (body.isFavorite !== undefined) data.isFavorite = body.isFavorite;
    if (body.isRead !== undefined) data.isRead = body.isRead;
    if (body.aiScore !== undefined) data.aiScore = body.aiScore;
    if (body.aiSummary !== undefined) data.aiSummary = body.aiSummary;
    if (body.aiRecommendation !== undefined) data.aiRecommendation = body.aiRecommendation;
    if (body.aiKeywords !== undefined) data.aiKeywords = body.aiKeywords;

    const tender = await db.tender.update({
      where: { id },
      data,
      include: {
        category: true,
        source: true,
      },
    });

    return NextResponse.json(tender);
  } catch (error) {
    console.error('Error updating tender:', error);
    return NextResponse.json(
      { error: 'Failed to update tender' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!legacyDemoWritesAllowed()) return legacyDemoWriteRefused();
  try {
    const { id } = await params;

    const existingTender = await db.tender.findUnique({ where: { id } });

    if (!existingTender) {
      return NextResponse.json(
        { error: 'Tender not found' },
        { status: 404 }
      );
    }

    await db.alert.deleteMany({ where: { tenderId: id } });
    await db.tender.delete({ where: { id } });

    return NextResponse.json({ message: 'Tender deleted successfully' });
  } catch (error) {
    console.error('Error deleting tender:', error);
    return NextResponse.json(
      { error: 'Failed to delete tender' },
      { status: 500 }
    );
  }
}
