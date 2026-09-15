import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const data = await req.json();
    const { userId, email, fullName, action, method, metadata, userAgent } = data;

    // Strict validation: Only accept signup, login, or logout
    if (!['signup', 'login', 'logout'].includes(action)) {
      return NextResponse.json({ success: false, error: 'Invalid action type' }, { status: 400 });
    }

    if (!userId && !email) {
      return NextResponse.json({ success: false, error: 'User identifier required' }, { status: 400 });
    }

    const forwarded = req.headers.get('x-forwarded-for');
    const ip = forwarded ? forwarded.split(',')[0].trim() : req.headers.get('x-real-ip') || 'unknown';
    const finalUserAgent = userAgent || req.headers.get('user-agent') || 'unknown';
    const timestamp = data.timestamp || new Date().toISOString();

    if (adminDb) {
      await adminDb.collection('auth_logs').add({
        userId: userId || 'anonymous',
        email: (email || '').toLowerCase().trim(),
        fullName: fullName || null,
        action,
        method: method || 'password',
        ip,
        userAgent: finalUserAgent,
        timestamp,
        createdAt: timestamp,
        metadata: metadata || null,
      });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error recording auth log:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
