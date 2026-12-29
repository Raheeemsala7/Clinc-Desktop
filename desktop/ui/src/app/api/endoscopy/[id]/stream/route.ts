import { HEADERS } from '@/shared/constant/api.constant';
import { getToken } from 'next-auth/jwt';
import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const token = await getToken({ req });
  if (!token?.accessToken) {
    return NextResponse.json(
      { message: 'Unauthorized', code: 401, status: false },
      { status: 401 }
    );
  }

  try {
    const { id } = await context.params;
    const apiUrl = process.env.API_URL || 'http://127.0.0.1:4000/api/v1';
    const range = req.headers.get('range');

    const upstreamHeaders: Record<string, string> = {
      ...HEADERS.authorize(token.accessToken),
    };
    if (range) {
      upstreamHeaders.range = range;
    }

    const upstream = await fetch(`${apiUrl}/endoscopy/${encodeURIComponent(id)}/stream`, {
      method: 'GET',
      headers: upstreamHeaders,
      cache: 'no-store',
    });

    if (!upstream.ok && upstream.status !== 206) {
      const errJson = await upstream.json().catch(() => ({
        status: false,
        message: 'جهاز المنظار غير متصل حالياً — يرجى تشغيله لعرض الفيديو',
      }));
      return NextResponse.json(errJson, { status: upstream.status });
    }

    const resHeaders = new Headers();
    const copyKeys = ['content-type', 'content-length', 'content-range', 'accept-ranges'];
    for (const key of copyKeys) {
      const val = upstream.headers.get(key);
      if (val) resHeaders.set(key, val);
    }
    resHeaders.set('cache-control', 'no-store');

    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: resHeaders,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        status: false,
        code: 'STREAM_PROXY_ERROR',
        message: error?.message || 'تعذر الاتصال بخدمة بث فيديو المنظار',
      },
      { status: 503 }
    );
  }
}
