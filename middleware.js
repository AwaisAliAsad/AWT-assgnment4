import { NextResponse } from 'next/server';

// Only the shop owner may open the dashboard or call the admin APIs.
export function middleware(request) {
  const role = request.cookies.get('awaaz_role')?.value;
  if (role !== 'owner') {
    if (request.nextUrl.pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }
    const login = new URL('/login', request.url);
    login.searchParams.set('next', request.nextUrl.pathname);
    return NextResponse.redirect(login);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/dashboard/:path*', '/api/admin/:path*'] };
