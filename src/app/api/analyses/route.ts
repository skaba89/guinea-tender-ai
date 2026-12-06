import {legacyAnalysisAllowed} from '@/lib/legacy-analysis-gate';
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export async function GET() {
  if(!legacyAnalysisAllowed())return NextResponse.json({error:'Legacy demo unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});
  try {
    const analyses = await db.aIAnalysis.findMany({
      orderBy: { createdAt: 'desc' },
      take: 20,
    })
    return NextResponse.json(analyses)
  } catch (error) {
    console.error('Analyses API error:', error)
    return NextResponse.json({ error: 'Failed to fetch analyses' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  if(!legacyAnalysisAllowed())return NextResponse.json({error:'Legacy demo unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});
  try {
    const body = await request.json()
    const { type, input, output, model, duration } = body

    const analysis = await db.aIAnalysis.create({
      data: { type, input, output, model: model || 'glm-4', duration },
    })

    return NextResponse.json(analysis)
  } catch (error) {
    console.error('Create analysis API error:', error)
    return NextResponse.json({ error: 'Failed to create analysis' }, { status: 500 })
  }
}
