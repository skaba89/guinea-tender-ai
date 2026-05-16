import { NextResponse } from 'next/server'
import { db } from '@/lib/db'

export async function GET() {
  try {
    const regions = await db.tender.findMany({
      where: { region: { not: null } },
      select: { region: true },
      distinct: ['region'],
    })
    return NextResponse.json(regions.map(r => r.region).filter(Boolean))
  } catch (error) {
    console.error('Regions API error:', error)
    return NextResponse.json({ error: 'Failed to fetch regions' }, { status: 500 })
  }
}
