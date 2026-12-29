import { HEADERS } from '@/shared/constant/api.constant';
import { getToken } from 'next-auth/jwt';
import { NextRequest, NextResponse } from 'next/server';

export async function GET(req: NextRequest) {
  const token = await getToken({ req });

  if (!token?.accessToken) {
    return NextResponse.json(
      { message: 'Unauthorized', code: 401, status: false },
      { status: 401 }
    );
  }

  try {
    const apiUrl = process.env.API_URL || 'http://127.0.0.1:4000/api/v1';
    const { searchParams } = new URL(req.url);
    const scope = searchParams.get('scope');
    const patientId = searchParams.get('patientId');
    const live = searchParams.get('live') === 'true';

    let endpoint = `${apiUrl}/endoscopy/status${live ? '?live=true' : ''}`;
    if (scope === 'pending') {
      endpoint = `${apiUrl}/endoscopy/pending`;
    } else if (patientId) {
      endpoint = `${apiUrl}/endoscopy/patient/${encodeURIComponent(patientId)}`;
    }

    const res = await fetch(endpoint, {
      method: 'GET',
      headers: {
        ...HEADERS.JsonBody,
        ...HEADERS.authorize(token.accessToken),
      },
      cache: 'no-store',
    });

    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (error: any) {
    return NextResponse.json(
      { message: error?.message || 'Failed to fetch endoscopy data', status: false },
      { status: 500 }
    );
  }
}
