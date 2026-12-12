import { legacyDemoWritesAllowed, legacyDemoWriteRefused } from '@/lib/legacy-demo-write-gate';
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!legacyDemoWritesAllowed()) return legacyDemoWriteRefused();
  try {
    const { id } = await params
    const body = await request.json()

    if (typeof body?.isRead !== 'boolean') return NextResponse.json({ error: 'Invalid alert' }, { status: 400 })

    // Only the read flag is editable; the request body is never passed to the database as is.
    const alert = await db.alert.update({
      where: { id },
      data: { isRead: body.isRead },
    })

    return NextResponse.json(alert)
  } catch (error) {
    console.error('Alert update API error:', error)
    return NextResponse.json({ error: 'Failed to update alert' }, { status: 500 })
  }
}
